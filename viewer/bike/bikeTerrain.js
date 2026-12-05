// THE BIKE LAB'S TERRAIN + DRESSING (claude/biketerrain 2026-12-03, rule bike-terrain-one-field; owner: GTA bike-park
// screenshots as MOOD only - "the terrain goes up and down, dirt bumps, berms, DIY plywood ramps with paint, graffiti and
// wear, scaffolding, rails, overgrown edges, puddles". Never a copy: an ORIGINAL Uccle / Dieweg-style DIY spot - a
// Brussels-suburb waste ground at a park edge, dug and built by the kids of the 90s.)
//
// Pure JS (no three). ONE height field, read by everything (the same idea as bikePuddles.js' puddleField):
//   terrainExtra(x, z)  the new relief, ADDED by viewer/bike/bikeSpot.js terrainH - so the bike's ground query
//                       (spotHeight -> groundQuery), the drawn ground grid (bikeSpotMeshes.js groundGrids), the grass
//                       blades' groundAt, the trees, the lamps, the fence and every dressing item all read the SAME number
//   terrainPaint(x, z)  the dirt it lays down (the jump loop, the bump trail, the bowl's floor, the DIY patch, the desire
//                       path to the fence gap): spotPaint's dirt weight -> the shader's layers, the surface the bike feels
//   wildness(x, z)      0 mown .. 1 overgrown: the tall-grass / weed clump raster (the edges, the banks, the fences)
// The features (x east, z north; the plaza x -10..14, z -18..12 is untouched, every new feature in the open grass round it):
//   the jump loop   NW (x -45..-12, z 36..51): a dirt stadium like the pump track - two banked berms (1.3 m) at its ends,
//                   a tabletop + a double (filled gap, rollable) eastbound on the north straight, rollers westbound
//   the bump trail  NE, from the plaza's corner to the bowl: five rolling dirt bumps (25 cm, 3.7 m apart)
//   the bowl        NE (31, 38): a gentle grassy dip (1.3 m, ~16 deg at its steepest), a soft rim, a worn dirt floor
//   the banks       grass banks rising 1.2-1.4 m to the north / west fences (the fence on the crest), back to 0 at the
//                   fine grid's border (the far grid meets it level: no crack)
//   the verge       (bikeSpot.js, it owns the plaza's outline) the grass 5 cm under the asphalt's crumbled edge, eased
//                   over 0.8 m and back over 3-5 m: a soft height + a dirt verge, never a stair-step
//   the DIY patch   two weathered plywood kickers with paint and tags on a dirt patch north of the hill (SOLIDS in
//                   bikeSpot.js: rideable, side panels, the same profile drawn and ridden)
// The dressing (DRESS): pallets, tyres, a shopping trolley, a scaffold tower, litter cans, a fallen fence board, young
// trees, weed clumps (tall grass, nettles, brambles) - each with its foot on the ground (bikeSpotMeshes.js sinks every
// piece 2-8 cm under the LOWEST ground of its footprint: the joins rule) and its collider where a bike can hit it.
// ?biketerrain=old: none of it (the flat lab ground, the old fence, no dressing) - features.js row biketerrain.

import { stage, stageId } from "./bikeAlloc.js";
// (claude/bikealloc) the stages' ids (bikeAlloc.js stage: called by id, never inlined into a caller)
const S_eLoop = stageId(eLoop), S_eTrail = stageId(eTrail), S_eBowl = stageId(eBowl), S_eBanks = stageId(eBanks), S_vnoiseS = stageId(vnoiseS), S_tpLoop = stageId(tpLoop), S_tpTrail = stageId(tpTrail), S_tpBowl = stageId(tpBowl), S_tpLine = stageId(tpLine), S_tpDiy = stageId(tpDiy), S_tpPaths = stageId(tpPaths), S_jumpS = stageId(jumpS), S_rollerS = stageId(rollerS);

const OLD = (typeof location !== "undefined" && /[?&]biketerrain=old(&|$)/.test(location.search)) || (typeof process !== "undefined" && process.env?.BIKETERRAIN_OLD === "1");
/** the switch (node tests flip `on` and rebuild through their own child process) */
export const TERRAIN_STATE = { on: !OLD };

