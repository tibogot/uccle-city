// node --import ./tools/heap/register.mjs tools/bike/terrainTest.mjs [--quiet]: THE BIKE LAB'S TERRAIN + DRESSING
// (claude/biketerrain 2026-12-03, rule bike-terrain-one-field, gate row `biketerrain`):
//   - ONE height field: the drawn ground grid's vertices ARE terrainH (bit for bit), the bike's ground query reads the same
//     function, and between the vertices (the triangles the GPU draws) the ridden height and the drawn one agree within
//     2 cm along every riding line (the jump line's kinks on the grid's lines); the fine grid's border level (0: the far
//     grid meets it with no crack); the solids, the benches and the corner's furniture stand on level ground (0)
//   - the rides (scripted, on the lab's own ground / colliders): the jump loop's tabletop + double at speed (airs, no
//     crash) and rolled slowly (rollable), a lap of the loop (both berms), the rollers pumped, the bump trail into the
//     bowl and out, the bowl crossed, up the north bank, both DIY kickers; no snag (no sudden stop in contact)
//   - the dressing: every piece's foot on the ground (not floating > 2 cm, not swallowed > 12 cm), level enough under
//     its footprint, with a collider; the weed clumps off every painted line / solid / item / trunk; the timed lines'
//     gates on unchanged level ground
//   - the budget: <= +10 draws (merged parts + the weeds' one instanced draw), triangles, instances
//   - allocation-free: the height, the paint, the ground query over the new ground (settled heap)
//   - ?biketerrain=old (BIKETERRAIN_OLD=1 in a child): flat, no dressing, the old fence, the old spots
//   - the look's modules: no const / let read above its declaration (static: the browser-only materials)
//   - self-test: a drawn / ridden mismatch, a floating piece, a gate on a slope and a use-before-declaration are caught
import { PerformanceObserver } from "node:perf_hooks";
import v8 from "node:v8";
import { runInNewContext } from "node:vm";
import { spawnSync } from "node:child_process";
import { DT, createBikeState, stepBike, bikeSpeed } from "../../viewer/bike/bikePhysics.js";
import { SPOT, SPOT_SPOTS, SOLIDS, spotGround, spotHeightRamped, spotEdges, spotColliders, withOneWay, spotHeight, terrainH, spotPaint, solidAt, FENCES, SPOT_FURNITURE, vergeH, SPOT_LAMPS, NEAR_TREES } from "../../viewer/bike/bikeSpot.js";
import { TERRAIN, TERRAIN_STATE, terrainExtra, terrainPaint, JUMPS, jumpProfile, dressItems, footRange, weedPlan, dressAt, YOUNG_TREES, wildness, CANS } from "../../viewer/bike/bikeTerrain.js";
import { CORNER } from "../../viewer/bike/bikeCorner.js";
import { CHALLENGES } from "../../viewer/bike/bikeChallenge.js";
import { buildColliders, KIND } from "../../viewer/drive/colliders.js";
import { createBikeEnv } from "../../viewer/bike/bikeEnv.js";
import { applyFeel } from "../../viewer/bike/bikeFeel.js";
import { tdzScan } from "./tdzScan.mjs";
import { readFileSync } from "node:fs";

/** the allocation loop: the height, the ground query and the paint over the whole riding area, 1 000 000 x 3 lookups on a
 *  settled heap -> young collections (run here and in the old child: the same loop, the same points) */
