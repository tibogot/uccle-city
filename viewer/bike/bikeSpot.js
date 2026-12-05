// THE BMX SPOT (bike lab 2, 2026-11-28, owner: "more than a lab, like a real bike test that looks good already ... many
// obstacles close to each other"). A 90s Brussels waste-ground BMX spot, pure JS (no three): the height the bike rides,
// its surfaces, the ground's paint weights (asphalt / concrete / dirt / gravel; grass = the rest), the SOLIDS (wooden
// ramps, concrete pieces: side profiles extruded across their width, the same profile the lab draws, so the physics
// and the picture are one surface), the colliders, the edge layer (grinds) and the spots. debug/bikeSpot.js draws it
// (viewer/bike/bikeSpotMeshes.js builds the meshes); tools/bike/spotTest.mjs rides it (gate row `bikespot`).
//
// Layout (x east, z forward from the spawn; every line a few seconds from the next):
//   plaza   (asphalt, x -13..22, z -22..17; a concrete slab in front of the quarter pipe)
//           x 0     the funbox (25 deg, 0.6 m, a rail on top) -> the quarter pipe (1.5 m, 75 deg) at z 6
//           x -7    the ledge (0.45 m, 10 m long) -> the manual pad (15 cm)
//           x 8.5   the stair block: a 12.5 % ramp up, a platform, 5 stairs down, a handrail
//           x 13.5  a wooden kicker (0.8 m) over a 1.8 m gap to its landing
//           x 18.5  a small wooden kicker (0.45 m) to its landing
//   west    the dirt pump-track loop (rollers + two berms), a dirt table jump, a whoops line
//   east    a packed gravel drift pad with cones
//   north   a grassy hill (1.5 m, ~20 %): the slope; a dirt path up it
//   round   a graffiti wall, a fence, a bench, bins, trees, Brussels terraces on the hills (the horizon never ends)
import { SURF, groundQuery } from "./bikePhysics.js";
import { puddleAt, puddleAtQ, PUDDLE_STATE } from "./bikePuddles.js";
import { EDGE, gardenEdges, stairEdges, handrailEdges, buildEdgeLayer, withStairRamps, benchEdges, benchPieces, BENCH } from "./bikeEdges.js";
import { gardenPieces } from "../gardens/gardenClear.js";
import { CORNER, stairSetProfile, CORNER_STEPS, cornerEdgeLines, cornerColliders, CORNER_SPOTS } from "./bikeCorner.js";
// (claude/biketerrain, rule bike-terrain-one-field) the new relief + its dirt + the dressing: ONE height field, added here
import { TERRAIN, TERRAIN_STATE, terrainExtraInto, terrainPaint, terrainExtraQ, terrainPaintQ, dressItems, dressCorners, YOUNG_TREES, fencesWithGap, JUMPS } from "./bikeTerrain.js";
// (claude/bikealloc, rule bike-lookups-no-garbage) the allocation-free lookups (?bikealloc=old: the old ones)
import { BIKEALLOC, stage, stageId } from "./bikeAlloc.js";
// (claude/bikealloc) the stages' ids (bikeAlloc.js stage: called by id, never inlined into a caller)
const S_surfS = stageId(surfS), S_dustS = stageId(dustS), S_terrainQ = stageId(terrainQ), S_heightQ = stageId(heightQ), S_vnoiseS = stageId(vnoiseS), S_paintQ = stageId(paintQ), S_thKeepA = stageId(thKeepA), S_thKeepB = stageId(thKeepB), S_thKeepC = stageId(thKeepC), S_thPlazaD = stageId(thPlazaD), S_thKeep = stageId(thKeep), S_thFar = stageId(thFar), S_thStadium = stageId(thStadium), S_thTable = stageId(thTable), S_thWhoops = stageId(thWhoops), S_thBerm = stageId(thBerm), S_thHill = stageId(thHill), S_vergeQ = stageId(vergeQ), S_pPlaza = stageId(pPlaza), S_pCorner = stageId(pCorner), S_pPump = stageId(pPump), S_pTable = stageId(pTable), S_pWhoops = stageId(pWhoops), S_pBerm = stageId(pBerm), S_pPaths = stageId(pPaths), S_pVerge = stageId(pVerge), S_pDrift = stageId(pDrift), S_pApron = stageId(pApron), S_wetQ = stageId(wetQ);

const D = Math.PI / 180;
const clamp =(v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hyp = (a, b) => Math.sqrt(a * a + b * b);
/** a quarter pipe's height s m from its foot (radius R, up to the top angle) */
const qpH = (s, R, top) => { const smax = R * Math.sin(top); if (s <= 0) return 0; if (s >= smax) return R * (1 - Math.cos(top)); return R - Math.sqrt(R * R - s * s); };

/** a solid's TOE plate (m): the riding surface starts 2 cm over the ground (a steel toe plate) - never coplanar with it */
export const TOE = 0.02;
/** a solid's bottom: 8 cm into the ground (welded: no gap, no floating edge) */
export const SOLID_BASE = -0.08;

// ---------------------------------------------------------------- the solids (side profiles along z)
// { name, mat: "wood" | "concrete", xc, w, z0, dir (+1: s grows with z), prof: [[s, y], ...] (the top, s from 0 to L) }
const SOLIDS = [];
const arc = (fn, s0, s1, step = 0.05) => { const n = Math.max(1, Math.ceil((s1 - s0) / step)), out = []; for (let k = 0; k <= n; k++) { const s = s0 + (s1 - s0) * k / n; out.push([s, fn(s)]); } return out; };
const solid = (name, mat, xc, w, z0, dir, prof, opt = {}) => {
  const L = prof.at(-1)[0];
  const z1 = z0 + dir * L;
  // (claude/biketerrain: every solid the SAME keys in the same order - one hidden class: solidAt / spotHeight's loop over
  // them stays monomorphic, its double loads unboxed (a 5th shape made it megamorphic: a boxed number per load, garbage
  // in every physics step))
  const S = { name, mat, xc, w, z0, dir, prof, L, x0: xc - w / 2, x1: xc + w / 2, zmin: Math.min(z0, z1), zmax: Math.max(z0, z1), smooth: false, stairs: false, kicker: null, paint: 0, diy: false };
  for (const k in opt) { if (!(k in S)) throw new Error(`solid ${name}: unknown option ${k}`); S[k] = opt[k]; }
  SOLIDS.push(S);
  return S;
};
/** a solid's top at s (the profile, linear between its points: what the mesh draws) */
export function profAt(S, s) {
  const P = S.prof;
  if (s <= P[0][0]) return P[0][1];
  let lo = 0, hi = P.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m][0] <= s) lo = m; else hi = m; }
  const a = P[lo], b = P[hi], t = b[0] > a[0] ? (s - a[0]) / (b[0] - a[0]) : 1;
  return a[1] + (b[1] - a[1]) * t;
}

export const SPOT = {
  // (round 2, owner: "obstacles closer": the plaza fits its obstacles, every line a few seconds from the next)
  plaza: { x0: -10, x1: 14, z0: -18, z1: 12, r: 2.5 },
  slab: { x0: -5, x1: 5, z0: -1.5, z1: 5.5 },
  funbox: { xc: 0, w: 3.2, z0: -8, h: 0.6, ramp: 25 * D, top: 3.0, rail: 0.3 },
  qp: { xc: 0, w: 8, foot: 1, R: 2.1, top: 80 * D, deck: 1.5 },
  ledge: { x: -6.5, z0: -10, z1: 0, h: 0.37 },
  pad: { xc: -6.5, w: 3, z0: 2.5, len: 6, h: 0.15 },
  stairs: { xc: 7, w: 4, z0: -13, h: 0.75, grade: 0.125, plat: 2.5, n: 5, rise: 0.15, run: 0.32 },
  kickers: [
    { name: "kicker", xc: 7, z0: 0, h: 0.80, lip: 34, gap: 1.8, land: 0.65, kw: 1.6, lw: 2.4, v: 7.0 },
    { name: "small kicker", xc: 12, z0: -8, h: 0.45, lip: 30, gap: 1.0, land: 0.38, kw: 1.6, lw: 2.4, v: 6.0 },
  ],
  // the dirt line: the pump track -> north up the whoops -> round the berm -> south over the table -> back
  pump: { ax: -29, bx: -21, z: -2, R: 6, w: 3.2, amp: 0.30, lambda: 4.8, berm: 1.6 },
  whoops: { xc: -24, z0: 9, z1: 26, lambda: 2.4, amp: 0.11 },
  berm: { x: -20, z: 27.5, R: 4, w: 3.2, h: 1.3 },
  table: { xc: -16, w: 3.4, z0: 25, dir: -1, lip: 30 * D, top: 1.0, down: 3.5, h: 0.5 },
  hill: { x: 2, z: 25, rx: 14, rz: 9, flat: 0.25, h: 1.5 },
  drift: { x: 24, z: -4, r: 7 },
  wall: { x0: -9, x1: 7, z: -20.5, t: 0.3, h: 2.3 },
  bench: { x: -8.5, z: 10.6, yaw: Math.PI },
  // the drawn ground: a fine grid over the riding area (whole multiples of the far grid's 4 m), the far terrain round it
  fine: { x0: -48, x1: 44, z0: -28, z1: 56, res: 0.25 },
  far: { x0: -320, x1: 320, z0: -320, z1: 320, res: 4 },
};
const P = SPOT;