const D = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hyp = (a, b) => Math.sqrt(a * a + b * b);

export const TERRAIN = {
  // the jump loop: the axis ax..bx at z, the turn radius R (to the track's middle), the track's width w, its base (a
  // raised dirt bed), the berms' outer height; the north straight runs EAST (the jumps), the south one WEST (rollers)
  loop: { ax: -37, bx: -19, z: 43.5, R: 3.6, w: 3.0, base: 0.1, berm: 1.3, rollAmp: 0.2, rollLambda: 3.6, rollS0: 1.6, rollS1: 16.6 },
  // the jumps along the north straight (s = x - ax): a tabletop, then a double whose gap is filled to a trough. Every
  // kink of the profile (the lips, the trough's corners, the landing's face and deck) sits ON the drawn grid's 0.25 m
  // lines (ax is on one): the drawn triangles bend exactly where the ridden profile does (no lip 5-8 cm off the picture)
  // (the tabletop's lip ROUNDED - a convex fillet of radius Rc: a beginner rolls it without the wheels catching a kink;
  // the double's lip sharp (it throws), its back face and the landing's face gentle (~23 deg): casing it is a bump, not
  // a wall)
  table: { lipAt: 4.25, h: 0.5, lip: 27, Rc: 0.9, top: 2.0, down: 2.2 },
  double: { lipAt: 12.25, h: 0.75, lip: 29, back: 0.75, trough: 0.45, gap: 0.5, land: 0.7, face: 0.5, deck: 0.25, down: 2.6 },
  // the bump trail (A -> B, rolling bumps across 2.4 m), the bowl (centre, radius, flat floor, depth, its rim)
  trail: { ax: 19.5, az: 13.5, bx: 27.35, bz: 30.2, hw: 1.2, side: 1.3, amp: 0.25, n: 5 },
  bowl: { x: 31, z: 38, R: 7, flat: 1.6, depth: 1.0, rim: 0.25, rimW: 1.6 },
  // the banks: north (rising from z0 to the crest at the fence, back to 0 at z1 = the fine grid's edge - 0.25), west
  north: { z0: 48.2, crest: 53, z1: 55.75, h: 1.35, xIn0: -47.75, xIn1: -46, xOut0: 40.5, xOut1: 43.75 },
  west: { x0: -41.5, crest: -46, x1: -47.75, h: 1.15, zIn0: -26, zIn1: -19 },
  // the DIY patch (dirt) and its two kickers (bikeSpot.js makes them SOLIDS; paint 1 / 2 = their deck paint + tag)
  diy: { x0: 8.4, x1: 17.6, z0: 35.5, z1: 45.5, r: 1.6,
    kickers: [
      { name: "diy kicker", xc: 11, w: 1.3, z0: 38.5, h: 0.55, lip: 33, paint: 1 },
      { name: "diy kicker small", xc: 15, w: 1.2, z0: 39.5, h: 0.38, lip: 28, paint: 2 },
    ] },
  // the fence gap (the north fence, a kids' shortcut) + the desire path to it from the hill
  gap: { x0: 3.0, x1: 4.6 },
};
const L = TERRAIN.loop;
{
  for (const J of [TERRAIN.table, TERRAIN.double]) {
    const a = J.lip * D, fr = J.Rc ? J.Rc * (1 - Math.cos(a)) : 0, fl = J.Rc ? J.Rc * Math.sin(a) : 0;
    J.R = (J.h - fr) / (1 - Math.cos(a)); J.run = J.R * Math.sin(a); J.fl = fl; J.fr = fr;
    J.lipS = J.lipAt; J.s0 = J.lipAt - fl - J.run;            // (the concave arc, then the fillet up to the top at lipAt)
  }
}
{ const T = TERRAIN.trail; T.dx = T.bx - T.ax; T.dz = T.bz - T.az; T.L = hyp(T.dx, T.dz); T.ux = T.dx / T.L; T.uz = T.dz / T.L; T.lambda = T.L / T.n; }