async function allocRun() {
  const { spotHeight: H, spotGround: G, spotPaint: Pn } = await import("../../viewer/bike/bikeSpot.js");
  let gcs = 0; const obs = new PerformanceObserver((l) => { gcs += l.getEntries().length; }); obs.observe({ entryTypes: ["gc"] });
  const tick = () => new Promise((r) => setImmediate(r));
  const A = new Float64Array(1), Q = {}, W4 = [0, 0, 0, 0];
  const pts = []; for (let i = 0; i < 4000; i++) pts.push([-45 + (i * 7.31) % 88, -25 + (i * 3.77) % 80]);
  const run = (n) => { for (let i = 0; i < n; i++) { const p = pts[i % 4000]; A[0] += H(p[0], p[1]); G(p[0], p[1], Q); Pn(p[0], p[1], W4); } };
  run(2e5);
  v8.setFlagsFromString("--expose-gc"); runInNewContext("gc")(); v8.setFlagsFromString("--no-expose-gc");
  await tick(); gcs = 0;
  run(1e6);
  await tick(); obs.disconnect();
  return gcs;
}
// ---------------------------------------------------------------- the switch's child (BIKETERRAIN_OLD=1): one JSON line
if (process.argv.includes("--child-old")) {
  const { buildSpotMeshes } = await import("../../viewer/bike/bikeSpotMeshes.js");
  const M = buildSpotMeshes({ keepPieces: false });
  let maxH = 0; for (let x = -40; x <= 40; x += 1.7) for (let z = -20; z <= 54; z += 1.3) maxH = Math.max(maxH, Math.abs(terrainExtra(x, z)), Math.abs(vergeH(x, z)));
  const gcs = await allocRun();
  console.log(JSON.stringify({ gcs, on: TERRAIN_STATE.on, maxH, dress: dressItems().length, fences: FENCES.length, solids: SOLIDS.length, spots: Object.keys(SPOT_SPOTS).length, mats: M.parts.map((p) => p.mat), weeds: weedPlan(() => true).length, paint: terrainPaint(-28, 47) }));
  process.exit(0);
}

const quiet = process.argv.includes("--quiet");
const rows = [];
let failed = 0;
const check = (name, ok, got, want) => { rows.push([name, ok ? "PASS" : "FAIL", got, want]); if (!ok) failed++; };
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : String(v)), f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : String(v)), f3 = (v) => (Number.isFinite(v) ? v.toFixed(3) : String(v));
const T0 = performance.now();
applyFeel("new");
const CL = spotColliders(KIND), COL = withOneWay(buildColliders(CL.polys, CL.circles, CL.bounds), CL);
const env = createBikeEnv({ sets: () => [COL], ground: spotGround, edges: spotEdges, wallrides: null });
const { buildSpotMeshes } = await import("../../viewer/bike/bikeSpotMeshes.js");
const M = buildSpotMeshes();
const F = SPOT.fine;
/** the old lab (?biketerrain=old) measured in a child process */
const OLD = JSON.parse(spawnSync(process.execPath, ["--import", "./tools/heap/register.mjs", "tools/bike/terrainTest.mjs", "--child-old"], { env: { ...process.env, BIKETERRAIN_OLD: "1" }, encoding: "utf8" }).stdout.trim().split("\n").pop());