// the funbox (25 deg up, a 3 m table, down)
{
  const F = P.funbox, rl = F.h / Math.tan(F.ramp);
  F.rl = rl; F.L = 2 * rl + F.top; F.zt0 = F.z0 + rl; F.zt1 = F.zt0 + F.top; F.z1 = F.z0 + F.L;
  solid("funbox", "wood", F.xc, F.w, F.z0, 1, [[0, TOE], [rl, F.h], [rl + F.top, F.h], [F.L, TOE]]);
}
// the quarter pipe (concrete: toe plate, the transition, the deck; a coping pipe at the lip)
{
  const Q = P.qp; Q.h = qpH(99, Q.R, Q.top); Q.smax = Q.R * Math.sin(Q.top); Q.L = Q.smax + Q.deck; Q.lipZ = Q.foot + Q.smax; Q.z1 = Q.foot + Q.L;
  solid("quarter pipe", "concrete", Q.xc, Q.w, Q.foot, 1, [...arc((s) => qpH(s, Q.R, Q.top) + TOE, 0, Q.smax, 0.04), [Q.L, Q.h + TOE]], { smooth: true });
}
// the manual pad (15 cm, concrete)
{ const M = P.pad; solid("manual pad", "concrete", M.xc, M.w, M.z0, 1, [[0, M.h], [M.len, M.h]]); M.z1 = M.z0 + M.len; }
// the stair block: a ramp up, the platform, 5 stairs down (the risers real faces; the wheels ride a ramp over them:
// the edge layer's stair line, withStairRamps)
{
  const S = P.stairs, up = S.h / S.grade;
  S.zp = S.z0 + up; S.zs = S.zp + S.plat; S.z1 = S.zs + S.n * S.run;
  // (each riser a true vertical: two points at the same s; profAt takes the lower tread past it. The last riser comes
  // down to the toe plate's height, then the block's end)
  const tp = [[0, TOE], [up, S.h]];
  for (let k = 0; k < S.n; k++) { const s0 = up + S.plat + k * S.run, y0 = S.h - S.rise * k; tp.push([s0, y0], [s0, Math.max(TOE, y0 - S.rise)]); }
  tp.push([S.z1 - S.z0 + 0.25, TOE]);
  solid("stair block", "concrete", S.xc, S.w, S.z0, 1, tp, { stairs: true });
}
// the wooden kickers and their landings (a gap between: the kicker's back and the landing's front are faces)
for (const k of P.kickers) {
  const lip = k.lip * D; k.R = k.h / (1 - Math.cos(lip)); k.len = k.R * Math.sin(lip);
  k.zl = k.z0 + k.len + k.gap; k.deck = 0.8; k.downLen = Math.max(3.0, k.land / Math.tan(22 * D)); k.z1 = k.zl + k.deck + k.downLen;
  solid(k.name, "wood", k.xc, k.kw, k.z0, 1, arc((s) => (s <= 0 ? 0 : k.R - Math.sqrt(k.R * k.R - s * s)) + TOE, 0, k.len, 0.04), { smooth: true, kicker: k });
  solid(`${k.name} landing`, "wood", k.xc, k.lw, k.zl, 1, [[0, k.land], [k.deck, k.land], [k.deck + k.downLen, TOE]]);
}
// (claude/biketerrain) the DIY patch's two weathered plywood kickers (no landing: a launch to the flat dirt); paint = the
// deck paint + tag the plywood material picks (aux.z)
if (TERRAIN_STATE.on) for (const k of TERRAIN.diy.kickers) {
  const lip = k.lip * D; k.R = k.h / (1 - Math.cos(lip)); k.len = k.R * Math.sin(lip); k.z1 = k.z0 + k.len;
  solid(k.name, "wood", k.xc, k.w, k.z0, 1, arc((s) => (s <= 0 ? 0 : k.R - Math.sqrt(k.R * k.R - s * s)) + TOE, 0, k.len, 0.04), { smooth: true, paint: k.paint, diy: true });
}
// (claude/bikegrind) the street corner's short stair set (viewer/bike/bikeCorner.js: a ramp up, a platform, 3 steps down)
{ const S = CORNER.stairSet; solid("corner stairs", "concrete", S.xc, S.w, S.z0, 1, stairSetProfile(TOE), { stairs: true }); }
export { SOLIDS };

// ---------------------------------------------------------------- the terrain (the ground the solids stand on)
/** the pump track: a stadium (bikePark.js's, the one parkTest laps): rollers on the straights, berms round the ends */
function stadium(T, x, z) {
  const t = clamp((x - T.ax) / (T.bx - T.ax), 0, 1), px = T.ax + (T.bx - T.ax) * t;
  const dx = x - px, dz = z - T.z, d = hyp(dx, dz), u = d - T.R;
  const ang = t <= 0 || t >= 1 ? Math.atan2(Math.abs(dx), Math.abs(dz)) : 0, bw = sstep(0, 35 * D, ang);
  const hw = T.w / 2;
  const surf = (uu) => {
    const a = clamp((uu + hw) / T.w, 0, 1);
    const roll = T.amp * (1 - Math.cos(2 * Math.PI * (x - T.ax) / T.lambda)) * (1 - bw) * sstep(T.ax - 1, T.ax + 1.2, x) * (1 - sstep(T.bx - 1.2, T.bx + 1, x));
    return 0.12 + T.berm * a * a * bw + roll;
  };
  if (u >= -hw && u <= hw) return surf(u);
  if (u > hw) return surf(hw) * (1 - sstep(hw, hw + 2.0, u));
  return surf(-hw) * (1 - sstep(-hw, -hw - 1.5, u));
}
const PT = P.pump, PT_M = PT.R + PT.w / 2 + 2.2;
const TB = P.table;
// (round 2: the take-off a concave arc to a 30 deg lip, as a real dirt table's: it throws the bike, a convex hump only rolled)
TB.R = TB.h / (1 - Math.cos(TB.lip)); TB.up = TB.R * Math.sin(TB.lip);
TB.L = TB.up + TB.top + TB.down; TB.z1 = TB.z0 + TB.dir * TB.L; TB.zmin = Math.min(TB.z0, TB.z1); TB.zmax = Math.max(TB.z0, TB.z1);
function tableH(x, z) {
  const ax = Math.abs(x - TB.xc), s = (z - TB.z0) * TB.dir;
  if (s < -1.5 || s > TB.L + 1.5 || ax > TB.w / 2 + 2) return 0;
  // the shoulders fall off the table's sides over 2 m (a dirt jump is a heap, never a wall)
  const side = 1 - sstep(TB.w / 2, TB.w / 2 + 2, ax);
  let h;
  if (s < 0) h = 0;
  else if (s < TB.up) h = TB.R - Math.sqrt(TB.R * TB.R - s * s);
  else if (s < TB.up + TB.top) h = TB.h;
  else if (s < TB.L) h = TB.h * (1 - sstep(0, 1, (s - TB.up - TB.top) / TB.down));
  else h = 0;
  return h * side;
}
/** the dirt berm: a half ring (the north half) banked to its outer edge, joining the whoops (west leg) to the table (east) */
const BM = P.berm;
function bermH(x, z) {
  const dx = x - BM.x, dz = z - BM.z;
  if (dz < -1 || Math.abs(dx) > BM.R + BM.w / 2 + 2.2 || dz > BM.R + BM.w / 2 + 2.2) return 0;
  const d = hyp(dx, dz), u = d - BM.R, hw = BM.w / 2;
  const a = (uu) => { const t = clamp((uu + hw) / BM.w, 0, 1); return BM.h * t * t; };
  let h;
  if (u >= -hw && u <= hw) h = a(u);
  else if (u > hw) h = a(hw) * (1 - sstep(hw, hw + 2.0, u));
  else h = 0;
  return h * sstep(-0.5, 1.5, dz);            // (the banking comes in round the turn: the legs run flat into it)
}
const WH = P.whoops;
function whoopsH(x, z) {
  if (Math.abs(x - WH.xc) > 2.6 || z < WH.z0 || z > WH.z1) return 0;
  const e = sstep(WH.xc - 2.5, WH.xc - 1.3, x) * (1 - sstep(WH.xc + 1.3, WH.xc + 2.5, x)) * sstep(WH.z0, WH.z0 + 1, z) * (1 - sstep(WH.z1 - 1, WH.z1, z));
  return WH.amp * (1 - Math.cos(2 * Math.PI * (z - WH.z0) / WH.lambda)) * e;
}
const HL = P.hill;
function hillH(x, z) {
  const r = hyp((x - HL.x) / HL.rx, (z - HL.z) / HL.rz);
  if (r >= 1) return 0;
  const u = clamp((r - HL.flat) / (1 - HL.flat), 0, 1);
  return HL.h * 0.5 * (1 + Math.cos(Math.PI * u));
}
/** the far terrain: flat round the riding area, rolling hills from ~60 m (a Kauwberg-like bowl: it never ends at an edge) */
const FAR_C = { x: -2, z: 14 };
export function farH(x, z) {
  const r = hyp(x - FAR_C.x, z - FAR_C.z);
  if (r < 66) return 0;
  const a = sstep(66, 140, r), b = sstep(150, 300, r);
  const roll = 7 + 4 * Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017 - 0.4) + 2.5 * Math.sin(x * 0.047 + z * 0.031) + 1.2 * Math.sin(z * 0.09 + x * 0.013);
  return a * roll + b * 16;
}
/** (claude/biketerrain) THE PLAZA'S VERGE: the grass sits 5 cm under the asphalt's crumbled edge, eased in over 1.1 m
 *  from the paint's own edge (the same ragged outline) and back to 0 over 3-5 m - a soft height, never a step; 0 on the
 *  plaza, the street corner's pavement (its furniture stands at 0) and with ?biketerrain=old */
