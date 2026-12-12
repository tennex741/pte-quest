/*
 * gemini-voice.js
 * Natural voices from Gemini's speech models, used when the app's AI key is a Gemini key. Gemini reads each
 * recording like a person talking (a lecturer in class, students in a discussion), and its voice library lets
 * us choose speakers with different English accents: Australian, British, American, Indian and more.
 *
 * Every recording is made once and kept in this browser (Cache Storage), so replaying a question, or doing the
 * same ready-made test again, uses none of your Gemini allowance. If Gemini can't speak (no key, limit reached,
 * offline), speak() throws and the app uses the next voice: Edge's accents, then its own voices.
 */
(function () {
  'use strict';
  const MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
  const BASE = 'https://generativelanguage.googleapis.com/v1beta/';
  const LANGS = ['en-AU', 'en-GB', 'en-US', 'en-IN', 'en-IE', 'en-CA', 'en-NZ', 'en-ZA'];
  // the speech models' own voices, used when the voice library can't be read (no accent information)
  const PREBUILT = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar', 'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat'];
  const STYLE = {
    talk: 'A university lecturer talking naturally to a class of students: relaxed, warm and conversational, at a natural speaking pace, with natural pauses. Not a news reader.',
    short: 'Someone speaking naturally on a university campus, at a normal conversational pace.',
    group: 'A university student in a relaxed group discussion with classmates, giving their opinion naturally and conversationally.'
  };
  const VOICE_LIST = 'pte-gemini-voices', SHAPE = 'pte-gemini-shape', CACHE = 'pte-gemini-tts';
  const get = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
  const hash = (t) => (window.PQVoice ? window.PQVoice.hash(t) : [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7));

  /* access(): resolves to { server: true } when the app's server has a Gemini key, { key } for a key saved in
     this browser, or null when the app isn't using Gemini. */
  function create(access) {
    let acc = null, voices = null, list = [], blockedUntil = 0, ctx = null, playing = null;
    const made = new Map();
    const refresh = () => Promise.resolve(access()).then((a) => (acc = a)).catch(() => (acc = null));
    refresh();
    const enabled = () => !!acc && !/^(app|edge)$/.test(get('pte-voice'));
    const audio = () => ctx || (ctx = new (window.AudioContext || window.webkitAudioContext)());

    async function call(op, payload) {
      if (!acc) await refresh();
      if (!acc) throw { code: 'no_key' };
      let r;
      if (acc.server) {
        r = await fetch('api/gemini-tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op, ...payload }) });
      } else if (op === 'voices') {
        r = await fetch(BASE + 'voices?' + payload.query, { headers: { 'x-goog-api-key': acc.key } });
      } else {
        r = await fetch(BASE + 'models/' + encodeURIComponent(payload.model) + ':generateContent', { method: 'POST', headers: { 'x-goog-api-key': acc.key, 'content-type': 'application/json' }, body: JSON.stringify(payload.body) });
      }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw { code: r.status === 429 ? 'rate_limited' : r.status === 400 ? 'bad_request' : r.status === 404 ? 'no_model' : 'unavailable', status: r.status, message: (j.error && j.error.message) || 'Gemini speech error ' + r.status, daily: JSON.stringify(j).includes('PerDay') };
      return j;
    }

    /* The English voices, grouped by accent. Read once a week from Gemini's voice library. */
    function loadVoices() {
      if (voices) return voices;
      voices = (async () => {
        try { const c = JSON.parse(get(VOICE_LIST)); if (c && c.list && c.list.length && Date.now() - c.ts < 7 * 864e5) return (list = c.list); } catch (e) { /* read again */ }
        try {
          const q = [...LANGS.map((l) => 'language_code=' + l), 'type=prebuilt', 'page_size=1000'].join('&');
          const j = await call('voices', { query: q });
          const got = (j.voices || []).map((v) => ({
            id: v.id || v.name || v.display_name || v.displayName,
            accent: v.accent || v.region_code || v.regionCode || v.language_code || v.languageCode || '',
            gender: /^f/i.test(v.gender || '') ? 'f' : /^m/i.test(v.gender || '') ? 'm' : ''
          })).filter((v) => v.id);
          if (got.length) { set(VOICE_LIST, JSON.stringify({ ts: Date.now(), list: got })); return (list = got); }
        } catch (e) { /* use the prebuilt voices */ }
        return (list = PREBUILT.map((id) => ({ id, accent: '', gender: '' })));
      })();
      return voices;
    }

    // who reads what: a different accent from one recording to the next, and a different person per speaker
    function cast(input) {
      if (!list.length) return null;
      const lines = Array.isArray(input) ? input : [{ text: String(input) }];
      const h = hash(lines.map((l) => l.text).join('|')), names = [...new Set(lines.map((l) => l.voice || ''))];
      const groups = [...new Set(list.map((v) => v.accent))].sort(), used = new Set(), out = {};
      names.forEach((n, i) => {
        const g = groups[(h + i * 3) % groups.length];
        let pool = list.filter((v) => v.accent === g && !used.has(v.id));
        if (!pool.length) pool = list.filter((v) => !used.has(v.id));
        if (!pool.length) pool = list;
        const v = pool[(Math.floor(h / 7) + i) % pool.length];
        used.add(v.id);
        out[n] = v;
      });
      return out;
    }

    // one piece of speech, made by Gemini or taken from the browser's store of earlier recordings
    async function make(text, voice, style) {
      const id = hash(voice.id + '|' + style + '|' + text).toString(36);
      if (made.has(id)) return made.get(id);
      const p = (async () => {
        const url = 'https://pte-quest.local/tts/' + id;
        let store = null;
        try { store = await caches.open(CACHE); const hit = await store.match(url); if (hit) return decode(await hit.arrayBuffer(), hit.headers.get('content-type') || ''); } catch (e) { /* no cache */ }
        const { bytes, mime } = await synth(text, voice, style);
        if (store) store.put(url, new Response(bytes.slice(0), { headers: { 'content-type': mime } })).catch(() => {});
        return decode(bytes, mime);
      })();
      made.set(id, p);
      p.catch(() => made.delete(id));
      while (made.size > 24) made.delete(made.keys().next().value);
      return p;
    }
    // the request shapes, newest first; the first one Gemini accepts is remembered
    const SHAPES = [
      (t, v, s) => ({ contents: [{ role: 'user', parts: [{ text: t, speechMetadata: { style: s } }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice: v } } } }),
      (t, v) => ({ contents: [{ role: 'user', parts: [{ text: t }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice: v } } } }),
      (t, v, s) => ({ contents: [{ role: 'user', parts: [{ text: s + ' Read this aloud: ' + t }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: v } } } } })
    ];
    async function synth(text, voice, style) {
      if (Date.now() < blockedUntil) throw { code: 'rate_limited' };
      let last = null;
      for (const model of MODELS) {
        const first = +get(SHAPE) || 0;
        for (let k = first; k < SHAPES.length; k++) {
          try {
            const j = await call('speak', { model, body: SHAPES[k](text, voice.id, style) });
            const part = (((j.candidates || [])[0] || {}).content || {}).parts || [];
            const inl = part.map((p) => p.inlineData || p.inline_data).find(Boolean);
            if (!inl || !inl.data) throw { code: 'unavailable', message: 'Gemini sent no audio.' };
            if (k !== first) set(SHAPE, String(k));
            const bin = atob(inl.data), bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            return { bytes: bytes.buffer, mime: inl.mimeType || inl.mime_type || '' };
          } catch (e) {
            last = e;
            if (e.code === 'bad_request') continue; // try the next request shape
            break; // limit reached or no such model: try the next model
          }
        }
        if (last && last.code === 'rate_limited' && model === MODELS[MODELS.length - 1]) blockedUntil = Date.now() + (last.daily ? 6 * 3600e3 : 60e3);
      }
      throw last || { code: 'unavailable' };
    }
    // WAV (the default), or plain 16-bit samples ("audio/L16;rate=24000")
    async function decode(buf, mime) {
      const head = new Uint8Array(buf, 0, 4);
      if (String.fromCharCode(...head) === 'RIFF') return audio().decodeAudioData(buf.slice(0));
      const rate = +((/rate=(\d+)/.exec(mime) || [])[1] || 24000), pcm = new Int16Array(buf.slice(0, buf.byteLength - (buf.byteLength % 2)));
      const b = audio().createBuffer(1, pcm.length, rate), ch = b.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
      return b;
    }
    const styleOf = (input) => (Array.isArray(input) ? STYLE.group : String(input).split(/\s+/).length <= 20 ? STYLE.short : STYLE.talk);
    async function buffersFor(input) {
      await loadVoices();
      const c = cast(input), lines = Array.isArray(input) ? input : [{ text: String(input) }], style = styleOf(input);
      const one = (l) => make(String(l.text || ''), c[l.voice || ''] || Object.values(c)[0], style);
      // the first line on its own: if Gemini says no, the other lines aren't asked for
      const first = await one(lines[0]);
      return [first, ...(await Promise.all(lines.slice(1).map(one)))];
    }

    function stop() { if (playing) playing.stop(); }
    async function speak(input, o) {
      o = o || {};
      await refresh();
      if (!enabled()) throw { code: 'no_key' };
      stop();
      const me = { stopped: false, nodes: [] };
      me.stop = () => { me.stopped = true; me.nodes.forEach((n) => { try { n.stop(); } catch (e) { /* not started */ } }); if (me.reject) me.reject({ code: 'viewer_stopped' }); };
      playing = me;
      const bufs = await buffersFor(input);
      if (me.stopped) throw { code: 'viewer_stopped' };
      const c = audio();
      if (c.state === 'suspended') await c.resume().catch(() => {});
      const gap = 0.5, total = bufs.reduce((n, b) => n + b.duration, 0) + gap * (bufs.length - 1);
      let at = c.currentTime + 0.08;
      const t0 = at;
      bufs.forEach((b) => { const n = c.createBufferSource(); n.buffer = b; n.connect(c.destination); n.start(at); at += b.duration + gap; me.nodes.push(n); });
      if (o.onStart) o.onStart('gemini');
      await new Promise((resolve, reject) => {
        me.reject = reject;
        const tick = () => {
          if (me.stopped) return;
          const f = Math.min(1, Math.max(0, (c.currentTime - t0) / total));
          try { window.dispatchEvent(new CustomEvent('pq-speech', { detail: { f, dur: total } })); } catch (e) { /* old browser */ }
          if (c.currentTime >= at - gap) { resolve(); return; }
          setTimeout(tick, 100);
        };
        tick();
      });
      if (playing === me) playing = null;
    }
    // make the next recordings while the user answers earlier questions (only two ahead, to save the allowance)
    function prepare(items) {
      if (!enabled() || Date.now() < blockedUntil) return;
      items.slice(0, 2).forEach((input) => buffersFor(input).catch(() => {}));
    }
    function speakerFor(input) {
      if (!enabled() || Date.now() < blockedUntil || !list.length) { if (enabled()) loadVoices(); return null; }
      const v = Object.values(cast(input) || {})[0];
      return v ? { name: v.id, accent: v.accent, gender: v.gender } : null;
    }
    return { enabled, speak, stop, prepare, speakerFor, refresh, loadVoices };
  }

  window.PQGeminiVoice = { create };
})();
