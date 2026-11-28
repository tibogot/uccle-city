// THE STREET CORNER (claude/bikegrind, owner 2026-11-28: "a street corner in the lab, close to the other obstacles";
// rule bike-grind-tagged-edges). An Uccle / Brussels pavement corner east of the plaza, everything a kid grinds or hops:
// two street benches, a flat rail, a short stair set with a KINKED rail (flat - down - flat), a bluestone kerb run, a low
// brick wall with its bluestone coping, two planters, low cast-iron bollards, the commune's green bins and a bus-shelter
// bench (a STIB-style shelter: steel frame, glass back, the bench inside). Pure JS (no three): the layout, the grind
// edges (every grindable edge TAGGED here: nothing else grinds), the colliders, the stair set (a solid of bikeSpot.js)
// and the spots. viewer/bike/bikeSpotMeshes.js draws it (closed, grounded, merged per shared material).
//
// Layout (x east, z north; the plaza's south-east, x 13..25, z -28..-12; lines run east-west, a few metres apart):
//   z -13.8  the flat rail (0.40 m)            z -16.6  two street benches (lips facing south)
//   z -18.8  the low wall (0.54 m)             z -21.5  the kerb run (0.30 m)
//   z -23.6  bollards (0.55 m) + a bin         z -27.3  the bus shelter (its bench lip facing north)
//   x 22.6   the stair set (ramp up, 1.6 m platform, 3 steps down along +z) + its kinked rail at x 24.25
//   x 22.6   two planters after the stairs (z -18.4, -15.4)
import { EDGE } from "./bikeEdges.js";

export const CORNER = {
  area: { x0: 12.6, x1: 25.4, z0: -28.2, z1: -12.2, r: 0.6 },
  flatRail: { z: -13.8, x0: 14.5, x1: 20.5, top: 0.40, r: 0.024 },
  benches: [{ id: "corner:bench1", piece: "bench_street", x: 15.6, y: 0, z: -16.6, yaw: Math.PI }, { id: "corner:bench2", piece: "bench_street", x: 19.2, y: 0, z: -16.6, yaw: Math.PI }],
  lowWall: { z: -18.8, x0: 13.5, x1: 21.0, h: 0.48, cap: 0.06, t: 0.28, capT: 0.34 },
  kerb: { z: -21.5, x0: 13.5, x1: 20.5, h: 0.30, w: 0.25 },
  bollards: [[14.4, -23.6], [16.0, -23.6], [17.6, -23.6], [19.2, -23.6]],
  bollard: { r: 0.08, h: 0.55 },
  bins: [[20.9, -23.6]],
  shelter: { x0: 14.0, x1: 18.6, zb: -27.6, zf: -25.9, h: 2.35 },
  shelterBench: { id: "corner:shelter", piece: "bench_backless", x: 16.3, y: 0, z: -27.05, yaw: 0 },
  stairSet: { xc: 22.6, w: 2.6, z0: -28.0, h: 0.45, up: 3.2, plat: 1.6, n: 3, rise: 0.15, run: 0.33 },
  kinkRail: { x: 24.25, over: 0.45, tail: 1.3 },
  planters: [{ x: 22.6, z: -18.4 }, { x: 22.6, z: -15.4 }],
  planter: { s: 1.4, h: 0.45, rim: 0.12 },
};
const C = CORNER;
{ const S = C.stairSet; S.zp = S.z0 + S.up; S.zs = S.zp + S.plat; S.z1 = S.zs + S.n * S.run; }

/** the stair set's profile (bikeSpot.js makes it a SOLID: the ridden height, its side panels; the wheels ride the
 *  steps as a ramp through the edge layer's stair line) -> [[s, y], ...] */
export function stairSetProfile(TOE) {
  const S = C.stairSet, tp = [[0, TOE], [S.up, S.h]];
  for (let k = 0; k < S.n; k++) { const s0 = S.up + S.plat + k * S.run, y0 = S.h - S.rise * k; tp.push([s0, y0], [s0, Math.max(TOE, y0 - S.rise)]); }
  tp.push([S.z1 - S.z0 + 0.25, TOE]);
  return tp;
}
/** the stair set as an OSM steps line (bottom to top: the flight goes down along +z) */
export const CORNER_STEPS = { id: "corner:steps", kind: "steps", line: [[C.stairSet.xc, C.stairSet.z1], [C.stairSet.xc, C.stairSet.zs]], tags: { highway: "steps", width: String(C.stairSet.w - 0.4) } };
/** the kinked rail's top polyline (flat over the platform, down the flight, flat at the bottom) [[x, y, z], ...] */
export function kinkRailPts() {
  const S = C.stairSet, K = C.kinkRail, top = S.h + K.over;
  return [[K.x, top, S.zp + 0.25], [K.x, top, S.zs], [K.x, K.over + 0.02, S.z1 + 0.02], [K.x, K.over + 0.02, S.z1 + K.tail]];
}
/** the planter's rim (a closed loop on the rim wall's centre line) */
function planterLoop(p) {
  const h = C.planter.s / 2 - C.planter.rim / 2, y = C.planter.h;
  return [[p.x - h, y, p.z - h], [p.x + h, y, p.z - h], [p.x + h, y, p.z + h], [p.x - h, y, p.z + h], [p.x - h, y, p.z - h]];
}