export const VERGE = { drop: 0.05, in: 1.1, out0: 3, out1: 5 };
function plazaD(x, z) { const Pz = P.plaza; return sdRect(x, z, Pz.x0, Pz.x1, Pz.z0, Pz.z1, Pz.r) + ragged(x, z, 0.7); }
const TX = new Float64Array(2);          // (the extra heights written here: no boxed double crosses a call - allocation-free)
/** the verge's height at (x, z) -> TX[0] */
function vergeInto(x, z) {
  TX[0] = 0;
  if (!TERRAIN_STATE.on) return;
  const Pz = P.plaza, A = CORNER.area, Wl = P.wall;
  if (x < Pz.x0 - VERGE.out1 - 1 || x > Pz.x1 + VERGE.out1 + 1 || z < Pz.z0 - VERGE.out1 - 1 || z > Pz.z1 + VERGE.out1 + 1) return;
  // (deep inside the plaza - over 1.5 m in from its rounded outline, more than the ragged edge's 0.91 m - and inside the
  // kept-level zones below: an early 0, no call: the bike's / the fx' steps there stay allocation-free)
  if (x > Pz.x0 + 1.8 && x < Pz.x1 - 1.8 && z > Pz.z0 + 1.8 && z < Pz.z1 - 1.8) return;
  if (x > A.x0 - 0.4 && x < A.x1 + 0.4 && z > A.z0 - 0.4 && z < A.z1 + 0.4) return;
  if (x > Wl.x0 - 1 && x < Wl.x1 + 1 && z > Wl.z - 0.6 && z < Pz.z0 + 0.5) return;
  // (the plaza's east side: the gravel apron, the drift pad and the corner - hard ground, no verge)
  if (x > Pz.x1 + 0.5 && z < 3.5) return;
  const d = plazaD(x, z);
  if (d <= 0 || d >= VERGE.out1) return;
  // (kept level: the street corner's pavement, and the hard-standing strip at the graffiti wall's foot where the loose
  // props stand - a prop on a 5 cm slope creeps; eased in over ~1.2 m)
  const keep = sstep(0.4, 1.6, sdRect(x, z, A.x0, A.x1, A.z0, A.z1, A.r)) * sstep(0.3, 1.5, sdRect(x, z, Wl.x0 - 1, Wl.x1 + 1, Wl.z - 0.6, Pz.z0 + 0.5, 0.5))
    * sstep(0.5, 1.7, sdRect(x, z, Pz.x1 + 0.5, Pz.x1 + 40, Pz.z0 - 40, 3.5, 0));
  TX[0] = -VERGE.drop * sstep(0, VERGE.in, d) * (1 - sstep(VERGE.out0, VERGE.out1, d)) * keep;
}
export function vergeH(x, z) { vergeInto(x, z); return TX[0]; }
/** the terrain alone (no solids): the far hills, the dirt features, the hill (+ claude/biketerrain: the new relief and
 *  the verge - viewer/bike/bikeTerrain.js terrainExtra: everything reads this one number) */
// (claude/bikealloc) the double form: a wrapper under V8's 27-bytecode "small function" size, inlined at every caller
// whatever its budget (x, z never boxed), the work in the stage; ?bikealloc=old: the function below
export const terrainH = BIKEALLOC ? (x, z) => { GQ[0] = x; GQ[1] = z; stage(S_terrainQ); return GQ[2]; } : terrainHOld;
function terrainHOld(x, z) {
  let h = farH(x, z);
  if (x > PT.ax - PT_M && x < PT.bx + PT_M && z > PT.z - PT_M && z < PT.z + PT_M) h += stadium(PT, x, z);
  h += tableH(x, z) + whoopsH(x, z) + bermH(x, z) + hillH(x, z);
  if (TERRAIN_STATE.on) { terrainExtraInto(x, z, TX, 1); vergeInto(x, z); h += TX[0] + TX[1]; }
  return h;
}
/** the solid under (x, z) or null */
export function solidAt(x, z) {
  for (let i = 0; i < SOLIDS.length; i++) {
    const S = SOLIDS[i];
    if (x >= S.x0 && x <= S.x1 && z >= S.zmin && z <= S.zmax) return S;
  }
  return null;
}
/** THE height the bike rides (and the drawn surfaces: the ground mesh and the solids' tops) */
// (claude/bikealloc) the double form: a wrapper under V8's 27-bytecode "small function" size, inlined at every caller
// whatever its budget (x, z never boxed), the work in the stage; ?bikealloc=old: the function below
export const spotHeight = BIKEALLOC ? (x, z) => { GQ[0] = x; GQ[1] = z; stage(S_heightQ); return GQ[2]; } : spotHeightOld;
function spotHeightOld(x, z) {
  for (let i = 0; i < SOLIDS.length; i++) {
    const S = SOLIDS[i];
    if (x >= S.x0 && x <= S.x1 && z >= S.zmin && z <= S.zmax) return profAt(S, (z - S.z0) * S.dir);
  }
  return terrainH(x, z);
}

// ---------------------------------------------------------------- the ground's paint (soft weights: no saw-tooth edges)
/** a rounded rectangle's signed distance (negative inside) */
const sdRect = (x, z, x0, x1, z0, z1, r = 0) => {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2 - r, hz = (z1 - z0) / 2 - r;
  const qx = Math.abs(x - cx) - hx, qz = Math.abs(z - cz) - hz;
  return hyp(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
};
const sdSeg = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1); return hyp(x - ax - dx * t, z - az - dz * t); };
/** low-frequency value noise for the edges (deterministic) */
const vh = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, uu = u * u * (3 - 2 * u), vv = v * v * (3 - 2 * v);
  const a = vh(i, j), b = vh(i + 1, j), c = vh(i, j + 1), d = vh(i + 1, j + 1);
  return a + (b - a) * uu + (c - a) * vv + (a - b - c + d) * uu * vv;
}
const ragged = (x, z, amp = 0.9) => (vnoise(x * 0.35, z * 0.35) - 0.5) * amp * 2 + (vnoise(x * 1.3 + 7, z * 1.3) - 0.5) * amp * 0.6;
// (claude/bikealloc) the noise through its own stage: vnoise (209 bytecodes + its 4 hashes) no longer spends the
// caller's inlining budget; raggedN is the same expression as ragged around it
const NZ = new Float64Array(3);
function vnoiseS() { NZ[2] = vnoise(NZ[0], NZ[1]); }
const vnoiseN = (x, z) => { NZ[0] = x; NZ[1] = z; stage(S_vnoiseS); return NZ[2]; };
const raggedN = (x, z, amp = 0.9) => (vnoiseN(x * 0.35, z * 0.35) - 0.5) * amp * 2 + (vnoiseN(x * 1.3 + 7, z * 1.3) - 0.5) * amp * 0.6;
/** -> [asphalt, concrete, dirt, gravel] weights 0..1 (grass = 1 - their sum); smooth over ~0.5 m */
export const spotPaint = BIKEALLOC ? (x, z, out = [0, 0, 0, 0]) => { PQ[0] = x; PQ[1] = z; stage(S_paintQ); out[0] = PQ[3]; out[1] = PQ[4]; out[2] = PQ[5]; out[3] = PQ[6]; return out; } : spotPaintOld;
function spotPaintOld(x, z, out = [0, 0, 0, 0]) {
  const Pz = P.plaza, Sl = P.slab;
  const dPlaza = sdRect(x, z, Pz.x0, Pz.x1, Pz.z0, Pz.z1, Pz.r) + ragged(x, z, 0.7);
  let asph = 1 - sstep(-0.3, 0.3, dPlaza);
  const dSlab = sdRect(x, z, Sl.x0, Sl.x1, Sl.z0, Sl.z1, 0.05);
  let conc = 1 - sstep(-0.03, 0.03, dSlab);
  // (claude/bikegrind) the street corner's pavement (concrete slabs; its own straight edge, a kerb-like line)
  { const A = CORNER.area; conc = Math.max(conc, 1 - sstep(-0.03, 0.03, sdRect(x, z, A.x0, A.x1, A.z0, A.z1, A.r))); }
  // the dirt: the pump track's band + its shoulders, the table, the whoops, worn paths
  let dirt = 0;
  if (x > PT.ax - PT_M - 2 && x < PT.bx + PT_M + 2 && z > PT.z - PT_M - 2 && z < PT.z + PT_M + 2) {
    const t = clamp((x - PT.ax) / (PT.bx - PT.ax), 0, 1), d = hyp(x - (PT.ax + (PT.bx - PT.ax) * t), z - PT.z), u = Math.abs(d - PT.R);
    dirt = Math.max(dirt, 1 - sstep(PT.w / 2 + 1.4, PT.w / 2 + 2.6, u + ragged(x, z, 0.5)));
  }
  dirt = Math.max(dirt, 1 - sstep(-0.4, 0.6, sdRect(x, z, TB.xc - TB.w / 2 - 1.6, TB.xc + TB.w / 2 + 1.6, TB.zmin - 1.5, TB.zmax + 1.5, 1.5) + ragged(x, z, 0.6)));
  dirt = Math.max(dirt, 1 - sstep(-0.4, 0.6, sdRect(x, z, WH.xc - 2.2, WH.xc + 2.2, WH.z0 - 1.5, WH.z1 + 1.5, 1.2) + ragged(x, z, 0.6)));
  { const d = hyp(x - BM.x, z - BM.z) - BM.R; if (z > BM.z - 2) dirt = Math.max(dirt, (1 - sstep(BM.w / 2 + 1.2, BM.w / 2 + 2.4, Math.abs(d) + ragged(x, z, 0.5))) * sstep(BM.z - 2, BM.z, z)); }
  // worn desire paths (1.2 m wide): plaza -> the whoops, the table <-> the whoops' end, plaza -> up the hill
  const path = Math.min(sdSeg(x, z, -10, 8, -14, 12), sdSeg(x, z, -16, 16, -17, 10), sdSeg(x, z, 2, 11, 2, 21), sdSeg(x, z, 14, -2, 17, -3));
  dirt = Math.max(dirt, 1 - sstep(0.45, 1.0, path + ragged(x, z, 0.25)));
  // (claude/biketerrain) the new features' dirt + the plaza's crumbled verge (a band of bare soil where the asphalt ends,
  // broken by its own noise: the grass never meets the asphalt along a clean line)
  if (TERRAIN_STATE.on) {
    dirt = Math.max(dirt, terrainPaint(x, z));
    const d = dPlaza > -0.8 && dPlaza < 2 ? dPlaza - ragged(x + 17, z - 5, 0.18) : 9;
    if (d > -0.4 && d < 1.6) dirt = Math.max(dirt, (1 - sstep(0.05, 0.75, d)) * (0.55 + 0.45 * vnoise(x * 0.8 + 3, z * 0.8)));
  }
  // the gravel drift pad
  const dDrift = hyp(x - P.drift.x, z - P.drift.z) - P.drift.r + ragged(x, z, 0.8);
  let grav = 1 - sstep(-0.4, 0.4, dDrift);
  // the gravel apron between the plaza and the pad
  grav = Math.max(grav, (1 - sstep(-0.3, 0.5, sdRect(x, z, 13, 18, -9, 1, 1.5) + ragged(x, z, 0.6))) * (1 - asph));
  conc *= 1;
  // (the slab is painted over the asphalt in the shader: the asphalt stays whole under its edge, no grass seam)
  dirt *= (1 - asph) * (1 - conc);
  grav *= (1 - asph) * (1 - conc) * (1 - dirt);
  out[0] = asph; out[1] = conc; out[2] = dirt; out[3] = grav;
  return out;
}
const PAINT = [0, 0, 0, 0];
/** the surface the bike feels (bikePhysics SURF) */
export const spotSurface = BIKEALLOC ? (x, z) => { PQ[0] = x; PQ[1] = z; stage(S_surfS); return KIND_OUT[0]; } : spotSurfaceOld;
function spotSurfaceOld(x, z) {
  const S = solidAt(x, z);
  if (S) return SURF.asphalt;              // (wood / concrete ride as asphalt: grip 0.95)
  const w = spotPaint(x, z, PAINT);
  if (w[0] + w[1] >= 0.5) return SURF.asphalt;
  if (w[2] + w[3] >= 0.5) return SURF.dirt;
  return SURF.grass;
}

