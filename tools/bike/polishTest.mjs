// node --import ./tools/heap/register.mjs tools/bike/polishTest.mjs [--quiet]: THE BIKE FEEL POLISH round (claude/bikepolish,
// 2026-12-02, owner "finish the bike lab before the bike goes into the city"; gate row `bikepolish`):
//   rule bike-ground-fx   (debug/bikeSpotFx.js) the dust: only where the ground throws it (dirt / gravel; concrete a faint
//                         grey; asphalt / wood / grass none), from a skid, a landing and hard pedalling; a fixed pool that
//                         never grows; the skid marks: laid ON the surface (every corner and middle within a few cm of the
//                         ground, above it: on the funbox's 25 deg ramp, the quarter pipe, the hill, the berm's cross
//                         slope, the rollers, across a kicker's lip crease), a fixed ring buffer that fades in the shader
//                         (slowly; the oldest out before the ring writes over them), static buffers + update ranges (a
//                         laid quad uploads that quad only), no garbage a frame; the switches ?bikedust=0 / ?skids=0
//   rule bike-ramp-hop    (viewer/bike/bikePhysics.js BIKE_FLOW ramp*) Space released at a kicker's lip: higher than rolling
//                         off, bounded (no rocket: the old flat pop gave +1.6 m), best at the lip, less early / late, never
//                         lower than rolling off, clean landings; a face onto a deck keeps the flat pop; ?ramphop=old
//   rule bike-lab-houses  (viewer/bike/bikeSpot.js labHouseLayout, bikeSpotMeshes.js) the lab's houses and front gardens:
//                         closed, joined to the ground (the bodies 0.5 m into it, the garden pieces 8 cm, the caps on what
//                         carries them), >= 4 m clear of every obstacle / spot / challenge step, solid to the bike;
//                         ?labhouses=0 none
import { PerformanceObserver } from "node:perf_hooks";
import v8 from "node:v8";
import { runInNewContext } from "node:vm";
import { DT, BIKE_FLOW, createBikeState, stepBike, bikeSpeed } from "../../viewer/bike/bikePhysics.js";
import { SPOT, SPOT_SPOTS, SOLIDS, spotGround, spotEdges, spotColliders, withOneWay, spotHeight, spotDustKind, terrainH, labHouseLayout, labCorners, LAB_HOUSES, CONES, NEAR_TREES, BINS } from "../../viewer/bike/bikeSpot.js";
import { CORNER } from "../../viewer/bike/bikeCorner.js";
import { CHALLENGES } from "../../viewer/bike/bikeChallenge.js";
import { buildColliders, KIND } from "../../viewer/drive/colliders.js";
import { createBikeEnv } from "../../viewer/bike/bikeEnv.js";
import { applyFeel } from "../../viewer/bike/bikeFeel.js";
import * as THREE from "three/webgpu";
import { createSkidFx, FX } from "../../debug/bikeSpotFx.js";

const quiet = process.argv.includes("--quiet");
const rows = [];
let failed = 0;
const check = (name, ok, got, want) => { rows.push([name, ok ? "PASS" : "FAIL", got, want]); if (!ok) failed++; };
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : String(v)), f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : String(v)), cm = (v) => `${(v * 100).toFixed(1)} cm`;
const T0 = performance.now();
applyFeel("new");
const CL = spotColliders(KIND), COL = withOneWay(buildColliders(CL.polys, CL.circles, CL.bounds), CL);
const env = createBikeEnv({ sets: () => [COL], ground: spotGround, edges: spotEdges, wallrides: null });
const spawnAt = (x, z, h, v) => { const q = {}; env.ground(x, z, q); const s = createBikeState(x, z, h, q.h); s.vx = Math.sin(h) * v; s.vz = Math.cos(h) * v; return s; };
const sceneStub = () => { const kids = []; return { kids, add(...o) { kids.push(...o); } }; };
const newFx = () => { const sc = sceneStub(); const fx = createSkidFx(sc, spotHeight, { dustKind: spotDustKind }); fx._scene = sc; return fx; };
/** a synthetic rider state for the fx (the rear wheel at (x, z), sliding along (dx, dz) at v) */
const st = (x, z, hd, v, o = {}) => ({ wheelPos: [x + Math.sin(hd) * 1, z + Math.cos(hd) * 1, x, z], contact: [true, true], skid: true, crashed: false, surf: [0, 0], vx: Math.sin(hd) * v, vz: Math.cos(hd) * v, vy: 0, slip: 1, heading: hd, air: false, pedalling: 0, ...o });

