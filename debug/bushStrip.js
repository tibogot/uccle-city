// BUSH FRAME STRIPS (claude/bushblob): the owner's green "psychedelic" blob (2026-11-29/30, police + falcon games) on
// the pool's bushes. A camera pose-locked on a bush (or sliding past it), the world stepped at a fixed 1/60 s
// (viewer.step, wind on; track: the camera turns to keep `look` in view, a drive-by); every `every` frames a crop is kept, the sheet = frames row + |frame - previous| x4 row, saved
// to .tour/bushblob/<name>.png through tools/tour/serve.mjs. A/B = page loads (?bushes=old, ?bushtop=old, ?day=).
//   const S = await import("/debug/bushStrip.js");
//   await S.strip({ name: "laurel-still", at: [-520, 55, -154], look: [-522, 51, -166], frames: 60, every: 6 })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const V = () => window.viewer;

export async function strip({ name = "strip", at, look, move = [0, 0, 0], frames = 60, every = 6, crop = [0.3, 0.25, 0.4, 0.5], scale = 1, save = true, run = "bushblob", warm = 40, track = false } = {}) {
  const v = V(), c = v.camera, cv = v.renderer.domElement, W = cv.width, H = cv.height;
  for (const el of document.querySelectorAll("#hud, #umap-mini, #umap-toggle, #sound-toggle, #gplay, .play-btn")) el.style.display = "none";
  const box = [Math.round(crop[0] * W), Math.round(crop[1] * H), Math.round(crop[2] * W), Math.round(crop[3] * H)];
  const g = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
  const put = (f) => {
    const k = f / 60;
    c.position.set(at[0] + move[0] * k, at[1] + move[1] * k, at[2] + move[2] * k);
    if (track) v.controls.target.set(...look); else v.controls.target.set(look[0] + move[0] * k, look[1] + move[1] * k, look[2] + move[2] * k);
    c.lookAt(v.controls.target); v.controls.update?.();
  };
  for (let t = 0; t < warm; t++) { put(0); await sleep(50); }
  const kept = [], diffs = [], flips = [];
  v.pause(true);
  try {
    for (let f = 0; f < 30; f++) { put(0); v.step(1 / 60); }
    let prev = null;
    for (let f = 0; f <= frames; f++) {
      put(f); v.step(1 / 60);
      g.drawImage(cv, 0, 0);
      const img = g.getImageData(...box);
      if (prev) {
        let s = 0, n = 0;
        for (let i = 0; i < img.data.length; i += 4) { const d = Math.abs(img.data[i] - prev.data[i]) + Math.abs(img.data[i + 1] - prev.data[i + 1]); s += d; if (d > 48) n++; }
        diffs.push(+(s / (img.data.length / 2)).toFixed(2)); flips.push(+((100 * n) / (img.data.length / 4)).toFixed(2));
      }
      prev = img;
      if (f % every === 0) { const cc = new OffscreenCanvas(box[2], box[3]); cc.getContext("2d").putImageData(img, 0, 0); kept.push({ cc, img }); }
      await sleep(0);
    }
  } finally { v.pause(false); }
  if (save) await sheet(run, name, kept, box, scale, `every ${every} frames`);
  const mean = (a) => +(a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(2);
  return { name, box, meanDiff: mean(diffs), meanFlips: mean(flips), maxFlips: Math.max(...flips), diffs };
}

/** one still crop (the world stepped `frames` x 1/60 at the pose: the TAA settled), saved as <name>.png */
export async function shot({ name, at, look, crop = [0.3, 0.25, 0.4, 0.5], frames = 40, run = "bushblob" }) {
  const v = V(), c = v.camera, cv = v.renderer.domElement, W = cv.width, H = cv.height;
  for (const el of document.querySelectorAll("#hud, #umap-mini, #umap-toggle, #sound-toggle, #gplay, .play-btn")) el.style.display = "none";
  const box = [Math.round(crop[0] * W), Math.round(crop[1] * H), Math.round(crop[2] * W), Math.round(crop[3] * H)];
  c.position.set(...at); v.controls.target.set(...look); c.lookAt(v.controls.target); v.controls.update?.();
  for (let t = 0; t < 20; t++) await sleep(50);
  v.pause(true);
  try { for (let f = 0; f < frames; f++) { c.position.set(...at); c.lookAt(v.controls.target); v.step(1 / 60); } } finally { v.pause(false); }
  const g = new OffscreenCanvas(box[2], box[3]); g.getContext("2d").drawImage(cv, box[0], box[1], box[2], box[3], 0, 0, box[2], box[3]);
  const blob = await g.convertToBlob({ type: "image/png" });
  await fetch(`/__tour/save?run=${run}&name=${name}.png`, { method: "POST", body: blob });
  return { name, box };
}

async function sheet(run, name, kept, box, scale, what) {
  const n = kept.length, cw = Math.round(box[2] * scale), ch = Math.round(box[3] * scale);
  const S = new OffscreenCanvas(n * (cw + 4), 2 * ch + 26), x = S.getContext("2d");
  x.fillStyle = "#16181c"; x.fillRect(0, 0, S.width, S.height); x.font = "13px monospace"; x.fillStyle = "#ddd";
  x.fillText(`${name} ${what} ${location.search.slice(0, 150)}  (bottom: |diff| x4)`, 4, 16);
  kept.forEach((k, i) => {
    x.drawImage(k.cc, 0, 0, box[2], box[3], i * (cw + 4), 22, cw, ch);
    if (!i) return;
    const a = k.img, b = kept[i - 1].img, d = new ImageData(box[2], box[3]);
    for (let q = 0; q < a.data.length; q += 4) { for (let j = 0; j < 3; j++) d.data[q + j] = Math.min(255, 4 * Math.abs(a.data[q + j] - b.data[q + j])); d.data[q + 3] = 255; }
    const t = new OffscreenCanvas(box[2], box[3]); t.getContext("2d").putImageData(d, 0, 0);
    x.drawImage(t, 0, 0, box[2], box[3], i * (cw + 4), 24 + ch, cw, ch);
  });
  const blob = await S.convertToBlob({ type: "image/png" });
  await fetch(`/__tour/save?run=${run}&name=${name}.png`, { method: "POST", body: blob });
}
