// CROWN FRAME STRIPS (claude/foliageblob): the crowns under a slow camera move, stepped at a fixed 1/60 s (viewer.step),
// for the owner's "moving blobs" in the autumn foliage (2026-12-02). A/B = page loads with ?day= / ?crowns=summer /
// ?crownlod=old.
//   const S = await import("/debug/crownStrip.js");
//   await S.strip({ name: "wolv-d320", at: [-420, 60, -300], look: [-469, 40, -366], move: [0, 0, 3], frames: 120, every: 15 })
//     -> saved to .tour/foliageblob/<name>.png via tools/tour/serve.mjs (frames row, |frame - previous| x4 row) + numbers
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const V = () => window.viewer;

/** the LOD morph alone: the camera still, the wind held, the pool's LOD 1 switch distance swept from `from` to `to` m
 *  (every crown in view goes through its 26-40 m morph band as on a slow approach); a sheet like strip() + numbers:
 *  diffs = mean |delta| (r + g, 0-255) per step, flips = % of crop pixels changing by > 48 / 255 */
export async function morphSweep({ name = "sweep", at, look, from = 18, to = 70, steps = 13, every = 2, crop = [0.15, 0.1, 0.7, 0.7], scale = 0.5, save = true } = {}) {
  const v = V(), c = v.camera, cv = v.renderer.domElement, W = cv.width, H = cv.height, P = window.__stylizedTrees[0].params, keep0 = [P.lodDist, P.farDist];
  for (const el of document.querySelectorAll("#hud, #umap-mini, #umap-toggle, #sound-toggle, #gplay, .play-btn")) el.style.display = "none";
  const box = [Math.round(crop[0] * W), Math.round(crop[1] * H), Math.round(crop[2] * W), Math.round(crop[3] * H)];
  const g = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
  c.position.set(...at); v.controls.target.set(...look); c.lookAt(v.controls.target); v.controls.update?.();
  for (let t = 0; t < 40; t++) await sleep(50);
  const kept = [], diffs = [], flips = [];
  v.pause(true);
  try {
    let prev = null;
    for (let i = 0; i < steps; i++) {
      P.lodDist = from + ((to - from) * i) / (steps - 1);
      for (let f = 0; f < 12; f++) v.step(1e-5);          // (the TAA history settles; the wind does not move)
      g.drawImage(cv, 0, 0);
      const img = g.getImageData(...box);
      if (prev) {
        let s = 0, n = 0;
        for (let q = 0; q < img.data.length; q += 4) { const d = Math.abs(img.data[q] - prev.data[q]) + Math.abs(img.data[q + 1] - prev.data[q + 1]); s += d; if (d > 48) n++; }
        diffs.push(+(s / (img.data.length / 2)).toFixed(2)); flips.push(+((100 * n) / (img.data.length / 4)).toFixed(2));
      }
      if (i % every === 0) { const cc = new OffscreenCanvas(box[2], box[3]); cc.getContext("2d").putImageData(img, 0, 0); kept.push({ cc, img }); }
      prev = img;
      await sleep(0);
    }
  } finally { P.lodDist = keep0[0]; P.farDist = keep0[1]; v.pause(false); }
  if (save) await saveSheet(name, kept, box, scale, `lodDist ${from} -> ${to}`);
  const mean = (a) => +(a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(2);
  return { name, diffs, flips, meanDiff: mean(diffs), meanFlips: mean(flips) };
}
async function saveSheet(name, kept, box, scale, what) {
  const n = kept.length, cw = Math.round(box[2] * scale), ch = Math.round(box[3] * scale);
  const S = new OffscreenCanvas(n * (cw + 4), 2 * ch + 26), x = S.getContext("2d");
  x.fillStyle = "#16181c"; x.fillRect(0, 0, S.width, S.height); x.font = "13px monospace"; x.fillStyle = "#ddd";
  x.fillText(`${name} ${what} ${location.search.slice(0, 140)}  (bottom: |diff| x4)`, 4, 16);
  kept.forEach((k, i) => {
    x.drawImage(k.cc, 0, 0, box[2], box[3], i * (cw + 4), 22, cw, ch);
    if (!i) return;
    const a = k.img, b = kept[i - 1].img, d = new ImageData(box[2], box[3]);
    for (let q = 0; q < a.data.length; q += 4) { for (let j = 0; j < 3; j++) d.data[q + j] = Math.min(255, 4 * Math.abs(a.data[q + j] - b.data[q + j])); d.data[q + 3] = 255; }
    const t = new OffscreenCanvas(box[2], box[3]); t.getContext("2d").putImageData(d, 0, 0);
    x.drawImage(t, 0, 0, box[2], box[3], i * (cw + 4), 24 + ch, cw, ch);
  });
  const blob = await S.convertToBlob({ type: "image/png" });
  await fetch(`/__tour/save?run=foliageblob&name=${name}.png`, { method: "POST", body: blob });
}

export async function strip({ name = "strip", at, look, move = [0, 0, 2], frames = 120, every = 15, crop = [0.3, 0.25, 0.4, 0.5], scale = 1, save = true } = {}) {
  const v = V(), c = v.camera, cv = v.renderer.domElement, W = cv.width, H = cv.height;
  for (const el of document.querySelectorAll("#hud, #umap-mini, #umap-toggle, #sound-toggle, #gplay, .play-btn")) el.style.display = "none";
  const box = [Math.round(crop[0] * W), Math.round(crop[1] * H), Math.round(crop[2] * W), Math.round(crop[3] * H)];
  const g = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
  const put = (f) => {
    const k = f / 60;
    c.position.set(at[0] + move[0] * k, at[1] + move[1] * k, at[2] + move[2] * k);
    v.controls.target.set(look[0] + move[0] * k, look[1] + move[1] * k, look[2] + move[2] * k);
    c.lookAt(v.controls.target); v.controls.update?.();
  };
  for (let t = 0; t < 40; t++) { put(0); await sleep(50); }
  const kept = [], diffs = [];
  v.pause(true);
  try {
    for (let f = 0; f < 30; f++) { put(0); v.step(1 / 60); }
    let prev = null;
    for (let f = 0; f <= frames; f++) {
      put(f); v.step(1 / 60);
      if (f % every) continue;
      g.drawImage(cv, 0, 0);
      const img = g.getImageData(...box);
      if (prev) { let s = 0; for (let i = 0; i < img.data.length; i += 4) s += Math.abs(img.data[i] - prev.data[i]) + Math.abs(img.data[i + 1] - prev.data[i + 1]); diffs.push(+(s / (img.data.length / 2) ).toFixed(2)); }
      const cc = new OffscreenCanvas(box[2], box[3]); cc.getContext("2d").putImageData(img, 0, 0); kept.push({ cc, img });
      prev = img;
      await sleep(0);
    }
  } finally { v.pause(false); }
  const n = kept.length, cw = Math.round(box[2] * scale), ch = Math.round(box[3] * scale);
  const S = new OffscreenCanvas(n * (cw + 4), 2 * ch + 26), x = S.getContext("2d");
  x.fillStyle = "#16181c"; x.fillRect(0, 0, S.width, S.height); x.font = "13px monospace"; x.fillStyle = "#ddd";
  x.fillText(`${name} ${location.search.slice(0, 160)}  (top: every ${every} frames, bottom: |diff| x4)`, 4, 16);
  kept.forEach((k, i) => {
    x.drawImage(k.cc, 0, 0, box[2], box[3], i * (cw + 4), 22, cw, ch);
    if (!i) return;
    const a = k.img, b = kept[i - 1].img, d = new ImageData(box[2], box[3]);
    for (let q = 0; q < a.data.length; q += 4) { for (let j = 0; j < 3; j++) d.data[q + j] = Math.min(255, 4 * Math.abs(a.data[q + j] - b.data[q + j])); d.data[q + 3] = 255; }
    const t = new OffscreenCanvas(box[2], box[3]); t.getContext("2d").putImageData(d, 0, 0);
    x.drawImage(t, 0, 0, box[2], box[3], i * (cw + 4), 24 + ch, cw, ch);
  });
  if (save) {
    const blob = await S.convertToBlob({ type: "image/png" });
    await fetch(`/__tour/save?run=foliageblob&name=${name}.png`, { method: "POST", body: blob });
  }
  return { name, box, diffs, mean: +(diffs.reduce((a, b) => a + b, 0) / Math.max(1, diffs.length)).toFixed(2) };
}