/** a concave take-off arc (radius R) from s0 -> its height (0 before) */
const arcUp = (J, s) => {
  const t = s - J.s0;
  if (t <= 0) return 0;
  if (t < J.run) return J.R - Math.sqrt(J.R * J.R - t * t);
  if (!J.Rc) return J.h;
  // the fillet: a convex arc from the take-off's angle to flat at the top (centre Rc under the top, at s = lipAt)
  const u = Math.min(J.lipS - s, J.fl);
  return J.h - (J.Rc - Math.sqrt(J.Rc * J.Rc - u * u));
};
/** THE JUMP LINE's profile along the north straight (s = x - ax; m): the tabletop, then the double */
export function jumpProfile(s) {
  const T = TERRAIN.table, B = TERRAIN.double;
  if (s < B.s0) {
    if (s <= T.lipS) return arcUp(T, s);
    if (s <= T.lipS + T.top) return T.h - 0.02 * (s - T.lipS) / T.top;           // (the table falls 2 cm: it drains)
    return (T.h - 0.02) * (1 - sstep(0, 1, (s - T.lipS - T.top) / T.down));
  }
  if (s <= B.lipS) return arcUp(B, s);
  let a = B.lipS;
  if (s <= a + B.back) return B.h + (B.trough - B.h) * (s - a) / B.back;       // the take-off's back face
  a += B.back;
  if (s <= a + B.gap) return B.trough;                                           // the filled gap (rollable)
  a += B.gap;
  if (s <= a + B.face) return B.trough + (B.land - B.trough) * (s - a) / B.face; // the landing's front face
  a += B.face;
  if (s <= a + B.deck) return B.land;
  a += B.deck;
  return B.land * (1 - sstep(0, 1, (s - a) / B.down));                           // the landing
}
/** the landing's start (s) and the lips (for the spots, the test) */
export const JUMPS = (() => { const B = TERRAIN.double, T = TERRAIN.table; return { tableLip: T.lipS, tableEnd: T.lipS + T.top + T.down, doubleLip: B.lipS, landDeck: B.lipS + B.back + B.gap + B.face, end: B.lipS + B.back + B.gap + B.face + B.deck + B.down }; })();
const rollerAt = (s) => {
  if (s <= L.rollS0 || s >= L.rollS1) return 0;
  return L.rollAmp * 0.5 * (1 - Math.cos(2 * Math.PI * (s - L.rollS0) / L.rollLambda)) * sstep(L.rollS0, L.rollS0 + 1, s) * (1 - sstep(L.rollS1 - 1, L.rollS1, s));
};
const LOOP_M = L.R + L.w / 2 + 2.2;
/** the jump loop's height (0 outside its box) */
function loopH(x, z) {
  if (x < L.ax - LOOP_M || x > L.bx + LOOP_M || z < L.z - LOOP_M || z > L.z + LOOP_M) return 0;
  const t = clamp((x - L.ax) / (L.bx - L.ax), 0, 1), px = L.ax + (L.bx - L.ax) * t;
  const dx = x - px, dz = z - L.z, d = hyp(dx, dz), u = d - L.R, hw = L.w / 2;
  const ang = t <= 0 || t >= 1 ? Math.atan2(Math.abs(dx), Math.abs(dz)) : 0, bw = sstep(0, 35 * D, ang);
  const s = x - L.ax;
  const line = (1 - bw) * (dz >= 0 ? jumpProfile(s) : rollerAt(s));
  // (no closure: this runs every physics step - allocation-free)
  if (u >= -hw && u <= hw) return loopSurf(u, bw, line);
  if (u > hw) return loopSurf(hw, bw, line) * (1 - sstep(hw, hw + 2.0, u));
  return loopSurf(-hw, bw, line) * (1 - sstep(-hw, -hw - 1.5, u));
}
function loopSurf(uu, bw, line) { const a = clamp((uu + L.w / 2) / L.w, 0, 1); return L.base + L.berm * a * a * bw + line; }
/** the bump trail: rolling bumps along A -> B */
function trailH(x, z) {
  const T = TERRAIN.trail, rx = x - T.ax, rz = z - T.az, s = rx * T.ux + rz * T.uz, q = Math.abs(rx * T.uz - rz * T.ux);
  if (s <= 0 || s >= T.L || q >= T.hw + T.side) return 0;
  return T.amp * 0.5 * (1 - Math.cos(2 * Math.PI * s / T.lambda)) * (1 - sstep(T.hw, T.hw + T.side, q));
}
/** the bowl: a cosine dip to a flat floor, a soft rim round it */
function bowlH(x, z) {
  const B = TERRAIN.bowl, r = hyp(x - B.x, z - B.z);
  if (r >= B.R + B.rimW) return 0;
  const u = clamp((r - B.flat) / (B.R - B.flat), 0, 1);
  const dip = -B.depth * 0.5 * (1 + Math.cos(Math.PI * u));
  const rim = B.rim * 0.5 * (1 + Math.cos(Math.PI * clamp((r - B.R) / B.rimW, -1, 1)));
  return dip + rim;
}
/** a bank: smooth up from a to the crest, smooth down to b (a < crest < b or a > crest > b) */
const bank = (v, a, c, b) => ((v - a) * (c - a) <= 0 ? 0 : (v - c) * (c - a) <= 0 ? sstep(a, c, v) : 1 - sstep(c, b, v));
function banksH(x, z) {
  const N = TERRAIN.north, W = TERRAIN.west;
  const n = z > N.z0 ? N.h * bank(z, N.z0, N.crest, N.z1) * sstep(N.xIn0, N.xIn1, x) * (1 - sstep(N.xOut0, N.xOut1, x)) : 0;
  const w = x < W.x0 ? W.h * bank(x, W.x0, W.crest, W.x1) * sstep(W.zIn0, W.zIn1, z) * (1 - sstep(N.crest, N.z1, z)) : 0;
  return n > w ? n : w;
}
/** THE NEW RELIEF (m, added to the lab's terrain; 0 with ?biketerrain=old) -> out[k] (a Float64Array: no boxed double
 *  crosses the call - the physics' and the fx' steps stay allocation-free) */