/** (claude/bikepolish, rule bike-ground-fx) what the rear tyre throws up here: 0 nothing (asphalt, wood, grass), 1 a faint
 *  grey (concrete: the slab, the pavement, the concrete solids), 2 dirt, 3 gravel (debug/bikeSpotFx.js dustKind) */
export const spotDustKind = BIKEALLOC ? (x, z) => { PQ[0] = x; PQ[1] = z; stage(S_dustS); return KIND_OUT[0]; } : spotDustKindOld;
function spotDustKindOld(x, z) {
  const S = solidAt(x, z);
  if (S) return S.mat === "concrete" ? 1 : 0;
  const w = spotPaint(x, z, PAINT);
  if (w[1] >= 0.5) return 1;              // (the slab is painted over the asphalt: concrete first)
  if (w[0] >= 0.5) return 0;
  if (w[2] + w[3] >= 0.5) return w[3] > w[2] ? 3 : 2;
  return 0;
}

// ---------------------------------------------------------------- (claude/bikealloc) the lookups without garbage
// (rule bike-lookups-no-garbage, ?bikealloc=old: the functions above as they were). V8 inlines a function's helpers only
// up to a budget per optimised function; past it every call boxes its double arguments and its double result (a
// HeapNumber each), and a closure made inside a function (stadium's surf, bermH's a) is a context + a closure per call,
// even on the early return. The paint (10 ragged edges, 20 noise lookups, 9 distance fields) made ~560 bytes a call,
// the ground query ~740 a sample. Here each heavy piece is its own small STAGE: it reads the point from a module scratch
// (Float64Array), runs the very same expression (its helpers inline inside the stage's budget) and writes its result
// back; the stages take no argument and return no double, so nothing is boxed whether V8 inlines them or not. The same
// expressions in the same order: the same numbers bit for bit (tools/bike/groundAlloc.mjs: a sha256 of every result).
const GQ = new Float64Array(3);          // the height: [x, z, h]
const TH = new Float64Array(8);          // the terrain's terms: far, stadium, table, whoops, berm, hill, plazaD, keep
const PQ = new Float64Array(7);          // the paint: [x, z, dPlaza, asph, conc, dirt, grav]
const TQ = new Float64Array(3);          // terrainPaintQ's point and dirt
/** stadium() without its closure, AS the stage: surf(uu) written out (roll the same expression, computed once); GQ's
 *  point -> TH[1]. (It was a helper the stage called: at ~500 bytecodes it exceeds TurboFan's inlining limit (460), so
 *  x, z and the result were boxed on every call: ~40 bytes a sample over the pump track) */
