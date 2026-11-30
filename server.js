#!/usr/bin/env node
/*
 * PTE Quest server: serves the app from ./public and forwards AI requests to the
 * Claude Messages API, so your API key stays on your machine and never reaches the browser.
 * No dependencies: needs Node.js 18 or newer.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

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

const API_KEY = (process.env.ANTHROPIC_API_KEY || '').trim();
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const BASE_URL = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '');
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

async function askClaude(req, res) {
  if (!API_KEY) return send(res, 503, { error: 'ANTHROPIC_API_KEY is not set. Add it to .env and restart the server.' });
  if (!allow()) return send(res, 429, { error: 'Rate limit reached. Try again in a minute.' });
  let body;
  try { body = JSON.parse(await readBody(req)); } catch (e) { return send(res, 400, { error: 'Bad request body.' }); }
  const prompt = typeof body.prompt === 'string' ? body.prompt : '';
  if (!prompt.trim()) return send(res, 400, { error: 'Missing prompt.' });
  const maxTokens = Math.min(MAX_TOKENS_CAP, Math.max(256, Number(body.maxTokens) || 4096));
  try {
    const r = await fetch(BASE_URL + '/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = (j.error && j.error.message) || 'Claude API error ' + r.status;
      console.error('[claude]', r.status, msg);
      return send(res, r.status === 429 ? 429 : 502, { error: msg });
    }
    const text = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    send(res, 200, { text, stop: j.stop_reason });
  } catch (e) {
    console.error('[claude]', e.message);
    send(res, 502, { error: 'Could not reach the Claude API: ' + e.message });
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
  if (url === '/api/health' && req.method === 'GET') return send(res, 200, { ok: true, key: !!API_KEY, model: MODEL });
  if (url === '/api/claude') {
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' });
    return askClaude(req, res);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');
  serveStatic(req, res);
});

server.listen(PORT, HOST, () => {
  const where = 'http://' + (HOST === '0.0.0.0' ? 'localhost' : HOST) + ':' + PORT;
  console.log('PTE Quest is running at ' + where);
  console.log(API_KEY ? 'Claude model: ' + MODEL : 'No ANTHROPIC_API_KEY found: AI features will ask for a key in the browser. See README.md.');
  console.log('Open it in Chrome or Edge (speech recognition needs one of them). Press Ctrl+C to stop.');
});