export function terrainExtraInto(x, z, out, k = 0) {
  out[k] = 0;
  if (!TERRAIN_STATE.on) return;
  // (the plaza, the street corner, the pump track, the drift pad: none of it - an early 0, no call; the trail starts at
  // z 12.4, the loop / bowl / banks further out)
  if (z < 11 && x > TERRAIN.west.x0) return;
  out[k] = loopH(x, z) + trailH(x, z) + bowlH(x, z) + banksH(x, z);
}
const EX = new Float64Array(1);
/** the same as a number (the tests, the dressing's placement) */
export function terrainExtra(x, z) { terrainExtraInto(x, z, EX, 0); return EX[0]; }
// (claude/bikealloc, rule bike-lookups-no-garbage) the same relief with the point read from Q[0], Q[1]: each feature in
// its own small stage (its helpers inline there), the point and the result through a scratch - no double crosses a call
const EQ = new Float64Array(6);          // [x, z, loop, trail, bowl, banks]
// (loopH written out here: its jump line / rollers through their own stages - jumpProfile and two arcUps spent its budget)
const JQ = new Float64Array(2);          // [s, the line's height]
function jumpS() { JQ[1] = jumpProfile(JQ[0]); }
function rollerS() { JQ[1] = rollerAt(JQ[0]); }
function eLoop() {
  const x = EQ[0], z = EQ[1];
  if (x < L.ax - LOOP_M || x > L.bx + LOOP_M || z < L.z - LOOP_M || z > L.z + LOOP_M) { EQ[2] = 0; return; }
  const t = clamp((x - L.ax) / (L.bx - L.ax), 0, 1), px = L.ax + (L.bx - L.ax) * t;
  const dx = x - px, dz = z - L.z, d = hyp(dx, dz), u = d - L.R, hw = L.w / 2;
  const ang = t <= 0 || t >= 1 ? Math.atan2(Math.abs(dx), Math.abs(dz)) : 0, bw = sstep(0, 35 * D, ang);
  const s = x - L.ax;
  JQ[0] = s; stage(dz >= 0 ? S_jumpS : S_rollerS);
  const line = (1 - bw) * JQ[1];
  if (u >= -hw && u <= hw) { EQ[2] = loopSurf(u, bw, line); return; }
  if (u > hw) { EQ[2] = loopSurf(hw, bw, line) * (1 - sstep(hw, hw + 2.0, u)); return; }
  EQ[2] = loopSurf(-hw, bw, line) * (1 - sstep(-hw, -hw - 1.5, u));
}
function eTrail() { EQ[3] = trailH(EQ[0], EQ[1]); }
function eBowl() { EQ[4] = bowlH(EQ[0], EQ[1]); }
function eBanks() { EQ[5] = banksH(EQ[0], EQ[1]); }
export function terrainExtraQ(Q, out, k) {
  out[k] = 0;
  if (!TERRAIN_STATE.on) return;
  const x = Q[0], z = Q[1];
  if (z < 11 && x > TERRAIN.west.x0) return;
  EQ[0] = x; EQ[1] = z; stage(S_eLoop); stage(S_eTrail); stage(S_eBowl); stage(S_eBanks);
  out[k] = EQ[2] + EQ[3] + EQ[4] + EQ[5];
}

