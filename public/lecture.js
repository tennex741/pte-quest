/*
 * lecture.js
 * The lecture video for the listening questions that play a lecture (and Retell Lecture), as in the real
 * test: a lecturer in a teaching room who talks while the recording plays, filmed like a class recording
 * (wide shot, close-up, cut back). Nothing is written in the video, so it gives no help with the answer.
 * Everything is drawn here; no video files.
 */
(function () {
  'use strict';
  const TYPES = ['rl', 'sst', 'lmcm', 'hcs', 'lmcs', 'smw'];
  const SKIN = ['#f1c7a5', '#e0ac85', '#c68a5f', '#8d5a3b', '#f5d3b8', '#a8714b', '#6e4630'];
  const HAIR = ['#2b1d14', '#4a3020', '#1b1b1b', '#7a5532', '#b08a5a', '#5b5b5b', '#3a2a1e'];
  const COAT = ['#2f4a6d', '#3b3b45', '#5a3d5c', '#24544a', '#6b4a2f', '#3e5a80', '#7a3e3e', '#4b5d3a'];
  const SHIRT = ['#f4f4f4', '#dfe9f5', '#f3e6d8', '#e6efe3'];

  const V = () => window.PQVoice || null;
  const hashOf = (s) => (V() ? V().hash(String(s)) : [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7));
  const fmt = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const key = (it) => { try { return V().keyOf(it.audio); } catch (e) { return String(hashOf(it.audio)); } };

  let manifest = null;
  const recordings = () => manifest || (manifest = fetch('audio/index.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));

  // a woman or a man, to match the voice that will read the talk
  function gender(it) {
    try { const a = window.PQAccent && window.PQAccent.speakerFor(it.audio); if (a && a.gender) return a.gender; } catch (e) { /* use the app voice */ }
    try { const v = V().cast(it.audio)[0].voice; if (/^[ab][fm]_/.test(v)) return v[1]; } catch (e) { /* any */ }
    return hashOf(it.audio) % 2 ? 'f' : 'm';
  }
  // how long the talk lasts: exact for the app's recordings, else about 150 words a minute
  function estimate(text) {
    const words = (String(text).match(/\S+/g) || []).length;
    return words / 150 * 60 + 0.5;
  }

  function figure(it) {
    const h = hashOf(it.audio), f = gender(it) === 'f', pick = (a, d) => a[Math.floor(h / d) % a.length];
    const skin = pick(SKIN, 3), hair = pick(HAIR, 11), coat = pick(COAT, 5), shirt = pick(SHIRT, 13), glasses = Math.floor(h / 17) % 3 === 0;
    const hairBack = f ? `<path d="M67 86c-6 28-4 52 6 70h54c10-18 12-42 6-70-8-40-58-40-66 0z" fill="${hair}"/>` : '';
    const hairTop = f
      ? `<path d="M67 96c-2-32 14-48 33-48s35 16 33 48c-6-16-18-26-33-26s-27 10-33 26z" fill="${hair}"/>`
      : `<path d="M69 90c-2-28 12-40 31-40s33 12 31 40c-3-10-8-15-12-17-6 2-13 3-19 3s-14-1-21-4c-4 3-8 9-10 18z" fill="${hair}"/>`;
    const specs = glasses ? '<g stroke="#222" stroke-width="2" fill="none"><circle cx="89" cy="98" r="7"/><circle cx="111" cy="98" r="7"/><path d="M96 98h8"/></g>' : '';
    return `<svg class="lv-fig" viewBox="0 0 200 260" aria-hidden="true">
      <g class="lv-body">
        ${hairBack}
        <path d="M46 260c0-56 22-88 54-88s54 32 54 88z" fill="${coat}"/>
        <path d="M86 172l14 30 14-30z" fill="${shirt}"/>
        <rect x="92" y="138" width="16" height="22" rx="6" fill="${skin}"/>
        <g class="lv-head">
          <ellipse cx="100" cy="98" rx="30" ry="36" fill="${skin}"/>
          <ellipse cx="70" cy="100" rx="4" ry="7" fill="${skin}"/><ellipse cx="130" cy="100" rx="4" ry="7" fill="${skin}"/>
          ${hairTop}
          <g class="lv-eyes"><ellipse cx="89" cy="98" rx="3.2" ry="3.6" fill="#2a2a2a"/><ellipse cx="111" cy="98" rx="3.2" ry="3.6" fill="#2a2a2a"/></g>
          ${specs}
          <path class="lv-brows" d="M83 88q6-3 12 0M105 88q6-3 12 0" stroke="${hair}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
          <path d="M100 102q-3 7 0 9" stroke="rgba(0,0,0,.25)" stroke-width="2" fill="none" stroke-linecap="round"/>
          <ellipse class="lv-mouth" cx="100" cy="120" rx="7" ry="3.2" fill="#7a3b33"/>
        </g>
        <g class="lv-armL"><path d="M58 196c-14 8-20 20-18 36" stroke="${coat}" stroke-width="16" fill="none" stroke-linecap="round"/><circle cx="40" cy="234" r="8" fill="${skin}"/></g>
        <g class="lv-arm"><path d="M142 196c14 6 22 18 20 34" stroke="${coat}" stroke-width="16" fill="none" stroke-linecap="round"/><circle cx="162" cy="232" r="8" fill="${skin}"/></g>
      </g>
      <path d="M36 214h128l-10 46H46z" fill="#6d4c33"/><path d="M36 214h128v7H36z" fill="#8a6446"/>
      <path d="M100 214l-12-24" stroke="#333" stroke-width="3"/><rect x="80" y="180" width="10" height="12" rx="4" fill="#222" transform="rotate(-30 85 186)"/>
    </svg>`;
  }

  function html(it) {
    if (!TYPES.includes(it.type) || !it.audio || Array.isArray(it.audio)) return '';
    const k = key(it), est = estimate(it.audio), h = hashOf(it.audio);
    recordings().then((r) => { const el = document.getElementById('lv'); if (!el || el.dataset.key !== k || el.dataset.real) return; const s = r[k]; if (s) { el.dataset.dur = s; el.querySelector('.lv-time').textContent = '0:00 / ' + fmt(s); } });
    const wall = ['#3a4656', '#41484f', '#3b4a45', '#4a4350'][h % 4];
    return `<div class="lv" id="lv" data-key="${k}" data-dur="${est.toFixed(2)}" role="img" aria-label="Lecture video">
      <div class="lv-cam" style="--wall:${wall}">
        <div class="lv-board"><i></i></div>
        <div class="lv-clock"><i></i></div>
        <div class="lv-plant"></div>
        <div class="lv-person">${figure(it)}</div>
        <div class="lv-desk"></div>
      </div>
      <div class="lv-ctrl"><span class="lv-icon">&#9654;</span><div class="lv-track"><i></i></div><span class="lv-time">0:00 / ${fmt(est)}</span></div>
      <div class="lv-over"><span class="lv-big">&#9654;</span></div>
    </div>`;
  }

  // How far the voice has got, when the browser's voice reports it (see claude-shim.js).
  let spoken = null;
  window.addEventListener('pq-speech', (e) => { spoken = e.detail; });

  let run = null;
  function start() {
    const el = document.getElementById('lv');
    if (!el || (run && run.el === el)) return;
    const t0 = performance.now();
    run = { el };
    spoken = null;
    el.classList.add('talk', 'playing');
    el.querySelector('.lv-icon').innerHTML = '&#10074;&#10074;';
    const tick = () => {
      if (!run || run.el !== el || !el.isConnected) { if (run && run.el === el) run = null; return; }
      const s = (performance.now() - t0) / 1000;
      let dur = +el.dataset.dur || 60;
      // a browser voice's own pace: once a fair part is spoken, the total follows from it
      if (spoken && spoken.f > 0.15 && spoken.f < 1) { dur = Math.max(s + 0.5, s / spoken.f); el.dataset.dur = dur; el.dataset.real = 1; }
      const f = Math.min(1, s / dur);
      el.querySelector('.lv-track i').style.width = f * 100 + '%';
      el.querySelector('.lv-time').textContent = fmt(Math.min(s, dur)) + ' / ' + fmt(dur);
      const pb = document.getElementById('pb'); if (pb) pb.style.width = f * 100 + '%';
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  function end() {
    const el = document.getElementById('lv');
    if (run && run.el === el) run = null;
    if (!el) return;
    el.classList.remove('talk', 'playing');
    el.classList.add('done');
    el.querySelector('.lv-track i').style.width = '100%';
    el.querySelector('.lv-icon').innerHTML = '&#9654;';
  }

  const css = `
.lv{position:relative;aspect-ratio:16/9;max-width:720px;margin:6px auto 12px;background:#10161f;overflow:hidden;color:#fff;font:12px/1.4 Arial,Helvetica,sans-serif;border:1px solid #444;user-select:none}
.lv-cam{position:absolute;inset:0 0 34px;overflow:hidden;background:linear-gradient(var(--wall),color-mix(in srgb,var(--wall) 70%,#000) 75%)}
.lv-cam>*{position:absolute}
.lv-board{left:42%;right:6%;top:9%;height:52%;background:linear-gradient(135deg,#f6f7f4,#e6e9e5);border:6px solid #9aa1a8;border-bottom-width:10px;box-shadow:0 6px 18px rgba(0,0,0,.35)}
.lv-board i{position:absolute;left:12%;top:24%;width:46%;height:30%;border-radius:50%;background:radial-gradient(rgba(120,130,150,.10),transparent 70%)}
.lv-clock{left:8%;top:8%;width:7%;aspect-ratio:1;border-radius:50%;background:#f3f1ea;border:3px solid #2d2d2d}
.lv-clock i{position:absolute;left:50%;top:50%;width:2px;height:38%;background:#222;transform-origin:50% 0;transform:rotate(200deg)}
.lv-clock::after{content:"";position:absolute;left:50%;top:50%;width:2px;height:28%;background:#222;transform-origin:50% 0;transform:rotate(110deg)}
.lv-plant{right:2%;bottom:14%;width:7%;height:30%;background:radial-gradient(ellipse at 50% 30%,#3f7a4a 40%,transparent 41%) 0 0/100% 60% no-repeat,linear-gradient(#7a5a3c,#5d4430) 50% 100%/60% 30% no-repeat}
.lv-person{left:8%;bottom:0;height:90%;z-index:1}
.lv-fig{height:100%;width:auto;display:block}
.lv-desk{left:0;right:0;bottom:0;height:13%;background:linear-gradient(#3a2c22,#2a2019)}
.lv-ctrl{position:absolute;left:0;right:0;bottom:0;height:34px;background:#0b0f15;display:flex;align-items:center;gap:10px;padding:0 12px}
.lv-icon{width:16px;text-align:center;color:#ddd;font-size:11px}
.lv-track{flex:1;height:4px;background:#3a4350}.lv-track i{display:block;height:100%;width:0;background:#e53935}
.lv-time{font-variant-numeric:tabular-nums;color:#ddd;min-width:76px;text-align:right}
.lv-over{position:absolute;inset:0 0 34px;display:grid;place-items:center;background:rgba(8,12,18,.55);transition:opacity .4s;z-index:3}
.lv-big{display:inline-grid;place-items:center;width:64px;height:64px;border-radius:50%;background:rgba(255,255,255,.15);border:2px solid rgba(255,255,255,.7);font-size:24px;padding-left:4px}
.lv.playing .lv-over,.lv.done .lv-over{opacity:0;pointer-events:none}
.lv-head,.lv-arm,.lv-armL,.lv-mouth,.lv-eyes,.lv-body,.lv-brows{transform-box:fill-box}
.lv-mouth,.lv-eyes{transform-origin:center}.lv-head{transform-origin:50% 100%}.lv-arm{transform-origin:0 0}.lv-armL{transform-origin:100% 0}.lv-body{transform-origin:50% 100%}.lv-brows{transform-origin:center}
@media (prefers-reduced-motion:no-preference){
.lv-eyes{animation:lvblink 4.6s infinite}
.lv.talk .lv-cam{animation:lvcut 34s infinite}
.lv.talk .lv-mouth{animation:lvtalk 1.3s infinite}
.lv.talk .lv-head{animation:lvnod 4.1s ease-in-out infinite}
.lv.talk .lv-body{animation:lvsway 7s ease-in-out infinite}
.lv.talk .lv-arm{animation:lvarm 6.2s ease-in-out infinite}
.lv.talk .lv-armL{animation:lvarmL 9.4s ease-in-out infinite}
.lv.talk .lv-brows{animation:lvbrow 5.3s ease-in-out infinite}
.lv.talk .lv-eyes{animation:lvblink 4.6s infinite,lvlook 11s ease-in-out infinite}
}
@keyframes lvcut{0%,27.9%{transform:none}28%,49.9%{transform:scale(1.75);transform-origin:24% 30%}50%,77.9%{transform:none}78%,100%{transform:scale(1.35);transform-origin:30% 55%}}
@keyframes lvblink{0%,94%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes lvlook{0%,20%,100%{translate:0 0}30%,45%{translate:-3px 0}60%,75%{translate:3px 0}}
@keyframes lvtalk{0%{transform:scaleY(.6)}9%{transform:scaleY(2.4)}18%{transform:scaleY(1)}27%{transform:scaleY(2.8)}36%{transform:scaleY(.7)}45%{transform:scaleY(2)}54%{transform:scaleY(1.2)}63%{transform:scaleY(2.6)}70%,80%{transform:scaleY(.6)}90%{transform:scaleY(1.9)}100%{transform:scaleY(.6)}}
@keyframes lvnod{0%,100%{transform:rotate(0)}20%{transform:rotate(-3deg)}45%{transform:rotate(1deg)}65%{transform:rotate(3deg) translateY(1px)}85%{transform:rotate(-1deg)}}
@keyframes lvsway{0%,100%{transform:none}30%{transform:translateX(-4px) rotate(-.8deg)}70%{transform:translateX(4px) rotate(.8deg)}}
@keyframes lvarm{0%,100%{transform:rotate(0)}15%{transform:rotate(-30deg)}28%{transform:rotate(-12deg)}45%{transform:rotate(-38deg)}60%{transform:rotate(-8deg)}80%{transform:rotate(-22deg)}}
@keyframes lvarmL{0%,40%,100%{transform:rotate(0)}55%{transform:rotate(26deg)}70%{transform:rotate(14deg)}85%{transform:rotate(30deg)}}
@keyframes lvbrow{0%,100%{transform:none}40%{transform:translateY(-2px)}50%{transform:none}}`;
  const st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  window.PQLecture = { TYPES, html, start, end };
})();
