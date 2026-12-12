#!/usr/bin/env node
/*
 * PTE Quest server: serves the app from ./public and forwards AI requests to Claude or
 * Gemini, so your API key stays on your machine and never reaches the browser.
 * No dependencies: needs Node.js 18 or newer.
 */
'use strict';
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { PROVIDERS, ask, cleanKey } = require('./public/providers.js');

// Set when running as PTE-Quest.exe (see scripts/build-exe.js): the pages are then inside the program.
const sea = (() => { try { const s = require('node:sea'); return s.isSea() ? s : null; } catch (e) { return null; } })();
// The exe has its own window: without this it would close before an error could be read.
function stop(message, code) {
  console.log(message);
  if (!sea || !process.stdin.isTTY) process.exit(code);
  console.log('Press Enter to close this window.');
  process.stdin.once('data', () => process.exit(code));
}
if (sea) {
  process.title = 'PTE Quest';
  process.on('uncaughtException', (e) => stop('Something went wrong: ' + (e.stack || e.message), 1));
}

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

/* ---------------- Natural voice ----------------
 * Kokoro (Apache-2.0) speaks AI-written questions on this computer. Its files are downloaded once, when
 * the user agrees, from the pinned addresses below and kept only if they match these checksums. */
const VOICE_DIR = path.join(DATA_DIR, 'voice', 'kokoro-1');
const VOICE_MODEL = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/';
const VOICE_FILES = {
  'kokoro.web.js': ['https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js', 2135146, '6067712fe4c43cdb36c762f860a5ab8d96ea1d9c8882466438eb9f3d0d20be8f'],
  'ort/ort-wasm-simd-threaded.jsep.mjs': ['https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/ort-wasm-simd-threaded.jsep.mjs', 44484, '08fb86ec433c78bfb032c5d84a68b8e8e5a8d81268fa39e24314179a5767a5b9'],
  'ort/ort-wasm-simd-threaded.jsep.wasm': ['https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/ort-wasm-simd-threaded.jsep.wasm', 21596019, 'c46655e8a94afc45338d4cb2b840475f88e5012d524509916e505079c00bfa39'],
  'hf/config.json': [VOICE_MODEL + 'config.json', 44, 'df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f'],
  'hf/tokenizer.json': [VOICE_MODEL + 'tokenizer.json', 3497, '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34'],
  'hf/tokenizer_config.json': [VOICE_MODEL + 'tokenizer_config.json', 113, 'be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20'],
  'hf/voices/af_bella.bin': [VOICE_MODEL + 'voices/af_bella.bin', 522240, 'f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b'],
  'hf/voices/af_heart.bin': [VOICE_MODEL + 'voices/af_heart.bin', 522240, 'd583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b'],
  'hf/voices/am_fenrir.bin': [VOICE_MODEL + 'voices/am_fenrir.bin', 522240, 'c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43'],
  'hf/voices/am_michael.bin': [VOICE_MODEL + 'voices/am_michael.bin', 522240, '1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1'],
  'hf/voices/bf_emma.bin': [VOICE_MODEL + 'voices/bf_emma.bin', 522240, '669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73'],
  'hf/voices/bf_isabella.bin': [VOICE_MODEL + 'voices/bf_isabella.bin', 522240, '3754352c4aaa46d17f27654ab7518d65b62ad6163a0f55a5f4330c2da2c4e94f'],
  'hf/voices/bm_fable.bin': [VOICE_MODEL + 'voices/bm_fable.bin', 522240, 'f889083196807b4adb15e9204252165f503b8d33d3982e681c52443c49d798f1'],
  'hf/voices/bm_george.bin': [VOICE_MODEL + 'voices/bm_george.bin', 522240, 'c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc'],
  // full precision: the smaller versions are slower (q8) or overflow on some sentences (fp16)
  'hf/onnx/model.onnx': [VOICE_MODEL + 'onnx/model.onnx', 325532232, '8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb']
};
const VOICE_TOTAL = Object.values(VOICE_FILES).reduce((s, f) => s + f[1], 0);
const VOICE_ON = !/^(0|no|off|false)$/i.test(env('NATURAL_VOICE'));
const haveVoice = (name) => { try { return fs.statSync(path.join(VOICE_DIR, name)).size === VOICE_FILES[name][1]; } catch (e) { return false; } };
let voiceBusy = false, voiceDone = 0, voiceError = '';
const voiceStatus = () => {
  const left = Object.keys(VOICE_FILES).filter((n) => !haveVoice(n));
  return { state: voiceBusy ? 'downloading' : !left.length ? 'ready' : voiceError ? 'error' : 'none', done: voiceBusy ? voiceDone : VOICE_TOTAL - left.reduce((s, n) => s + VOICE_FILES[n][1], 0), total: VOICE_TOTAL, error: voiceError };
};
async function downloadVoiceFile(name) {
  const [address, size, sum] = VOICE_FILES[name], file = path.join(VOICE_DIR, name), tmp = file + '.part';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const stop = new AbortController();
  let timer = setTimeout(() => stop.abort(), 60000), n = 0;
  const out = fs.createWriteStream(tmp), hash = crypto.createHash('sha256');
  try {
    const r = await fetch(env('VOICE_MIRROR') ? env('VOICE_MIRROR').replace(/\/+$/, '') + '/' + name : address, { signal: stop.signal });
    if (!r.ok || !r.body) throw new Error('the download site answered ' + r.status);
    for await (const c of r.body) {
      clearTimeout(timer);
      timer = setTimeout(() => stop.abort(), 60000);
      n += c.length;
      voiceDone += c.length;
      if (n > size) throw new Error('a file was not what was expected');
      hash.update(c);
      if (!out.write(c)) await new Promise((res, rej) => { out.once('drain', res); out.once('error', rej); });
    }
    await new Promise((res, rej) => { out.once('error', rej); out.end(res); });
    if (n !== size || hash.digest('hex') !== sum) throw new Error('a file was not what was expected');
    fs.renameSync(tmp, file);
  } catch (e) {
    out.destroy();
    fs.rmSync(tmp, { force: true });
    voiceDone -= n;
    throw e;
  } finally { clearTimeout(timer); }
}
async function installVoice() {
  if (voiceBusy || voiceStatus().state === 'ready') return;
  voiceBusy = true; voiceError = '';
  voiceDone = VOICE_TOTAL - Object.keys(VOICE_FILES).filter((n) => !haveVoice(n)).reduce((s, n) => s + VOICE_FILES[n][1], 0);
  console.log('Downloading the natural voice (' + Math.round(VOICE_TOTAL / 1e6) + ' MB, once)');
  try {
    for (const name of Object.keys(VOICE_FILES)) if (!haveVoice(name)) await downloadVoiceFile(name);
    console.log('The natural voice is ready.');
  } catch (e) {
    voiceError = e.name === 'AbortError' ? 'The download stopped. Check your internet connection.' : 'The download failed: ' + ((e.cause && e.cause.message) || e.message) + '.';
    console.error('[voice] ' + voiceError);
  }
  voiceBusy = false;
}
function voiceApi(req, res, url) {
  if (!VOICE_ON || !storeFor(req)) return send(res, 403, { error: 'The natural voice is only available on the computer running PTE Quest.' });
  if (url === '/api/voice' && req.method === 'GET') return send(res, 200, voiceStatus());
  if (url === '/api/voice/install' && req.method === 'POST') { installVoice(); return send(res, 200, voiceStatus()); }
  const name = url.startsWith('/voice/') ? url.slice(7) : '';
  if (req.method !== 'GET' || !Object.prototype.hasOwnProperty.call(VOICE_FILES, name) || !haveVoice(name)) return send(res, 404, { error: 'Not found.' });
  res.writeHead(200, { 'content-type': TYPES[path.extname(name)] || 'application/octet-stream', 'content-length': VOICE_FILES[name][1], 'cache-control': 'no-cache', ...ISOLATED });
  fs.createReadStream(path.join(VOICE_DIR, name)).on('error', () => res.destroy()).pipe(res);
}