function thStadium() {
  const T = PT, x = GQ[0], z = GQ[1];
  const t = clamp((x - T.ax) / (T.bx - T.ax), 0, 1), px = T.ax + (T.bx - T.ax) * t;
  const dx = x - px, dz = z - T.z, d = hyp(dx, dz), u = d - T.R;
  const ang = t <= 0 || t >= 1 ? Math.atan2(Math.abs(dx), Math.abs(dz)) : 0, bw = sstep(0, 35 * D, ang);
  const hw = T.w / 2, inBand = u >= -hw && u <= hw, uu = inBand ? u : u > hw ? hw : -hw;
  const a = clamp((uu + hw) / T.w, 0, 1);
  const roll = T.amp * (1 - Math.cos(2 * Math.PI * (x - T.ax) / T.lambda)) * (1 - bw) * sstep(T.ax - 1, T.ax + 1.2, x) * (1 - sstep(T.bx - 1.2, T.bx + 1, x));
  const s = 0.12 + T.berm * a * a * bw + roll;
  if (inBand) { TH[1] = s; return; }
  if (u > hw) { TH[1] = s * (1 - sstep(hw, hw + 2.0, u)); return; }
  TH[1] = s * (1 - sstep(-hw, -hw - 1.5, u));
}
/** bermH() without its closure */
function bermHN(x, z) {
  const dx = x - BM.x, dz = z - BM.z;
  if (dz < -1 || Math.abs(dx) > BM.R + BM.w / 2 + 2.2 || dz > BM.R + BM.w / 2 + 2.2) return 0;
  const d = hyp(dx, dz), u = d - BM.R, hw = BM.w / 2;
  let h;
  if (u >= -hw && u <= hw) { const t = clamp((u + hw) / BM.w, 0, 1); h = BM.h * t * t; }
  else if (u > hw) { const t = clamp((hw + hw) / BM.w, 0, 1); h = BM.h * t * t * (1 - sstep(hw, hw + 2.0, u)); }
  else h = 0;
  return h * sstep(-0.5, 1.5, dz);
}
function thFar() { TH[0] = farH(GQ[0], GQ[1]); }
function thTable() { TH[2] = tableH(GQ[0], GQ[1]); }
function thWhoops() { TH[3] = whoopsH(GQ[0], GQ[1]); }
function thBerm() { TH[4] = bermHN(GQ[0], GQ[1]); }
function thHill() { TH[5] = hillH(GQ[0], GQ[1]); }
function thPlazaD() { const x = GQ[0], z = GQ[1], Pz = P.plaza; TH[6] = sdRect(x, z, Pz.x0, Pz.x1, Pz.z0, Pz.z1, Pz.r) + raggedN(x, z, 0.7); }   // (plazaD)
// (the verge's keep: three rounded rectangles, one stage each - 3 x sdRect's 227 bytecodes overran one budget)
const KQ = new Float64Array(3);
function thKeepA() { const A = CORNER.area; KQ[0] = sstep(0.4, 1.6, sdRect(GQ[0], GQ[1], A.x0, A.x1, A.z0, A.z1, A.r)); }
function thKeepB() { const Pz = P.plaza, Wl = P.wall; KQ[1] = sstep(0.3, 1.5, sdRect(GQ[0], GQ[1], Wl.x0 - 1, Wl.x1 + 1, Wl.z - 0.6, Pz.z0 + 0.5, 0.5)); }
function thKeepC() { const Pz = P.plaza; KQ[2] = sstep(0.5, 1.7, sdRect(GQ[0], GQ[1], Pz.x1 + 0.5, Pz.x1 + 40, Pz.z0 - 40, 3.5, 0)); }
function thKeep() { stage(S_thKeepA); stage(S_thKeepB); stage(S_thKeepC); TH[7] = KQ[0] * KQ[1] * KQ[2]; }
/** vergeInto() staged: GQ's point -> TX[0] */
function vergeQ() {
  TX[0] = 0;
  if (!TERRAIN_STATE.on) return;
  const x = GQ[0], z = GQ[1], Pz = P.plaza, A = CORNER.area, Wl = P.wall;
  if (x < Pz.x0 - VERGE.out1 - 1 || x > Pz.x1 + VERGE.out1 + 1 || z < Pz.z0 - VERGE.out1 - 1 || z > Pz.z1 + VERGE.out1 + 1) return;
  if (x > Pz.x0 + 1.8 && x < Pz.x1 - 1.8 && z > Pz.z0 + 1.8 && z < Pz.z1 - 1.8) return;
  if (x > A.x0 - 0.4 && x < A.x1 + 0.4 && z > A.z0 - 0.4 && z < A.z1 + 0.4) return;
  if (x > Wl.x0 - 1 && x < Wl.x1 + 1 && z > Wl.z - 0.6 && z < Pz.z0 + 0.5) return;
  if (x > Pz.x1 + 0.5 && z < 3.5) return;
  stage(S_thPlazaD);
  const d = TH[6];
  if (d <= 0 || d >= VERGE.out1) return;
  stage(S_thKeep);
  TX[0] = -VERGE.drop * sstep(0, VERGE.in, d) * (1 - sstep(VERGE.out0, VERGE.out1, d)) * TH[7];
}
/** terrainH() staged: GQ's point -> GQ[2] */
function terrainQ() {
  const x = GQ[0], z = GQ[1];
  stage(S_thFar);
  let h = TH[0];
  if (x > PT.ax - PT_M && x < PT.bx + PT_M && z > PT.z - PT_M && z < PT.z + PT_M) { stage(S_thStadium); h += TH[1]; }
  stage(S_thTable); stage(S_thWhoops); stage(S_thBerm); stage(S_thHill);
  h += TH[2] + TH[3] + TH[4] + TH[5];
  if (TERRAIN_STATE.on) { terrainExtraQ(GQ, TX, 1); stage(S_vergeQ); h += TX[0] + TX[1]; }
  GQ[2] = h;
}
function hProf(S) { GQ[2] = profAt(S, (GQ[1] - S.z0) * S.dir); }
/** spotHeight() staged: GQ's point -> GQ[2] */
function heightQ() {
  const x = GQ[0], z = GQ[1];
  for (let i = 0; i < SOLIDS.length; i++) {
    const S = SOLIDS[i];
    if (x >= S.x0 && x <= S.x1 && z >= S.zmin && z <= S.zmax) { hProf(S); return; }
  }
  stage(S_terrainQ);
}
// the object form (pt.x, pt.z -> pt.h): withStairRamps (spotHeightRamped) and the ground query take it
if (BIKEALLOC) spotHeight.P = (pt) => { GQ[0] = pt.x; GQ[1] = pt.z; stage(S_heightQ); pt.h = GQ[2]; };
// the paint's stages (each updates PQ: the same expressions as spotPaint)
function pPlaza() {
  const x = PQ[0], z = PQ[1], Pz = P.plaza, Sl = P.slab;
  const dPlaza = sdRect(x, z, Pz.x0, Pz.x1, Pz.z0, Pz.z1, Pz.r) + raggedN(x, z, 0.7);
  PQ[2] = dPlaza; PQ[3] = 1 - sstep(-0.3, 0.3, dPlaza);
  const dSlab = sdRect(x, z, Sl.x0, Sl.x1, Sl.z0, Sl.z1, 0.05);
  PQ[4] = 1 - sstep(-0.03, 0.03, dSlab);
}
function pCorner() { const A = CORNER.area; PQ[4] = Math.max(PQ[4], 1 - sstep(-0.03, 0.03, sdRect(PQ[0], PQ[1], A.x0, A.x1, A.z0, A.z1, A.r))); }
function pPump() {
  const x = PQ[0], z = PQ[1];
  PQ[5] = 0;
  if (x > PT.ax - PT_M - 2 && x < PT.bx + PT_M + 2 && z > PT.z - PT_M - 2 && z < PT.z + PT_M + 2) {
    const t = clamp((x - PT.ax) / (PT.bx - PT.ax), 0, 1), d = hyp(x - (PT.ax + (PT.bx - PT.ax) * t), z - PT.z), u = Math.abs(d - PT.R);
    PQ[5] = Math.max(PQ[5], 1 - sstep(PT.w / 2 + 1.4, PT.w / 2 + 2.6, u + raggedN(x, z, 0.5)));
  }
}
function pTable() { const x = PQ[0], z = PQ[1]; PQ[5] = Math.max(PQ[5], 1 - sstep(-0.4, 0.6, sdRect(x, z, TB.xc - TB.w / 2 - 1.6, TB.xc + TB.w / 2 + 1.6, TB.zmin - 1.5, TB.zmax + 1.5, 1.5) + raggedN(x, z, 0.6))); }
function pWhoops() { const x = PQ[0], z = PQ[1]; PQ[5] = Math.max(PQ[5], 1 - sstep(-0.4, 0.6, sdRect(x, z, WH.xc - 2.2, WH.xc + 2.2, WH.z0 - 1.5, WH.z1 + 1.5, 1.2) + raggedN(x, z, 0.6))); }
function pBerm() { const x = PQ[0], z = PQ[1], d = hyp(x - BM.x, z - BM.z) - BM.R; if (z > BM.z - 2) PQ[5] = Math.max(PQ[5], (1 - sstep(BM.w / 2 + 1.2, BM.w / 2 + 2.4, Math.abs(d) + raggedN(x, z, 0.5))) * sstep(BM.z - 2, BM.z, z)); }
function pPaths() {
  const x = PQ[0], z = PQ[1];
  const path = Math.min(sdSeg(x, z, -10, 8, -14, 12), sdSeg(x, z, -16, 16, -17, 10), sdSeg(x, z, 2, 11, 2, 21), sdSeg(x, z, 14, -2, 17, -3));
  PQ[5] = Math.max(PQ[5], 1 - sstep(0.45, 1.0, path + raggedN(x, z, 0.25)));
}
function pVerge() {
  const x = PQ[0], z = PQ[1], dPlaza = PQ[2];
  const d = dPlaza > -0.8 && dPlaza < 2 ? dPlaza - raggedN(x + 17, z - 5, 0.18) : 9;
  if (d > -0.4 && d < 1.6) PQ[5] = Math.max(PQ[5], (1 - sstep(0.05, 0.75, d)) * (0.55 + 0.45 * vnoiseN(x * 0.8 + 3, z * 0.8)));
}
function pDrift() { const x = PQ[0], z = PQ[1], dDrift = hyp(x - P.drift.x, z - P.drift.z) - P.drift.r + raggedN(x, z, 0.8); PQ[6] = 1 - sstep(-0.4, 0.4, dDrift); }
function pApron() { const x = PQ[0], z = PQ[1]; PQ[6] = Math.max(PQ[6], (1 - sstep(-0.3, 0.5, sdRect(x, z, 13, 18, -9, 1, 1.5) + raggedN(x, z, 0.6))) * (1 - PQ[3])); }
/** spotPaint() staged: PQ's point -> PQ[3..6] (asphalt, concrete, dirt, gravel) */
function paintQ() {
  stage(S_pPlaza); stage(S_pCorner); stage(S_pPump); stage(S_pTable); stage(S_pWhoops); stage(S_pBerm); stage(S_pPaths);
  if (TERRAIN_STATE.on) { TQ[0] = PQ[0]; TQ[1] = PQ[1]; terrainPaintQ(TQ); PQ[5] = Math.max(PQ[5], TQ[2]); stage(S_pVerge); }
  stage(S_pDrift); stage(S_pApron);
  const asph = PQ[3];
  let conc = PQ[4], dirt = PQ[5], grav = PQ[6];
  conc *= 1;
  dirt *= (1 - asph) * (1 - conc);
  grav *= (1 - asph) * (1 - conc) * (1 - dirt);
  PQ[4] = conc; PQ[5] = dirt; PQ[6] = grav;
}
/** spotSurface() staged: PQ's point -> the surface id */
/** (the surface id / dust kind out of their stage: an int, through KIND_OUT) */
const KIND_OUT = new Int32Array(1);
function surfS() { KIND_OUT[0] = surfQ(); }
function dustS() { KIND_OUT[0] = dustQ(); }
function surfQ() {
  if (solidAt(PQ[0], PQ[1])) return SURF.asphalt;
  stage(S_paintQ);
  if (PQ[3] + PQ[4] >= 0.5) return SURF.asphalt;
  if (PQ[5] + PQ[6] >= 0.5) return SURF.dirt;
  return SURF.grass;
}
/** spotDustKind() staged */
function dustQ() {
  const S = solidAt(PQ[0], PQ[1]);
  if (S) return S.mat === "concrete" ? 1 : 0;
  stage(S_paintQ);
  if (PQ[4] >= 0.5) return 1;
  if (PQ[3] >= 0.5) return 0;
  if (PQ[5] + PQ[6] >= 0.5) return PQ[6] > PQ[5] ? 3 : 2;
  return 0;
}
// the object form (pt.x, pt.z -> the surface id): the ground query's sP
if (BIKEALLOC) spotSurface.P = (pt) => { PQ[0] = pt.x; PQ[1] = pt.z; stage(S_surfS); return KIND_OUT[0]; };

