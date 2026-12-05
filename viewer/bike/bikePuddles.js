// THE BIKE LAB'S PUDDLES (claude/bikepuddles 2026-12-03, rule bike-puddles; owner: "puddles in the bike lab since there
// will be puddles in the city... very optimized"). Pure JS (no three): the ONE description of where the water is, read by
//   - the ground shader (debug/bikeSpotLook.js: puddleField() with TSL ops -> the city's puddle look, surfaceWeather.js
//     puddleLook / PUDDLE_LOOK: the same darkening, rim, roughness drop and metalness the city's SSR / sky reflect by)
//   - the physics (puddleAt(): the grip lost in the water, bikePhysics.js groundQuery's `wet` -> BIKE.wetGrip)
//   - the fx (debug/bikeSpotFx.js: the splash from the wheels in the water, the wet tyre tracks after it)
// so the splash and the grip happen exactly where the water is drawn (gate row `bikepuddles`).
//
// The mask is the city's idea (surfaceWeather / cityWeatherize: a "low spot" field under a water LEVEL, an edge
// anti-aliased by the field's footprint): here the low field is authored - each puddle an ellipse in its own frame (q = 1
// on its rim), broken by a shared wobble (four sines: no straight or round edge, the same in JS and the shader) - placed
// where water really sits: at the foot of the funbox / quarter pipe (against the toe plate), a dip in the plaza, the
// kicker's run-out, the gutter beside the kerb run; in the dirt line's troughs (a pump-track trough between rollers, a
// whoops trough), at the table's landing foot and on the worn path: those are MUD puddles (brown, turbid). The level
// (0 dry .. 1 full) shrinks them toward their centres as they dry (the city's uPuddle), the same number for all readers.
// ?bikepuddles=0: none (no shader node, no grip change, no splash, no wet track).

const off = typeof location !== "undefined" && /[?&]bikepuddles=0(&|$)/.test(location.search);
/** the switch (viewer/features.js row bikepuddles) and the water level the lab's panel moves (0 dry .. 1 full) */
export const PUDDLE_STATE = { on: !off, level: off ? 0 : 1 };

/** [name, x, z, rx, rz, rot (rad: the ellipse's x axis turned from +x toward +z), mud] */
export const PUDDLES = [
  ["funbox foot", -0.5, -9.1, 1.0, 0.55, 0.15, 0],
  ["quarter pipe foot", 2.6, 0.45, 1.2, 0.45, 0.0, 0],
  ["plaza dip", 3.2, -4.0, 1.2, 0.75, 0.5, 0],
  ["kicker run-out", 7.6, 10.0, 1.1, 0.7, 0.0, 0],
  ["kerb run gutter", 17.0, -22.15, 1.5, 0.32, 0.0, 0],
  ["pump track trough", -24.2, 4.0, 0.28, 0.85, 0.0, 1],
  ["whoops trough", -24.0, 13.8, 0.8, 0.3, 0.0, 1],
  ["table landing foot", -15.6, 17.9, 0.8, 0.5, 0.3, 1],
  ["dirt path", -12.0, 10.0, 0.9, 0.45, 2.356, 1],
].map(([name, x, z, rx, rz, rot, mud]) => ({ name, x, z, rx, rz, rot, mud, c: Math.cos(rot), s: Math.sin(rot), R: Math.max(rx, rz) * 2.0 }));

/** the look's numbers in the field's units (q: 1 = an ellipse's rim) */
export const PUDDLE = {
  edge: 0.04,          // the soft edge (half width, q units; the shader adds the pixel footprint: no stair-step)
  rim: 0.3,            // the damp band round each puddle (the city's rim: darker, smoother)
  far: 9,              // q of "no puddle near"
};

/** the shared wobble (q units, |w| <= 0.34): four sines, ~2.3 m / 1.5 m / 0.9 m / 0.5 m - the edges never an ellipse */
export const WOB = [[0.13, 2.3, 1.4, 0.0], [0.10, -1.9, 3.7, 1.3], [0.07, 5.3, -4.1, 0.7], [0.04, -9.7, 7.9, 2.1]];

/**
 * THE FIELD, written once for any arithmetic: K = { add, sub, mul, sin, sqrt, min } over numbers (puddleFieldJS: the
 * test's twin of puddleAt) or TSL nodes (the shader). -> { lowC, lowM }: the low field (q + wobble) of the clear and the
 * mud puddles (PUDDLE.far where none). Every puddle is evaluated (no branch: the shader's cost is fixed, ~9 x a dozen ALU).
 */