// =============================================================================================== ONE HEIGHT FIELD
/** the drawn height at (x, z): the fine grid's triangle under it (the grid's own index: a, c, b / b, c, d) */
function drawnAt(geo, x, z, F0 = F) {
  const nx = Math.round((F0.x1 - F0.x0) / F0.res), i = Math.min(nx - 1, Math.floor((x - F0.x0) / F0.res)), j = Math.floor((z - F0.z0) / F0.res);
  const p = geo.attributes.position, a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
  const u = (x - p.getX(a)) / F0.res, v = (z - p.getZ(a)) / F0.res;
  // triangles (a, c, b) [u + v <= 1] and (b, c, d)
  if (u + v <= 1) return p.getY(a) + (p.getY(b) - p.getY(a)) * u + (p.getY(c) - p.getY(a)) * v;
  return p.getY(d) + (p.getY(c) - p.getY(d)) * (1 - u) + (p.getY(b) - p.getY(d)) * (1 - v);
}
/** the worst |ridden - drawn| over sample points (the comparator; the self-test feeds it a broken field) */
function mismatch(pts, ridden, drawn) {
  let worst = 0, at = null;
  for (const [x, z] of pts) { const e = Math.abs(ridden(x, z) - drawn(x, z)); if (e > worst) { worst = e; at = [x, z]; } }
  return { worst, at };
}
const fine = M.ground.fine.geo;
{
  // (a) the vertices: bit for bit
  const p = fine.attributes.position; let bad = 0;
  for (let k = 0; k < p.count; k += 7) if (Math.abs(p.getY(k) - Math.fround(terrainH(p.getX(k), p.getZ(k)))) > 1e-6) bad++;
  const Q = {}; let qb = 0;
  for (let k = 0; k < p.count; k += 97) { const x = p.getX(k), z = p.getZ(k); if (solidAt(x, z)) continue; spotGround(x, z, Q); if (Math.abs(Q.h - spotHeightRamped(x, z)) > 1e-9 || Math.abs(spotHeight(x, z) - terrainH(x, z)) > 1e-9) qb++; }
  check("one height field: the drawn ground grid's vertices are terrainH (float32, every 7th of 140 000) and the bike's ground query returns the same function off the solids",
    bad === 0 && qb === 0, `${bad} vertices off, ${qb} ground-query points off`, "0 / 0");
  // (b) between the vertices, along the riding lines
  const lines = [];
  const L = TERRAIN.loop, T = TERRAIN.trail, B = TERRAIN.bowl;
  for (let s = 0; s <= L.bx - L.ax; s += 0.031) for (const dz of [-0.8, 0, 0.8]) { lines.push([L.ax + s, L.z + L.R + dz]); lines.push([L.ax + s, L.z - L.R + dz]); }
  for (let a = 0; a <= Math.PI; a += 0.01) for (const r of [L.R - 0.8, L.R, L.R + 0.6]) { lines.push([L.bx + Math.sin(a) * r, L.z + Math.cos(a) * r]); lines.push([L.ax - Math.sin(a) * r, L.z + Math.cos(a) * r]); }
  for (let s = 0; s <= T.L; s += 0.031) for (const q of [-0.7, 0, 0.7]) lines.push([T.ax + T.ux * s + T.uz * q, T.az + T.uz * s - T.ux * q]);
  for (let x = B.x - B.R - 1; x <= B.x + B.R + 1; x += 0.031) lines.push([x, B.z + 0.13], [x, B.z - 2.07]);
  for (let z = 44; z <= 52.7; z += 0.031) lines.push([-1.13, z], [20.07, z]);
  const off = lines.filter(([x, z]) => !solidAt(x, z));
  const m = mismatch(off, terrainH, (x, z) => drawnAt(fine, x, z));
  check("ridden = drawn between the vertices: along every riding line (the jump loop's straights + berms, the bump trail, across the bowl, up the north bank) the drawn triangles within 2 cm of the height the wheels ride (the jump line's kinks on the grid's lines)",
    m.worst < 0.02, `worst ${f3(m.worst)} m at (${m.at?.map(f2)}) over ${off.length} points`, "< 0.02 m");
  // (c) the border: level 0 (the far grid's 4 m triangles meet it with no crack)
  let border = 0;
  for (let x = F.x0; x <= F.x1; x += 0.25) border = Math.max(border, Math.abs(terrainH(x, F.z0)), Math.abs(terrainH(x, F.z1)));
  for (let z = F.z0; z <= F.z1; z += 0.25) border = Math.max(border, Math.abs(terrainH(F.x0, z)), Math.abs(terrainH(F.x1, z)));
  check("the fine grid's border is level (0: the far grid meets it with no crack, no step)", border < 1e-9, `max |h| ${f3(border)} m`, "0");
  // (d) the things that stand at y 0: the solids' footprints, the benches, the street corner's area, the props' strip
  let flat = 0; const where = [];
  for (const S of SOLIDS) for (let x = S.x0 - 0.1; x <= S.x1 + 0.1; x += 0.2) for (let z = S.zmin - 0.1; z <= S.zmax + 0.1; z += 0.2) { const h = Math.abs(terrainH(x, z)); if (h > flat) { flat = h; where[0] = S.name; } }
  for (const b of SPOT_FURNITURE.benches) for (let dx = -1.2; dx <= 1.2; dx += 0.3) for (let dz = -0.6; dz <= 0.6; dz += 0.3) { const h = Math.abs(terrainH(b.x + dx, b.z + dz)); if (h > flat) { flat = h; where[0] = b.id; } }
  { const A = CORNER.area; for (let x = A.x0; x <= A.x1; x += 0.4) for (let z = A.z0; z <= A.z1; z += 0.4) { const h = Math.abs(terrainH(x, z)); if (h > flat) { flat = h; where[0] = "corner"; } } }
  for (let x = SPOT.wall.x0; x <= SPOT.wall.x1; x += 0.4) for (let z = SPOT.wall.z + 0.2; z <= SPOT.plaza.z0; z += 0.3) { const h = Math.abs(terrainH(x, z)); if (h > flat) { flat = h; where[0] = "wall-foot strip"; } }
  check("level where things stand at 0: every solid's footprint (+10 cm), the benches, the street corner, the props' strip at the graffiti wall (< 5 mm)", flat < 0.005, `max |h| ${f3(flat)} m${where[0] ? ` (${where[0]})` : ""}`, "< 0.005 m");
  // (e) the verge: soft (no step), 5 cm, only off the plaza
  let maxSlope = 0, minV = 0;
  for (let x = SPOT.plaza.x0 - 7; x <= SPOT.plaza.x1 + 7; x += 0.25) for (let z = SPOT.plaza.z0 - 7; z <= SPOT.plaza.z1 + 7; z += 0.25) {
    const v = vergeH(x, z), g = Math.max(Math.abs(vergeH(x + 0.05, z) - v), Math.abs(vergeH(x, z + 0.05) - v)) / 0.05;
    maxSlope = Math.max(maxSlope, g); minV = Math.min(minV, v);
  }
  check("the plaza's verge: the grass eased 4-5 cm under the asphalt's edge, never a step (slope < 15 %)", minV < -0.03 && minV >= -0.051 && maxSlope < 0.15, `deepest ${f3(minV)} m, steepest ${f2(maxSlope * 100)} %`, "-3..-5 cm, < 15 %");
}

