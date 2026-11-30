/*
 * providers.js
 * The two AI services PTE Quest can use: Claude (Anthropic) and Gemini (Google).
 * Used by server.js (require) and by the page (<script>, as window.PQProviders), so both
 * build requests and read errors the same way.
 *
 * Errors are thrown as { code, message } where code is one of:
 *   bad_key       the key was rejected as invalid: it needs replacing
 *   no_access     the key is real but isn't allowed to do this (restricted, blocked, unverified)
 *   rate_limited  too many requests, or the quota is used up
 *   unavailable   anything else (service down, unknown model, blocked or cut-off answer)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PQProviders = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const errText = (j, fallback) => (j && j.error && j.error.message) || fallback;

  const PROVIDERS = {
    claude: {
      label: 'Claude',
      company: 'Anthropic',
      keyHint: 'sk-ant-...',
      keyUrl: 'https://console.anthropic.com/settings/keys',
      defaultModel: 'claude-sonnet-5-5',
      models: { mark: ['claude-sonnet-5-5'], write: ['claude-sonnet-5-5'] },
      baseUrl: 'https://api.anthropic.com',
      looksLike: (k) => /^sk-ant-/.test(k),
      headers: (key, browser) => ({
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        ...(browser ? { 'anthropic-dangerous-direct-browser-access': 'true' } : {})
      }),
      checkPath: '/v1/models?limit=1',
      request: ({ model, baseUrl, prompt, maxTokens }) => ({
        url: baseUrl + '/v1/messages',
        body: { model, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] }
      }),
      read: (j) => ({
        text: (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''),
        stop: j.stop_reason
      }),
      error(status, j, headers) {
        const message = errText(j, 'Claude API error ' + status);
        if (status === 401) return { code: 'bad_key', message };
        if (status === 403) return { code: 'no_access', message };
        if (status === 429) return { code: 'rate_limited', message, wait: seconds(headers && headers.get('retry-after')) };
        return { code: 'unavailable', message };
      }
    },

    gemini: {
      label: 'Gemini',
      company: 'Google',
      keyHint: 'Paste your Gemini key',
      keyUrl: 'https://aistudio.google.com/apikey',
      defaultModel: 'gemini-3.8-flash',
      // Flash-Lite is much faster and has far higher free limits, so it writes the questions. Flash is
      // the better judge, so it marks. Each has its own limit and steps in when the other's is reached.
      models: { mark: ['gemini-3.8-flash', 'gemini-3.5-flash-lite'], write: ['gemini-3.5-flash-lite', 'gemini-3.8-flash'] },
      baseUrl: 'https://generativelanguage.googleapis.com',
      looksLike: (k) => /^(AIza|AQ\.)/.test(k),
      headers: (key) => ({ 'x-goog-api-key': key }),
      checkPath: '/v1beta/models?pageSize=1',
      request: ({ model, baseUrl, prompt, maxTokens, json, task, plain }) => ({
        url: baseUrl + '/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
        body: {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          // Gemini counts its thinking against this limit, so leave room on top of the answer.
          generationConfig: {
            maxOutputTokens: maxTokens + 8192,
            ...(json ? { responseMimeType: 'application/json' } : {}),
            // Writing needs little thinking. Flash-Lite already thinks as little as possible by default.
            ...(task === 'write' && !plain && /^gemini-[3-9]/.test(model) && !/lite/.test(model) ? { thinkingConfig: { thinkingLevel: 'LOW' } } : {})
          }
        }
      }),
      read(j) {
        const c = (j.candidates || [])[0] || {};
        const parts = (c.content && c.content.parts) || [];
        return {
          text: parts.filter((p) => p.text && !p.thought).map((p) => p.text).join(''),
          stop: c.finishReason || (j.promptFeedback && j.promptFeedback.blockReason)
        };
      },
      error(status, j) {
        const message = errText(j, 'Gemini API error ' + status);
        const details = (j && j.error && Array.isArray(j.error.details) && j.error.details) || [];
        // Google reports an invalid key as 400 with reason API_KEY_INVALID, not as 401.
        if (status === 401 || details.some((d) => d.reason === 'API_KEY_INVALID')) return { code: 'bad_key', message };
        if (status === 403) return { code: 'no_access', message };
        if (status === 429) {
          const info = details.find((d) => d.retryDelay);
          const daily = details.some((d) => (d.violations || []).some((v) => /PerDay/i.test(v.quotaId || '')));
          return { code: 'rate_limited', message, daily, wait: seconds(info && info.retryDelay) };
        }
        return { code: 'unavailable', message };
      }
    }
  };

  // "12", "12s" or "12.5s" -> milliseconds; anything else -> 0 (use the default wait).
  function seconds(v) {
    const n = parseFloat(v);
    return n > 0 ? Math.ceil(n * 1000) : 0;
  }

  // The example values in .env.example (and similar) don't count as keys.
  function cleanKey(v) {
    const k = String(v || '').trim();
    return /your[-_ ](.*[-_ ])?key/i.test(k) || /\.\.\.$/.test(k) ? '' : k;
  }

  // Which provider a pasted key belongs to, or null if it can't be told from the key.
  const detect = (key) => Object.keys(PROVIDERS).find((id) => PROVIDERS[id].looksLike(key)) || null;

  const MAX_TRIES = 4, MAX_WAIT = 60000, MAX_TOTAL = 150000;
  const sleep = (ms) => new Promise((f) => setTimeout(f, ms));
  // Models that have just said "too many requests", shared by every request so they wait together.
  const blocked = new Map();

  /* Ask one question. task is 'write' (new questions) or 'mark'. models overrides the list to try.
   * When a model's limit is reached the next one in the list is used, or we wait for the first to be free.
   * Returns { text, stop, model }, or throws { code, message }. */
  async function ask({ provider, key, models, task, baseUrl, prompt, maxTokens, json, browser }) {
    const p = PROVIDERS[provider];
    const list = models && models.length ? models : p.models[task === 'write' ? 'write' : 'mark'];
    const headers = { 'content-type': 'application/json', ...p.headers(key, browser) };
    const id = (m) => provider + '|' + key + '|' + m;
    const until = (m) => { const b = blocked.get(id(m)); return b && b.until > Date.now() ? b.until : 0; };
    const started = Date.now();
    let plain = false;
    for (let tries = 0; ;) {
      const model = list.reduce((best, m) => (until(m) < until(best) ? m : best), list[0]);
      const wait = until(model) - Date.now();
      if (wait > 0) {
        if (wait > MAX_WAIT || Date.now() + wait - started > MAX_TOTAL) throw blocked.get(id(model)).err;
        await sleep(wait + Math.random() * 400);
        continue;
      }
      const req = p.request({ model, baseUrl: baseUrl || p.baseUrl, prompt, maxTokens, json, task, plain });
      let r;
      try {
        r = await fetch(req.url, { method: 'POST', headers, body: JSON.stringify(req.body), signal: AbortSignal.timeout(180000) });
      } catch (e) {
        throw { code: 'unavailable', message: 'Could not reach the ' + p.label + ' API: ' + e.message };
      }
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        const out = p.read(j);
        if (!out.text) throw { code: 'unavailable', message: p.label + ' returned no answer (' + (out.stop || 'unknown reason') + ').' };
        return { ...out, model };
      }
      const e = p.error(r.status, j, r.headers), err = { code: e.code, message: e.message };
      if (r.status === 400 && !plain && /thinking/i.test(e.message)) { plain = true; continue; }
      tries++;
      let hold = 0;
      if (r.status === 429) hold = e.daily ? 3600000 : e.wait || 15000;
      else if (r.status === 404 && list.length > 1) hold = 3600000;
      else if (r.status === 503 || r.status === 529) hold = 3000 * tries;
      if (!hold || tries >= MAX_TRIES) throw err;
      blocked.set(id(model), { until: Date.now() + hold, err });
    }
  }

  /* Check a key by listing models, which costs nothing. Throws { code, message } if it fails. */
  async function checkKey({ provider, key, browser }) {
    const p = PROVIDERS[provider];
    let r;
    try {
      r = await fetch(p.baseUrl + p.checkPath, { headers: p.headers(key, browser), signal: AbortSignal.timeout(15000) });
    } catch (e) {
      throw { code: 'unavailable', message: 'Could not reach ' + p.company + '.' };
    }
    if (r.ok) return;
    const err = p.error(r.status, await r.json().catch(() => ({})), r.headers);
    throw { code: err.code, message: err.message };
  }

  return { PROVIDERS, ask, checkKey, cleanKey, detect };
});
