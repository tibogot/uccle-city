// (claude/leafz) the owner's facade flicker spots as debug/zfightCheck.js views: measure + a still, ?leafz=old vs new
//   const V = await import("/debug/leafzViews.js"); await V.run("als1033a")
import * as Z from "./zfightCheck.js";
export const SPOTS = {
  // Ch. d'Alsemberg 1033A (D6): the rear cornice drawn twice (78 m + a 52 m copy), seen from the garden side at its own height (falcon view)
  als1033a: { f: { x: -1221.7, y: 0, z: 509.8, nx: -0.9272, nz: -0.3745 }, u: 0, y: 73.6, hw: 4, hh: 0.7, d: 16, h: 24, at: "-1221.7,509.8" },
  // its street front at the address point (data/streetlife D6), grazing from the sidewalk
  als1033aStreet: { f: { x: -1207.57, y: 0, z: 517.12, nx: 0.9272, nz: 0.3745 }, u: 0, y: 53, hw: 7, hh: 5, d: 10, h: 1.7, at: "-1207.6,517.1" },
  // Rue Gabrielle 48 (H1): the parapet band over the street front (two parapets over one edge)
  gab48: { f: { x: 720.6, y: 0, z: -1659.0, nx: -0.9768, nz: 0.214 }, u: 0, y: 104.75, hw: 3, hh: 0.6, d: 14, h: 1.7, at: "720.6,-1659" },
  // Rue Baron Guillaume Van Hamme 56 (C5): the corner buttress given twice
  vh56: { f: { x: -1884.1, y: 0, z: 85.6, nx: 0.911, nz: 0.412 }, u: 0.5, y: 40.5, hw: 1.5, hh: 3, d: 12, h: 1.7, at: "-1884.1,85.6" },
};
export async function run(name, { snap = true } = {}) {
  Object.assign(Z.VIEWS, { [name]: SPOTS[name] });
  await Z.go(name, 3000);
  const m = [];
  for (let k = 0; k < 3; k++) { const r = await Z.measure({ view: name, speed: 1.5, frames: 48, still: 16 }); m.push(r); }
  const med = (a) => [...a].sort((p, q) => p - q)[1];
  const out = { name, url: location.search.includes("leafz=old") ? "old" : "new", stillShimmer: med(m.map((r) => r.still?.shimmer ?? NaN)), movingShimmer: med(m.map((r) => r.moving?.shimmer ?? NaN)), movingHot: med(m.map((r) => r.moving?.hot ?? NaN)), box: m[0].box, err: m[0].error };
  if (snap) {
    await Z.go(name, 1500);
    window.viewer.renderFrame();
    const c = window.viewer.renderer.domElement, c2 = new OffscreenCanvas(c.width, c.height); c2.getContext("2d").drawImage(c, 0, 0);
    out.saved = (await fetch(`/__tour/save?run=leafzshots&name=${name}-${out.url}.png`, { method: "POST", body: await c2.convertToBlob({ type: "image/png" }) })).status;
  }
  return out;
}
