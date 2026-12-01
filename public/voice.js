/*
 * voice.js
 * Natural speech for the listening and speaking questions. Tries, in order:
 *
 *   1. a recording that comes with the app (audio/index.json), for the ready-made questions
 *   2. the natural voice running on this computer (Kokoro, in voice-worker.js), once it is downloaded
 *
 * and leaves anything else to the browser's own voices (see claude-shim.js).
 * Also loaded by Node to make the recordings, so the text handling must not need a browser.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PQVoice = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------- Text ---------------- */
  // Full stops that don't end a sentence: "Dr. Lee", "e.g. this", "3.5", "U.S. market", "J. Smith".
  const ABBR = /(?:^|[\s("'])(?:Dr|Mr|Mrs|Ms|Prof|St|Sr|Jr|Gen|Sen|Rev|vs|etc|approx|No|Fig|Vol|Inc|Ltd|Co|e\.g|i\.e|a\.m|p\.m|[A-Z](?:\.[A-Z])*)\.$/;
  function sentences(text) {
    const t = String(text).replace(/\s+/g, ' ').trim(), out = [];
    const re = /[.!?]+["')\]’”]*\s+(?=["'(\[‘“]?[A-Z0-9])/g;
    let from = 0, m;
    while ((m = re.exec(t))) {
      const end = m.index + m[0].length, s = t.slice(from, end).trim();
      if (/\.$/.test(s) && ABBR.test(s)) continue;
      out.push(s);
      from = end;
    }
    if (from < t.length) out.push(t.slice(from).trim());
    return out;
  }
  // Pieces to speak in one breath: whole sentences together for natural intonation, but never too long.
  function pieces(text, max) {
    max = max || 240;
    const out = [];
    let cur = '';
    const push = () => { if (cur) out.push(cur); cur = ''; };
    for (let s of sentences(text)) {
      while (s.length > 380) {
        const cut = Math.max(s.lastIndexOf('; ', 340), s.lastIndexOf(', ', 340), s.lastIndexOf(': ', 340));
        const at = cut > 80 ? cut + 1 : s.lastIndexOf(' ', 340) > 0 ? s.lastIndexOf(' ', 340) : 340;
        push();
        out.push(s.slice(0, at).trim());
        s = s.slice(at).trim();
      }
      if (!out.length && !cur) { cur = s; push(); continue; } // the first sentence alone, so speech can start early
      if (cur && cur.length + s.length + 1 > max) push();
      cur = cur ? cur + ' ' + s : s;
    }
    push();
    return out;
  }

  // Same input, same number, on every computer.
  function hash(s) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return 4294967296 * (2097151 & b) + (a >>> 0);
  }

  /* ---------------- Speakers ---------------- */
  // British and American, women and men. The real test also mixes speakers and accents.
  const SOLO = ['bf_emma', 'bm_george', 'af_heart', 'am_michael', 'af_bella', 'bm_fable', 'am_fenrir', 'bf_isabella'];
  const GROUPS = [['bf_emma', 'am_michael', 'af_heart'], ['bm_george', 'af_bella', 'am_fenrir'], ['af_heart', 'bm_fable', 'bf_isabella'], ['am_michael', 'bf_emma', 'bm_george']];
  // How fast each speaker naturally talks (characters a second), in a single sentence and in a talk. Real lecturers speak
  // at about 150 words a minute, so each recording is paced to that: plain words would otherwise sound hurried.
  const CPS = { bf_emma: [17.7, 18.9], bm_george: [15.3, 15.6], af_heart: [18.4, 16.7], am_michael: [16.6, 15.9], af_bella: [17.7, 16.3], bm_fable: [15.5, 17.5], am_fenrir: [19.4, 16.9], bf_isabella: [17.9, 17.6] };
  const GAP = 0.45;
  // the engine's speed that makes this text come out at so many words a minute
  function pace(text, voice, perMinute, short, pauses) {
    const words = (text.match(/[^ ]+/g) || []).length, want = words / perMinute * 60 - pauses, natural = text.length / CPS[voice][short ? 0 : 1];
    return Math.min(1.02, Math.max(0.76, want > 0 ? natural / want : 0.76));
  }
  const VOICES = [...new Set([...SOLO, ...GROUPS.flat()])];
  const asLines = (input) => (Array.isArray(input) ? input : [{ text: input }]).map((l) => ({ text: String(l.text || ''), who: l.voice || '' }));
  const keyOf = (input) => hash(JSON.stringify(asLines(input).map((l) => [l.who, l.text]))).toString(36);
  // Who says what: one person per recording, or one per speaker in a discussion.
  function cast(input) {
    const lines = asLines(input), h = hash(lines.map((l) => l.text).join('|')), names = [...new Set(lines.map((l) => l.who))];
    const group = GROUPS[h % GROUPS.length], solo = SOLO[h % SOLO.length], rate = Math.floor(h / 8) % 5;
    const short = lines.length === 1 && lines[0].text.split(/\s+/).length <= 20, out = [];
    lines.forEach((l, i) => {
      const voice = names.length > 1 ? group[names.indexOf(l.who) % group.length] : solo, ps = pieces(l.text);
      const speed = short ? pace(l.text, voice, 138 + rate * 2, true, 0) : pace(l.text, voice, 146 + rate * 3, false, (ps.length - 1) * GAP);
      ps.forEach((text, k) => out.push({ text, voice, speed: +speed.toFixed(3), gap: k < ps.length - 1 ? GAP : i < lines.length - 1 ? 0.6 : 0 }));
    });
    return out;
  }
  // Cut the engine's uneven silence from both ends, and bring every speaker to the same loudness.
  function tidy(a, rate) {
    let i = 0, j = a.length - 1, sum = 0, n = 0, peak = 0;
    while (i < j && Math.abs(a[i]) < 0.008) i++;
    while (j > i && Math.abs(a[j]) < 0.008) j--;
    i = Math.max(0, i - Math.round(rate * 0.04));
    j = Math.min(a.length, j + Math.round(rate * 0.09));
    const out = a.slice(i, j);
    for (const x of out) { const v = Math.abs(x); if (v > peak) peak = v; if (v > 0.02) { sum += x * x; n++; } }
    const rms = n ? Math.sqrt(sum / n) : 0, g = rms ? Math.min(0.13 / rms, 0.95 / (peak || 1)) : 1;
    for (let k = 0; k < out.length; k++) out[k] *= g;
    return out;
  }

  /* ---------------- Player (browser only) ---------------- */
  const RATE = 24000;
  function create(opts) {
    let ctx = null, playing = null, manifest = null, worker = null, state = 'off', nextId = 1, busy = null, paused = false, speed = 1.1, idle = 0;
    let wanted = []; // keys to get ready, most urgent first
    const jobs = new Map(), bufs = new Map();
    const audio = () => { if (!ctx) ctx = new AudioContext(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; };
    const recordings = () => manifest || (manifest = fetch('audio/index.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
    async function recorded(key) {
      if (!(await recordings())[key]) return null;
      if (!bufs.has(key)) {
        bufs.set(key, fetch('audio/' + key + '.ogg').then((r) => { if (!r.ok) throw new Error('missing'); return r.arrayBuffer(); }).then((b) => audio().decodeAudioData(b)).catch(() => { bufs.delete(key); return null; }));
        while (bufs.size > 16) bufs.delete(bufs.keys().next().value);
      }
      return bufs.get(key);
    }

    /* the natural voice: one piece of speech at a time, in a worker so the page stays smooth */
    function start() {
      if (worker || state === 'failed' || !opts.ready()) return;
      state = 'starting';
      try { worker = new Worker('voice-worker.js', { type: 'module' }); } catch (e) { state = 'failed'; return; }
      worker.onmessage = ({ data: d }) => {
        if (d.type === 'ready') { state = 'on'; pump(); return; }
        if (d.type === 'failed') return fail();
        const b = busy;
        busy = null;
        if (b && b.id === d.id) {
          const ok = d.audio && d.audio.length > RATE * 0.1 && d.audio.every((x) => x === x);
          // one more try at a slightly different pace before giving up on the natural voice for this recording
          if (!ok) { if (b.job.retry.has(b.n)) b.job.error = true; else b.job.retry.add(b.n); } else {
            b.job.out[b.n] = tidy(d.audio, RATE);
            const sec = b.job.out[b.n].length / RATE;
            speed = speed * 0.7 + (sec / Math.max(0.05, (performance.now() - b.t) / 1000)) * 0.3;
          }
          b.job.wake();
        }
        pump();
      };
      worker.onerror = () => fail();
      worker.postMessage({ type: 'start' });
    }
    function fail() {
      state = 'failed';
      if (worker) worker.terminate();
      worker = null; busy = null;
      for (const j of jobs.values()) { j.error = true; j.wake(); }
    }
    function jobFor(input) {
      const key = keyOf(input);
      let j = jobs.get(key);
      if (j) { jobs.delete(key); jobs.set(key, j); return j; }
      const parts = cast(input), listeners = new Set();
      j = { key, parts, out: [], retry: new Set(), error: false, wake: () => listeners.forEach((f) => f()), on: (f) => { listeners.add(f); return () => listeners.delete(f); } };
      j.done = () => j.out.filter(Boolean).length === parts.length;
      jobs.set(key, j);
      while (jobs.size > 14) jobs.delete(jobs.keys().next().value);
      return j;
    }
    function pump() {
      if (!worker || state !== 'on' || busy || paused) return;
      for (const key of wanted) {
        const j = jobs.get(key);
        if (!j || j.error) continue;
        const n = j.parts.findIndex((x, i) => !j.out[i]);
        if (n < 0) continue;
        const id = nextId++, p = j.parts[n];
        busy = { id, job: j, n, t: performance.now() };
        worker.postMessage({ type: 'say', id, text: p.text, voice: p.voice, speed: j.retry.has(n) ? +(p.speed + 0.03).toFixed(3) : p.speed });
        return;
      }
      clearTimeout(idle);
      idle = setTimeout(() => { if (worker && !busy && !playing) { worker.terminate(); worker = null; state = 'off'; } }, 180000); // gives back its memory
    }
    const seconds = (p) => p.text.length / 14.5 / p.speed + p.gap;
    // Enough is ready that speech won't run out before the rest is made.
    function enough(j) {
      let have = 0, all = 0, run = true;
      j.parts.forEach((p, i) => {
        const s = j.out[i] ? j.out[i].length / RATE + p.gap : seconds(p);
        all += s;
        if (!j.out[i]) run = false;
        if (run) have += s;
      });
      return j.done() || (have > 1 && have >= all * (1 - Math.min(1, speed * 0.9)) + 0.5);
    }

    function stop() {
      if (!playing) return;
      wanted = wanted.filter((k) => k !== playing.key); // don't keep making what nobody is listening to
      playing.stop();
    }
    // Plays one after another on the audio clock, so there are no gaps or clicks between pieces.
    function player() {
      const c = audio(), nodes = new Set();
      let at = 0, over = null, stopped = false;
      const ended = new Promise((res, rej) => { over = { res, rej }; });
      ended.catch(() => {});
      const me = {
        add(buffer, gap) {
          if (stopped) return;
          const n = c.createBufferSource();
          n.buffer = buffer;
          n.connect(c.destination);
          const t = Math.max(at, c.currentTime + 0.05);
          n.start(t);
          at = t + buffer.duration + (gap || 0);
          nodes.add(n);
          n.onended = () => nodes.delete(n);
        },
        left: () => Math.max(0, at - c.currentTime),
        async finish() {
          while (!stopped && me.left() > 0) await new Promise((f) => setTimeout(f, Math.min(200, me.left() * 1000 + 20)));
          if (!stopped) { over.res(); if (playing === me) playing = null; }
        },
        stop() { stopped = true; nodes.forEach((n) => { try { n.stop(); } catch (e) { /* not started */ } }); over.rej({ code: 'viewer_stopped' }); if (playing === me) playing = null; },
        stopped: () => stopped,
        ended
      };
      stop();
      playing = me;
      return me;
    }

    /* Speaks and resolves when finished. Throws no_voice when neither kind of voice can say it. */
    async function speak(input, o) {
      o = o || {};
      const me = player(), key = keyOf(input);
      me.key = key;
      const rec = await recorded(key);
      if (me.stopped()) return me.ended;
      if (rec) { if (o.onStart) o.onStart('recording'); me.add(rec); me.finish(); return me.ended; }
      if (!opts.ready() || state === 'failed') { playing = null; throw { code: 'no_voice' }; }
      const j = jobFor(input);
      wanted = [key, ...wanted.filter((k) => k !== key)];
      start();
      pump();
      const c = audio(), t0 = performance.now();
      let n = 0, begun = false;
      for (;;) {
        if (me.stopped()) return me.ended;
        if (j.error) {
          // Say the rest with another voice rather than leave it out, once what is ready has been heard.
          while (begun && !me.stopped() && me.left() > 0.05) await new Promise((f) => setTimeout(f, 100));
          if (me.stopped()) return me.ended;
          playing = null;
          throw { code: 'no_voice', rest: begun ? j.parts.slice(n) : null };
        }
        if (!begun && enough(j)) { begun = true; if (o.onStart) o.onStart('natural'); }
        if (!begun && performance.now() - t0 > 60000) { playing = null; throw { code: 'no_voice' }; }
        while (begun && j.out[n]) {
          const b = c.createBuffer(1, j.out[n].length, RATE);
          b.copyToChannel(j.out[n], 0);
          me.add(b, j.parts[n].gap);
          n++;
        }
        if (n >= j.parts.length) break;
        await new Promise((f) => { let off = null; const t = setTimeout(() => { off(); f(); }, 250); off = j.on(() => { clearTimeout(t); off(); f(); }); });
      }
      me.finish();
      return me.ended;
    }
    /* Gets the next recordings ready while the user is busy with other questions. */
    async function prepare(list) {
      const keys = [];
      for (const input of list) {
        const key = keyOf(input);
        if ((await recordings())[key]) { recorded(key); continue; }
        if (!opts.ready() || state === 'failed') continue;
        jobFor(input);
        keys.push(key);
      }
      wanted = [...(playing && playing.key ? [playing.key] : []), ...keys].filter((k, i, l) => l.indexOf(k) === i);
      if (keys.length) { start(); pump(); }
    }
    return { speak, stop, prepare, warm: start, pause(on) { paused = !!on; if (!on) pump(); }, retry() { if (state === 'failed') state = 'off'; }, state: () => state, isReady: (input) => { const j = jobs.get(keyOf(input)); return !!(j && enough(j)) || bufs.has(keyOf(input)); } };
  }

  return { sentences, pieces, hash, keyOf, cast, tidy, VOICES, RATE, create };
});
