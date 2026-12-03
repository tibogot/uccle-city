// THE CHIMNEY SMOKE'S PLAN (claude/chimney, owner 2026-12-03 "in winter we need smoke from chimneys ... of course it
// should be very optimized"; rule chimney-smoke-winter, docs/assets/ROOFS.md "Chimney smoke"). Three-free, so the gate
// row (tools/audit/chimneySmokeTest.mjs) runs it in node; the drawing is viewer/roofs/chimneySmoke.js.
//
//   WHEN    the cold season only, from the city's ONE season resolver (viewer/seasons/seasonMode.js SEASON.day: the
//           real Brussels day in the Christmas season, 200 = July otherwise, ?day= pins it): a heating-degree proxy of
//           Brussels' mean daily temperature (~3 C mid-January, ~18 C mid-July) -> `coldness(day)` 0..1; smoke when it
//           is >= SMOKE.minCold (about 25 October - 10 April). ?day=200 / summer: none. ?chimneysmoke=0: none.
//   WHO     the roof kit's flues (viewer/roofs/roofPlace.js: every `pot` (clay pot: wood / coal / old boiler smoke) and
//           `cowl` (steel flue terminal: a gas boiler's white plume)), read from the tile's own instance matrices on the
//           main thread (no worker change). Each flue's seed = a hash of its position (the same flue every visit); it
//           smokes when seed < share(now) (the shader compares, so the share moves smoothly with the hour).
//   SHARE   (0.19 + 0.17 x cold) x the hour's heating factor (more at the morning and evening peaks, less at
//           night): ~0.29 on a December noon, ~0.4 on a January evening. Only flues with seed < SMOKE.maxShare are
//           ever kept.
//   HOW MANY  a gather (on a tile change or every SMOKE.regather m of travel) keeps the candidate flues within
//           SMOKE.gatherR of the camera, nearest first, at most SMOKE.cap -> one instanced draw of cap x SMOKE.puffs
//           soft puffs at most.
export const SMOKE = {
  cap: 600,              // flues drawn at most (each one instance = PUFFS puff cards)
  puffs: 10,             // puffs per flue (cards in the instance's geometry, phases staggered)
  maxShare: 0.5,         // candidates: seed below this (the share never goes over it)
  minCold: 0.25,         // the season: coldness(day) at least this
  fadeStart: 170,        // m: the plume fades out from here ...
  fadeEnd: 320,          // ... to nothing here (smooth: no pop, rule smooth-lod-no-popping)
  gatherR: 380,          // m: candidates gathered this far (beyond the fade: entering / leaving never shows)
  regather: 24,          // m of camera travel between gathers
  nearFade: [1.5, 7],    // m: a puff fades out when the camera is inside / at it (no full-screen card overdraw)
  tileFadeS: 3,          // s: a new tile's flues start smoking over this (a tile loaded in view does not pop)
};

/** Brussels' mean daily temperature (deg C, a smooth year curve: ~3 mid-January, ~18 mid-July) of a day 1-365 */
export const meanTemp = (day) => 10.5 - 7.5 * Math.cos((2 * Math.PI * (day - 15)) / 365);
/** heating need 0..1 of a day of the year: 0 at >= 12 C mean, 1 at <= 3 C */
export const coldness = (day) => Math.max(0, Math.min(1, (12 - meanTemp(day)) / 9));
/** the season: smoke at all on that day? */
export const smokeSeason = (day) => coldness(day) >= SMOKE.minCold;

const gauss = (h, c, w) => { let d = Math.abs(h - c); d = Math.min(d, 24 - d); return Math.exp(-(d * d) / (2 * w * w)); };
/** the hour's heating factor (solar hour 0-24): the morning and evening peaks, the small hours lower */
export const hourFactor = (h) => 0.82 + 0.22 * gauss(h, 7.5, 1.4) + 0.3 * gauss(h, 19.5, 2.4) - 0.18 * gauss(h, 3, 2);
/** the share of flues smoking now (0 outside the season); `boost` = a little more under snow / frost (the weather) */
export function smokeShare(day, hour, boost = 0) {
  const c = coldness(day);
  if (c < SMOKE.minCold) return 0;
  return Math.min(SMOKE.maxShare, (0.19 + 0.17 * c) * hourFactor(hour) * (1 + boost));
}

