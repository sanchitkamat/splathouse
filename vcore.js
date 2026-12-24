// Person detection shared by the worker and the main thread. Coordinates in and out are 0..1 of the crop.
self.VCore = {
  async make(lib, base, model, delegate, canvas) {
    const files = await lib.FilesetResolver.forVisionTasks(base);
    return lib.PoseLandmarker.createFromOptions(files, { canvas, baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: 'IMAGE', numPoses: 2, minPoseDetectionConfidence: .4, minPosePresenceConfidence: .4 });
  },
  // Finds people, and never trusts the graphics chip blindly: on some phones it runs without an error but sees nobody.
  // Until it has seen someone, the plain version gets a second look at the same picture and takes over if it does better.
  async finder(lib, base, model, cpu, canvas) {
    const f = { mode: cpu ? 'CPU' : 'GPU' }; let lm, spare, saw = false, blank = 0;
    const warm = async d => { const l = await this.make(lib, base, model, d, canvas()), c = canvas(); c.width = c.height = 256; const x = c.getContext('2d', { willReadFrequently: true }); x.fillRect(0, 0, 256, 256); this.run(l, c, x); return l; };
    try { lm = await warm(f.mode); } catch (e) { if (cpu) throw e; f.mode = 'CPU'; lm = await warm('CPU'); }
    f.find = async (cv, cx) => {
      let out, bad = false; try { out = this.run(lm, cv, cx); } catch (e) { if (f.mode === 'CPU') throw e; bad = true; out = []; }
      if (out.length) saw = true;
      else if (f.mode === 'GPU' && (bad || !saw && ++blank >= 5 && (blank - 5) % 4 === 0)) {
        spare ||= await warm('CPU'); out = this.run(spare, cv, cx); if (out.length || bad) { try { lm.close(); } catch { } lm = spare; spare = null; f.mode = 'CPU'; saw = true; }
      }
      return out;
    };
    return f;
  },
  run(lm, cv, cx) {
    const L = lm.detect(cv).landmarks; if (!L.length) return []; const px = cx && cx.getImageData(0, 0, cv.width, cv.height).data; // reading pixels back is slow, so only when shirts matter
    return L.map(l => ({ l: l.map(q => [q.x, q.y, q.visibility ?? 1]), sig: px ? this.shirt(l, px, cv.width, cv.height) : null }));
  },
  // Colour signature of the shirt: 24 hue bins + 4 neutral bins.
  shirt(L, d, W, H) {
    const b = new Float32Array(28), A = L[11], B = L[12], C = L[23], D = L[24]; let n = 0;
    for (let i = 1; i < 12; i++) for (let j = 1; j < 10; j++) {
      const u = .1 + .8 * j / 10, v = .08 + .8 * i / 12, x = (A.x + (B.x - A.x) * u) * (1 - v) + (C.x + (D.x - C.x) * u) * v, y = (A.y + (B.y - A.y) * u) * (1 - v) + (C.y + (D.y - C.y) * u) * v;
      const X = x * W | 0, Y = y * H | 0; if (x < 0 || y < 0 || X >= W || Y >= H) continue;
      const o = (Y * W + X) * 4, r = d[o] / 255, g = d[o + 1] / 255, l = d[o + 2] / 255, M = Math.max(r, g, l), c = M - Math.min(r, g, l); n++;
      if (M < .17) b[24]++; else if (c / M < .2) b[M < .42 ? 25 : M < .72 ? 26 : 27]++;
      else { let h = M === r ? ((g - l) / c + 6) % 6 : M === g ? (l - r) / c + 2 : (r - g) / c + 4; h *= 2; const q = Math.floor(h), f = h - q, z = M > .5 ? 12 : 0; b[z + q % 12] += 1 - f; b[z + (q + 1) % 12] += f; }
    }
    return n < 12 ? null : Array.from(b, v => +(v / n).toFixed(3));
  },
};