// =============================================================================================== THE GROUND FX
// ---- the dust kinds where they are
{
  const P = SPOT, PT = P.pump, K0 = P.kickers[0];
  const at = [["plaza asphalt", 0, -16, 0], ["the concrete slab", -4.5, -1, 1], ["the quarter pipe (concrete)", P.qp.xc, P.qp.foot + 0.6, 1], ["the pump track (dirt)", PT.ax + 2, PT.z - PT.R, 2], ["the drift pad (gravel)", P.drift.x, P.drift.z, 3], ["the kicker (wood)", K0.xc, K0.z0 + 1, 0], ["grass", -36, 24, 0]];
  const bad = at.filter(([, x, z, k]) => spotDustKind(x, z) !== k);
  check("dust kinds: asphalt / wood / grass none, concrete faint, the pump track dirt, the drift pad gravel", !bad.length, at.map(([n, x, z]) => `${n} ${spotDustKind(x, z)}`).join(", "), "0 0 / 1 1 / 2 3 / 0 0");
}
// ---- dust per ground while skidding 1 s at 6 m/s
{
  const P = SPOT, PT = P.pump;
  const skidOn = (x, z) => { const fx = newFx(); const s = st(x, z, 0, 6); let peak = 0; for (let t = 0; t < 1; t += 1 / 60) { s.wheelPos[3] += 0.1; fx.update(s, 1 / 60); s.wheelPos[3] -= 0.1; for (let i = 0; i < fx.alpha.count; i++) peak = Math.max(peak, fx.alpha.array[i]); } return { n: fx.S.puffs, op: 0.2 * peak }; };
  const asph = skidOn(0, -16), conc = skidOn(-4.5, -1), dirt = skidOn(PT.ax + 2, PT.z - PT.R), grav = skidOn(P.drift.x, P.drift.z);
  check("skid dust: none on asphalt, a faint few on concrete (<= 0.1 opacity), plenty on dirt / gravel (<= 0.22)", asph.n === 0 && conc.n > 0 && conc.n < 8 && conc.op <= 0.1 && dirt.n > 15 && grav.n > 12 && dirt.op <= 0.22 && grav.op <= 0.22,
    `asphalt ${asph.n}, concrete ${conc.n} (${conc.op.toFixed(3)}), dirt ${dirt.n} (${dirt.op.toFixed(3)}), gravel ${grav.n} (${grav.op.toFixed(3)})`, "0 / few faint / many soft");
}
// ---- dust from a landing and from hard pedalling (the real physics: the table's landing on dirt, a sprint off the line)
{
  const TB = SPOT.table;
  const ride = (s, input, secs, fx) => { for (let i = 0, N = Math.round(secs / DT); i < N; i++) { stepBike(s, input(s, i * DT), env); fx.update(s, DT); } return s; };
  // dropped 1 m onto the dirt by the table / onto the asphalt plaza
  const drop = (x, z) => { const fx = newFx(), s = spawnAt(x, z, 0, 2); s.y += 1.0; ride(s, () => ({}), 1.2, fx); return fx.S; };
  const dDirt = drop(SPOT.drift.x - 2, SPOT.drift.z - 2), dAsph = drop(0, -16);
  check("landing dust: a 1 m drop onto the gravel pad throws a burst at the wheels, onto asphalt none", dDirt.landBursts >= 1 && dDirt.puffs >= 6 && dAsph.puffs === 0,
    `dirt: ${dDirt.landBursts} burst(s), ${dDirt.puffs} puffs; asphalt: ${dAsph.puffs}`, "burst / none");
  // a standing sprint from 0.5 m/s on the pump track's dirt / the plaza
  const sprint = (x, z, h) => { const fx = newFx(), s = spawnAt(x, z, h, 0.5); ride(s, () => ({ pedal: 1, sprint: true }), 1.5, fx); return fx.S; };
  const sD = sprint(SPOT.drift.x - 3, SPOT.drift.z - 3, 0.6), sA = sprint(0, -16, 0);
  check("roost: a hard sprint off the line on the gravel pad throws dust off the rear tyre, on asphalt none", sD.roost >= 3 && sA.puffs === 0, `dirt: ${sD.roost} roost puffs; asphalt: ${sA.puffs}`, ">= 3 / 0");
}
// ---- THE SKID MARKS ON THE SURFACE: the rear wheel dragged along slopes, every quad's corners / middles checked
{
  const P = SPOT, F = P.funbox, Q = P.qp, H = P.hill, BM = P.berm, PT = P.pump, K = P.kickers[0];
  const lines = [
    ["funbox ramp (25 deg) up", F.xc + 0.6, F.z0 - 0.4, 0, 2.2],
    ["funbox ramp across", F.xc - 1.3, F.z0 + 0.6, Math.PI / 2, 2.4],
    ["quarter pipe transition, diagonal", Q.xc - 2, Q.foot - 0.3, 0.5, 2.6],
    ["hill, down the steepest", H.x + 2, H.z - H.rz - 0.5, 0, 6],
    ["berm, across its bank", BM.x - 0.5, BM.z + BM.R - 1.8, 0, 3.6],
    ["pump-track rollers", PT.ax - 0.5, PT.z - PT.R, Math.PI / 2, 8.5],
    ["the kicker's lip crease", K.xc + 0.2, K.z0 + K.len - 1, 0, 1.0],
    ["the table's lip", SPOT.table.xc, SPOT.table.z0 + 0.4, Math.PI, 3.2],
  ];
  const out = [], bad = [];
  let worstHi = 0, worstLo = 1;
  for (const [name, x0, z0, hd, len] of lines) {
    const fx = newFx(), s = st(x0, z0, hd, 4);
    const n = Math.ceil(len / 0.07);
    for (let k = 0; k <= n; k++) { s.wheelPos[2] = x0 + Math.sin(hd) * len * k / n; s.wheelPos[3] = z0 + Math.cos(hd) * len * k / n; fx.update(s, 1 / 60); }
    let hi = 0, lo = 1;
    const P4 = fx.pos;
    // (the distance along the ground's normal: on the quarter pipe's 60-80 deg wall a 1.2 cm lift is 2-7 cm vertically)
    const gq = {}; const probe = (x, y, z) => { spotGround(x, z, gq); const d = (y - spotHeight(x, z)) * gq.ny; hi = Math.max(hi, d); lo = Math.min(lo, d); };
    for (let q = 0; q < fx.S.marks; q++) {
      const p = q * 12, c = (i, j) => P4[p + i * 3 + j];
      for (let i = 0; i < 4; i++) probe(c(i, 0), c(i, 1), c(i, 2));
      // the middles: of the quad, of its two long edges (a flat strip over a crest floats there, in a hollow it is buried)
      probe((c(0, 0) + c(1, 0) + c(2, 0) + c(3, 0)) / 4, (c(0, 1) + c(1, 1) + c(2, 1) + c(3, 1)) / 4, (c(0, 2) + c(1, 2) + c(2, 2) + c(3, 2)) / 4);
      probe((c(0, 0) + c(2, 0)) / 2, (c(0, 1) + c(2, 1)) / 2, (c(0, 2) + c(2, 2)) / 2); probe((c(1, 0) + c(3, 0)) / 2, (c(1, 1) + c(3, 1)) / 2, (c(1, 2) + c(3, 2)) / 2);
    }
    worstHi = Math.max(worstHi, hi); worstLo = Math.min(worstLo, lo);
    out.push(`${name}: ${fx.S.marks} quads, ${cm(lo)}..${cm(hi)}${fx.S.splits ? `, ${fx.S.splits} split` : ""}`);
    if (fx.S.marks < 4 || hi > 0.03 || lo < 0.001) bad.push(name);
  }
  check("skid marks lie ON the surface: every corner and middle 1 mm - 3 cm off the ground along its normal (a 2 cm toe-plate step crossed on the diagonal: its lowest) (slopes, a cross slope, rollers, a lip crease: never floating, never buried)", !bad.length, out.join("; "), "0.1..3 cm");
}
// ---- the pool: fixed, static buffers, ranges, the fade, the ring, no garbage
{
  const fx = newFx(), objs = fx._scene.kids.length, posArr = fx.pos, mkArr = fx.mk;
  const usages = [fx.posA.usage, fx.mkA.usage, fx.dust.instanceMatrix.usage, fx.alpha.usage, fx.dust.instanceColor.usage];
  // a long session: 4000 quads laid (the ring wraps ~8 times), dust all along
  const D = SPOT.drift, s = st(D.x - 5, D.z - 5, 0.6, 6);
  let maxRange = 0, rangesSeen = 0;
  for (let k = 0; k < 4000 * 1.0; k++) {
    s.wheelPos[2] = D.x - 5 + Math.sin(k * 0.002) * 4; s.wheelPos[3] = D.z - 5 + ((k * 0.13) % 10);
    fx.update(s, 1 / 60);
    let c = 0; for (const r of fx.posA.updateRanges) c += r.count; if (fx.posA.updateRanges.length) { rangesSeen++; maxRange = Math.max(maxRange, c); }
    fx.posA.clearUpdateRanges(); fx.mkA.clearUpdateRanges();
  }
  check("the fx pools are fixed: 2 objects made once, the same buffers after 4000+ quads (the ring wrapped), every buffer StaticDraw (never DynamicDraw)",
    fx._scene.kids.length === objs && objs === 2 && fx.pos === posArr && fx.mk === mkArr && fx.pos.length === FX.marks * 12 && fx.S.marks > 4 * FX.marks && usages.every((u) => u === THREE.StaticDrawUsage),
    `${objs} objects, ${fx.S.marks} quads into ${FX.marks}, ${fx.S.puffs} puffs into ${FX.puffs}, usages ${usages.join("/")}`, "fixed, static");
  check("a laid quad uploads only itself (update ranges: <= 4 quads a frame, never the whole ribbon)", rangesSeen > 100 && maxRange <= 4 * 12, `${rangesSeen} upload frames, the biggest ${maxRange / 12} quad(s) of ${FX.marks}`, "<= 4 quads");
  // several updates between two renders (a slow frame, the fixed physics step catching up): three uploads the ranges only at
  // the next render and clears them then, so the ranges must COVER every quad laid since the last upload (a flush that cleared
  // the pending ranges left all but the last frame's quads unseen on the GPU: the 2026-12-02 browser check)
  {
    const fz = newFx(), sz = st(D.x - 5, D.z - 5, 0.6, 6), q0 = fz.S.marks;
    for (let k = 0; k < 40; k++) { sz.wheelPos[3] = D.z - 5 + k * 0.13; fz.update(sz, 1 / 60); }
    const laid = fz.S.marks - q0, h = fz.S.marks % FX.marks, want = new Set(); for (let q = 0; q < laid; q++) want.add((h - 1 - q + FX.marks) % FX.marks);
    const got = new Set(); for (const r of fz.posA.updateRanges) for (let q = r.start / 12; q < (r.start + r.count) / 12; q++) got.add(q);
    const missed = [...want].filter((q) => !got.has(q)).length;
    check("several updates between two renders: the pending update ranges cover every quad laid since the last upload (none dropped)", laid > 10 && missed === 0 && got.size <= laid + 1,
      `${laid} quads laid over 40 updates, ${got.size} in the pending ranges, ${missed} missed`, "0 missed");
  }
  // the fade (in the shader, from each quad's birth time): full at 10 s, gone by fadeEnd; the ring: the oldest faded out before it is reused
  const fy = newFx(), sy = st(0, -16, 0, 4);
  for (let k = 0; k < 20; k++) { sy.wheelPos[3] = -16 + k * 0.13; fy.update(sy, 1 / 60); }
  sy.skid = false; const a0 = fy.markAlpha(0);
  const age = (secs) => { for (let t = 0; t < secs; t += 0.5) fy.update(sy, 0.5); return fy.markAlpha(0); };
  const a10 = age(10), a45 = age(35), a75 = age(30);
  const fz = newFx(), sz = st(0, -16, 0, 4);
  for (let k = 0; k < FX.marks - 1; k++) { sz.wheelPos[3] = -16 + (k % 60) * 0.13; if (k % 60 === 0) fz.update({ ...sz, skid: false }, 1 / 60); fz.update(sz, 1 / 60); }
  const oldest = fz.markAlpha(fz.head), newest = fz.markAlpha((fz.head + FX.marks - 1) % FX.marks);
  check("skid marks fade slowly in the shader (full at 10 s, fading by 45 s, gone by 75 s) and the ring's oldest are faded out before they are reused",
    a10 > 0.99 * a0 && a45 < 0.8 * a0 && a45 > 0.05 && a75 === 0 && oldest < 0.02 && newest > 0.99 * FX.opacity, `opacity ${f2(a0)} -> 10 s ${f2(a10)}, 45 s ${f2(a45)}, 75 s ${f2(a75)}; the ring's next ${f2(oldest)}, newest ${f2(newest)}`, "slow fade, no pop");
  // the switches
  const off = newFx(); off.S.dust = false; off.S.skids = false; const so = st(D.x, D.z, 0, 6);
  for (let k = 0; k < 60; k++) { so.wheelPos[3] = D.z + k * 0.1; off.update(so, 1 / 60); }
  check("?bikedust=0 / ?skids=0 (S.dust / S.skids false): no dust, no marks", off.S.puffs === 0 && off.S.marks === 0, `${off.S.puffs} puffs, ${off.S.marks} quads`, "0 / 0");
  // no garbage: 200 000 frames skidding on gravel with dust (young collections counted)
  let gcs = 0; const obs = new PerformanceObserver((l) => { gcs += l.getEntries().length; }); obs.observe({ entryTypes: ["gc"] });
  const tick = () => new Promise((r) => setImmediate(r));
  const g = newFx(), sg = st(D.x - 4, D.z - 4, 0.6, 6), W = new Float64Array(1);
  const run = () => { W[0] += 0.1; sg.wheelPos[2] = D.x - 4 + Math.sin(W[0] * 0.05) * 3; sg.wheelPos[3] = D.z - 4 + (W[0] % 8); g.update(sg, 1 / 60); g.posA.clearUpdateRanges(); g.mkA.clearUpdateRanges(); };
  for (let i = 0; i < 2e4; i++) run();
  // settle the heap first: the earlier checks leave ~70 MB of garbage and a concurrent sweep, whose scavenges used to land
  // in this count (12-13 in the main checkout vs 6-7 in a worktree, same code; claude/bikeprops 2026-12-03)
  v8.setFlagsFromString("--expose-gc"); runInNewContext("gc")(); v8.setFlagsFromString("--no-expose-gc");
  await tick(); gcs = 0;
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 2e5; i++) run();
  const us = Number(process.hrtime.bigint() - t0) / 1000 / 2e5;
  await tick(); obs.disconnect();
  // (three's addUpdateRange pushes a {start, count} per call: one small object per upload frame, cleared each frame -
  // the budget is a few scavenges per 200 000 frames, ~1 h of skidding; 20, not 10: the same code counts 6-7 or 12-13 depending only on\n  // the path three.js is loaded from (the worktree junction vs the main checkout), 2026-12-03)
  check("the fx frame is (nearly) zero-garbage and cheap: <= 20 young collections over 200 000 skidding frames, < 20 us a frame", gcs <= 20 && us < 20, `${gcs} collections, ${us.toFixed(2)} us a frame (${g.S.marks} quads, ${g.S.puffs} puffs)`, "<= 20, < 20 us");
}