// ---------------------------------------------------------------- furniture, the ledge, the walls (colliders + edges)
export const SPOT_FURNITURE = { benches: [{ id: "spot:bench", piece: "bench_park", x: P.bench.x, y: 0, z: P.bench.z, yaw: P.bench.yaw }, ...CORNER.benches, CORNER.shelterBench] };
export const SPOT_GARDENS = (() => {
  const L = P.ledge;
  return { styles: [{ kind: "wall", cap: 1, rail: -1, wallH: L.h, railH: 0 }], segs: [[L.x, 0, L.z0, L.x, 0, L.z1, 0, L.h]], pillars: [], gates: [], hedges: [] };
})();
export const LEDGE_TOP = P.ledge.h + 0.08;     // (gardenPieces / gardenEdges: the wall + its 8 cm coping)
/** the stair flight as an OSM steps line, bottom to top (the flight goes DOWN along +z) */
export const SPOT_FEATURES = { lines: [{ id: "spot:steps", kind: "steps", line: [[P.stairs.xc, P.stairs.z1], [P.stairs.xc, P.stairs.zs]], tags: { highway: "steps", width: String(P.stairs.w - 0.4) } }, CORNER_STEPS] };
/** the funbox rail (a steel tube 0.3 m over the table) */
export const FUNBOX_RAIL = { x: P.funbox.xc, z0: P.funbox.zt0 + 0.3, z1: P.funbox.zt1 - 0.3, y: P.funbox.h + P.funbox.rail };
/** THE GRAFFITI (the wall's canvas, 2048 x 1024: the +z face = the top half, the -z face = the bottom half; the canvas
 *  maps 2048 px to the wall's length, 512 px to its height). The tags are invented 90s Brussels names; the PIECE is the
 *  owner's "K51" (claude/bikegrind, 2026-11-28): big bubble letters with a 3-D block, an outline, highlights and a cloud
 *  behind, in the middle of the face the riders see coming back from the quarter pipe. The tags leave its box free.
 *  Pure JS: debug/bikeSpotLook.js paints it, tools/bike/spotTest.mjs checks it (the piece there, big, readable, clear). */
export const GRAFFITI = {
  tags: [["ZOOT", "#e8452c", "#1d1d1d"], ["KRAZ", "#2e7dd6", "#f2f2f2"], ["UCL 92", "#f2c12e", "#2a2a2a"], ["SKRT", "#3aa65a", "#111"], ["RAD", "#d63ad0", "#fff"], ["BONK", "#ff8a1e", "#222"], ["DIEWEG", "#f4f1ea", "#c8302c"], ["MOLO", "#21b3b3", "#111"]],
  // the piece: centre (canvas px, the +z face), its letters' cap height (px of the 512 = the wall's height), colours
  piece: { text: "K51", face: "+z", cx: 1040, cy: 270, cap: 300, fill: ["#ffe14a", "#ff5a1f"], line: "#141414", block: "#2a1a5e", cloud: "#f4f1ea", glow: "#5fd0ff" },
};
/** the tags' layout on the canvas (deterministic): [{ text, fill, line, x, y, size, rot, face }]; the piece's box is
 *  kept free on its face (lo..hi canvas x) */
export function graffitiLayout() {
  const R = (k) => { const x = Math.sin(k * 91.7 + 3.1) * 43758.5; return x - Math.floor(x); };
  const G = GRAFFITI, pc = G.piece, out = [];
  const pw = pieceWidth(pc), lo = pc.cx - pw / 2 - 40, hi = pc.cx + pw / 2 + 40;
  for (const [yBase, seed, face] of [[0, 0, "+z"], [512, 3, "-z"]]) {
    let x = 30;
    for (let i = 0; i < 9; i++) {
      const [t, fill, line] = G.tags[(i * 3 + seed) % G.tags.length];
      const size = 130 + R(i + seed) * 90, rot = (R(i * 7 + seed) - 0.5) * 0.18, w = size * t.length * 0.62 * 0.5;
      if (face === pc.face && x + w > lo && x < hi) { x = hi + 20; }
      if (x + w > 2020) break;
      out.push({ text: t, fill, line, x: x + size * 0.2, y: yBase + 300 + (R(i + 11 + seed) - 0.5) * 80, size, rot, face, w });
      x += w + 90 + R(i + 5 + seed) * 120;
    }
  }
  return out;
}
/** the piece's width on the canvas (px): the bubble letters at 0.5 squeeze (the canvas' x / y scale) */
export function pieceWidth(pc = GRAFFITI.piece) { return pc.text.length * pc.cap * 0.78 * 0.5 + pc.cap * 0.25; }
/** the cones (a slalom on the drift pad, two at the plaza) and the bins: [x, z] */
export const CONES = [[29, -9.5], [29.6, -6.5], [29, -3.5], [29.6, -0.5], [-2.5, -15.5], [2.5, -15.5]];        // (a slalom on the pad's east side: the west is the drift's)
export const BINS = [[-6.6, 11.2], [9.5, -17], [13, 10]];
/** (claude/bikeprops, rules bike-props / bike-build-ramps) the loose props (viewer/bike/bikeProps.js: the cones above are
 *  knocked over then, no longer posts) and the ramps the kid builds; ?bikeprops=0 / ?bikebuild=0: off (the cones posts again) */
const PROPS_OFF = typeof location !== "undefined" && /[?&]bikeprops=0(&|$)/.test(location.search);
const BUILD_OFF = typeof location !== "undefined" && /[?&]bikebuild=0(&|$)/.test(location.search);
export const SPOT_PROPS = { on: !PROPS_OFF, build: !BUILD_OFF };
/** the trees that stand in the riding area (trunk colliders); the rest are round it, far from the lines */
export const NEAR_TREES = [[-8, 16], [12, 15], [-34, 14], [-40, -16], [-14, -16], [26.5, -25], [33, 8], [16, 24], [-30, 32], [-12, 32], [8, -24], [-24, -18]];
/** (claude/bikelight, rule lab-time-of-day) the lab's street lamps (the city's Brussels lamp, lit at dusk by the city's
 *  fixed lamp-light pool, viewer/lamps.js lampLightPool): [x, z, the point the arm leans toward]; posts are colliders.
 *  Round the plaza and the dirt line, off every line (tools/bike/lightTest.mjs: >= 2 m from every obstacle, spot,
 *  challenge step). ?biketime=old: none */
const TIME_OLD = typeof location !== "undefined" && /[?&]biketime=old(&|$)/.test(location.search);
export const SPOT_LAMPS = TIME_OLD ? [] : [[-12.5, -20.5, 2, -3], [9.5, -22.5, 2, -3], [-12.5, 14, 2, -3], [16.5, 14, 2, -3], [20, 9, 24, -4], [-20, -14, -25, -2]]
  .map(([x, z, tx, tz]) => ({ x, z, yaw: Math.atan2(-(tx - x), -(tz - z)) }));

export const BOUNDS = { x0: -120, x1: 120, z0: -100, z1: 140 };
/** (claude/bikelight, rule shadow-fit-bounded) the receivers the lab's sun shadow is fitted to (viewer/shadowFit.js):
 *  the riding area (SPOT.fine), the two rows of lab houses (south to z -46, east to x 52) and the fence; heights from
 *  the terrain - 0.5 m to + 13 m (the houses' roofs). Outside it the ground takes no sun shadow (lit, faded over the
 *  box's last 1.5 %). */
export function labShadowArea() {
  const A = { x0: -52, x1: 54, z0: -48, z1: 57, y0: Infinity, y1: -Infinity };
  for (let x = A.x0; x <= A.x1; x += 2) for (let z = A.z0; z <= A.z1; z += 2) { const h = terrainH(x, z); if (h < A.y0) A.y0 = h; if (h > A.y1) A.y1 = h; }
  A.y0 -= 0.5; A.y1 += 13;
  return A;
}
/** THE TAGGED GRIND EDGES (rule bike-grind-tagged-edges): every lab element with a grindable edge is a line here -
 *  the bench lips (the spot's + the corner's + the shelter's), the ledge, the stair block's handrail, the funbox rail and
 *  the funbox table's two side edges, the corner's flat rail / kinked rail / low wall / kerb run / planters. Nothing
 *  else grinds (a kicker deck, the manual pad, a bin, the graffiti wall: no line, no lock-on) */
export function spotEdgeLines() {
  const stairs = stairEdges(SPOT_FEATURES, spotHeight), F = P.funbox;
  return [...benchEdges(SPOT_FURNITURE), ...gardenEdges(SPOT_GARDENS), ...stairs, ...handrailEdges([stairs[0]], { side: 1 }),
    { type: EDGE.rail, pts: [[FUNBOX_RAIL.x, FUNBOX_RAIL.y, FUNBOX_RAIL.z0], [FUNBOX_RAIL.x, FUNBOX_RAIL.y, FUNBOX_RAIL.z1]], height: P.funbox.rail, width: 0.04, grind: true, mat: "steel", what: "funbox rail" },
    // (the funbox table's side edges: the bike grinds beside the box, its pegs on the edge; the ramps' edges are not)
    ...[-1, 1].map((sd) => ({ type: EDGE.ledge, pts: [[F.xc + sd * F.w / 2, F.h, F.zt0 + 0.05], [F.xc + sd * F.w / 2, F.h, F.zt1 - 0.05]], height: F.h, width: 0, grind: true, mat: "wood", what: "funbox edge" })),
    ...cornerEdgeLines()];
}
export const spotEdges = buildEdgeLayer(spotEdgeLines(), BOUNDS);
export const spotHeightRamped = withStairRamps(spotHeight, spotEdges);
/** (claude/bikepuddles, rule bike-puddles) the standing water at (x, z) -> out { water, rim, mud } (viewer/bike/bikePuddles.js):
 *  the puddles lie on the ground only (a ramp / a concrete piece over them is dry) */
