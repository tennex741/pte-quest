#!/usr/bin/env node
/*
 * PTE Quest server: serves the app from ./public and forwards AI requests to Claude or
 * Gemini, so your API key stays on your machine and never reaches the browser.
 * No dependencies: needs Node.js 18 or newer.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { PROVIDERS, ask, cleanKey } = require('./public/providers.js');

// Load .env (KEY=value lines) without any package.
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const v = m[2].replace(/^(['"])(.*)\1$/, '$2');
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

const env = (name) => (process.env[name] || '').trim();
const SETTINGS = {
  claude: { keyName: 'ANTHROPIC_API_KEY', model: env('CLAUDE_MODEL'), baseUrl: env('ANTHROPIC_BASE_URL') },
  gemini: { keyName: 'GEMINI_API_KEY', model: env('GEMINI_MODEL'), write: env('GEMINI_WRITE_MODEL'), baseUrl: env('GEMINI_BASE_URL') }
};
for (const s of Object.values(SETTINGS)) s.key = cleanKey(process.env[s.keyName]);

// AI_PROVIDER picks the service. Without it, use whichever key is set (Claude if both are).
const ASKED = env('AI_PROVIDER').toLowerCase();
const CHOSEN = SETTINGS[ASKED] ? ASKED : '';
const PROVIDER = CHOSEN || (!SETTINGS.claude.key && SETTINGS.gemini.key ? 'gemini' : 'claude');
const API_KEY = SETTINGS[PROVIDER].key;
const MODEL = SETTINGS[PROVIDER].model || PROVIDERS[PROVIDER].defaultModel;
const WRITE_MODEL = SETTINGS[PROVIDER].write || SETTINGS[PROVIDER].model || PROVIDERS[PROVIDER].models.write[0];
// Models set in .env are used as they are; otherwise the provider's own list is tried in order.
const modelsFor = (task) => {
  const s = SETTINGS[PROVIDER], m = task === 'write' ? s.write || s.model : s.model;
  return m ? [m] : null;
};
const BASE_URL = (SETTINGS[PROVIDER].baseUrl || PROVIDERS[PROVIDER].baseUrl).replace(/\/+$/, '');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = path.join(__dirname, 'public');
const MAX_TOKENS_CAP = 16000;
const RATE_PER_MIN = Number(process.env.RATE_LIMIT_PER_MIN) || 60;

/* ---------------- Saved progress ----------------
 * One small JSON file per result, plan, setting and unfinished test, outside the app's folder so
 * that updating or re-downloading PTE Quest keeps them. API keys are never stored here. */
const DATA_DIR = path.resolve(__dirname, env('DATA_DIR') || path.join(os.homedir(), '.pte-quest'));
const KINDS = ['attempts', 'details', 'plans', 'settings', 'drafts'];
let storeError = '';
try {
  for (const k of KINDS) fs.mkdirSync(path.join(DATA_DIR, k), { recursive: true, mode: 0o700 });
  const probe = path.join(DATA_DIR, '.write-test');
  fs.writeFileSync(probe, '');
  fs.unlinkSync(probe);
} catch (e) { storeError = e.message; }

function readDoc(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    if (e.code !== 'ENOENT') console.error('[data] could not read ' + file + ': ' + e.message);
    return null;
  }
}
// Write a new file, flush it to disk, then swap it in: a crash or power cut can't leave half a file.
let writes = 0;
function writeDoc(file, text) {
  const tmp = file + '.' + process.pid + '-' + (++writes) + '.tmp';
  const fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file); return; } catch (e) {
      // On Windows a virus scanner can hold the old file for a moment.
      if (i >= 10 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) { fs.rmSync(tmp, { force: true }); throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30);
    }
  }
}

// Only PTE Quest's own pages may use the API, not other websites open in the same browser.
function sameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  if (site) return site === 'same-origin' || site === 'none';
  if (!req.headers.origin) return true;
  try { return new URL(req.headers.origin).host === req.headers.host; } catch (e) { return false; }
}
// Files are only for the person at this computer. Anyone else (another device on the network, a
// public site) keeps their progress in their own browser, so different people's scores never mix.
function storeFor(req) {
  const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  const name = String(req.headers.host || '').replace(/:\d+$/, '');
  return !storeError && (ip === '::1' || ip.startsWith('127.')) && !req.headers['x-forwarded-for'] &&
    ['localhost', '127.0.0.1', '[::1]'].includes(name) && sameOrigin(req);
}

