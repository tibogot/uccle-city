// A SUN SHADOW FITTED TO A BOUNDED PLACE (claude/bikelight, rule docs/rules/shadow-fit-bounded.md). Pure maths (no
// three.js): viewer/lighting.js uses it when a page sets `lighting.shadowFit` (the bike lab), tools/bike/lightTest.mjs
// checks it in node.
//
// The city's sun shadow is ONE square box that follows the camera (lighting.js update: 60-400 m half sizes, 4096 px):
// right for streets that never end, wrong for a small place. In the bike lab (2026-12-03, owner: "the shadows look
// bad", a tree's shadow on the funbox a blurry blotch) the box was 90 m half (4.39 cm texels across the sun) and at
// the low winter sun (7.8 deg) a texel lay 4.39 / sin(7.8 deg) = 32 cm long on the ground along the sun.
//
// A bounded place needs neither the following nor the square: three.js's own advice for small scenes (SunLight.js:
// "not a good fit for small, bounded scenes") is a directional light whose frustum is fitted to the scene. Here the
// orthographic box is fitted to the RECEIVERS' box (the riding area, its houses, a few metres of height) as seen
// from the sun: the 8 corners projected on the light's x / y axes. Across the sun that is the area's width; along it
// (the map's y) the ground is foreshortened by sin(e), so at a low sun the box is SHORT in y and the map's 4096 rows
// are spent where the ground needs them (the texel on the ground along the sun stays a few cm, not 32). Casters
// outside the area (trees, houses) shadow it as long as they lie up-sun inside the depth range (the near plane is
// pulled back to the reach of a CASTER_H tall caster). The box does not move while the sun stands still: nothing
// shimmers or swims, the static cache is never shifted.
export const CASTER_H = 30;                 // m: the tallest caster that may shadow the area from outside it
export const QUANT = 0.5;                   // m: the box's half sizes rounded up (no texel change for a tiny sun step)
export const MARGIN = 0.1;                  // m: kept round the receivers' box

const dot3 = (ax, ay, az, b) => ax * b.x + ay * b.y + az * b.z;

/** The light's axes for a direction TO the sun (as three's shadow camera: lookAt along -dir, up = +y):
 *  z = dir, x = up x z, y = z x x. -> { x, y, z } unit vectors */
export function lightBasis(dir, out = { x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 }, z: { x: 0, y: 0, z: 1 } }) {
  const l = Math.hypot(dir.x, dir.y, dir.z) || 1, z = out.z;
  z.x = dir.x / l; z.y = dir.y / l; z.z = dir.z / l;
  // x = (0, 1, 0) x z = (z.z, 0, -z.x)
  let xx = z.z, xz = -z.x, xl = Math.hypot(xx, xz);
  if (xl < 1e-8) { xx = 1; xz = 0; xl = 1; }
  const x = out.x; x.x = xx / xl; x.y = 0; x.z = xz / xl;
  const y = out.y;                                   // z x x
  y.x = z.y * x.z - z.z * x.y; y.y = z.z * x.x - z.x * x.z; y.z = z.x * x.y - z.y * x.x;
  return out;
}

/**
 * Fit the sun's orthographic shadow box to an area.
 * dir: unit vector TO the sun; area: { x0, x1, z0, z1, y0, y1 } (world metres, the receivers); mapSize: px.
 * -> { hx, hy, near, far, dist, cx, cy, cz (the box centre, world), texelX, texelY (m in the map), alongGround (m:
 *      a texel's length on flat ground along the sun), sinE, basis }
 * The centre is snapped to whole texels on the light's x / y (and 1 m in depth): a refit for the same sun gives the
 * same box to the bit.
 */
export function fitShadowBox(dir, area, mapSize = 4096, out = {}) {
  const B = lightBasis(dir, out.basis);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    const px = i & 1 ? area.x1 : area.x0, py = i & 2 ? area.y1 : area.y0, pz = i & 4 ? area.z1 : area.z0;
    const u = dot3(px, py, pz, B.x), v = dot3(px, py, pz, B.y), w = dot3(px, py, pz, B.z);
    if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; if (w < z0) z0 = w; if (w > z1) z1 = w;
  }
  // (+ MARGIN: the centre's snap to a texel moves it by up to half a texel)
  const hx = Math.ceil(((x1 - x0) / 2 + MARGIN) / QUANT) * QUANT, hy = Math.ceil(((y1 - y0) / 2 + MARGIN) / QUANT) * QUANT;
  const tx = (2 * hx) / mapSize, ty = (2 * hy) / mapSize;
  // the centre: whole texels across, whole metres in depth
  const cu = Math.round((x0 + x1) / 2 / tx) * tx, cv = Math.round((y0 + y1) / 2 / ty) * ty, cw = Math.round((z0 + z1) / 2);
  const sinE = Math.max(0, B.z.y);
  // depth: the receivers lie within (z1 - z0) / 2 of the centre along the light; a caster CASTER_H over them reaches
  // CASTER_H / sin(e) toward the sun (capped: a sun on the horizon)
  const half = (z1 - z0) / 2 + 1, reach = Math.min(600, CASTER_H / Math.max(0.05, sinE));
  const dist = Math.ceil(half + reach + 10);
  Object.assign(out, {
    basis: B, hx, hy, texelX: tx, texelY: ty,
    cx: B.x.x * cu + B.y.x * cv + B.z.x * cw, cy: B.x.y * cu + B.y.y * cv + B.z.y * cw, cz: B.x.z * cu + B.y.z * cv + B.z.z * cw,
    near: 0.5, far: dist + half + 2, dist, sinE,
    alongGround: sinE > 1e-3 ? ty / sinE : Infinity,
  });
  return out;
}

/**
 * The bias for a fitted box, in metres (lighting.js turns it into three's NDC depth bias: metres / (far - near)).
 * The filter (viewer/shadowPCSS.js) tilts each tap along the receiver's own plane (receiver-plane depth bias), so the
 * constant part only covers the map's own quantisation (the stored depth is the texel's centre: half a texel across
 * a receiver tilted up to ~70 deg to the light is ~1.4 texels of depth) and normalBias half a texel along the
 * normal. Both scale with the texel, clamped to [1, 5] cm / [0.5, 3] cm. -> { depth (m), normal (m) }
 */
export function fitBias(fit) {
  const t = Math.max(fit.texelX, fit.texelY);
  return { depth: Math.min(0.05, Math.max(0.01, 1.4 * t)), normal: Math.min(0.03, Math.max(0.005, 0.5 * t)) };
}

/** the light-space (u, v) of a world point for a fit (tests: a point's map texel) */
export function toLight(fit, p) {
  const B = fit.basis;
  return { u: dot3(p.x - fit.cx, p.y - fit.cy, p.z - fit.cz, B.x), v: dot3(p.x - fit.cx, p.y - fit.cy, p.z - fit.cz, B.y), w: dot3(p.x - fit.cx, p.y - fit.cy, p.z - fit.cz, B.z) };
}