// ---------------------------------------------------------------- the paint (dirt) and the wild edges
const vh = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, uu = u * u * (3 - 2 * u), vv = v * v * (3 - 2 * v);
  const a = vh(i, j), b = vh(i + 1, j), c = vh(i, j + 1), d = vh(i + 1, j + 1);
  return a + (b - a) * uu + (c - a) * vv + (a - b - c + d) * uu * vv;
}
const ragged = (x, z, amp) => (vnoise(x * 0.35 + 3.1, z * 0.35) - 0.5) * amp * 2 + (vnoise(x * 1.3 + 9, z * 1.3) - 0.5) * amp * 0.6;
// (claude/bikealloc) the noise through its own stage: vnoise (209 bytecodes + its 4 hashes) no longer spends the
// caller's inlining budget; raggedN is the same expression as ragged around it
const NZ = new Float64Array(3);
function vnoiseS() { NZ[2] = vnoise(NZ[0], NZ[1]); }
const vnoiseN = (x, z) => { NZ[0] = x; NZ[1] = z; stage(S_vnoiseS); return NZ[2]; };
const raggedN = (x, z, amp) => (vnoiseN(x * 0.35 + 3.1, z * 0.35) - 0.5) * amp * 2 + (vnoiseN(x * 1.3 + 9, z * 1.3) - 0.5) * amp * 0.6;
const sdRect = (x, z, x0, x1, z0, z1, r = 0) => {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2 - r, hz = (z1 - z0) / 2 - r;
  const qx = Math.abs(x - cx) - hx, qz = Math.abs(z - cz) - hz;
  return hyp(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
};
const sdSeg = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1); return hyp(x - ax - dx * t, z - az - dz * t); };
/** the dirt the new features lay down, 0..1 (soft over ~1 m, ragged: no straight edge, no stair-step) */
export function terrainPaint(x, z) {
  if (!TERRAIN_STATE.on || z < 9.5) return 0;            // (nothing south of the trail's foot: an early 0)
  let dirt = 0;
  if (x > L.ax - LOOP_M - 2 && x < L.bx + LOOP_M + 2 && z > L.z - LOOP_M - 2 && z < L.z + LOOP_M + 2) {
    const t = clamp((x - L.ax) / (L.bx - L.ax), 0, 1), d = hyp(x - (L.ax + (L.bx - L.ax) * t), z - L.z), u = Math.abs(d - L.R);
    dirt = Math.max(dirt, 1 - sstep(L.w / 2 + 1.3, L.w / 2 + 2.5, u + ragged(x, z, 0.5)));
  }
  const T = TERRAIN.trail;
  dirt = Math.max(dirt, 1 - sstep(T.hw + 0.5, T.hw + 1.5, sdSeg(x, z, T.ax, T.az, T.bx, T.bz) + ragged(x, z, 0.45)));
  const B = TERRAIN.bowl, rb = hyp(x - B.x, z - B.z);
  dirt = Math.max(dirt, 1 - sstep(B.flat + 0.6, B.flat + 2.2, rb + ragged(x, z, 0.6)));
  // (the trail's worn line carries on through the bowl and out over its far rim: where the wheels go)
  dirt = Math.max(dirt, 1 - sstep(0.55, 1.1, sdSeg(x, z, T.bx, T.bz, B.x + T.ux * (B.R + 1.5), B.z + T.uz * (B.R + 1.5)) + ragged(x, z, 0.25)));
  const Dp = TERRAIN.diy;
  dirt = Math.max(dirt, 1 - sstep(-0.4, 0.7, sdRect(x, z, Dp.x0, Dp.x1, Dp.z0, Dp.z1, Dp.r) + ragged(x, z, 0.7)));
  // desire paths: the hill top -> the DIY patch -> the fence gap; the jump loop's west end -> the pump track
  const g = TERRAIN.gap, gx = (g.x0 + g.x1) / 2;
  const path = Math.min(sdSeg(x, z, 4, 30, 10, 37), sdSeg(x, z, 10, 45, gx, 52.6), sdSeg(x, z, -22, 36.5, -22, 34));
  dirt = Math.max(dirt, 1 - sstep(0.4, 0.95, path + ragged(x, z, 0.22)));
  return dirt;
}
// (claude/bikealloc) terrainPaint staged: the point in Q[0], Q[1] -> Q[2] (the same expressions, one stage each)
const PT = new Float64Array(3);          // [x, z, dirt]
function tpLoop() {
  const x = PT[0], z = PT[1];
  if (x > L.ax - LOOP_M - 2 && x < L.bx + LOOP_M + 2 && z > L.z - LOOP_M - 2 && z < L.z + LOOP_M + 2) {
    const t = clamp((x - L.ax) / (L.bx - L.ax), 0, 1), d = hyp(x - (L.ax + (L.bx - L.ax) * t), z - L.z), u = Math.abs(d - L.R);
    PT[2] = Math.max(PT[2], 1 - sstep(L.w / 2 + 1.3, L.w / 2 + 2.5, u + raggedN(x, z, 0.5)));
  }
}
function tpTrail() { const x = PT[0], z = PT[1], T = TERRAIN.trail; PT[2] = Math.max(PT[2], 1 - sstep(T.hw + 0.5, T.hw + 1.5, sdSeg(x, z, T.ax, T.az, T.bx, T.bz) + raggedN(x, z, 0.45))); }
function tpBowl() { const x = PT[0], z = PT[1], B = TERRAIN.bowl, rb = hyp(x - B.x, z - B.z); PT[2] = Math.max(PT[2], 1 - sstep(B.flat + 0.6, B.flat + 2.2, rb + raggedN(x, z, 0.6))); }
function tpLine() {
  const x = PT[0], z = PT[1], T = TERRAIN.trail, B = TERRAIN.bowl;
  PT[2] = Math.max(PT[2], 1 - sstep(0.55, 1.1, sdSeg(x, z, T.bx, T.bz, B.x + T.ux * (B.R + 1.5), B.z + T.uz * (B.R + 1.5)) + raggedN(x, z, 0.25)));
}
function tpDiy() { const x = PT[0], z = PT[1], Dp = TERRAIN.diy; PT[2] = Math.max(PT[2], 1 - sstep(-0.4, 0.7, sdRect(x, z, Dp.x0, Dp.x1, Dp.z0, Dp.z1, Dp.r) + raggedN(x, z, 0.7))); }
function tpPaths() {
  const x = PT[0], z = PT[1], g = TERRAIN.gap, gx = (g.x0 + g.x1) / 2;
  const path = Math.min(sdSeg(x, z, 4, 30, 10, 37), sdSeg(x, z, 10, 45, gx, 52.6), sdSeg(x, z, -22, 36.5, -22, 34));
  PT[2] = Math.max(PT[2], 1 - sstep(0.4, 0.95, path + raggedN(x, z, 0.22)));
}
export function terrainPaintQ(Q) {
  const x = Q[0], z = Q[1];
  if (!TERRAIN_STATE.on || z < 9.5) { Q[2] = 0; return; }
  PT[0] = x; PT[1] = z; PT[2] = 0;
  stage(S_tpLoop); stage(S_tpTrail); stage(S_tpBowl); stage(S_tpLine); stage(S_tpDiy); stage(S_tpPaths);
  Q[2] = PT[2];
}
/** 0 mown .. 1 overgrown: the banks, the fences' feet, the fine area's outer ring, the bowl's outer rim, round the
 *  young trees (the grass blades' length / dryness / flowers and where the weed clumps grow) */
