/*
 * voice-worker.js
 * Runs the natural voice (Kokoro, Apache-2.0) on this computer, away from the page so it stays smooth.
 * Every file comes from this app's own server (voice/...), which downloaded and checked it once.
 */
const BASE = new URL('./voice/', self.location.href).href;
const net = self.fetch.bind(self);
// The engine asks for its model on the internet: hand it the copy on this computer, and nothing else.
self.fetch = (input, init) => {
  const url = String((input && input.url) || input);
  const m = url.match(/^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[^/]+\/(.+)$/);
  if (m) return net(BASE + 'hf/' + m[1], init);
  if (new URL(url, self.location.href).origin === self.location.origin || /^(blob|data):/.test(url)) return net(input, init);
  return Promise.reject(new TypeError('Not available offline: ' + url));
};
// The files are already on disk, so don't keep a second copy in the browser: a cache that stores nothing.
try {
  const none = { match: async () => undefined, put: async () => {}, delete: async () => false, keys: async () => [] };
  Object.defineProperty(self, 'caches', { value: { open: async () => none, match: async () => undefined, has: async () => false, keys: async () => [] } });
} catch (e) { /* keep going */ }

let engine = null;
self.onmessage = async ({ data: d }) => {
  if (d.type === 'start') {
    try {
      const { KokoroTTS, env } = await import(BASE + 'kokoro.web.js');
      env.wasmPaths = BASE + 'ort/';
      engine = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'wasm' });
      self.postMessage({ type: 'ready', threads: self.crossOriginIsolated });
    } catch (e) {
      self.postMessage({ type: 'failed', message: String((e && e.message) || e) });
    }
    return;
  }
  if (d.type === 'say') {
    try {
      const a = await engine.generate(d.text, { voice: d.voice, speed: d.speed });
      self.postMessage({ type: 'said', id: d.id, audio: a.audio }, [a.audio.buffer]);
    } catch (e) {
      self.postMessage({ type: 'said', id: d.id, audio: null, message: String((e && e.message) || e) });
    }
  }
};