// =============================================================================================== THE RAMP HOP
{
  const wheelPeak = (k, lead, flowOverride = null) => {
    const keep = {}; if (flowOverride) for (const [a, b] of Object.entries(flowOverride)) { keep[a] = BIKE_FLOW[a]; BIKE_FLOW[a] = b; }
    const lipZ = k.z0 + k.len, [x, z, h] = SPOT_SPOTS[k.name], s = spawnAt(x, z, h, k.v);
    let held = false, done = false, peak = -9, nl = 0, land = null;
    for (let i = 0; i < 6 / DT; i++) {
      const tl = (lipZ - s.z) / Math.max(0.1, s.vz);
      if (lead !== null && !done && !held && tl < lead + 0.3) held = true;
      if (held && tl <= lead) { held = false; done = true; }
      stepBike(s, { hop: held }, env);
      if (s.air) peak = Math.max(peak, s.yLow);
      if (s.landings > nl) { nl = s.landings; if (!land && s.lastLanding.air > 0.2) land = s.lastLanding; }
      if (s.z > k.z1 + 3) break;
    }
    Object.assign(BIKE_FLOW, keep);
    return { peak, land, crashes: s.crashes, hops: s.flow.r.hops };
  };
  const leads = [-0.1, -0.05, 0, 0.03, 0.06, 0.1, 0.15, 0.2, 0.3];
  for (const [k, lo, hi] of [[SPOT.kickers[0], 0.15, 0.5], [SPOT.kickers[1], 0.08, 0.4]]) {
    const roll = wheelPeak(k, null), T = leads.map((l) => ({ l, ...wheelPeak(k, l) }));
    const best = T.reduce((a, b) => (b.peak > a.peak ? b : a)), gain = best.peak - roll.peak;
    const lower = T.filter((t) => t.peak < roll.peak - 0.03), badLand = T.filter((t) => t.crashes || !t.land || t.land.band === "bail");
    const early = T.find((t) => t.l === 0.3), late = T.find((t) => t.l === -0.1);
    check(`ramp hop on the ${k.name} (${k.h} m) at ${k.v} m/s: Space at the lip pops higher than rolling off, bounded (+${lo * 100}..${hi * 100} cm), less early / late, never lower, clean`,
      gain >= lo && gain <= hi && !lower.length && !badLand.length && best.hops >= 1 && early.peak < best.peak - 0.04 && late.peak < best.peak - 0.04,
      `rolled ${f2(roll.peak)} m; best +${cm(gain)} (released ${best.l} s before); early (0.3 s) +${cm(early.peak - roll.peak)}, late (0.1 s after) +${cm(late.peak - roll.peak)}; ${lower.length} lower, ${badLand.length} bad landings`, `+${lo * 100}..${hi * 100} cm`);
  }
  // ?ramphop=old: the flat pop on the ramp (the rocket the owner felt): far higher
  const k = SPOT.kickers[0], roll = wheelPeak(k, null), old = Math.max(...[0, 0.03, 0.06].map((l) => wheelPeak(k, l, { rampHop: 0 }).peak));
  check("?ramphop=old (rampHop 0): the old flat pop on the kicker's face (the rocket, kept for A/B) > +1 m", old - roll.peak > 1, `+${cm(old - roll.peak)}`, "> +1 m");
}