export function wildness(x, z) {
  if (!TERRAIN_STATE.on) return 0;
  const N = TERRAIN.north, W = TERRAIN.west;
  let w = Math.max(sstep(N.z0 - 2, N.z0 + 2, z), sstep(W.x0 + 2, W.x0 - 2, x), sstep(37, 42, x) * sstep(18, 24, z));
  const B = TERRAIN.bowl, rb = hyp(x - B.x, z - B.z);
  w = Math.max(w, (1 - sstep(0.8, 2.2, Math.abs(rb - (B.R + B.rimW + 0.8)))) * 0.75);
  for (const t of YOUNG_TREES) w = Math.max(w, 1 - sstep(1.2, 3.2, hyp(x - t[0], z - t[1])));
  return clamp(w + (vnoise(x * 0.25, z * 0.25 + 40) - 0.5) * 0.5, 0, 1);
}

// ---------------------------------------------------------------- the dressing (data; bikeSpotMeshes.js draws it)
/** young trees on the banks (the lab's stylised trees at 4-6 m: the same instanced field, colliders) [x, z, height] */
export const YOUNG_TREES = [[-43.4, 30, 5.2], [-44, 8, 4.4], [-43.2, -14, 5.8], [-31, 51.2, 4.8], [-7, 51, 5.5], [16, 51.6, 4.6], [35.5, 50.4, 5.0], [41, 32, 5.6], [24.5, 49.2, 4.2]];
/** the dressing items: [kind, x, z, yaw, opt] (kinds: pallets n, tyres n (a stack), trolley, scaffold, board (a fallen
 *  fence board), cans: [[x, z, yaw], ...]) */
