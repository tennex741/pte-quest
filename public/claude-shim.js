/*
 * claude-shim.js
 * PTE Quest was first built as a Claude artifact, where the page reaches Claude, speech
 * recognition, text-to-speech and storage through `window.claude.use(name)`.
 * This file provides the same four capabilities for a normal web page:
 *
 *   sample     -> Claude or Gemini (through server.js, or directly with your own key)
 *   dictation  -> the browser's Web Speech API (SpeechRecognition; Chrome or Edge)
 *   tts        -> recordings and the natural voice (voice.js), or the browser's speechSynthesis voices
 *   db         -> files on this computer (through server.js), or localStorage without it
 *
 * Load it after providers.js and voice.js, and before the page's own script. It does nothing if `window.claude` already exists.
 */
(function () {
  'use strict';
  if (window.claude && window.claude.use) return;

  const { PROVIDERS, ask, checkKey, detect } = window.PQProviders;
  // Claude keeps the storage names used before Gemini was added, so saved keys still work.
  const KEY_STORE = { claude: 'pte-api-key', gemini: 'pte-gemini-key' };
  const MODEL_STORE = { claude: 'pte-model', gemini: 'pte-gemini-model' };
  const PROVIDER_STORE = 'pte-provider';
  const SKIP_STORE = 'pte-key-skipped';
  const VOICE_STORE = 'pte-voice-offered';
  const getItem = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const setItem = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
  const delItem = (k) => { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } };
  const savedProvider = () => {
    const p = getItem(PROVIDER_STORE);
    if (PROVIDERS[p]) return p;
    return !getItem(KEY_STORE.claude) && getItem(KEY_STORE.gemini) ? 'gemini' : 'claude';
  };

  /* ---------------- AI (sample) ---------------- */
  let health = null; // what the server offers; {} when there is no server
  const getHealth = () => health || (health = (async () => {
    try {
      const r = await fetch('api/health', { cache: 'no-store' });
      const j = await r.json();
      if (r.ok && j.ok) { setVoice(j.voice); if (j.voice && j.voice.state === 'downloading') followVoice(); }
      return r.ok && j.ok ? j : {};
    } catch (e) {
      return {};
    }
  })());
  // The provider's id when the server has a key, otherwise false.
  async function hasServer() {
    const h = await getHealth();
    return h.key ? (PROVIDERS[h.provider] ? h.provider : 'claude') : false;
  }

  // Only one key window at a time: anything that needs it while it is open shares it.
  let keyPrompt = null, declinedAt = 0;
  function openKeyDialog(welcome) {
    if (!keyPrompt) keyPrompt = showKeyDialog(welcome).then((k) => { keyPrompt = null; return k; });
    return keyPrompt;
  }
  // When an AI feature needs a key. If it is cancelled, don't ask again for 5 minutes.
  async function askForKey() {
    if (Date.now() - declinedAt < 300000) return null;
    const k = await openKeyDialog();
    if (!k) declinedAt = Date.now();
    return k;
  }
  // Resolves to { provider, key, note } when saved, { provider, removed: true } when a saved key is removed, or null.
  function showKeyDialog(welcome) {
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.setAttribute('aria-labelledby', 'pq-key-title');
      wrap.style.cssText = 'position:fixed;inset:0;background:#0009;display:grid;place-items:center;z-index:9999;padding:16px;font:16px/1.5 system-ui,sans-serif';
      wrap.innerHTML =
        '<form style="background:#fff;color:#1e1b3a;max-width:460px;width:100%;padding:22px;border-radius:14px;border:3px solid #1e1b3a">' +
        '<h2 id="pq-key-title" style="margin:0 0 8px;font-size:20px">' + (welcome ? 'Welcome to PTE Quest' : 'Your AI key') + '</h2>' +
        '<p style="margin:0 0 12px;color:#4f4b6e">Paste your own Claude or Gemini API key so the app can write questions and mark your answers. You only need one. ' +
        'It is saved in this browser only, so use a computer you trust.</p>' +
        '<fieldset style="border:0;padding:0;margin:0 0 12px;display:flex;gap:18px;flex-wrap:wrap"><legend style="padding:0;margin-bottom:4px">Which key do you have?</legend>' +
        Object.keys(PROVIDERS).map((id) => '<label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="radio" name="pq-provider" value="' + id + '" style="width:auto;margin:0"> ' +
          PROVIDERS[id].label + ' (' + PROVIDERS[id].company + ')</label>').join('') + '</fieldset>' +
        '<input type="password" data-pq-key autocomplete="off" aria-label="API key" style="width:100%;box-sizing:border-box;font:16px monospace;padding:10px;border:2px solid #1e1b3a;border-radius:8px">' +
        '<p style="margin:8px 0 0;font-size:14px;color:#4f4b6e"><a data-pq-link target="_blank" rel="noopener" style="color:#1e1b3a"></a> <span data-pq-msg role="status"></span></p>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap">' +
        '<button type="button" data-pq-rm style="margin-right:auto;padding:8px 16px;border-radius:8px;border:2px solid #1e1b3a;background:#fff;color:#b3261e;cursor:pointer">Remove saved key</button>' +
        '<button type="button" data-pq-x style="padding:8px 16px;border-radius:8px;border:2px solid #1e1b3a;background:#fff;color:#1e1b3a;cursor:pointer">' + (welcome ? 'Skip for now' : 'Cancel') + '</button>' +
        '<button type="submit" style="padding:8px 16px;border-radius:8px;border:2px solid #1e1b3a;background:#2bb655;color:#fff;cursor:pointer">Save key</button></div></form>';
      document.body.appendChild(wrap);
      const $ = (s) => wrap.querySelector(s);
      const input = $('[data-pq-key]'), link = $('[data-pq-link]'), msg = $('[data-pq-msg]'), rm = $('[data-pq-rm]'), save = $('[type=submit]');
      const say = (text, bad) => { msg.textContent = text; msg.style.color = bad ? '#b3261e' : ''; };
      let closed = false;
      const radios = [...wrap.querySelectorAll('input[name="pq-provider"]')];
      const chosen = () => radios.find((r) => r.checked).value;
      const close = (v) => { if (closed) return; closed = true; wrap.remove(); resolve(v); };
      function choose(id) {
        radios.forEach((r) => { r.checked = r.value === id; });
        const p = PROVIDERS[id], saved = !!getItem(KEY_STORE[id]);
        input.placeholder = saved ? 'Saved. Leave blank to keep it' : p.keyHint;
        input.required = !saved;
        link.href = p.keyUrl;
        link.textContent = 'Get a ' + p.label + ' key';
        rm.style.display = saved ? '' : 'none';
        say('');
      }
      choose(savedProvider());
      input.focus();
      radios.forEach((r) => { r.onchange = () => choose(r.value); });
      // A pasted key that clearly belongs to the other service switches the choice.
      input.oninput = () => {
        const id = detect(input.value.trim());
        if (id && id !== chosen()) { choose(id); say('That looks like a ' + PROVIDERS[id].label + ' key, so ' + PROVIDERS[id].label + ' is selected.'); }
      };
      $('[data-pq-x]').onclick = () => close(null);
      rm.onclick = () => {
        const provider = chosen();
        delItem(KEY_STORE[provider]);
        if (getItem(PROVIDER_STORE) === provider) delItem(PROVIDER_STORE);
        close({ provider, removed: true });
      };
      wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(null); });
      $('form').onsubmit = async (e) => {
        e.preventDefault();
        const provider = chosen(), key = input.value.trim() || getItem(KEY_STORE[provider]);
        if (!key || save.disabled) return;
        const p = PROVIDERS[provider];
        if (!/^[!-~]+$/.test(key)) { say('That doesn\'t look like a key. Copy it again and paste only the key.', true); return; }
        const fields = [input, save, rm, ...radios];
        fields.forEach((f) => { f.disabled = true; });
        save.textContent = 'Checking\u2026';
        say('');
        let note = 'Saved. AI questions and marking will use ' + p.label + '.';
        try {
          await checkKey({ provider, key, browser: true });
        } catch (err) {
          if (err.code === 'bad_key') {
            fields.forEach((f) => { f.disabled = false; });
            save.textContent = 'Save key';
            say(p.company + ' didn\'t accept this key. Check that you copied all of it and chose the right service.', true);
            input.focus();
            return;
          }
          // Offline, busy or restricted: that doesn't prove the key is wrong, so keep it and say so.
          note = 'Saved, but the key couldn\'t be checked: ' + err.message;
        }
        if (closed) return;
        setItem(KEY_STORE[provider], key);
        setItem(PROVIDER_STORE, provider);
        close({ provider, key, note });
      };
    });
  }

  async function callAI(prompt, maxTokens, json, task) {
    if (await hasServer()) {
      const r = await fetch('api/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt, maxTokens, json: !!json, task })
      });
      if (r.status === 401 || r.status === 403) throw { code: 'not_granted', message: await r.text() };
      if (r.status === 429) throw { code: 'rate_limited', message: 'Too many requests. Wait a minute and try again.' };
      if (!r.ok) throw { code: 'unavailable', message: await r.text() };
      return (await r.json()).text || '';
    }
    let provider = savedProvider(), key = getItem(KEY_STORE[provider]);
    if (!key) {
      const got = await askForKey();
      if (!got || !got.key) throw { code: 'not_granted', message: 'No API key was provided.' };
      provider = got.provider; key = got.key;
    }
    try {
      const own = (provider === 'gemini' && task === 'write' && getItem('pte-gemini-write-model')) || getItem(MODEL_STORE[provider]);
      return (await ask({ provider, key, models: own ? [own] : null, task, prompt, maxTokens, json, browser: true })).text;
    } catch (e) {
      // Forget a rejected key, unless it has been replaced since this request started.
      if (e.code === 'bad_key' && getItem(KEY_STORE[provider]) === key) delItem(KEY_STORE[provider]);
      if (e.code === 'bad_key' || e.code === 'no_access') throw { code: 'not_granted', message: e.message };
      throw e;
    }
  }

  function parseJSON(text) {
    const t = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    try { return JSON.parse(t); } catch (e) { /* fall through */ }
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { /* fall through */ } }
    throw { code: 'unavailable', message: 'The AI did not return valid JSON.' };
  }

  const asText = (input) => (typeof input === 'string' ? input : (input || []).map((m) => m.content).join('\n\n'));
  const sample = async (input, opts = {}) => {
    const text = await callAI(asText(input), opts.maxTokens || 4096);
    if (opts.onText) { try { opts.onText({ text, delta: text }); } catch (e) { /* ignore */ } }
    return { text, truncated: false };
  };
  sample.json = async (input, opts = {}) =>
    parseJSON(await callAI(asText(input) + '\n\nRespond with the JSON only, with no other text before or after it.', opts.maxTokens || 8000, true, opts.task));
  // batch: put several questions or answers in one request (Gemini's free plan limits how many requests you get)
  sample.limits = async () => ({ images: false, batch: ((await hasServer()) || savedProvider()) === 'gemini' });

  /* ---------------- Speech recognition (dictation) ---------------- */
  function makeDictation() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    // Chrome ends a recognition session on its own after silence or a network blip.
    // While the page still wants the mic, we quietly start a new session so the answer
    // keeps recording. 'idle' is reported only when stop() is called or a restart fails.
    let rec = null, want = false, live = false, restarts = 0, stopWaiters = [];
    const h = { p: null, f: null, s: null };
    const emit = (k, v) => { try { if (h[k]) h[k](v); } catch (e) { /* ignore */ } };
    const lang = () => { try { return localStorage.getItem('pte-speech-lang') || 'en-AU'; } catch (e) { return 'en-AU'; } };
    const goIdle = (reason) => {
      want = false; live = false; rec = null;
      emit('s', { state: 'idle', reason });
      stopWaiters.splice(0).forEach((f) => f());
    };
    function session(first, resolve, reject) {
      const r = new SR();
      rec = r;
      r.lang = lang();
      r.continuous = true;
      r.interimResults = true;
      let err = null, started = false;
      r.onstart = () => {
        started = true;
        if (first) { live = true; emit('s', { state: 'listening' }); resolve(); }
      };
      r.onresult = (e) => {
        if (r !== rec) return;
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const x = e.results[i];
          if (x.isFinal) { if (x[0].transcript.trim()) emit('f', { text: x[0].transcript.trim() }); }
          else interim += x[0].transcript;
        }
        if (interim.trim()) emit('p', { text: interim.trim() });
      };
      r.onerror = (e) => {
        err = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'not_granted' : e.error;
        if (first && !started) { want = false; rec = null; reject({ code: err }); }
      };
      r.onend = () => {
        if (r !== rec) return;
        if (first && !started) return;
        const fatal = err === 'not_granted' || err === 'audio-capture' || err === 'language-not-supported';
        if (want && !fatal && restarts < 60) {
          restarts++;
          setTimeout(() => { if (want && rec === r) session(false); }, 120);
        } else {
          goIdle(err || 'stopped');
        }
      };
      try { r.start(); } catch (x) {
        if (first) { want = false; rec = null; reject({ code: 'unavailable' }); } else goIdle('unavailable');
      }
    }
    return {
      start() {
        return new Promise((resolve, reject) => {
          if (want && live) { resolve(); return; }
          want = true; restarts = 0;
          session(true, resolve, reject);
        });
      },
      stop() {
        return new Promise((resolve) => {
          if (!rec) { want = false; resolve(); return; }
          want = false;
          stopWaiters.push(resolve);
          const r = rec;
          // Let Chrome deliver its last final result, then report idle.
          const prev = r.onend;
          r.onend = () => { if (prev) prev(); if (rec === r) goIdle('stopped'); };
          try { r.stop(); } catch (e) { goIdle('stopped'); }
          setTimeout(() => { if (rec === r) goIdle('stopped'); }, 1500);
        });
      },
      onPartial(f) { h.p = f; },
      onFinal(f) { h.f = f; },
      onState(f) { h.s = f; }
    };
  }

  /* ---------------- Text to speech (tts) ----------------
   * Recordings and the natural voice come from voice.js. The browser's own voices are the fallback. */
  let voiceInfo = null; // what the server says about the natural voice
  const voiceWatch = new Set();
  // It needs about a gigabyte while it runs, so leave it off on computers with very little memory.
  const voiceReady = () => !!(voiceInfo && voiceInfo.state === 'ready') && !(navigator.deviceMemory && navigator.deviceMemory < 4);
  const setVoice = (v) => { voiceInfo = v || null; voiceWatch.forEach((f) => { try { f(voiceInfo); } catch (e) { /* ignore */ } }); };
  const natural = window.PQVoice && window.AudioContext ? window.PQVoice.create({ ready: voiceReady }) : null;

  async function followVoice() {
    for (;;) {
      await new Promise((f) => setTimeout(f, 700));
      try {
        const r = await fetch('api/voice', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
        if (!r.ok) return;
        setVoice(await r.json());
      } catch (e) {
        setVoice({ ...voiceInfo, state: 'error', error: 'PTE Quest is not running.' });
      }
      if (!voiceInfo || voiceInfo.state !== 'downloading') return;
    }
  }
  const voice = {
    status: async () => { await getHealth(); return voiceInfo; },
    onChange: (f) => { voiceWatch.add(f); return () => voiceWatch.delete(f); },
    async install() {
      const r = await fetch('api/voice/install', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      if (!r.ok) { setVoice({ ...voiceInfo, state: 'error', error: await r.text() }); return; }
      setVoice(await r.json());
      if (natural) natural.retry();
      followVoice();
    }
  };

  // Gemini's natural voices, when the app's key is a Gemini key (see gemini-voice.js)
  const gemini = window.PQGeminiVoice ? window.PQGeminiVoice.create(async () => {
    const s = await hasServer();
    if (s) return s === 'gemini' ? { server: true } : null;
    const key = getItem(KEY_STORE.gemini);
    return savedProvider() === 'gemini' && key ? { key } : null;
  }) : null;

  function makeTTS() {
    const ss = window.speechSynthesis || null;
    if (!ss && !natural) return null;
    let voices = [], accents = [], stateCb = null, stopped = false;
    if (ss) {
      const load = () => {
        voices = ss.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
        accents = voices.filter((v) => /\bNatural\b|Neural/i.test(v.name) && !/multilingual/i.test(v.name));
      };
      load();
      ss.onvoiceschanged = load;
    }
    // The most natural of the voices this browser has; the oldest robotic ones last.
    const score = (v) => (/natural|neural/i.test(v.name) ? 100 : /google/i.test(v.name) ? 60 : /siri|premium|enhanced/i.test(v.name) ? 55 : /david|mark|zira/i.test(v.name) ? 10 : 30) + (/en[-_](AU|GB|US)/i.test(v.lang) ? 5 : 0);
    function pick(names, who, h) {
      const best = voices.reduce((m, v) => Math.max(m, score(v)), 0), pool = voices.filter((v) => score(v) === best);
      const more = pool.length >= names.length ? pool : [...pool, ...voices.filter((v) => !pool.includes(v)).sort((a, b) => score(b) - score(a))];
      return more.length ? more[(names.indexOf(who) + (pool.length >= names.length ? h : 0)) % more.length] : null;
    }
    const keep = new Set(); // Chrome can drop events for utterances that get garbage-collected
    const say = (text, v, rate) => new Promise((resolve, reject) => {
      const u = new SpeechSynthesisUtterance(text);
      if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = 'en-AU'; }
      u.rate = rate || 1;
      keep.add(u);
      let done = false;
      const finish = (err) => { if (done) return; done = true; clearTimeout(guard); keep.delete(u); err ? reject(err) : resolve(); };
      // If the browser never reports the end (no voices installed, a stuck engine), move on anyway.
      const guard = setTimeout(() => finish(), 4000 + text.split(/\s+/).length * 650 / (rate || 1));
      u.onend = () => finish();
      u.onerror = (e) => finish({ code: e.error === 'interrupted' || e.error === 'canceled' ? 'viewer_stopped' : 'unavailable' });
      ss.speak(u);
    });
    /* Accents. Microsoft's neural voices (in Edge, and Windows 11's natural voices) sound like real people talking,
       and cover the accents the real test uses: Australian, British, American, Indian, Irish, Canadian, New Zealand,
       South African and more. When the browser has them they read every recording, a different accent from one
       question to the next and a different person for each speaker in a discussion. Elsewhere the app's own voices
       are used. Turn off with localStorage 'pte-voice' = 'app'. */
    const FEMALE = /\b(Natasha|Annette|Carly|Elsie|Freya|Joanne|Kim|Tina|Sonia|Libby|Maisie|Bella|Hollie|Abbie|Olivia|Ethel|Mia|Neerja|Ananya|Aashi|Kavya|Emily|Clara|Molly|Leah|Luna|Aria|Jenny|Ana|Michelle|Ava|Emma|Ashley|Cora|Elizabeth|Jane|Nancy|Sara|Amber|Rosa|Yan|Asilia|Ezinne|Imani|Sam|Evelyn|Hazel|Susan|Catherine|Heera|Linda|Zira)\b/i;
    const MALE = /\b(William|Darren|Duncan|Ken|Neil|Tim|Ryan|Thomas|Alfie|Elliot|Ethan|Noah|Oliver|Prabhat|Aarav|Kunal|Rehaan|Connor|Liam|Mitchell|Luke|Wayne|Guy|Christopher|Eric|Roger|Steffan|Andrew|Brian|Davis|Jacob|Jason|Tony|Brandon|Chilemba|Abeo|Elimu|James|Kai|George|Ravi|Richard|Sean|David|Mark)\b/i;
    const genderOf = (v) => (FEMALE.test(v.name) ? 'f' : MALE.test(v.name) ? 'm' : '');
    const useAccents = () => { try { return localStorage.getItem('pte-voice') !== 'app'; } catch (e) { return true; } };
    const hashText = (t) => (window.PQVoice ? window.PQVoice.hash(t) : [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7));
    // A lecture is one long recording: it's read by an American, British or Australian voice, like a lecturer at a
    // university in the US, UK or Australia, and a little slower (about 145 words a minute, the pace lecture
    // recordings are measured at, against about 165 for these voices' normal speed).
    const isLecture = (input) => !Array.isArray(input) && String(input).split(/\s+/).length > 40;
    const LECTURE_LANGS = /^en-(US|GB|AU)$/i;
    function accentCast(input) {
      if (!ss || !accents.length || !useAccents()) return null;
      const lines = Array.isArray(input) ? input : [{ text: input }];
      const h = hashText(lines.map((l) => l.text).join('|')), names = [...new Set(lines.map((l) => l.voice || ''))];
      let langs = [...new Set(accents.map((v) => v.lang))].sort();
      if (isLecture(input) && langs.some((l) => LECTURE_LANGS.test(l))) langs = langs.filter((l) => LECTURE_LANGS.test(l));
      const used = new Set(), out = {};
      names.forEach((n, i) => {
        const lang = langs[(h + i * 3) % langs.length];
        let pool = accents.filter((v) => v.lang === lang && !used.has(v));
        if (!pool.length) pool = accents.filter((v) => !used.has(v));
        if (!pool.length) pool = accents;
        const v = pool[(Math.floor(h / 7) + i) % pool.length];
        used.add(v);
        out[n] = v;
      });
      return out;
    }
    window.PQAccent = {
      available: () => !!(ss && accents.length && useAccents()) || !!(gemini && gemini.enabled()),
      speakerFor(input) { const g = gemini && gemini.speakerFor(input); if (g) return g; const c = accentCast(input); if (!c) return null; const v = Object.values(c)[0]; return { name: v.name, lang: v.lang, gender: genderOf(v) }; }
    };
    // one piece with a neural voice; reports how far it has got, and fails fast when the voice can't start (offline)
    const sayAccent = (text, v, rate, onChar) => new Promise((resolve, reject) => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = v; u.lang = v.lang; u.rate = rate;
      keep.add(u);
      let done = false, began = false;
      const finish = (err) => { if (done) return; done = true; clearTimeout(guard); clearTimeout(startGuard); keep.delete(u); err ? reject(err) : resolve(); };
      const guard = setTimeout(() => finish(), 8000 + text.split(/\s+/).length * 700);
      const startGuard = setTimeout(() => { if (!began) { try { ss.cancel(); } catch (e) { /* fine */ } finish({ code: 'unavailable' }); } }, 9000);
      u.onstart = () => { began = true; };
      u.onboundary = (e) => { began = true; if (onChar) onChar(e.charIndex || 0); };
      u.onend = () => finish();
      u.onerror = (e) => finish({ code: e.error === 'interrupted' || e.error === 'canceled' ? 'viewer_stopped' : 'unavailable' });
      ss.speak(u);
    });
    async function accentSpeak(input, cast, opts) {
      const lines = (Array.isArray(input) ? input : [{ text: input }]).map((l) => ({ text: String(l.text || ''), voice: l.voice || '' }));
      const pieces = window.PQVoice ? (t) => window.PQVoice.pieces(t, 200) : (t) => [t];
      const all = lines.map((l) => ({ v: cast[l.voice] || Object.values(cast)[0], parts: pieces(l.text) }));
      const total = all.reduce((n, l) => n + l.parts.reduce((m, p) => m + p.length, 0), 0) || 1;
      let doneChars = 0, started = false;
      const rate = isLecture(input) ? 0.9 : 0.97;
      const tell = (c) => { try { window.dispatchEvent(new CustomEvent('pq-speech', { detail: { f: Math.min(1, (doneChars + c) / total) } })); } catch (e) { /* old browser */ } };
      for (let i = 0; i < all.length; i++) {
        for (const p of all[i].parts) {
          if (stopped) throw { code: 'viewer_stopped' };
          if (!started) { started = true; if (opts.onStart) opts.onStart('accent'); }
          await sayAccent(p, all[i].v, rate, tell);
          doneChars += p.length;
          tell(0);
        }
        if (i < all.length - 1) await new Promise((f) => setTimeout(f, 450)); // a breath between speakers
      }
    }
    async function browserSpeak(input, opts) {
      if (!ss) throw { code: 'unavailable' };
      const lines = (Array.isArray(input) ? input : [{ text: input, voice: opts.voice }]).map((l) => ({ ...l, voice: l.voice || '' }));
      const names = [...new Set(lines.map((l) => l.voice))], h = window.PQVoice ? window.PQVoice.hash(lines.map((l) => l.text).join('|')) : 0;
      const pieces = window.PQVoice ? (t) => window.PQVoice.pieces(t, 200) : (t) => [t]; // Chrome cuts off very long utterances
      if (opts.onStart) opts.onStart('browser');
      for (const l of lines) {
        const v = pick(names, l.voice, h);
        for (const s of pieces(l.text)) {
          if (stopped) throw { code: 'viewer_stopped' };
          await say(s, v, l.rate || opts.rate);
        }
      }
    }
    return {
      async speak(input, opts = {}) {
        if (ss && (ss.speaking || ss.pending)) ss.cancel();
        stopped = false;
        if (stateCb) stateCb({ state: 'speaking' });
        try {
          if (gemini) {
            try { await gemini.speak(input, opts); return; } catch (e) {
              if (stopped || (e && e.code === 'viewer_stopped')) throw e;
              if (e && e.code !== 'no_key') console.warn('Gemini voice unavailable, using another voice:', e.message || e.code);
            }
          }
          const cast = accentCast(input);
          if (cast) {
            try { await accentSpeak(input, cast, opts); return; } catch (e) {
              if (stopped || (e && e.code === 'viewer_stopped')) throw e;
              accents = []; // this browser's neural voices don't work right now (offline?): use the app's voices
            }
          }
          if (natural) {
            try { await natural.speak(input, { onStart: opts.onStart }); return; } catch (e) {
              if (!e || e.code !== 'no_voice') throw e;
              if (e.rest) input = e.rest;
            }
            if (stopped) throw { code: 'viewer_stopped' };
          }
          await browserSpeak(input, opts);
        } finally {
          if (stateCb) stateCb({ state: 'idle', reason: stopped ? 'viewer_stopped' : 'completed' });
        }
      },
      stop() { stopped = true; if (gemini) gemini.stop(); if (natural) natural.stop(); if (ss && (ss.speaking || ss.pending)) ss.cancel(); },
      prepare(list) { if (gemini && gemini.enabled()) { gemini.prepare(list); return; } if (natural && !(accents.length && useAccents())) natural.prepare(list).catch(() => {}); },
      warm() { if (natural) natural.warm(); },
      pause() { if (ss) ss.pause(); },
      resume() { if (ss) ss.resume(); },
      setRate() { /* rate is set per call */ },
      onState(f) { stateCb = f; }
    };
  }

  /* ---------------- Storage (db) ----------------
   * When the page is opened through server.js on the same computer, everything is saved in files on
   * that computer (see DATA_DIR in server.js), so it doesn't depend on one browser or its site data.
   * Otherwise (static hosting, another device) it is saved in this browser.
   * The browser copy is also the safety net: if the server has stopped, saves wait there and are
   * moved to the files the next time the page loads with the server running.
   */
  const LOCAL_DB = 'pte-db', LOCAL_BACKUP = 'pte-db-backup';
  const DOC = /^(attempts|plans|settings|details|drafts)\/[A-Za-z0-9_-]{1,64}$/;

  const loadLocal = () => { try { return JSON.parse(localStorage.getItem(LOCAL_DB)) || {}; } catch (e) { return {}; } };
  function saveLocal(s) {
    for (;;) {
      try { localStorage.setItem(LOCAL_DB, JSON.stringify(s)); return; } catch (e) {
        // Browser storage is full: scores matter most, so give up the oldest saved answers first.
        const old = Object.keys(s).filter((k) => /^details\//.test(k)).sort((a, b) => (s[a].ts || 0) - (s[b].ts || 0))[0];
        if (!old) throw { code: 'quota_exceeded' };
        delete s[old];
      }
    }
  }
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const localOps = {
    get: async (p) => loadLocal()[p],
    set: async (p, v) => { const s = loadLocal(); s[p] = copy(v); saveLocal(s); return { where: 'browser' }; },
    del: async (p) => { const s = loadLocal(); if (p in s) { delete s[p]; saveLocal(s); } },
    list: async (c) => {
      const s = loadLocal(), out = {};
      for (const k of Object.keys(s)) if (k.startsWith(c + '/')) out[k.slice(c.length + 1)] = s[k];
      return out;
    }
  };

  async function api(method, p, body) {
    const r = await fetch('api/db/' + p, { method, cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : {}, body, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw { code: 'unavailable', message: await r.text() };
    return r.json();
  }
  // One write at a time, so an older save can never land on top of a newer one.
  let chain = Promise.resolve();
  const queue = (f) => { const p = chain.then(f); chain = p.catch(() => {}); return p; };
  const deviceOps = {
    get: async (p) => { const d = (await api('GET', p)).data; return d === null ? undefined : d; },
    set: (p, v) => {
      const body = JSON.stringify(v);
      return queue(async () => {
        try { await api('PUT', p, body); } catch (e) { return localOps.set(p, JSON.parse(body)); }
        try { await localOps.del(p); } catch (e) { /* the file is saved, which is what matters */ }
        return { where: 'device' };
      });
    },
    del: (p) => queue(async () => { try { await localOps.del(p); } catch (e) { /* ignore */ } await api('DELETE', p); }),
    list: async (c) => (await api('GET', c)).docs
  };

  // Move anything still held in this browser (older versions, or saves made while the server was
  // stopped) into the files. Where both have a copy, the newer one is kept.
  async function moveToDevice() {
    const s = loadLocal(), paths = Object.keys(s).filter((p) => DOC.test(p)), done = [];
    if (!paths.length) return;
    if (!getItem(LOCAL_BACKUP)) setItem(LOCAL_BACKUP, JSON.stringify(s));
    const at = (v) => (v && (v.mts || v.ts)) || 0;
    try {
      for (const p of paths) {
        const there = (await api('GET', p)).data;
        if (there === null || at(s[p]) > at(there)) await api('PUT', p, JSON.stringify(s[p]));
        done.push(p);
      }
    } finally {
      const now = loadLocal();
      for (const p of done) if (JSON.stringify(now[p]) === JSON.stringify(s[p])) delete now[p];
      saveLocal(now);
    }
  }

  let dbReady = null;
  const getDB = () => dbReady || (dbReady = (async () => {
    const h = await getHealth();
    if (!h.store) return makeDB(localOps);
    try { await moveToDevice(); } catch (e) { /* what is left is tried again on the next load */ }
    return makeDB(deviceOps);
  })());

  function makeDB(ops) {
    const snap = (id, v) => ({ id, exists: v !== undefined, data: () => v, metadata: { fromCache: false, hasPendingWrites: false } });
    const doc = (p) => ({
      id: p.split('/').pop(),
      path: p,
      get: async () => snap(p.split('/').pop(), await ops.get(p)),
      set: async (d) => ops.set(p, d),
      update: async (d) => { const v = await ops.get(p); if (!v) throw { code: 'invalid_argument' }; return ops.set(p, { ...v, ...d }); },
      delete: async () => ops.del(p)
    });
    const collection = (c) => ({
      path: c,
      doc: (id) => doc(c + '/' + (id || 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7))),
      get: async () => {
        const all = await ops.list(c), docs = Object.keys(all).map((id) => snap(id, all[id]));
        return { docs, size: docs.length, empty: !docs.length };
      }
    });
    return { doc, collection };
  }

  const caps = { sample, dictation: makeDictation(), tts: makeTTS() };
  async function keySettings() {
    const onServer = await hasServer();
    if (onServer) {
      showNote('The server already has a ' + PROVIDERS[onServer].label + ' API key (from its .env file), so you don\'t need to add one here. To change it, edit .env and restart.');
      return;
    }
    declinedAt = 0;
    const k = await openKeyDialog();
    if (k) showNote(k.removed ? 'Your ' + PROVIDERS[k.provider].label + ' key was removed from this browser.' : k.note);
  }
  // When the page opens without a key, ask for one straight away. Skipping lasts until the tab is closed.
  async function welcome() {
    if (await hasServer() || getItem(KEY_STORE[savedProvider()])) return;
    try { if (sessionStorage.getItem(SKIP_STORE)) return; } catch (e) { /* ignore */ }
    const k = await openKeyDialog(true);
    if (k) showNote(k.note);
    else {
      try { sessionStorage.setItem(SKIP_STORE, '1'); } catch (e) { /* ignore */ }
      showNote('You can add a key any time with the AI key button in the Practice library.');
    }
  }
  // Offer the natural voice once. Later it can be downloaded from the headset check in the Practice library.
  async function offerVoice() {
    const v = await voice.status();
    if (!v || v.state !== 'none' || getItem(VOICE_STORE)) return;
    const wrap = document.createElement('div');
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'pq-voice-title');
    wrap.style.cssText = 'position:fixed;inset:0;background:#0009;display:grid;place-items:center;z-index:9999;padding:16px;font:16px/1.5 system-ui,sans-serif';
    wrap.innerHTML =
      '<div style="background:#fff;color:#1e1b3a;max-width:460px;width:100%;padding:22px;border-radius:14px;border:3px solid #1e1b3a">' +
      '<h2 id="pq-voice-title" style="margin:0 0 8px;font-size:20px">Natural voices</h2>' +
      '<p style="margin:0 0 14px;color:#4f4b6e">AI-written questions can be read by natural British and American voices instead of your computer\'s robotic ones. ' +
      'It is one free download of about ' + Math.round(v.total / 1e6) + ' MB, kept and run on this computer. Ready-made tests already have natural recordings.</p>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">' +
      '<button type="button" data-pq-later style="padding:8px 16px;border-radius:8px;border:2px solid #1e1b3a;background:#fff;color:#1e1b3a;cursor:pointer">Not now</button>' +
      '<button type="button" data-pq-get style="padding:8px 16px;border-radius:8px;border:2px solid #1e1b3a;background:#2bb655;color:#fff;cursor:pointer">Download</button></div></div>';
    document.body.appendChild(wrap);
    wrap.querySelector('[data-pq-get]').focus();
    const close = (msg) => { setItem(VOICE_STORE, '1'); wrap.remove(); showNote(msg); };
    const later = () => close('You can download it any time from the headset check in the Practice library.');
    wrap.querySelector('[data-pq-later]').onclick = later;
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') later(); });
    wrap.querySelector('[data-pq-get]').onclick = () => { voice.install(); close('Downloading the natural voice. You can start practising meanwhile.'); };
  }
  function showNote(msg) {
    const n = document.createElement('div');
    n.setAttribute('role', 'status');
    n.textContent = msg;
    n.style.cssText = 'position:fixed;left:50%;bottom:84px;transform:translateX(-50%);background:#1e1b3a;color:#fff;padding:10px 16px;border-radius:10px;z-index:9999;font:15px/1.4 system-ui,sans-serif;max-width:90vw';
    document.body.appendChild(n);
    setTimeout(() => n.remove(), 4000);
  }

  // autoMic: unlike the claude.ai artifact sandbox, a normal page can start speech
  // recognition without a key press, so the mic opens on its own at the beep.
  window.claude = {
    use: async (name) => (name === 'db' ? getDB() : caps[name] || null),
    savedIn: async () => (await getHealth()).dir || '',
    autoMic: !!caps.dictation,
    standalone: true,
    voice,
    keySettings
  };
  welcome().catch(() => {}).then(offerVoice).catch(() => {});
})();