// =============================================================================================== THE LAB HOUSES
{
  const L = labHouseLayout();
  const { buildSpotMeshes, closedReport } = await import("../../viewer/bike/bikeSpotMeshes.js");
  const M = buildSpotMeshes();
  const NAMES = ["garden wall", "wall coping", "garden pier", "pier cap", "garden path", "garden fence", "garden fence post"];
  const pcs = M.parts.flatMap((p) => (p.pieces || []).filter((q) => NAMES.includes(q.name)).map((q) => ({ ...q, mat: p.mat })));
  const open = pcs.filter((q) => q.geo && closedReport(q.geo).open > 0);
  const walls = L.pieces.filter((p) => p.name === "garden wall").length, fences = L.pieces.filter((p) => p.name === "garden fence").length;
  check("the lab houses: two rows (>= 12 houses, each with its front garden: walls + bluestone copings, piers, a path, board fences between), every garden piece a closed mesh",
    L.houses.length >= 12 && walls >= L.houses.length && fences >= L.houses.length - 2 && pcs.length >= L.pieces.length && !open.length && M.houses.filter((h) => h.lab).length === L.houses.length,
    `${L.houses.length} houses, ${L.pieces.length} garden pieces (${walls} walls, ${fences} fences), ${open.length} open`, ">= 12, closed");
  // joined to the ground: each house body under the ground at every corner (welded: 0.5 m into it), each garden piece on the
  // ground (its bottom 3-15 cm under it at every corner) or within 1 cm of what carries it
  const jb = [];
  for (const hs of L.houses) {
    const lo = Math.min(...labCorners(hs, -hs.w / 2, hs.w / 2, -hs.d, 0).map(([x, z]) => terrainH(x, z)));
    const pc = M.parts.find((p) => p.mat === "house").pieces.find((q) => Math.abs((q.box.min.x + q.box.max.x) / 2 - (hs.cx + hs.nx * -hs.d / 2)) < 0.3 && Math.abs((q.box.min.z + q.box.max.z) / 2 - (hs.cz + hs.nz * -hs.d / 2)) < 0.3);
    if (!pc || pc.box.min.y > lo - 0.3) jb.push(`house at (${f1(hs.cx)}, ${f1(hs.cz)}): ${pc ? f2(pc.box.min.y - lo) : "no body"}`);
  }
  for (const p of L.pieces) {
    if (p.on != null) { const c = L.pieces[p.on]; if (p.y0 > c.y1 - 0.002 || p.y0 < c.y1 - 0.02) jb.push(`${p.name}: ${cm(c.y1 - p.y0)} into its support`); continue; }
    for (const [x, z] of labCorners(p.house, p.a0, p.a1, p.b0, p.b1)) { const d = terrainH(x, z) - p.y0; if (d < 0.03 || d > 0.15) { jb.push(`${p.name} at (${f1(x)}, ${f1(z)}): bottom ${cm(d)} under`); break; } }
  }
  check("the lab houses are joined to the ground (joins rule): bodies >= 0.3 m into it, garden pieces 3-15 cm into it, caps / copings sunk 2-20 mm into their wall / pier", !jb.length, jb.slice(0, 5).join("; ") || `${L.houses.length} bodies + ${L.pieces.length} pieces`, "welded");
  // out of the riding lines: every footprint >= 4 m from every obstacle, spot, challenge step, cone, bin, near tree, the
  // drift pad, the pump track / berm / whoops / table and the street corner
  const foot = [...L.houses.map((hs) => ({ what: "house", ring: labCorners(hs, -hs.w / 2, hs.w / 2, -hs.d, 0) })), ...L.pieces.map((p) => ({ what: p.name, ring: labCorners(p.house, p.a0, p.a1, p.b0, p.b1) }))];
  const segD = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(px - ax - dx * t, pz - az - dz * t); };
  const inRing = (px, pz, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > pz) !== (r[j][1] > pz) && px < (r[j][0] - r[i][0]) * (pz - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  const dist = (px, pz, ring) => (inRing(px, pz, ring) ? 0 : Math.min(...ring.map((a, i) => segD(px, pz, a[0], a[1], ring[(i + 1) % 4][0], ring[(i + 1) % 4][1]))));
  const pts = [];
  const rect = (what, x0, x1, z0, z1) => { for (let x = x0; x <= x1 + 1e-6; x += Math.max(0.5, (x1 - x0) / 8)) for (let z = z0; z <= z1 + 1e-6; z += Math.max(0.5, (z1 - z0) / 8)) pts.push([what, x, z]); };
  for (const S of SOLIDS) rect(S.name, S.x0, S.x1, S.zmin, S.zmax);
  for (const [n, [x, z]] of Object.entries(SPOT_SPOTS)) pts.push([`spot ${n}`, x, z]);
  for (const c of CHALLENGES) { if (c.spot) pts.push([`${c.id} spot`, c.spot[0], c.spot[1]]); if (c.start) pts.push([`${c.id} start`, c.start[0], c.start[1]]);
    for (const st of c.steps || []) { if (st.gate) pts.push([`${c.id} ${st.label}`, st.gate[0], st.gate[1]]); if (st.cross) for (const q of st.cross) pts.push([`${c.id} ${st.label}`, q[0], q[1]]); if (st.at) pts.push([`${c.id} ${st.label}`, st.at[0], st.at[2]]); } }
  for (const [x, z] of [...CONES, ...BINS]) pts.push(["cone / bin", x, z]);
  for (let a = 0; a < 6.283; a += 0.3) pts.push(["drift pad", SPOT.drift.x + Math.cos(a) * SPOT.drift.r, SPOT.drift.z + Math.sin(a) * SPOT.drift.r]);
  const PT = SPOT.pump, BM = SPOT.berm, WH = SPOT.whoops, TB = SPOT.table, A = CORNER.area, W = SPOT.wall;
  rect("pump track", PT.ax - PT.R - 2, PT.bx + PT.R + 2, PT.z - PT.R - 2, PT.z + PT.R + 2); rect("berm", BM.x - BM.R - 2, BM.x + BM.R + 2, BM.z - 1, BM.z + BM.R + 2);
  rect("whoops", WH.xc - 2.5, WH.xc + 2.5, WH.z0, WH.z1); rect("table", TB.xc - 3, TB.xc + 3, TB.zmin - 1.5, TB.zmax + 1.5); rect("street corner", A.x0, A.x1, A.z0, A.z1); rect("graffiti wall", W.x0, W.x1, W.z - 0.5, W.z + 0.5);
  rect("plaza", SPOT.plaza.x0, SPOT.plaza.x1, SPOT.plaza.z0, SPOT.plaza.z1);
  let worst = { d: 1e9 };
  for (const [what, x, z] of pts) for (const f of foot) { const d = dist(x, z, f.ring); if (d < worst.d) worst = { d, what, f: f.what, x, z }; }
  check("the lab houses stay out of the riding lines: every house / garden piece >= 4 m from every obstacle, spot, challenge step, the drift pad, the dirt line, the street corner, the plaza",
    worst.d >= 4, `nearest: ${worst.f} ${f1(worst.d)} m from ${worst.what} (${f1(worst.x)}, ${f1(worst.z)}); ${pts.length} points x ${foot.length} footprints`, ">= 4 m");
  // solid to the bike: ridden at 5 m/s square at a garden wall / gate (south row) and at an east-row house, it never ends
  // up inside a house or a garden piece
  const hs = L.houses[2], he = L.houses.find((h) => h.nx < 0), inside = (x, z) => foot.some((f) => f.what !== "garden path" && inRing(x, z, f.ring));
  const rides = [[hs.cx, hs.cz + 8, Math.PI], [hs.cx - hs.w / 2 + 1.3, hs.cz + 8, Math.PI], [he.cx + 8 * he.nx, he.cz, -Math.PI / 2]];
  const stuck = [];
  for (const [x, z, hd] of rides) { const s = spawnAt(x, z, hd, 5); let worstIn = 0; for (let i = 0; i < 4 / DT; i++) { stepBike(s, { pedal: 0.6 }, env); if (inside(s.x, s.z)) worstIn++; } if (worstIn) stuck.push(`from (${f1(x)}, ${f1(z)}): ${worstIn} steps inside`); }
  check("the lab houses are solid to the bike (ridden at 5 m/s into a garden wall, through a gate up the path to a door, into an east-row house: never inside one)", !stuck.length, stuck.join("; ") || `${rides.length} rides`, "never inside");
  // ?labhouses=0: none (the layout, the colliders, the meshes)
  LAB_HOUSES.on = false; const L0 = labHouseLayout(true), CL0 = spotColliders(KIND), M0 = buildSpotMeshes({ keepPieces: false });
  LAB_HOUSES.on = true; labHouseLayout(true);
  check("?labhouses=0 (LAB_HOUSES.on false): no lab house, no garden piece, no collider, no mesh piece", L0.houses.length === 0 && L0.pieces.length === 0 && !CL0.polys.some((p) => p.what === "lab house" || NAMES.includes(p.what)) && M0.houses.every((h) => !h.lab),
    `${L0.houses.length} houses, ${CL0.polys.filter((p) => p.what === "lab house").length} colliders`, "none");
}

const ms = performance.now() - T0;
if (!quiet || failed) { console.log("| check | result | got | want |\n|---|---|---|---|"); for (const r of rows) if (!quiet || r[1] !== "PASS") console.log(`| ${r.join(" | ")} |`); }
console.log(failed ? `\n${failed} polish check(s) FAIL (${(ms / 1000).toFixed(1)} s)` : `\nall ${rows.length} polish checks pass (${(ms / 1000).toFixed(1)} s)`);
process.exit(failed ? 1 : 0);