export const DRESS_ITEMS = [
  ["pallets", 18.9, 44.2, 0.32, { n: 3 }],
  ["pallets", 8.6, 42.6, -0.2, { n: 2 }],
  ["tyres", -41.6, 37.2, 0, { n: 3 }],
  ["tyres", 17.6, 37.0, 0, { n: 2 }],
  ["tyres", 26.6, 46.0, 0, { n: 1 }],
  ["trolley", 22.4, 43.6, 0.75, {}],
  ["scaffold", -9.6, 46.2, 0.12, {}],
  ["board", 5.4, 51.6, 0.18, {}],
];
/** litter cans lying in the grass / at the edges: [x, z, yaw, colour 0..4] */
export const CANS = [[-11.2, 9.4, 0.4, 0], [-11.8, -6.2, 2.1, 1], [15.8, 11.5, 1.1, 2], [12.6, 41.2, 0.3, 3], [16.9, 43.6, 2.6, 4], [-8.8, 45.1, 1.7, 0], [-23.5, 37.6, 0.2, 2],
  [21.5, 41.8, 1.4, 1], [31.2, 38.6, 0.9, 4], [-16.2, 14.2, 2.9, 3], [-1.5, 13.4, 0.6, 1], [6.8, 44.9, 2.2, 2]];