async function store(req, res, url) {
  if (!storeFor(req)) return send(res, 403, { error: 'Saved progress is only available on the computer running PTE Quest.' });
  const m = url.match(/^\/api\/db\/([a-z]+)(?:\/([A-Za-z0-9_-]{1,64}))?$/);
  if (!m || !KINDS.includes(m[1])) return send(res, 404, { error: 'Not found.' });
  const dir = path.join(DATA_DIR, m[1]), file = m[2] && path.join(dir, m[2] + '.json');
  try {
    if (req.method === 'GET' && file) return send(res, 200, { data: readDoc(file) });
    if (req.method === 'GET') {
      const docs = {};
      for (const f of fs.readdirSync(dir)) {
        const id = (f.match(/^([A-Za-z0-9_-]{1,64})\.json$/) || [])[1];
        const v = id && readDoc(path.join(dir, f));
        if (v) docs[id] = v;
      }
      return send(res, 200, { docs });
    }
    if (req.method === 'PUT' && file) {
      let text, v;
      try { text = await readBody(req, 8e6); v = JSON.parse(text); } catch (e) { return send(res, 400, { error: 'Bad request body.' }); }
      if (!v || typeof v !== 'object' || Array.isArray(v)) return send(res, 400, { error: 'Expected an object.' });
      writeDoc(file, text);
      return send(res, 200, { ok: true });
    }
    if (req.method === 'DELETE' && file) {
      fs.rmSync(file, { force: true });
      return send(res, 200, { ok: true });
    }
    send(res, 405, { error: 'Method not allowed.' });
  } catch (e) {
    console.error('[data]', e.message);
    send(res, 500, { error: 'Could not save to ' + DATA_DIR + ': ' + e.message });
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

// Simple per-minute limit so a page left open, or a shared server, can't run up your bill.
let windowStart = Date.now(), used = 0;
const allow = () => {
  if (Date.now() - windowStart > 60000) { windowStart = Date.now(); used = 0; }
  return ++used <= RATE_PER_MIN;
};

function readBody(req, limit = 2e6) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const parts = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('too large')); req.destroy(); return; }
      parts.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}

async function askAI(req, res) {
  if (!API_KEY) return send(res, 503, { error: 'No API key is set. Add ANTHROPIC_API_KEY or GEMINI_API_KEY to .env and restart the server.' });
  if (!allow()) return send(res, 429, { error: 'Rate limit reached. Try again in a minute.' });
  let body;
  try { body = JSON.parse(await readBody(req)); } catch (e) { return send(res, 400, { error: 'Bad request body.' }); }
  const prompt = typeof body.prompt === 'string' ? body.prompt : '';
  if (!prompt.trim()) return send(res, 400, { error: 'Missing prompt.' });
  const maxTokens = Math.min(MAX_TOKENS_CAP, Math.max(256, Number(body.maxTokens) || 4096));
  try {
    send(res, 200, await ask({ provider: PROVIDER, key: API_KEY, models: modelsFor(body.task), task: body.task, baseUrl: BASE_URL, prompt, maxTokens, json: !!body.json }));
  } catch (e) {
    console.error('[' + PROVIDER + ']', e.code || 'error', e.message);
    const status = { bad_key: 401, no_access: 403, rate_limited: 429 }[e.code] || 502;
    send(res, status, { error: e.message });
  }
}

function serveStatic(req, res) {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { return send(res, 400, 'Bad path', 'text/plain'); }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, data, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/api/health' && req.method === 'GET') {
    const mine = storeFor(req);
    return send(res, 200, { ok: true, key: !!API_KEY, provider: PROVIDER, model: MODEL, store: mine, ...(mine ? { dir: DATA_DIR } : {}) });
  }
  if (url.startsWith('/api/db/')) return store(req, res, url);
  if (url === '/api/ai') {
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' });
    if (!sameOrigin(req)) return send(res, 403, { error: 'Requests from other websites are not allowed.' });
    return askAI(req, res);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');
  serveStatic(req, res);
});

// Open the app in the default browser when started from a terminal (OPEN_BROWSER=no turns this off).
function openBrowser(url) {
  if (!process.stdout.isTTY || /^(0|no|off|false)$/i.test(env('OPEN_BROWSER'))) return;
  const [cmd, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => { /* no browser: the address is printed */ }).unref();
}

server.listen(PORT, HOST, () => {
  // Always the same address, because the browser keeps keys and progress separately for each one.
  const local = ['0.0.0.0', '127.0.0.1', 'localhost'].includes(HOST);
  const where = 'http://' + (local ? 'localhost' : HOST) + ':' + PORT;
  console.log('PTE Quest is running at ' + where);
  if (ASKED && ASKED !== 'auto' && !CHOSEN) console.log('AI_PROVIDER=' + ASKED + ' is not recognised (use claude or gemini), so it was ignored.');
  if (API_KEY) console.log('AI: ' + PROVIDERS[PROVIDER].label + ' (' + (WRITE_MODEL === MODEL ? MODEL : MODEL + ' marks, ' + WRITE_MODEL + ' writes questions') + ')');
  else if (CHOSEN) console.log('AI_PROVIDER is ' + CHOSEN + ' but ' + SETTINGS[CHOSEN].keyName + ' is not set: the page will ask for a key when it opens.');
  else console.log('No key in .env: the page will ask for a Claude or Gemini key when it opens.');
  console.log(storeError ? 'Progress will be kept in the browser, because ' + DATA_DIR + ' can\'t be used: ' + storeError : 'Progress is saved in ' + DATA_DIR);
  console.log('Use Chrome or Edge (speech recognition needs one of them). Press Ctrl+C to stop.');
  if (local) openBrowser(where);
});
