#!/usr/bin/env node
/*
 * PTE Quest server: serves the app from ./public and forwards AI requests to Claude or
 * Gemini, so your API key stays on your machine and never reaches the browser.
 * No dependencies: needs Node.js 18 or newer.
 */
'use strict';
const http = require('http');
const fs = require('fs');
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
  gemini: { keyName: 'GEMINI_API_KEY', model: env('GEMINI_MODEL'), baseUrl: env('GEMINI_BASE_URL') }
};
for (const s of Object.values(SETTINGS)) s.key = cleanKey(process.env[s.keyName]);

// AI_PROVIDER picks the service. Without it, use whichever key is set (Claude if both are).
const ASKED = env('AI_PROVIDER').toLowerCase();
const CHOSEN = SETTINGS[ASKED] ? ASKED : '';
const PROVIDER = CHOSEN || (!SETTINGS.claude.key && SETTINGS.gemini.key ? 'gemini' : 'claude');
const API_KEY = SETTINGS[PROVIDER].key;
const MODEL = SETTINGS[PROVIDER].model || PROVIDERS[PROVIDER].defaultModel;
const BASE_URL = (SETTINGS[PROVIDER].baseUrl || PROVIDERS[PROVIDER].baseUrl).replace(/\/+$/, '');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = path.join(__dirname, 'public');
const MAX_TOKENS_CAP = 16000;
const RATE_PER_MIN = Number(process.env.RATE_LIMIT_PER_MIN) || 60;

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
    send(res, 200, await ask({ provider: PROVIDER, key: API_KEY, model: MODEL, baseUrl: BASE_URL, prompt, maxTokens, json: !!body.json }));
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
  if (url === '/api/health' && req.method === 'GET') return send(res, 200, { ok: true, key: !!API_KEY, provider: PROVIDER, model: MODEL });
  if (url === '/api/ai') {
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' });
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
  if (API_KEY) console.log('AI: ' + PROVIDERS[PROVIDER].label + ' (' + MODEL + ')');
  else if (CHOSEN) console.log('AI_PROVIDER is ' + CHOSEN + ' but ' + SETTINGS[CHOSEN].keyName + ' is not set: the page will ask for a key when it opens.');
  else console.log('No key in .env: the page will ask for a Claude or Gemini key when it opens.');
  console.log('Use Chrome or Edge (speech recognition needs one of them). Press Ctrl+C to stop.');
  if (local) openBrowser(where);
});
