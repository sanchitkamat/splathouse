// Runs person detection off the main thread, so the game keeps drawing smoothly.
self.exports = {}; self.module = { exports: self.exports };
importScripts('vendor/vision_bundle.cjs.js', 'vcore.js?v=11');
{ // own scope: the library uses many short global names
const lib = self.module.exports.PoseLandmarker ? self.module.exports : self.exports, cv = new OffscreenCanvas(256, 256), cx = cv.getContext('2d', { willReadFrequently: true }); let F;
onmessage = async e => {
  const m = e.data;
  try {
    if (m.model) { F = await VCore.finder(lib, m.base, new Uint8Array(m.model), m.cpu, () => new OffscreenCanvas(1, 1)); postMessage({ ready: F.mode }); return; }
    const t = performance.now(); if (cv.width !== m.bmp.width || cv.height !== m.bmp.height) { cv.width = m.bmp.width; cv.height = m.bmp.height; } cx.drawImage(m.bmp, 0, 0); m.bmp.close();
    const people = await F.find(cv, m.colours ? cx : null); postMessage({ n: m.n, people, ms: performance.now() - t, mode: F.mode });
  } catch (x) { postMessage(m.model ? { bad: String(x) } : { n: m.n, people: [], ms: 50, err: String(x) }); }
};
}