// =============================================================================================== THE RIDES
const spawnAt = (x, z, h, v) => { const q = {}; env.ground(x, z, q); const s = createBikeState(x, z, h, q.h); s.vx = Math.sin(h) * v; s.vz = Math.cos(h) * v; return s; };
const PI = Math.PI;
const steerTo = (s, h) => { let e = h - s.heading; e -= Math.round(e / (2 * PI)) * 2 * PI; return Math.max(-1, Math.min(1, e / 0.25)); };
/** a ride; per step the snag watch: a sudden loss of speed with a wheel down and no brake (a wheel caught on an edge) */
function ride(s, input, secs, stop = null) {
  const L = []; let n = s.landings, snag = 0, v0 = bikeSpeed(s), air = 0, gap = 0, contact = 0, steps = 0;
  for (let i = 0, N = Math.round(secs / DT); i < N; i++) {
    const inp = input(s, i * DT);
    stepBike(s, inp, env);
    const v = bikeSpeed(s);
    // (a landing's impact is a landing - graded by the physics' own bands - not a snag: 0.25 s after one is left out)
    if ((s.contact[0] || s.contact[1]) && !inp.brake && v0 - v > 0.25 && s.t - (s.lastLanding?.t ?? -9) > 0.25) { snag++; if (process.env.SNAGLOG) console.log("snag", f2(s.x), f2(s.z), f2(v0), f2(v), s.air, s.lastLanding?.band, f2(s.t - (s.lastLanding?.t ?? -9))); }          // (> 15 m/s^2 in one 1/60 s step)
    v0 = v; steps++;
    if (s.air) air += DT; else { contact++; for (let w = 0; w < 2; w++) if (s.contact[w] && !nearSolid(s.wheelPos[w * 2], s.wheelPos[w * 2 + 1])) { const g = s.wheelBot[w] - env.ground(s.wheelPos[w * 2], s.wheelPos[w * 2 + 1], Q2).h; if (Math.abs(g) > gap) gap = Math.abs(g); } }
    if (s.landings > n) { n = s.landings; L.push(s.lastLanding); }
    if (s.crashed || (stop && stop(s))) break;
  }
  s._L = L; s._snag = snag; s._air = air; s._gap = gap; s._contact = contact / Math.max(1, steps);
  return s;
}
const Q2 = {};
const nearSolid = (x, z) => solidAt(x, z) || solidAt(x, z + 0.6) || solidAt(x, z - 0.6) || solidAt(x + 0.6, z) || solidAt(x - 0.6, z);
const crashTxt = (s) => `${s.crashes} crashes${s.crashes ? ` ("${s.crashCause}")` : ""}`;
const airs = (s, t = 0.25) => s._L.filter((l) => l.air > t);
const feel = [];
const note = (name, s) => feel.push(`${name}: ${crashTxt(s)}, ${s._snag} snags, air ${f2(s._air)} s, ${airs(s).length} airs (${s._L.map((l) => l.band).join(" ") || "-"}), ground gap <= ${f3(s._gap)} m, ${f1(bikeSpeed(s))} m/s out`);
const L = TERRAIN.loop;
{
  // the jump line eastbound at speed: the tabletop and the double
  const end = L.ax + JUMPS.end + 0.5;
  const fast = ride(spawnAt(L.ax - 0.3, L.z + L.R, PI / 2, 6.6), (s) => ({ pedal: bikeSpeed(s) < 6.4 ? 1 : 0, steer: steerTo(s, PI / 2 + (L.z + L.R - s.z) * 0.3) }), 8, (s) => s.x > end);
  note("jump line at 24 km/h", fast);
  const bad = fast._L.filter((l) => l.band === "bail");
  check("the jump line at 24 km/h (eastbound, pedalling): airs off the tabletop and the double, landed (no bail), ridden out, no snag",
    fast.crashes === 0 && fast.x > end && airs(fast).length >= 1 && !bad.length && fast._snag === 0, `${crashTxt(fast)}, ${airs(fast).length} airs (${fast._L.map((l) => `${f2(l.air)} s ${l.band}`).join(", ")}), ${fast._snag} snags`, "airs, no bail / crash / snag");
  const slow = ride(spawnAt(L.ax - 0.3, L.z + L.R, PI / 2, 3.0), (s) => ({ pedal: bikeSpeed(s) < 3.0 ? 1 : 0, steer: steerTo(s, PI / 2 + (L.z + L.R - s.z) * 0.3) }), 14, (s) => s.x > end);
  note("jump line rolled at 11 km/h", slow);
  check("the jump line rolled at 11 km/h (the double's gap filled: rollable for a beginner): over both, no crash, no snag", slow.crashes === 0 && slow.x > end && slow._snag === 0, `${crashTxt(slow)}, ${slow._snag} snags, out at x ${f1(slow.x)}`, "through, no crash");
  // a lap: the loop followed (the stadium's centre line), pumped / pedalled
  const follow = (dir) => (s) => {
    const t = Math.max(0, Math.min(1, (s.x - L.ax) / (L.bx - L.ax))), px = L.ax + (L.bx - L.ax) * t;
    const dx = s.x - px, dz = s.z - L.z, d = Math.hypot(dx, dz) || 1;
    let tx = dz / d * dir, tz = -dx / d * dir; const back = (L.R - d) * 0.6; tx += dx / d * back; tz += dz / d * back;
    return steerTo(s, Math.atan2(tx, tz));
  };
  const lap = spawnAt(L.ax, L.z + L.R, PI / 2, 5.2); let turned = 0, prev = Math.atan2(lap.z - L.z, lap.x - (L.ax + L.bx) / 2), minV = 99;
  ride(lap, (s) => { const a = Math.atan2(s.z - L.z, s.x - (L.ax + L.bx) / 2); let da = a - prev; da -= Math.round(da / (2 * PI)) * 2 * PI; turned += da; prev = a; if (s.t > 2) minV = Math.min(minV, bikeSpeed(s)); const on = s.contact[0] || s.contact[1], av = (s.slope[0] + s.slope[1]) / 2; return { pedal: on && av >= -0.08 ? 1 : 0, pump: on && av < -0.08 ? 1 : 0, steer: follow(1)(s) }; }, 30);
  const laps = Math.abs(turned) / (2 * PI);
  note("jump loop laps", lap);
  check("the jump loop, pedalled up and pumped down the backsides: laps round both berms (1.3 m), over the jumps and the rollers, never stalls (> 1 m/s even rolling the double), no crash, no snag", lap.crashes === 0 && laps >= 1 && minV > 1.0 && lap._snag === 0, `${f2(laps)} laps in 30 s, min ${f1(minV)} m/s, ${crashTxt(lap)}, ${lap._snag} snags`, ">= 1 lap, 0 crashes");
  // the rollers westbound, pumped (no pedalling)
  const pump = ride(spawnAt(L.bx + 0.5, L.z - L.R, -PI / 2, 4.5), (s) => { const on = s.contact[0] || s.contact[1], av = (s.slope[0] + s.slope[1]) / 2; return { pump: on && av < -0.04 ? 1 : 0, steer: steerTo(s, -PI / 2 + (s.z - (L.z - L.R)) * 0.3) }; }, 6, (s) => s.x < L.ax);
  note("rollers pumped", pump);
  check("the rollers westbound, pumped with no pedalling: through, no crash, still rolling", pump.crashes === 0 && pump.x < L.ax + 1 && bikeSpeed(pump) > 2, `${crashTxt(pump)}, out ${f1(bikeSpeed(pump))} m/s at x ${f1(pump.x)}`, "through");
}
{
  // the bump trail into the bowl and across it
  const T = TERRAIN.trail, B = TERRAIN.bowl, h = Math.atan2(T.ux, T.uz);
  const tr = ride(spawnAt(T.ax - T.ux, T.az - T.uz, h, 5), (s) => { const tgt = Math.hypot(s.x - B.x, s.z - B.z) > 2 && (s.x - B.x) * T.ux + (s.z - B.z) * T.uz < 0 ? Math.atan2(B.x - s.x, B.z - s.z) : h; return { pedal: bikeSpeed(s) < 5 ? 1 : 0, steer: steerTo(s, tgt) }; }, 9, (s) => (s.x - B.x) * T.ux + (s.z - B.z) * T.uz > B.R + 1);
  note("bump trail + bowl", tr);
  check("the bump trail (5 rolling bumps) into the bowl and up its far side: no crash, no snag, the wheels on the ground", tr.crashes === 0 && tr._snag === 0 && (tr.x - B.x) * T.ux + (tr.z - B.z) * T.uz > B.R, `${crashTxt(tr)}, ${tr._snag} snags, contact ${f1(tr._contact * 100)} %`, "through, 0 crashes");
  const cross = ride(spawnAt(B.x - B.R - 1.5, B.z, PI / 2, 4), (s) => ({ pedal: bikeSpeed(s) < 4 ? 1 : 0 }), 8, (s) => s.x > B.x + B.R + 1);
  note("bowl crossed (grass sides)", cross);
  check("the bowl ridden across at 14 km/h over its grass sides (down, the floor, up and out): no crash, no snag", cross.crashes === 0 && cross._snag === 0 && cross.x > B.x + B.R, `${crashTxt(cross)}, out at x ${f1(cross.x)} (${f1(bikeSpeed(cross))} m/s)`, "out, no crash");
  const bank = ride(spawnAt(-14, 46.5, 0, 5), () => ({ pedal: 1 }), 2.2, (s) => s.z > 51.8);
  note("north bank climbed", bank);
  check("up the north bank toward the fence (1.35 m, pedalling): no crash, no snag", bank.crashes === 0 && bank._snag === 0 && bank.z > 50, `${crashTxt(bank)}, reached z ${f1(bank.z)}`, "up, no crash");
  for (const k of TERRAIN.diy.kickers) {
    const s = ride(spawnAt(k.xc, k.z0 - 5, 0, 5.5), (q) => ({ pedal: bikeSpeed(q) < 5.5 ? 1 : 0 }), 4, (q) => q.z > k.z1 + 4);
    note(k.name, s);
    check(`the ${k.name} (${f2(k.h)} m, ${k.lip} deg) at 20 km/h: an air, landed, no crash`, s.crashes === 0 && s._air > 0.15 && s.z > k.z1 + 2, `${crashTxt(s)}, air ${f2(s._air)} s`, "an air, no crash");
  }
}