export function spotPuddleAt(x, z, out) {
  if (solidAt(x, z)) { out.water = 0; out.rim = 0; out.mud = 0; return out; }
  return puddleAt(x, z, out);
}
const PW = { water: 0.5, rim: 0.5, mud: 0.5 };
/** the object form for the bike's ground query (bikePhysics groundQuery `wet`: pt.h = the water) */
const WQ = new Float64Array(2);          // (claude/bikealloc) the point, read inside its own stage
function wetQ() { if (solidAt(WQ[0], WQ[1])) { PW.water = 0; PW.rim = 0; PW.mud = 0; return; } puddleAtQ(WQ, PW); }   // (spotPuddleAt)
export const spotWetP = BIKEALLOC ? (pt) => { WQ[0] = pt.x; WQ[1] = pt.z; stage(S_wetQ); pt.h = PW.water; } : (pt) => { spotPuddleAt(pt.x, pt.z, PW); pt.h = PW.water; };
/** the ground query the bike rides (the stairs as a ramp for the wheels; the grip in the puddles) */
export const spotGround = groundQuery(spotHeightRamped, spotSurface, 0.03, PUDDLE_STATE.on ? spotWetP : null);
/** the handrail as drawn: the edge layer's rail line beside the flight */
export function handrailLine() {
  const stairs = stairEdges(SPOT_FEATURES, spotHeight);
  return handrailEdges(stairs, { side: 1 })[0].pts;
}

/** the colliders (plain lists for viewer/drive/colliders.js buildColliders) */
export function spotColliders(KIND) {
  const box = (x0, x1, z0, z1, kind, top, base = -1) => ({ rings: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]], kind, top, base });
  const polys = [];
  const Wl = P.wall;
  polys.push({ ...box(Wl.x0, Wl.x1, Wl.z - Wl.t / 2, Wl.z + Wl.t / 2, KIND.wall, Wl.h), what: "graffiti wall" });
  for (const b of SPOT_FURNITURE.benches) for (const piece of benchPieces(b)) polys.push({ ...piece, kind: KIND.furniture });
  for (const p of gardenPieces(SPOT_GARDENS)) polys.push({ rings: p.rings, kind: KIND.furniture, base: p.base, top: p.top, what: "ledge" });
  const R = FUNBOX_RAIL;
  polys.push({ ...box(R.x - 0.03, R.x + 0.03, R.z0, R.z1, KIND.furniture, R.y, P.funbox.h), what: "rail" });
  // the quarter pipe's deck back and the stair block's platform sides: walls as high as the solid there (a rider never
  // drives into a 1.5 m face of the ground sideways; a rider on top is over them)
  for (const S of SOLIDS) {
    // (round 2, owner: "ramp side panels, no open ground steps at the ramp sides": EVERY solid's sides are walls as
    // high as the solid there - a rider beside a ramp meets its side panel, never a step in the ground; a rider on it
    // is over them)
    const step = S.mat === "wood" ? 0.25 : 0.5;
    for (let s = 0; s < S.L - 1e-6; s += step) {
      let h = 0;
      for (let k = 0; k <= 4; k++) h = Math.max(h, profAt(S, Math.min(S.L, s + k * step / 4)));
      if (h < 0.12) continue;
      const za = S.z0 + S.dir * s, zb = S.z0 + S.dir * Math.min(S.L, s + step);
      // (round 3: ONE-WAY, out = the outward normal - a wheel rolling off the solid's side falls past its panel)
      polys.push({ ...box(S.x0 - 0.12, S.x0, Math.min(za, zb), Math.max(za, zb), KIND.wall, h - 0.02), what: `${S.name} side`, out: [-1, 0] }, { ...box(S.x1, S.x1 + 0.12, Math.min(za, zb), Math.max(za, zb), KIND.wall, h - 0.02), what: `${S.name} side`, out: [1, 0] });
    }
    if (S.name === "quarter pipe") polys.push({ ...box(S.x0, S.x1, S.zmax, S.zmax + 0.12, KIND.wall, profAt(S, S.L) - 0.02), what: "quarter pipe back", out: [0, 1] });
  }
  // the fence round the north and the west (beyond the lines)
  for (const f of FENCES) {
    const [ax, az, bx, bz] = f, L = hyp(bx - ax, bz - az), n = Math.ceil(L / 2);
    for (let k = 0; k < n; k++) {
      const x0 = ax + (bx - ax) * k / n, z0 = az + (bz - az) * k / n, x1 = ax + (bx - ax) * (k + 1) / n, z1 = az + (bz - az) * (k + 1) / n;
      const nx = -(z1 - z0) / (L / n) * 0.05, nz = (x1 - x0) / (L / n) * 0.05;
      polys.push({ rings: [[[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]]], kind: KIND.wall, top: spotHeight((x0 + x1) / 2, (z0 + z1) / 2) + 1.6, base: -10, what: "fence" });
    }
  }
  // (claude/bikepolish) the lab houses: the bodies and the garden walls / piers / fences are walls (the path is ground)
  { const L = labHouseLayout();
    for (const hs of L.houses) polys.push({ rings: [labCorners(hs, -hs.w / 2, hs.w / 2, -hs.d, 0)], kind: KIND.wall, top: terrainH(hs.cx, hs.cz) + hs.h, base: -10, what: "lab house" });
    for (const p of L.pieces) if (p.on == null && p.mat !== "paving") polys.push({ rings: [labCorners(p.house, p.a0, p.a1, p.b0, p.b1)], kind: KIND.wall, top: p.y1 + 0.06, base: -10, what: p.name }); }
  // (claude/biketerrain) the dressing: pallets, tyres, the trolley, the scaffold tower (top over its highest ground)
  for (const it of dressItems()) if (!it.noCollide) {
    let hi = -Infinity; for (const [x, z] of dressCorners(it)) hi = Math.max(hi, terrainH(x, z));
    polys.push({ rings: [dressCorners(it)], kind: KIND.furniture, top: hi + it.top, base: -10, what: it.kind });
  }
  // (claude/bikegrind) the street corner
  const CC = cornerColliders(KIND);
  polys.push(...CC.polys);
  const circles = [
    ...CC.circles,
    ...(SPOT_PROPS.on ? [] : CONES.map(([x, z]) => ({ x, z, r: 0.16, kind: KIND.post }))),
    ...BINS.map(([x, z]) => ({ x, z, r: 0.3, kind: KIND.post })),
    ...NEAR_TREES.map(([x, z]) => ({ x, z, r: 0.3, kind: KIND.tree })),
    ...(TERRAIN_STATE.on ? YOUNG_TREES.map(([x, z]) => ({ x, z, r: 0.14, kind: KIND.tree })) : []),
    ...SPOT_LAMPS.map(({ x, z }) => ({ x, z, r: 0.2, kind: KIND.post })),
  ];
  // (round 3) the one-way pieces' outward normals, per polygon (0, 0: an ordinary piece): set as col.oneWay on the
  // built set (bikeEnv.js) - withOneWay below
  const oneWay = new Float32Array(polys.length * 2);
  polys.forEach((p, i) => { if (p.out) { oneWay[i * 2] = p.out[0]; oneWay[i * 2 + 1] = p.out[1]; } });
  return { polys, circles, bounds: BOUNDS, oneWay };
}
/** a built collider set with the spot's one-way pieces marked (bikeEnv.js reads col.oneWay) */
export function withOneWay(col, CL) { col.oneWay = CL.oneWay; return col; }
/** the fence lines [ax, az, bx, bz] (a wooden board fence: the north behind the hill, the west behind the pump track) */
export const FENCES = fencesWithGap([[-46, 53, 42, 53], [-46, -26, -46, 53]]);

// ---------------------------------------------------------------- (claude/bikepolish) THE LAB HOUSES
// Owner 2026-12-02 ("finish the bike lab before the bike goes into the city"): the spot's edges felt empty. Two short rows
// of Brussels terraces just outside the riding area (the south behind the graffiti wall, the east behind the drift pad),
// each house with its front garden: a low brick wall with a bluestone coping, brick piers at the gate and at every party
// line, a board fence between the gardens, a concrete path to the door. Pure data here (the colliders, the checks);
// viewer/bike/bikeSpotMeshes.js draws them with the far terraces' builder (houseGeo / houseDetails: body, roof, cornice,
// chimneys, dormers) and closed rounded boxes for the garden pieces: every piece sunk into the ground (8 cm) or into what
// carries it (5 mm), no coplanar face (a wall runs INTO a pier: the pier wider and taller). ?labhouses=0: none.
// Kept out of the riding lines (tools/bike/labHousesTest.mjs: >= 4 m from every obstacle, spot, challenge step / gate).
const LH_OFF = typeof location !== "undefined" && /[?&]labhouses=0(&|$)/.test(location.search);
export const LAB_HOUSES = { on: !LH_OFF, garden: 3.0 };
const lrnd = (k) => { const v = Math.sin(k * 91.7 + 17.3) * 43758.5453; return v - Math.floor(v); };
/** the rows: start (x, z), along (ux, uz), the facade's normal (nx, nz) toward the spot, the number of houses */
const LAB_ROWS = [
  { x: -40, z: -34, ux: 1, uz: 0, nx: 0, nz: 1, n: 7, k0: 600 },
  { x: 40, z: -20, ux: 0, uz: 1, nx: -1, nz: 0, n: 6, k0: 700 },
];
let LAB_CACHE = null;
/** -> { houses: [plan entries as viewer/bike/bikeSpotMeshes.js housePlan's], pieces: [{ mat, name, house, a0, a1, b0, b1,
 *  y0, y1, on }] }: a along the row (0 = the house's middle), b out of the facade toward the spot (the garden), y absolute;
 *  on = the index of the piece it stands on (null: the ground). Built once; LAB_HOUSES.on = false: empty. */