/** the switch + the season of this page: { on, why, day, cold } (params: URLSearchParams; day: SEASON.day) */
export function smokePlan(params, day) {
  if (params.get("chimneysmoke") === "0") return { on: false, why: "?chimneysmoke=0", day, cold: coldness(day) };
  const cold = coldness(day);
  if (cold < SMOKE.minCold) return { on: false, why: `day ${day}: not the cold season (coldness ${cold.toFixed(2)})`, day, cold };
  return { on: true, why: `day ${day}: coldness ${cold.toFixed(2)}`, day, cold };
}

/** a flue's seed 0..1 from its position (cm grid: stable across reloads / tile caches) */
export function flueSeed(x, y, z) {
  let h = 2166136261;
  for (const v of [Math.round(x * 100), Math.round(z * 100), Math.round(y * 10)]) { h = Math.imul(h ^ (v & 0xffff), 16777619); h = Math.imul(h ^ (v >>> 16), 16777619); }
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const SRC_STRIDE = 5;      // x, y (the flue's top), z, seed, kind (0 pot, 1 cowl)
/**
 * A tile's smoke candidates from its roof kit (roofPlace.js finish().pieces, stride `stride`: a column-major matrix
 * first): the pot / cowl tops whose seed < maxShare -> Float32Array [x, y, z, seed, kind, ...]
 */
export function tileFlues(pieces, stride = 24, maxShare = SMOKE.maxShare) {
  const out = [];
  for (const [name, kind, top] of [["pot", 0, 0.57], ["cowl", 1, 0.62]]) {
    const a = pieces?.[name]; if (!a || !a.length) continue;
    for (let o = 0; o + 16 <= a.length; o += stride) {
      const x = a[o + 12], z = a[o + 14], y = a[o + 13] + top * a[o + 5];    // the origin + the scaled model height
      const s = flueSeed(x, y, z);
      if (s < maxShare) out.push(x, y, z, s, kind);
    }
  }
  return new Float32Array(out);
}

/**
 * The gather: the candidates of every tile ({ flues, t0 }) within R of (cx, cz), nearest first, at most `cap`. Writes
 * into src (vec4 per flue: x, y, z, seed + kind x 2) and aux (vec2: the tile's start time, 0); returns { n, far } (far =
 * the farthest kept distance; Infinity when nothing was cut by the cap).
 */
export function gatherFlues(tiles, cx, cz, R, cap, src, aux, scratch) {
  const R2 = R * R;
  let m = 0;
  const cand = scratch ?? [];
  cand.length = 0;
  for (const t of tiles) {
    const F = t.flues;
    for (let o = 0; o < F.length; o += SRC_STRIDE) {
      const dx = F[o] - cx, dz = F[o + 2] - cz, d2 = dx * dx + dz * dz;
      if (d2 > R2) continue;
      cand.push({ d2, F, o, t0: t.t0 });
      m++;
    }
  }
  let far = Infinity;
  if (m > cap) { cand.sort((a, b) => a.d2 - b.d2); cand.length = cap; far = Math.sqrt(cand[cap - 1].d2); }
  const n = cand.length;
  for (let i = 0; i < n; i++) {
    const { F, o, t0 } = cand[i];
    src[i * 4] = F[o]; src[i * 4 + 1] = F[o + 1]; src[i * 4 + 2] = F[o + 2]; src[i * 4 + 3] = F[o + 3] + 2 * F[o + 4];
    aux[i * 2] = t0; aux[i * 2 + 1] = 0;
  }
  return { n, far };
}