// Lets the voice use several processor cores. 'credentialless' still allows the web fonts and AI requests.
const ISOLATED = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless', 'cross-origin-resource-policy': 'same-origin', 'x-content-type-options': 'nosniff' };

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.ogg': 'audio/ogg',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...ISOLATED });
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

// Gemini's natural voices (gemini-voice.js) when the Gemini key is in .env: the page can't see the key, so the
// server passes on the two calls it needs, the voice list and a request to speak a piece of text.
async function geminiTTS(req, res) {
  if (!API_KEY || PROVIDER !== 'gemini') return send(res, 503, { error: 'The server has no Gemini key.' });
  let body;
  try { body = JSON.parse(await readBody(req)); } catch (e) { return send(res, 400, { error: 'Bad request body.' }); }
  let url, init = { headers: { 'x-goog-api-key': API_KEY } };
  if (body.op === 'voices') {
    url = BASE_URL + '/v1beta/voices?' + String(body.query || '').replace(/[^\w=&.,-]/g, '');
  } else if (body.op === 'speak' && /^gemini-[\w.-]*tts$/.test(String(body.model || '')) && body.body && typeof body.body === 'object') {
    url = BASE_URL + '/v1beta/models/' + body.model + ':generateContent';
    init = { method: 'POST', headers: { ...init.headers, 'content-type': 'application/json' }, body: JSON.stringify(body.body) };
  } else return send(res, 400, { error: 'Unknown request.' });
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(120000) });
    res.writeHead(r.status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    send(res, 502, { error: 'Could not reach Gemini: ' + e.message });
  }
}