// =============================================================================================== THE DRESSING
{
  const DRESS = new Set(["pallet board", "tyre", "trolley castor", "trolley leg", "trolley frame", "trolley post", "trolley wire", "trolley handle post", "trolley handle", "scaffold base plate", "scaffold standard", "scaffold ledger", "scaffold brace", "scaffold board", "fallen fence board", "can"]);
  const pcs = M.parts.flatMap((p) => p.pieces.filter((q) => DRESS.has(q.name)).map((q) => ({ ...q, mat: p.mat })));
  const grounded = pcs.filter((q) => !q.on);
  const bad = [];
  for (const q of grounded) {
    let lo = Infinity, hi = -Infinity;
    for (const [x, y, z] of q.feet) { const d = y - terrainH(x, z); lo = Math.min(lo, d); hi = Math.max(hi, d); }
    if (hi > 0.02 || lo < -0.12) bad.push(`${q.name} ${f3(lo)}..${f3(hi)}`);
  }
  check("every dressing piece on the ground touches it: its feet 0-12 cm into the ground (nothing floating > 2 cm, nothing swallowed), the rest on what carries it",
    grounded.length > 20 && !bad.length && pcs.every((q) => !q.on || q.on.length), bad.slice(0, 5).join("; ") || `${pcs.length} pieces, ${grounded.length} on the ground`, "all");
  const items = dressItems(); const tilt = [];
  for (const it of items) { const [lo, hi] = footRange(it, terrainH); if (hi - lo > 0.1 && it.kind !== "board") tilt.push(`${it.kind} ${f2(hi - lo)}`); }
  const colliders = CL.polys.filter((p) => ["pallets", "tyres", "trolley", "scaffold"].includes(p.what)).length;
  check("the dressing stands on level-enough ground (< 10 cm across its footprint) and every standing item has its collider", !tilt.length && colliders === items.filter((i) => !i.noCollide).length,
    `${items.length} items, ${colliders} colliders${tilt.length ? `; tilted: ${tilt.join(", ")}` : ""}`, "level, all");
  // the weeds: off the lines
  const W4 = [0, 0, 0, 0];
  const keep = (x, z) => { spotPaint(x, z, W4); if (W4[0] + W4[1] + W4[2] + W4[3] > 0.12) return false; for (const [dx, dz] of [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) if (solidAt(x + dx, z + dz)) return false; if (dressAt(x, z, 0.5)) return false; if ([...NEAR_TREES, ...YOUNG_TREES].some(([tx, tz]) => (tx - x) ** 2 + (tz - z) ** 2 < 0.5) || SPOT_LAMPS.some((l) => (l.x - x) ** 2 + (l.z - z) ** 2 < 0.8)) return false; return true; };
  const W = weedPlan(keep); let onLine = 0;
  for (const [x, z] of W) { spotPaint(x, z, W4); if (W4[2] > 0.2 || W4[0] > 0.1 || solidAt(x, z)) onLine++; }
  check("the weed clumps (tall grass, nettles, brambles) grow on the wild edges only: off every painted line, solid, item, trunk and lamp; <= 420 instances",
    W.length > 150 && W.length <= 420 && onLine === 0 && W.every(([x, z]) => wildness(x, z) >= 0.55), `${W.length} clumps (${[0, 1, 2].map((k) => W.filter((w) => w[2] === k).length).join(" / ")}), ${onLine} on a line`, "150-420, 0");
  // the timed lines' gates: where they were, on level ground the terrain did not touch
  const gates = [];
  for (const c of CHALLENGES) { if (c.start) gates.push([c.id + " start", c.start[0], c.start[1]]); for (const st of c.steps || []) if (st.gate) gates.push([`${c.id} ${st.label}`, st.gate[0], st.gate[1]]); }
  const off = gates.filter(([, x, z]) => Math.abs(terrainExtra(x, z)) > 1e-6 || Math.abs(vergeH(x, z)) > 0.002);
  check("the timed lines' start / finish / check gates sit on the ground as before (the new relief and the verge 0 there: drawn at height(x, z) = the ground)", gates.length >= 6 && !off.length, off.map((g) => g[0]).join(", ") || `${gates.length} gates`, "all");
  // the budget: draws / tris / instances
  const old = OLD;
  const tris = M.parts.reduce((a, p) => a + p.geo.attributes.position.count / 3, 0);
  const newMats = M.parts.map((p) => p.mat).filter((m) => !old.mats.includes(m));
  const draws = newMats.length * 2 + 1;                       // (each merged part: its colour + its shadow pass; the weeds: one, no shadow)
  check("the budget: the dressing merged into the lab's parts (new: rubber, litter) + the weeds' one instanced draw: <= +10 draws (shadow passes counted), < 260 000 merged triangles, the young trees in the trees' field",
    draws <= 10 && tris < 260000 && M.trees.length === 230, `+${draws} draws (${newMats.join(", ")} x 2 + weeds), ${Math.round(tris)} triangles, ${M.trees.length} trees`, "<= +10");
  // the switch
  check("?biketerrain=old (BIKETERRAIN_OLD=1, a child process): flat (no relief, no verge), no dressing, no weeds, the old fence + spots, no new material",
    old.on === false && old.maxH === 0 && old.dress === 0 && old.weeds === 0 && old.fences === 2 && old.solids === SOLIDS.length - 2 && old.paint === 0 && !old.mats.includes("rubber") && Object.keys(SPOT_SPOTS).length - old.spots === 4,
    JSON.stringify({ on: old.on, maxH: old.maxH, dress: old.dress, fences: old.fences, solids: old.solids }), "flat, none");
}

// =============================================================================================== ALLOCATION
{
  const gNew = await allocRun();
  check("no more garbage than the flat lab: the height, the ground query and the paint over the whole riding area (1 000 000 x 3 lookups, settled heap) within the old ground's young collections + 50 % (every solid one shape: the lookup loops stay monomorphic; the new terms early-out / write a Float64Array, never a boxed number across a call)",
    gNew <= OLD.gcs * 1.5 + 3, `${gNew} collections (the flat lab ${OLD.gcs})`, `<= ${Math.round(OLD.gcs * 1.5 + 3)}`);
}

// =============================================================================================== THE LOOK'S MODULES
// (the TSL materials need a browser canvas, so no node test builds them: a first build shipped a "const diy" declared
// below its first use in plywoodMat - the lab did not boot. A static scan: no const / let read above its declaration.)
const LOOK_FILES = ["debug/bikeSpotLook.js", "debug/bikeDressLook.js", "viewer/bike/bikeSpotMeshes.js", "viewer/bike/bikeSpot.js", "viewer/bike/bikeTerrain.js"];
const ROOTP = new URL("../../", import.meta.url);
{
  const hits = LOOK_FILES.flatMap((f) => tdzScan(f, readFileSync(new URL(f, ROOTP), "utf8")));
  check("the look's modules boot: no const / let read above its declaration in a function (a TDZ error the node tests cannot reach: the materials are built in the browser only)",
    hits.length === 0, hits.map((h) => `${h.file}:${h.used} ${h.fn}() reads ${h.name} (declared line ${h.declared})`).join("; ") || `${LOOK_FILES.length} files clean`, "none");
}

// =============================================================================================== SELF-TEST
{
  const pts = []; for (let x = -30; x <= -20; x += 0.13) pts.push([x, TERRAIN.loop.z + TERRAIN.loop.R]);
  const broken = mismatch(pts, (x, z) => terrainH(x, z) + (Math.abs(x + 25) < 0.5 ? 0.03 : 0), (x, z) => drawnAt(fine, x, z));
  const floating = (() => { const q = M.parts.find((p) => p.mat === "rubber").pieces[0]; return q.feet.some(([x, y, z]) => y + 0.05 - terrainH(x, z) > 0.02); })();
  // CRLF -> LF: a checkout with core.autocrlf (the main checkout) has CRLF, and the injected line D ends in "\n" (the merge of 2026-12-03 failed on main only)
  const tdzSrc = readFileSync(new URL("debug/bikeSpotLook.js", ROOTP), "utf8").replace(/\r\n/g, "\n"), D = "  const diy = aux.z.greaterThan(0.5).select(float(1), float(0)), diyId = aux.z;\n";
  const tdzCaught = tdzSrc.includes(D) && tdzScan("x", tdzSrc.replace(D, "").replace("  paintC = mix(paintC, diyPaint, diy);", D + "  paintC = mix(paintC, diyPaint, diy);")).some((h) => h.name === "diy");
  const slopeGate = Math.abs(terrainExtra(-28, TERRAIN.loop.z + TERRAIN.loop.R)) > 1e-6 || Math.abs(terrainExtra(TERRAIN.bowl.x - 4, TERRAIN.bowl.z)) > 1e-6;
  check("self-test: a 3 cm bump in the ridden field only, a tyre lifted 5 cm, a gate moved onto the jump line / the bowl's side, the DIY paint read above its declaration are all caught",
    broken.worst > 0.02 && floating && slopeGate && tdzCaught, `mismatch ${f3(broken.worst)} m, lifted tyre caught ${floating}, slope gate caught ${slopeGate}, use-before-declaration caught ${tdzCaught}`, "all caught");
}

const ms = performance.now() - T0;
if (!quiet) { for (const r of rows) console.log(`| ${r.join(" | ")} |`); console.log("\nhow it rides:\n  " + feel.join("\n  ")); }
else for (const r of rows) if (r[1] === "FAIL") console.log(`| ${r.join(" | ")} |`);
console.log(failed ? `${failed} terrain check(s) FAIL (${(ms / 1000).toFixed(1)} s)` : `all ${rows.length} terrain checks pass (${(ms / 1000).toFixed(1)} s)`);
process.exit(failed ? 1 : 0);