/** a dressing item's plan box (local half sizes, m) and its collider height (top over its ground); null = no collider */
export const DRESS_BOX = {
  pallets: (o) => ({ hx: 0.6, hz: 0.4, top: 0.144 * o.n }),
  tyres: (o) => ({ hx: 0.34, hz: 0.34, top: 0.2 * o.n }),
  trolley: () => ({ hx: 0.3, hz: 0.48, top: 1.0 }),
  scaffold: () => ({ hx: 1.05, hz: 0.65, top: 2.1 }),
  board: () => null,
};
/** -> [{ kind, x, z, yaw, opt, hx, hz, top }] (empty with ?biketerrain=old) */
export function dressItems() {
  if (!TERRAIN_STATE.on) return [];
  return DRESS_ITEMS.map(([kind, x, z, yaw, opt]) => ({ kind, x, z, yaw, opt, ...(DRESS_BOX[kind](opt) || { hx: 0, hz: 0, top: 0, noCollide: true }) }));
}
/** an item's plan corners [x, z] x 4 */
export function dressCorners(it, pad = 0) {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw), hx = it.hx + pad, hz = it.hz + pad;
  return [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([u, v]) => [it.x + u * c + v * s, it.z - u * s + v * c]);
}
/** is (x, z) inside an item's footprint grown by pad? (the grass raster and the weeds keep out) */
export function dressAt(x, z, pad = 0) {
  for (const it of dressItems()) {
    if (it.noCollide) continue;
    const dx = x - it.x, dz = z - it.z, c = Math.cos(it.yaw), s = Math.sin(it.yaw), u = dx * c - dz * s, v = dx * s + dz * c;
    if (Math.abs(u) < it.hx + pad && Math.abs(v) < it.hz + pad) return true;
  }
  return false;
}
/** the lowest / highest ground under an item's footprint (sampled), for its foot */
export function footRange(it, height) {
  let lo = Infinity, hi = -Infinity;
  for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) {
    const c = Math.cos(it.yaw), s = Math.sin(it.yaw), u = a * it.hx, v = b * it.hz;
    const h = height(it.x + u * c + v * s, it.z - u * s + v * c);
    if (h < lo) lo = h; if (h > hi) hi = h;
  }
  return [lo, hi];
}

const rnd = (k) => { const v = Math.sin(k * 91.7 + 13.1) * 43758.5453; return v - Math.floor(v); };
/** the weed clumps: [x, z, kind (0 tall grass, 1 nettles, 2 brambles), scale, yaw] where it is wild, off the lines
 *  (keep(x, z) = the caller's "free ground here": not on paint, not by a solid / item / tree trunk / lamp) */
export function weedPlan(keep, bounds = { x0: -47.5, x1: 43.5, z0: -27.5, z1: 55.5 }) {
  const out = [];
  if (!TERRAIN_STATE.on) return out;
  for (let k = 0; out.length < 420 && k < 30000; k++) {
    const x = bounds.x0 + rnd(k) * (bounds.x1 - bounds.x0), z = bounds.z0 + rnd(k + 0.5) * (bounds.z1 - bounds.z0);
    const w = wildness(x, z);
    if (w < 0.55 || rnd(k + 0.25) > w * w) continue;
    if (!keep(x, z)) continue;
    if (out.some((o) => (o[0] - x) ** 2 + (o[1] - z) ** 2 < 0.8)) continue;
    const r = rnd(k + 0.75), kind = r < 0.5 ? 0 : r < 0.78 ? 1 : 2;
    out.push([x, z, kind, (kind === 2 ? 0.8 : 0.7) + rnd(k + 0.33) * 0.6, rnd(k + 0.66) * Math.PI * 2]);
  }
  return out;
}
/** the fence lines with the gap (the north fence cut at TERRAIN.gap) - bikeSpot.js FENCES when on */
export function fencesWithGap(fences) {
  if (!TERRAIN_STATE.on) return fences;
  const g = TERRAIN.gap, out = [];
  for (const f of fences) {
    const [ax, az, bx, bz] = f;
    if (az === bz && Math.min(ax, bx) < g.x0 && Math.max(ax, bx) > g.x1) { out.push([ax, az, g.x0, bz], [g.x1, az, bx, bz]); }
    else out.push(f);
  }
  return out;
}
