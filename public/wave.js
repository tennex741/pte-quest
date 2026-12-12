/*
 * wave.js
 * A live voice wave under the recorder, like a phone's voice recorder: bars that move with your voice while the
 * microphone is recording, so you can see it is hearing you. It only measures loudness on this computer; nothing
 * is saved or sent anywhere. If the browser won't share the microphone a second time, a gentle pulse shows instead.
 */
(function () {
  'use strict';
  let cur = null;

  async function start(canvas) {
    stop();
    if (!canvas) return;
    const me = { canvas, levels: [], stream: null, ctx: null, raf: 0, live: false, t0: performance.now() };
    cur = me;
    canvas.hidden = false;
    draw(me);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (cur !== me) { stream.getTracks().forEach((t) => t.stop()); return; }
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(an);
      Object.assign(me, { stream, ctx, an, buf: new Float32Array(an.fftSize), live: true });
    } catch (e) { /* no second use of the microphone: keep the idle pulse */ }
  }

  function draw(me) {
    if (cur !== me || !me.canvas.isConnected) { if (cur === me) stop(); return; }
    const c = me.canvas, dpr = window.devicePixelRatio || 1, w = c.clientWidth || 400, h = c.clientHeight || 56;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    let level;
    if (me.live) {
      me.an.getFloatTimeDomainData(me.buf);
      let sum = 0;
      for (let i = 0; i < me.buf.length; i++) sum += me.buf[i] * me.buf[i];
      level = Math.min(1, Math.sqrt(sum / me.buf.length) * 6);
    } else {
      level = 0.06 + 0.04 * Math.sin((performance.now() - me.t0) / 300);
    }
    const now = performance.now();
    if (!me.last || now - me.last > 45) { me.last = now; me.levels.push(level); }
    const g = c.getContext('2d'), bw = 4 * dpr, gap = 3 * dpr, n = Math.floor(c.width / (bw + gap));
    if (me.levels.length > n) me.levels.splice(0, me.levels.length - n);
    g.clearRect(0, 0, c.width, c.height);
    const mid = c.height / 2;
    g.fillStyle = 'rgba(0,0,0,.12)';
    g.fillRect(0, mid - 0.5 * dpr, c.width, dpr);
    g.fillStyle = getComputedStyle(c).color || '#c62828';
    // newest bar on the right, older ones move left
    me.levels.forEach((v, i) => {
      const x = c.width - (me.levels.length - i) * (bw + gap), bh = Math.max(2 * dpr, v * (c.height - 4 * dpr));
      g.fillRect(x, mid - bh / 2, bw, bh);
    });
    me.raf = requestAnimationFrame(() => draw(me));
  }

  function stop() {
    const me = cur;
    cur = null;
    if (!me) return;
    cancelAnimationFrame(me.raf);
    if (me.stream) me.stream.getTracks().forEach((t) => t.stop());
    if (me.ctx) me.ctx.close().catch(() => {});
    me.canvas.hidden = true;
  }

  window.PQWave = { start, stop };
})();