export function labHouseLayout(fresh = false) {
  if (LAB_CACHE && !fresh) return LAB_CACHE;
  const houses = [], pieces = [];
  if (!LAB_HOUSES.on) return (LAB_CACHE = { houses, pieces });
  const G = LAB_HOUSES.garden;
  for (const r of LAB_ROWS) {
    let s = 0;
    for (let i = 0; i < r.n; i++) {
      const k = r.k0 + i, w = 5.4 + lrnd(k) * 2.2, floors = 2 + (lrnd(k * 1.7 + 50) < 0.5 ? 0 : 1);
      const cx = r.x + r.ux * (s + w / 2), cz = r.z + r.uz * (s + w / 2);
      houses.push({ cx, cz, ux: r.ux, uz: r.uz, nx: r.nx, nz: r.nz, w, d: 9 + lrnd(k + 3) * 1.5, floors, h: floors * 3.0 + 0.6, seed: lrnd(k + 77), roof: lrnd(k + 31), lab: true, row: r.k0 });
      s += w;
    }
  }
  const gy = (hs, a, b) => terrainH(hs.cx + hs.ux * a + hs.nx * b, hs.cz + hs.uz * a + hs.nz * b);
  const lowAt = (hs, a0, a1, b0, b1) => Math.min(gy(hs, a0, b0), gy(hs, a1, b0), gy(hs, a0, b1), gy(hs, a1, b1), gy(hs, (a0 + a1) / 2, (b0 + b1) / 2));
  const highAt = (hs, a0, a1, b0, b1) => Math.max(gy(hs, a0, b0), gy(hs, a1, b0), gy(hs, a0, b1), gy(hs, a1, b1), gy(hs, (a0 + a1) / 2, (b0 + b1) / 2));
  const box = (mat, name, hs, a0, a1, b0, b1, top, on = null, y0 = null) => {
    pieces.push({ mat, name, house: hs, a0, a1, b0, b1, y0: y0 ?? lowAt(hs, a0, a1, b0, b1) - 0.08, y1: top, on });
    return pieces.length - 1;
  };
  const WALL = 0.68, PIER = 0.92, WT = 0.24, PS = 0.38, wb = G - 0.2;       // (the front wall's line: wb out of the facade)
  houses.forEach((hs, i) => {
    const hw = hs.w / 2, ag = -hw + 1.3, gap = 0.55, base = highAt(hs, -hw, hw, wb - 0.2, wb + 0.2);
    const first = i === 0 || houses[i - 1].row !== hs.row, last = i + 1 === houses.length || houses[i + 1].row !== hs.row;
    // (the gate piers 8 cm taller than the party piers: a short wall run between them, never two caps at one height)
    const pier = (a, up = 0) => { const p = box("brick", "garden pier", hs, a - PS / 2, a + PS / 2, wb - PS / 2, wb + PS / 2, base + PIER + up); box("bluestone", "pier cap", hs, a - PS / 2 - 0.03, a + PS / 2 + 0.03, wb - PS / 2 - 0.03, wb + PS / 2 + 0.03, base + PIER + up + 0.06, p, base + PIER + up - 0.005); };
    const wall = (a0, a1) => { if (a1 - a0 < 0.05) return; const w0 = box("brick", "garden wall", hs, a0, a1, wb - WT / 2, wb + WT / 2, base + WALL); box("bluestone", "wall coping", hs, a0 + 0.005, a1 - 0.005, wb - WT / 2 - 0.03, wb + WT / 2 + 0.03, base + WALL + 0.055, w0, base + WALL - 0.005); };
    // piers: at the row's first party line, at every house's right party line, either side of the gate
    if (first) pier(-hw);
    pier(hw); pier(ag - gap - PS / 2, 0.08); pier(ag + gap + PS / 2, 0.08);
    // the wall between them (each run ends 2 cm inside its piers)
    wall(-hw + PS / 2 - 0.02, ag - gap - PS + 0.02); wall(ag + gap + PS - 0.02, hw - PS / 2 + 0.02);
    // the path from the gate to the door (8 cm thick, its top 3 cm over the grass)
    const pl = lowAt(hs, ag - 0.5, ag + 0.5, 0, wb + 0.3);
    // (5 cm narrower than the gate each side and sunk 3 cm into the facade: never coplanar with a pier or the body)
    box("paving", "garden path", hs, ag - 0.5, ag + 0.5, -0.03, wb + WT / 2 + 0.18, pl + 0.03, null, pl - 0.05);
    // the board fence between this garden and the next (from the facade, sunk 3 cm into it, to the pier) + its post
    if (!last) {
      const fh = highAt(hs, hw - 0.03, hw + 0.03, 0, wb) + 1.1;
      box("fencepost", "garden fence post", hs, hw - 0.045, hw + 0.045, 0.5, 0.59, fh + 0.05);
      box("fence", "garden fence", hs, hw - 0.018, hw + 0.018, -0.03, wb - PS / 2 + 0.02, fh);
    }
  });
  return (LAB_CACHE = { houses, pieces });
}
/** a piece's / a house's plan corners [x, z] x 4 in the house's frame (a along the row, b out of the facade) */
export function labCorners(hs, a0, a1, b0, b1) {
  const at = (a, b) => [hs.cx + hs.ux * a + hs.nx * b, hs.cz + hs.uz * a + hs.nz * b];
  return [at(a0, b0), at(a1, b0), at(a1, b1), at(a0, b1)];
}
/** is (x, z) inside a lab house's body / a garden piece, grown by pad m? (the grass raster leaves them out) */
export function labHouseAt(x, z, pad = 0) {
  const L = labHouseLayout();
  const inside = (hs, a0, a1, b0, b1) => { const dx = x - hs.cx, dz = z - hs.cz, a = dx * hs.ux + dz * hs.uz, b = dx * hs.nx + dz * hs.nz; return a > a0 - pad && a < a1 + pad && b > b0 - pad && b < b1 + pad; };
  for (const hs of L.houses) if (inside(hs, -hs.w / 2, hs.w / 2, -hs.d, 0)) return true;
  for (const p of L.pieces) if (inside(p.house, p.a0, p.a1, p.b0, p.b1)) return true;
  return false;
}

/** the spots: [x, z, heading, speed m/s] (the panel's menu, keys 1-9 / N / B) */
export const SPOT_SPOTS = {
  "start": [0, -16, 0, 0],
  "funbox + rail": [P.funbox.xc - 0.3, -14, 0, 5],
  "quarter pipe": [P.qp.xc - 2.8, P.qp.foot - 10, 0, 7],
  "ledge": [P.ledge.x - 0.45, P.ledge.z0 - 6, 0, 4],
  "manual pad": [P.pad.xc - 0.8, P.pad.z0 - 2, 0, 4.5],
  "stairs + handrail": [P.stairs.xc, P.stairs.z0 - 3.5, 0, 3.5],
  "kicker": [P.kickers[0].xc, P.kickers[0].z0 - 2.4, 0, P.kickers[0].v],
  "small kicker": [P.kickers[1].xc, P.kickers[1].z0 - 6, 0, P.kickers[1].v],
  "pump track": [PT.ax + 2, PT.z - PT.R, Math.PI / 2, 4],
  "table jump": [TB.xc, TB.z0 + 1.2, Math.PI, 5.5],
  "whoops": [WH.xc, WH.z0 - 0.7, 0, 5],
  "berm": [WH.xc, WH.z1 + 0.3, 0, 5],
  "hill": [HL.x, HL.z - HL.rz - 3, 0, 4],
  "drift pad": [P.drift.x - 6, P.drift.z - 9, 0.6, 6],
  ...CORNER_SPOTS,
  // (claude/biketerrain) the new ground: the jump loop (from its west berm, eastbound over the tabletop and the double),
  // its rollers (westbound), the bump trail into the bowl, the DIY kickers
  ...(TERRAIN_STATE.on ? {
    "dirt jumps": [TERRAIN.loop.ax - 0.5, TERRAIN.loop.z + TERRAIN.loop.R, Math.PI / 2, 6.2],
    "rollers": [TERRAIN.loop.bx + 0.5, TERRAIN.loop.z - TERRAIN.loop.R, -Math.PI / 2, 5],
    "bump trail": [TERRAIN.trail.ax - 0.9 * Math.sin(Math.atan2(TERRAIN.trail.ux, TERRAIN.trail.uz)), TERRAIN.trail.az - 0.9 * Math.cos(Math.atan2(TERRAIN.trail.ux, TERRAIN.trail.uz)), Math.atan2(TERRAIN.trail.ux, TERRAIN.trail.uz), 5],
    "diy kickers": [TERRAIN.diy.kickers[0].xc, TERRAIN.diy.kickers[0].z0 - 6, 0, 5.2],
  } : {}),
};
void JUMPS;