/** THE TAGGED GRIND EDGES of the corner (edge-layer lines; bikeSpot.js adds the benches' through benchEdges) */
export function cornerEdgeLines() {
  const R = C.flatRail, W = C.lowWall, K = C.kerb, wallTop = W.h + W.cap;
  return [
    { type: EDGE.rail, pts: [[R.x0, R.top, R.z], [R.x1, R.top, R.z]], height: R.top, width: 0.04, grind: true, mat: "steel", what: "flat rail" },
    { type: EDGE.rail, pts: kinkRailPts(), height: C.kinkRail.over, width: 0.04, grind: true, mat: "steel", what: "kinked rail" },
    { type: EDGE.wall, pts: [[W.x0, wallTop, W.z], [W.x1, wallTop, W.z]], height: wallTop, width: W.capT, grind: true, mat: "stone", what: "low wall" },
    { type: EDGE.kerb, pts: [[K.x0, K.h, K.z], [K.x1, K.h, K.z]], height: K.h, width: K.w, grind: true, mat: "stone", what: "kerb run" },
    ...C.planters.map((p, i) => ({ type: EDGE.ledge, pts: planterLoop(p), height: C.planter.h, width: C.planter.rim, grind: true, mat: "stone", what: `planter ${i + 1}` })),
  ];
}

/** the corner's colliders (lists for colliders.js) given KIND */
export function cornerColliders(KIND) {
  const box = (x0, x1, z0, z1, kind, top, what, base = -1) => ({ rings: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]], kind, top, base, what });
  const polys = [], circles = [];
  const R = C.flatRail, W = C.lowWall, K = C.kerb, S = C.stairSet;
  polys.push(box(R.x0 - 0.05, R.x1 + 0.05, R.z - 0.03, R.z + 0.03, KIND.furniture, R.top, "flat rail"));
  polys.push(box(W.x0, W.x1, W.z - W.capT / 2, W.z + W.capT / 2, KIND.furniture, W.h + W.cap, "low wall"));
  polys.push(box(K.x0, K.x1, K.z - K.w / 2, K.z + K.w / 2, KIND.furniture, K.h, "kerb run"));
  for (const p of C.planters) { const h = C.planter.s / 2; polys.push(box(p.x - h, p.x + h, p.z - h, p.z + h, KIND.furniture, C.planter.h, "planter")); }
  // the kinked rail: a strip per segment, as high as the rail there (the posts are under it)
  const kp = kinkRailPts();
  for (let i = 1; i < kp.length; i++) { const a = kp[i - 1], b = kp[i]; polys.push(box(a[0] - 0.03, a[0] + 0.03, Math.min(a[2], b[2]), Math.max(a[2], b[2]), KIND.furniture, Math.max(a[1], b[1]), "kinked rail")); }
  // the bollards: low posts WITH a top (a hop clears them), octagons
  for (const [x, z] of C.bollards) {
    const r = C.bollard.r + 0.01, ring = [];
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4; ring.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); }
    polys.push({ rings: [ring], kind: KIND.post, top: C.bollard.h, base: -1, what: "bollard" });
  }
  for (const [x, z] of C.bins) circles.push({ x, z, r: 0.3, kind: KIND.post });
  // the bus shelter: its four posts, the glass back, the advert panel at the east end
  const Sh = C.shelter;
  for (const x of [Sh.x0 + 0.06, Sh.x1 - 0.06]) for (const z of [Sh.zb + 0.06, Sh.zf]) circles.push({ x, z, r: 0.06, kind: KIND.post });
  polys.push(box(Sh.x0, Sh.x1, Sh.zb, Sh.zb + 0.06, KIND.wall, Sh.h, "shelter back"));
  polys.push(box(Sh.x1 - 0.08, Sh.x1, Sh.zb, Sh.zf - 0.1, KIND.wall, Sh.h - 0.15, "shelter advert"));
  void S;
  return { polys, circles };
}

/** the corner's spots: [x, z, heading, speed] */
export const CORNER_SPOTS = {
  "street corner": [12.2, -20.15, Math.PI / 2, 4.0],
  "flat rail": [12.0, -13.8 + 0.42, Math.PI / 2, 4.0],
  "kinked rail": [C.kinkRail.x - 0.62, C.stairSet.z0 - 2.2, 0, 4.2],
};