export function puddleField(x, z, K) {
  let w = null;
  for (const [a, kx, kz, ph] of WOB) { const t = K.mul(a, K.sin(K.add(K.add(K.mul(x, kx), K.mul(z, kz)), ph))); w = w === null ? t : K.add(w, t); }
  let lowC = null, lowM = null;
  for (const p of PUDDLES) {
    const dx = K.sub(x, p.x), dz = K.sub(z, p.z);
    const u = K.mul(K.add(K.mul(dx, p.c), K.mul(dz, p.s)), 1 / p.rx), v = K.mul(K.sub(K.mul(dz, p.c), K.mul(dx, p.s)), 1 / p.rz);
    const q = K.sqrt(K.add(K.mul(u, u), K.mul(v, v)));
    if (p.mud) lowM = lowM === null ? q : K.min(lowM, q); else lowC = lowC === null ? q : K.min(lowC, q);
  }
  return { lowC: lowC === null ? PUDDLE.far : K.add(lowC, w), lowM: lowM === null ? PUDDLE.far : K.add(lowM, w) };
}
/** the number kit (the test runs puddleField with it against puddleAt) */
export const NUM_KIT = { add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, sin: Math.sin, sqrt: Math.sqrt, min: Math.min };

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/**
 * THE PHYSICS' LOOKUP (and the fx'): the water at (x, z) -> out { water 0..1 (in the puddle), rim 0..1 (the damp band),
 * mud 0..1 (the muddy share) }. The same field as the shader's (puddleField: the test compares them on a grid), written
 * out flat: no allocation, a puddle further than 2 x its radius skipped (its q > 2 > 1 + rim + |wobble|: past the rim band either way).
 */
export function puddleAt(x, z, out) {
  out.water = 0; out.rim = 0; out.mud = 0;
  const L = PUDDLE_STATE.level;
  if (L <= 0.001) return out;
  let lowC = PUDDLE.far, lowM = PUDDLE.far;
  for (let i = 0; i < PUDDLES.length; i++) {
    const p = PUDDLES[i], dx = x - p.x, dz = z - p.z;
    if (dx > p.R || dx < -p.R || dz > p.R || dz < -p.R) continue;
    const u = (dx * p.c + dz * p.s) / p.rx, v = (dz * p.c - dx * p.s) / p.rz, q = Math.sqrt(u * u + v * v);
    if (p.mud) { if (q < lowM) lowM = q; } else if (q < lowC) lowC = q;
  }
  if (lowC >= PUDDLE.far && lowM >= PUDDLE.far) return out;
  let w = 0;
  for (let k = 0; k < WOB.length; k++) { const W = WOB[k]; w += W[0] * Math.sin(x * W[1] + z * W[2] + W[3]); }
  const lo = (lowC < lowM ? lowC : lowM) + w;
  out.water = sstep(L + PUDDLE.edge, L - PUDDLE.edge, lo);
  out.rim = sstep(L + PUDDLE.rim, L, lo) * Math.min(1, L * 4);
  out.mud = sstep(-0.05, 0.05, lowC - lowM);
  return out;
}
/** (claude/bikealloc, rule bike-lookups-no-garbage) puddleAt with the point read from Q[0], Q[1]: the same body, no
 *  double argument to box when V8 does not inline it (the ground query's wet sample; ?bikealloc=old: puddleAt) */
export function puddleAtQ(Q, out) {
  const x = Q[0], z = Q[1];
  out.water = 0; out.rim = 0; out.mud = 0;
  const L = PUDDLE_STATE.level;
  if (L <= 0.001) return;
  let lowC = PUDDLE.far, lowM = PUDDLE.far;
  for (let i = 0; i < PUDDLES.length; i++) {
    const p = PUDDLES[i], dx = x - p.x, dz = z - p.z;
    if (dx > p.R || dx < -p.R || dz > p.R || dz < -p.R) continue;
    const u = (dx * p.c + dz * p.s) / p.rx, v = (dz * p.c - dx * p.s) / p.rz, q = Math.sqrt(u * u + v * v);
    if (p.mud) { if (q < lowM) lowM = q; } else if (q < lowC) lowC = q;
  }
  if (lowC >= PUDDLE.far && lowM >= PUDDLE.far) return;
  let w = 0;
  for (let k = 0; k < WOB.length; k++) { const W = WOB[k]; w += W[0] * Math.sin(x * W[1] + z * W[2] + W[3]); }
  const lo = (lowC < lowM ? lowC : lowM) + w;
  out.water = sstep(L + PUDDLE.edge, L - PUDDLE.edge, lo);
  out.rim = sstep(L + PUDDLE.rim, L, lo) * Math.min(1, L * 4);
  out.mud = sstep(-0.05, 0.05, lowC - lowM);
}
/** the masks from a field result (the shader's formula, for the numbers twin): -> [water, rim, mud] */
export function masksOf(f, L, e = PUDDLE.edge) {
  const lo = Math.min(f.lowC, f.lowM);
  return [L <= 0.001 ? 0 : sstep(L + e, L - e, lo), L <= 0.001 ? 0 : sstep(L + PUDDLE.rim, L, lo) * Math.min(1, L * 4), sstep(-0.05, 0.05, f.lowC - f.lowM)];
}