function serveStatic(req, res) {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { return send(res, 400, 'Bad path', 'text/plain'); }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
  const reply = (err, data) => {
    if (err) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, data, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
  };
  if (!sea) return fs.readFile(file, reply);
  let data;
  try { data = Buffer.from(sea.getRawAsset('public/' + path.relative(ROOT, file).split(path.sep).join('/'))); } catch (e) { return reply(e); }
  reply(null, data);
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/api/health' && req.method === 'GET') {
    const mine = storeFor(req);
    return send(res, 200, { ok: true, key: !!API_KEY, provider: PROVIDER, model: MODEL, store: mine, ...(mine ? { dir: DATA_DIR } : {}), voice: mine && VOICE_ON ? voiceStatus() : null });
  }
  if (url.startsWith('/api/db/')) return store(req, res, url);
  if (url.startsWith('/api/voice') || url.startsWith('/voice/')) return voiceApi(req, res, url);
  if (url === '/api/ai') {
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' });
    if (!sameOrigin(req)) return send(res, 403, { error: 'Requests from other websites are not allowed.' });
    return askAI(req, res);
  }
  if (url === '/api/gemini-tts') {
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' });
    if (!sameOrigin(req)) return send(res, 403, { error: 'Requests from other websites are not allowed.' });
    return geminiTTS(req, res);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');
  serveStatic(req, res);
});

// Open the app when started from a terminal (OPEN_BROWSER=no turns this off). On Windows it opens in Microsoft Edge
// when Edge is installed, because only Edge has the natural, human-sounding voices with Australian, British, Indian,
// American and other accents that the listening questions use (OPEN_BROWSER=default uses the default browser).
function edgePath() {
  if (process.platform !== 'win32' || /^default$/i.test(env('OPEN_BROWSER'))) return '';
  const dirs = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  return dirs.map((d) => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find((f) => fs.existsSync(f)) || '';
}
function openBrowser(url) {
  if (!process.stdout.isTTY || /^(0|no|off|false)$/i.test(env('OPEN_BROWSER'))) return;
  const edge = edgePath();
  const [cmd, args] = edge ? [edge, [url]] : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => { /* no browser: the address is printed */ }).unref();
}

let port = PORT;
async function isPteQuest(p) {
  try {
    const j = await (await fetch('http://127.0.0.1:' + p + '/api/health', { signal: AbortSignal.timeout(2000) })).json();
    return !!(j.ok && 'key' in j && 'model' in j);
  } catch (e) { return false; }
}
server.on('error', async (e) => {
  if (e.code !== 'EADDRINUSE') return stop('PTE Quest could not start: ' + e.message, 1);
  if (await isPteQuest(port)) {
    console.log('PTE Quest is already running at http://localhost:' + port);
    openBrowser('http://localhost:' + port);
    return setTimeout(() => process.exit(0), 2500);
  }
  if (env('PORT') || port >= PORT + 10) return stop('Port ' + port + ' is being used by another program. Close it, or set another PORT in .env.', 1);
  console.log('Port ' + port + ' is being used by another program, so trying ' + (port + 1) + '. Your browser keeps keys separately for each port.');
  server.listen(++port, HOST);
});
server.on('listening', () => {
  // Always the same address, because the browser keeps keys and progress separately for each one.
  const local = ['0.0.0.0', '127.0.0.1', 'localhost'].includes(HOST);
  const where = 'http://' + (local ? 'localhost' : HOST) + ':' + port;
  console.log('PTE Quest is running at ' + where);
  if (ASKED && ASKED !== 'auto' && !CHOSEN) console.log('AI_PROVIDER=' + ASKED + ' is not recognised (use claude or gemini), so it was ignored.');
  if (API_KEY) console.log('AI: ' + PROVIDERS[PROVIDER].label + ' (' + (WRITE_MODEL === MODEL ? MODEL : MODEL + ' marks, ' + WRITE_MODEL + ' writes questions') + ')');
  else if (CHOSEN) console.log('AI_PROVIDER is ' + CHOSEN + ' but ' + SETTINGS[CHOSEN].keyName + ' is not set: the page will ask for a key when it opens.');
  else console.log('No key in .env: the page will ask for a Claude or Gemini key when it opens.');
  console.log(storeError ? 'Progress will be kept in the browser, because ' + DATA_DIR + ' can\'t be used: ' + storeError : 'Progress is saved in ' + DATA_DIR);
  console.log('Use Chrome or Edge (speech recognition needs one of them). Press Ctrl+C to stop.');
  if (sea) console.log('\nKeep this window open while you practise. Closing it stops PTE Quest.');
  if (local) openBrowser(where);
});
server.listen(port, HOST);
