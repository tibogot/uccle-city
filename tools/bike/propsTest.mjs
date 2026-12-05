// node --import ./tools/heap/register.mjs tools/bike/propsTest.mjs [--quiet]: THE BIKE LAB'S LOOSE PROPS AND BUILT RAMPS
// (claude/bikeprops, 2026-12-03; gate row `bikeprops`):
//   rule bike-props        (viewer/bike/bikeProps.js, viewer/props/propWorld.js exact mode, debug/bikeProps.js) cones,
//                          wheelie bins, a football, crates, buckets: the bike knocks them, they tumble and settle (no
//                          jitter at rest), never under the ground (58 km/h hits), heavy ones slow the bike a little,
//                          one fixed pool (no per-frame allocation, static buffers + update ranges), R resets them,
//                          the geometry closed and standing on the ground; ?bikeprops=0 none (the cones posts again)
//   rule bike-build-ramps  a plank on bricks the kid builds (hold Enter, release): in the ground the bike / props ride
//                          (the bike rides up and off it, the ramp hop pops at its lip, clean landings), knocked over
//                          from the side, removed (Backspace), a fixed cap of 6 (the oldest goes), keys with no clash
//                          (AZERTY-safe codes); ?bikebuild=0 none
import { PerformanceObserver, constants } from "node:perf_hooks";
import v8 from "node:v8";
import { readFileSync } from "node:fs";
import * as THREE from "three/webgpu";
import { DT, createBikeState, stepBike } from "../../viewer/bike/bikePhysics.js";
import { spotHeightRamped, spotSurface, spotColliders, withOneWay, spotEdges, CONES, SPOT_PROPS } from "../../viewer/bike/bikeSpot.js";
import { buildColliders, KIND } from "../../viewer/drive/colliders.js";
import { createBikeEnv } from "../../viewer/bike/bikeEnv.js";
import { applyFeel } from "../../viewer/bike/bikeFeel.js";
import { createLabProps, BUILD, PROP_CLASSES, rampTopAt } from "../../viewer/bike/bikeProps.js";
import { BikeGround, BikePt } from "../../viewer/bike/bikeAlloc.js";
import { propGeometries, openEdges } from "../../viewer/bike/bikePropsMeshes.js";
import { createPool, createGhost, BUILD_KEYS } from "../../debug/bikeProps.js";
import { CONTROLS, ONE_SHOT, keyClashes, KEYS } from "../../viewer/bike/bikeInput.js";
import { buildSpotMeshes } from "../../viewer/bike/bikeSpotMeshes.js";

const quiet = process.argv.includes("--quiet");
const rows = [];
let failed = 0;
const check = (name, ok, got, want) => { rows.push([name, ok ? "PASS" : "FAIL", got, want]); if (!ok) failed++; };
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : String(v)), cm = (v) => `${(v * 100).toFixed(1)} cm`, pc = (v) => `${(v * 100).toFixed(0)} %`;
const T0 = performance.now();
applyFeel("new");
const CL = spotColliders(KIND), COL = withOneWay(buildColliders(CL.polys, CL.circles, CL.bounds), CL);
let env;
const L = createLabProps({ base: spotHeightRamped, surface: spotSurface, sets: () => [COL], solidAt: (x, y, z) => env.solidAt(x, y, z) });
env = createBikeEnv({ sets: () => [COL], ground: L.ground, edges: spotEdges });
const W = L.world, base = spotHeightRamped;
const spawn = (x, z, h, v) => { const s = createBikeState(x, z, h, L.height(x, z)); s.vx = Math.sin(h) * v; s.vz = Math.cos(h) * v; return s; };
/** a frame (1/60 s): the guard, two bike steps, the props */
const frame = (s, input = { pedal: 0 }) => { const x0 = s.x, z0 = s.z; L.guard(s, 1 / 60); stepBike(s, input, env); stepBike(s, input, env); L.step(1 / 60, s, x0, z0); };
/** the lowest drawn point of every moved prop / fallen piece against the ground under it (m; < 0 = under): the models'
 *  vertices (every 3rd) through each item's pose, as the pool draws them */
const GEO = propGeometries(), VS = {};
for (const [k, g] of Object.entries(GEO)) { const a = g.attributes.position.array, out = []; for (let i = 0; i < a.length / 3; i += 3) out.push(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]); VS[k] = Float64Array.from(out); }
const PO = new Float64Array(7);
/** how far a point under the height is inside a solid sideways: at a step's edge (a box, a ramp's side) the ground
 *  within a few cm is below it - the point is that far into the face, not under the ground (m; Infinity: deeper) */
const sideIn = (x, y, z) => { for (let r = 0.01; r <= 0.051; r += 0.01) for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2; if (L.height(x + Math.cos(t) * r, z + Math.sin(t) * r) <= y + 0.002) return r; } return Infinity; };
const itemLow = (i) => {
  if (!L.itemPose(i, PO)) return Infinity;
  const [x, y, z, qx, qy, qz, qw] = PO, v = VS[L.items[i]];
  let lo = Infinity;
  for (let j = 0; j < v.length; j += 3) {
    const vx = v[j], vy = v[j + 1], vz = v[j + 2];
    // q * v (the pose's rotation)
    const tx = 2 * (qy * vz - qz * vy), ty = 2 * (qz * vx - qx * vz), tz = 2 * (qx * vy - qy * vx);
    const wx = x + vx + qw * tx + (qy * tz - qz * ty), wy = y + vy + qw * ty + (qz * tx - qx * tz), wz = z + vz + qw * tz + (qx * ty - qy * tx);
    let d = wy - L.height(wx, wz); if (d < -0.02) d = Math.max(d, -sideIn(wx, wy, wz)); if (d < lo) lo = d;
  }
  return lo;
};
const moving = () => { const out = []; L.props.forEach((p, i) => { if (p.slot >= 0) out.push(i); }); L.ramps.forEach((R, r) => { if (R.on && !R.standing) R.pieces.forEach((q, j) => { if (q.slot >= 0) out.push(L.props.length + r * 7 + j); }); }); return out; };
const LOW = { item: "" };
const lowest = () => { let lo = Infinity; for (const i of moving()) { const d = itemLow(i); if (d < lo) { lo = d; LOW.cur = L.items[i]; } } return lo; };
const track = (lo, cur) => { if (cur < lo) LOW.item = LOW.cur; return Math.min(lo, cur); };
/** prop p moved home to (x, z) (the rest of the lab as it was), everything back home asleep */
const moveHome = (p, x, z) => { const dy = p.home[1] - base(p.home[0], p.home[2]); p.home[0] = x; p.home[2] = z; p.home[1] = base(x, z) + dy; L.reset(); };
const homes = L.props.map((p) => Float64Array.from(p.home));
const restoreHomes = () => { L.props.forEach((p, i) => p.home.set(homes[i])); L.clearBuilt(); L.reset(); };
const footOf = (p) => [W.dpos[p.d * 3], W.dpos[p.d * 3 + 1], W.dpos[p.d * 3 + 2]];
const upY = (p) => { const q = p.d * 4, x = W.dq[q], z = W.dq[q + 2]; return 1 - 2 * (x * x + z * z); };   // (the model's up axis, its world y)
const CLEAR = [0, -13.4];                        // (an open line on the plaza: the bike from (0, -17.5) north)

// =============================================================================================== THE MODELS
{
  const G = propGeometries(), bad = [];
  let verts = 0;
  for (const [k, g] of Object.entries(G)) {
    g.computeBoundingBox(); const b = g.boundingBox, open = openEdges(g);
    verts += g.attributes.position.count;
    if (open) bad.push(`${k} ${open} open edges`);
    if (b.min.y > 0.0005 || b.min.y < -0.005) bad.push(`${k} foot ${cm(b.min.y)}`);
    for (const a of ["position", "normal", "color", "aux"]) if (!g.attributes[a]) bad.push(`${k} no ${a}`);
  }
  check("the models: every kind closed (0 open edges), its foot 0..5 mm into the ground (joins rule), colour / aux per vertex", !bad.length, bad.join("; ") || `${Object.keys(G).length} kinds, ${verts} vertices`, "closed, on the ground");
}

// =============================================================================================== THE PROPS AT REST
{
  // settled where they stand: on the ground, asleep
  const off = L.props.map((p) => { const [x, y, z] = footOf(p); return y - base(x, z); });
  const worst = Math.max(...off.map(Math.abs));
  check(`the ${L.props.length} props settle on the ground (feet within 1 cm), all asleep`, worst < 0.01 && W.nAwake === 0 && L.props.every((p) => p.d >= 0 && p.slot < 0), `worst ${cm(worst)}, ${W.nAwake} awake`, "< 1 cm, 0 awake");
  // no jitter: 10 s of frames with nobody near -> nothing wakes, nothing moves (not a bit)
  const before = Float64Array.from(W.dpos.subarray(0, W.dN * 3));
  for (let i = 0; i < 600; i++) L.step(1 / 60, null);
  let moved = 0; for (let i = 0; i < before.length; i++) moved = Math.max(moved, Math.abs(W.dpos[i] - before[i]));
  check("no jitter at rest: 10 s of frames, nothing wakes, nothing moves", W.nAwake === 0 && moved === 0, `${W.nAwake} awake, moved ${moved}`, "0, 0");
  // woken all at once where they stand: back asleep within 3 s, < 1 cm from where they were
  for (const p of L.props) W.wake(p);
  let t = 0; for (; t < 6 && W.nAwake; t += 1 / 60) L.step(1 / 60, null);
  let drift = 0; L.props.forEach((p, i) => { const [x, y, z] = footOf(p); drift = Math.max(drift, Math.hypot(x - homes[i][0], y - homes[i][1], z - homes[i][2])); });
  check("woken where they stand: asleep again within 3 s, < 1 cm from their rest (no creep)", W.nAwake === 0 && t <= 3 && drift < 0.01, `${f2(t)} s, drift ${cm(drift)}`, "<= 3 s, < 1 cm");
  L.reset();
}

// =============================================================================================== THE HITS
{
  // each kind ridden into on the open plaza line: knocked (moved), never under the ground, settles; the bike slowed a little
  const res = {}, under = [], loose = [];
  for (const kind of ["cone", "wheelie", "ball", "crate", "bucket"]) {
    for (const v of [4.5, 6, 16.1]) {
      restoreHomes();
      const p = L.props.find((q) => q.kind === kind); moveHome(p, CLEAR[0], CLEAR[1]);
      const s = spawn(0, -17.5, 0, v), free = spawn(0, -17.5, 0, v);
      let lo = Infinity;
      let loss = NaN, hitCrash = false;
      for (let i = 0; i < 90; i++) {
        frame(s); stepBike(free, { pedal: 0 }, env); stepBike(free, { pedal: 0 }, env); lo = track(lo, lowest());
        // (the speed it lost: read 1.5 m past the prop, before the bike meets anything else)
        if (loss !== loss && s.z > CLEAR[1] + 1.5) { loss = 1 - Math.hypot(s.vx, s.vz) / Math.hypot(free.vx, free.vz); hitCrash = s.crashed; }
      }
      let t = 0; for (; t < 15 && W.nAwake; t += 1 / 60) { L.step(1 / 60, null); lo = track(lo, lowest()); }
      const [x, y, z] = footOf(p), moved = Math.hypot(x - CLEAR[0], z - CLEAR[1]);
      res[`${kind}@${v}`] = { loss, moved, lo, t, up: upY(p), crashed: hitCrash, foot: y - base(x, z) };
      if (lo < -0.02) under.push(`${kind} @ ${v} m/s ${cm(lo)}`);
      const rest = itemLow(p.idx);
      if (W.nAwake || Math.abs(rest) > 0.02) loose.push(`${kind} @ ${v} m/s: ${W.nAwake} awake, lowest point ${cm(rest)} off the ground`);
    }
  }
  const r = (k) => res[k];
  check("never under the ground: every kind hit at 4.5 / 6 / 58 km/h (16.1 m/s), its lowest point >= -2 cm all the way (tumbling, landing, rolling)", !under.length, under.join("; ") || `worst ${cm(Math.min(...Object.values(res).map((o) => o.lo)))}`, ">= -2 cm");
  check("they settle after a hit: asleep within 15 s, lying on the ground (the lowest drawn point within 2 cm of it)", !loose.length, loose.join("; ") || `slowest ${f2(Math.max(...Object.values(res).map((o) => o.t)))} s`, "asleep, on the ground");
  check("a cone at 58 km/h flies (moved > 5 m), the bike hardly slowed (< 10 %), no crash", r("cone@16.1").moved > 5 && r("cone@16.1").loss < 0.1 && !r("cone@16.1").crashed, `moved ${f2(r("cone@16.1").moved)} m, loss ${pc(r("cone@16.1").loss)}`, "> 5 m, < 10 %");
  check("a wheelie bin at 6 m/s tips over (its up axis < 0.5) and slows the bike a little (5..25 %), no crash", r("wheelie@6").up < 0.5 && r("wheelie@6").loss > 0.05 && r("wheelie@6").loss < 0.25 && !r("wheelie@6").crashed, `up ${f2(r("wheelie@6").up)}, loss ${pc(r("wheelie@6").loss)}`, "< 0.5, 5..25 %");
  check("the football pushed at 4.5 m/s rolls on (> 1.5 m), the bike hardly slowed (< 8 %)", r("ball@4.5").moved > 1.5 && r("ball@4.5").loss < 0.08, `moved ${f2(r("ball@4.5").moved)} m, loss ${pc(r("ball@4.5").loss)}`, "> 1.5 m, < 8 %");
  check("light props (cone, crate, bucket at 6 m/s) cost less speed than the bin", ["cone", "crate", "bucket"].every((k) => r(`${k}@6`).loss < r("wheelie@6").loss), ["cone", "crate", "bucket", "wheelie"].map((k) => `${k} ${pc(r(`${k}@6`).loss)}`).join(", "), "light < heavy");
  // R: every prop back home asleep
  L.reset();
  const away = L.props.filter((p, i) => Math.hypot(...footOf(p).map((v, j) => v - p.home[j])) > 1e-9);
  check("R (reset): every prop back at its home pose, asleep", !away.length && W.nAwake === 0, `${away.length} away, ${W.nAwake} awake`, "0, 0");
  restoreHomes();
}

// =============================================================================================== FIXED POOL, NO GARBAGE
{
  // the bodies' arrays and the drawn pool are made once; riding through props for 6000 frames allocates (almost) nothing
  const arrays = [W.px, W.py, W.pz, W.dpos, W.dq], pool = createPool(L.items, L.itemPose, new THREE.MeshStandardNodeMaterial(), { shadows: false });
  const g = pool.mesh.geometry, pos = g.attributes.position, nrm = g.attributes.normal, posArr = pos.array;
  pool.update();
  restoreHomes(); const cone = L.props.find((q) => q.kind === "cone"); moveHome(cone, CLEAR[0], CLEAR[1]);
  // (rule gc-count-minor-best-of: the young collections only - a major one set off by the machine is not ours)
  let gcs = 0; const obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) if ((e.detail?.kind ?? e.kind) === constants.NODE_PERFORMANCE_GC_MINOR) gcs++; }); obs.observe({ entryTypes: ["gc"] });
  let us = 0, n = 0, maxRanges = 0;
  for (let rep = 0; rep < 20; rep++) {
    L.reset(); const s = spawn(0, -17.5, 0, 8);
    for (let i = 0; i < 300; i++) { const t = performance.now(); frame(s); us += performance.now() - t; n++; pos.clearUpdateRanges(); nrm.clearUpdateRanges(); pool.update(); maxRanges = Math.max(maxRanges, pos.updateRanges.length); }
  }
  await new Promise((r) => setTimeout(r, 50)); obs.disconnect();
  const same = arrays.every((a, i) => a === [W.px, W.py, W.pz, W.dpos, W.dq][i]) && posArr === pos.array;
  check("one fixed pool: the bodies' arrays and the drawn buffers never replaced; <= 10 young collections over 6000 ride-through frames", same && gcs <= 10, `${gcs} collections, ${(us / n * 1000).toFixed(0)} us a frame (bike + props; the props step ${L.stats.stepUs.toFixed(0)} us)`, "same arrays, <= 10");
  check("the drawn pool: static buffers (no DynamicDraw), an update range per moved item only", pos.usage === THREE.StaticDrawUsage && nrm.usage === THREE.StaticDrawUsage && maxRanges <= 3, `usage ${pos.usage}, max ${maxRanges} ranges a frame`, `StaticDraw, <= 3`);
  // everything asleep: nothing written
  L.reset(); pos.clearUpdateRanges(); pool.update(); pos.clearUpdateRanges(); for (let i = 0; i < 30; i++) L.step(1 / 60, null);
  const wrote = pool.update();
  check("everything asleep: the pool writes nothing (no range, no upload)", !wrote && pos.updateRanges.length === 0, `${wrote} items, ${pos.updateRanges.length} ranges`, "0, 0");
  // the draw budget: the props pool + the ghost = 2 meshes (+ their shadow draws) <= 6
  const ghost = createGhost();
  const meshes = [pool.mesh, ghost.mesh].length, shadowed = [pool.mesh, ghost.mesh].filter((m) => m.castShadow).length;
  check("draw calls: every prop + every built piece in one mesh, the ghost one more (<= +6 draws with shadows)", meshes + shadowed <= 6 && L.items.length === L.props.length + BUILD.cap * 7, `${meshes} meshes + ${shadowed} shadow, ${L.items.length} items`, "<= 6");
  restoreHomes();
}

// =============================================================================================== BUILT RAMPS
{
  const lipRun = (level, lead) => {
    L.clearBuilt(); const p = L.planFor(level, 0, -13.7, 0); L.build(p);
    const r = p.plan, lipZ = r.z0 + r.uz * r.aEnd;
    const s = spawn(0, -17.5, 0, 6);
    let held = false, done = false, peak = -9, onRamp = 0, nl = 0, land = null;
    for (let i = 0; i < 4 / DT; i++) {
      const tl = (lipZ - s.z) / Math.max(0.1, s.vz);
      if (lead !== null && !done && !held && tl < lead + 0.3) held = true;
      if (held && tl <= lead) { held = false; done = true; }
      const x0 = s.x, z0 = s.z;
      if (i % 2 === 0) L.guard(s, 1 / 60);
      stepBike(s, { pedal: 0.3, hop: held }, env);
      if (i % 2) L.step(1 / 60, s, x0, z0);
      if (!s.air && L.builtTop(s.x, s.z) > base(s.x, s.z) + 0.05) onRamp++;
      if (s.air) peak = Math.max(peak, s.yLow - base(s.x, s.z));
      if (s.landings > nl) { nl = s.landings; if (!land && s.lastLanding.air > 0.2) land = s.lastLanding; }
    }
    return { p, peak, onRamp, land, crashes: s.crashes, standing: L.ramps.filter((R) => R.on && R.standing).length, top: r.top };
  };
  // the height everything rides: the ramp's top in the bike's ground query
  L.clearBuilt(); const p2 = L.planFor(2, 0, -13.7, 0); L.build(p2);
  const mid = [p2.plan.x0 + p2.plan.ux * p2.plan.se * 0.6, p2.plan.z0 + p2.plan.uz * p2.plan.se * 0.6], q = { h: 0.5, nx: 0.5, ny: 0.5, nz: 0.5, surf: 0, wet: 0.5 };   // (the query's result shape: as the physics' own)
  env.ground(mid[0], mid[1], q);
  const want = rampTopAt(p2.plan, mid[0], mid[1]);
  check("a built ramp enters the collision: the bike's ground query on its boards = the board top (the props' / camera's height too)", Math.abs(q.h - want) < 0.005 && want > base(mid[0], mid[1]) + 0.1 && Math.abs(L.height(mid[0], mid[1]) - want) < 1e-9, `ground ${f2(q.h)} m, board ${f2(want)} m`, "the same");
  const R = [1, 2, 3].map((l) => ({ l, ...lipRun(l, null) }));
  check("the bike rides up a built ramp (levels 1 / 2 / 3 at 6 m/s): on its boards, off its end into the air, a clean landing, it stays standing",
    R.every((o) => o.p.ok && o.onRamp > 10 && o.peak > 0.5 * o.top && !o.crashes && (o.land ? o.land.band !== "bail" : o.peak < 0.2) && o.standing === 1),
    R.map((o) => `L${o.l}: top ${f2(o.top)} m, ${o.onRamp} steps on it, air ${f2(o.peak)} m, ${o.crashes} crashes, ${o.land?.band ?? "no landing"}`).join("; "), "on it, air, clean");
  const roll = R[2], hops = [0, 0.03, 0.06, 0.1].map((l) => lipRun(3, l)), best = hops.reduce((a, b) => (b.peak > a.peak ? b : a));
  check("the ramp hop works at a built lip (level 3): Space at the lip pops higher than rolling off (+5..60 cm), clean", best.peak - roll.peak >= 0.05 && best.peak - roll.peak <= 0.6 && !best.crashes && best.land && best.land.band !== "bail",
    `rolled ${f2(roll.peak)} m, hop ${f2(best.peak)} m`, "+5..60 cm");
  // knocked over from the side at 4 / 16 m/s: falls, the debris never under the ground, settles; the bike slowed
  const side = [4, 16.1].map((v) => {
    L.clearBuilt(); L.reset(); const p = L.planFor(3, 0, -13.7, 0); L.build(p);
    const b = p.plan.box, zc = (b[1] + b[3]) / 2 + 0.6, s = spawn(-3.5, zc, Math.PI / 2, v);
    let lo = Infinity, knockedV = 0;
    for (let i = 0; i < 90; i++) { const st = L.ramps.find((R) => R.on).standing; frame(s); if (st && !L.ramps.find((R) => R.on).standing) knockedV = Math.hypot(s.vx, s.vz); lo = track(lo, lowest()); }
    let t = 0; for (; t < 15 && W.nAwake; t += 1 / 60) { L.step(1 / 60, null); lo = track(lo, lowest()); }
    return { v, item: LOW.item, fell: !L.ramps.find((R) => R.on).standing, lo, t, asleep: W.nAwake === 0, knockedV, crashed: s.crashed };
  });
  check("a built ramp hit from the side (4 m/s and 58 km/h) falls over: its pieces tumble, never under the ground (>= -2 cm), settle within 15 s",
    side.every((o) => o.fell && o.lo >= -0.02 && o.asleep), side.map((o) => `${o.v} m/s: fell ${o.fell}, lowest ${cm(o.lo)} (${o.item}), ${f2(o.t)} s, bike on at ${f2(o.knockedV)} m/s`).join("; "), "fell, >= -2 cm, asleep");
  // removal, the cap
  L.clearBuilt();
  const spots = [[0, -13.7], [-2.8, -12], [12, -11.7], [18, -10.7], [-0.3, -11.2], [-4.5, -14.2], [10.5, -14.5], [-6.5, -12.5], [14.5, -16.5], [3, -11]];
  const ok = spots.map(([x, z]) => L.planFor(1, x, z, 0)).filter((p) => p.ok);
  const borns = [];
  for (const p of ok.slice(0, BUILD.cap + 1)) { L.build(p); borns.push(L.ramps.find((R) => R.plan === p.plan)?.born); }
  const firstGone = ok.length > BUILD.cap && !L.ramps.some((R) => R.on && R.plan === ok[0].plan);
  check(`a fixed cap of ${BUILD.cap} built ramps: the ${BUILD.cap + 1}th build removes the oldest`, ok.length > BUILD.cap && L.count === BUILD.cap && firstGone && L.ramps.length === BUILD.cap, `${ok.length} spots fit, ${L.count} standing, oldest gone ${firstGone}`, `${BUILD.cap}, oldest gone`);
  const near = L.ramps.find((R) => R.on), bx = near.plan.box, before = L.count;
  const gone = L.removeNearest((bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2, 10);
  check("remove (Backspace): the nearest built ramp goes, its ground with it", gone === near && L.count === before - 1 && L.builtTop((bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2) === -Infinity, `${before} -> ${L.count}`, "one fewer");
  const R0 = L.ramps.find((R) => R.on), b0 = R0.plan.box, onTop = L.planFor(1, (b0[0] + b0[2]) / 2, (b0[1] + b0[3]) / 2, 0);
  const refused = [["the pump track", L.planFor(2, -27, -8, 0)], ["the hill", L.planFor(2, 2, 15, 0)], ["a kicker", L.planFor(2, 7, -2.4 + 2.3, 0)], ["a built ramp", onTop]];
  check("building where it can't go is refused with a reason (bumpy ground, on a ramp / box, on a built ramp); a refused plan builds nothing",
    refused.every(([, p]) => !p.ok && p.why) && L.build(refused[0][1]) === null, refused.map(([n, p]) => `${n}: ${p.why || "ALLOWED"}`).join("; "), "all refused");
  // the ramp ground lookup allocates nothing: 6 ramps built, 2 000 000 samples over them and around (the height, its
  // object form, the built tops, the bike's ground query, the skid fx's drawn height + dust kind)
  {
    L.clearBuilt();
    for (const p of ok.slice(0, BUILD.cap)) L.build(p);
    // (the point and the query's result object of the classes the physics uses (viewer/bike/bikeAlloc.js): a literal's
    // fields share their representation with every same-shaped literal in the program, and one tagged "x" - a boxed
    // number on every store - was ~40 bytes a sample here: the test's cost, not the lookups')
    const pt = new BikePt(), gq = new BikeGround(), acc = new Float64Array(1), b = L.ramps.map((R) => R.plan.box);
    const sample = (i) => { const B = b[i % b.length], x = B[0] - 0.3 + ((i * 0.618) % 1) * (B[2] - B[0] + 0.6), z = B[1] - 0.3 + ((i * 0.381) % 1) * (B[3] - B[1] + 0.6);
      acc[0] += L.height(x, z); pt.x = x; pt.z = z; L.height.P(pt); acc[0] += pt.h; const t = L.builtTop(x, z); if (t > -1e9) acc[0] += t; env.ground(x, z, gq); acc[0] += gq.h; };
    // (the loop in its own function: in the module body it ran as the body's OSR code, which inlined `sample` with the
    // whole test's other call sites and left the lookups' wrappers as calls with x, z boxed - a harness cost, not theirs)
    const loop = (n) => { for (let i = 0; i < n; i++) sample(i); };
    loop(2e5);
    // (claude/bikealloc, rule gc-count-minor-best-of) the YOUNG collections only, read after a 30 ms wait (the gc entries
    // arrive after the loop: the setImmediate this waited for before lost them all and counted 0 over ~300 collections),
    // backed by the bytes the loop allocated (v8 total_allocated_bytes); best of up to 3 windows of 2 000 000 samples
    let gcs = Infinity, bytes = Infinity;
    for (let w = 0; w < 3 && (gcs > 2 || bytes > 2); w++) {
      let n = 0;
      const obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) if ((e.detail?.kind ?? e.kind) === constants.NODE_PERFORMANCE_GC_MINOR) n++; });
      obs.observe({ entryTypes: ["gc"] });
      await new Promise((r) => setTimeout(r, 30)); n = 0;
      const a0 = v8.getHeapStatistics().total_allocated_bytes;
      loop(2e6);
      const by = (v8.getHeapStatistics().total_allocated_bytes - a0) / 2e6;
      await new Promise((r) => setTimeout(r, 30)); obs.disconnect();
      gcs = Math.min(gcs, n); bytes = Math.min(bytes, by);
    }
    check("the built-ramp ground lookup allocates nothing (6 ramps up: the height, height.P, builtTop, the bike's ground query x 2 000 000 samples): <= 2 young collections (entries read after 30 ms), <= 2 bytes a sample; best of up to 3 windows",
      gcs <= 2 && bytes <= 2, `${gcs} collections, ${bytes.toFixed(2)} B a sample`, "<= 2, <= 2 B");
  }
  L.clearBuilt(); restoreHomes();
}

// =============================================================================================== KEYS, MENU, SWITCHES
{
  const forbidden = ["KeyF", "KeyJ", "KeyU", "KeyL", "KeyM", "KeyR", "KeyW", "KeyA", "KeyS", "KeyD", "KeyZ", "KeyQ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"];
  const riding = new Set(Object.values(KEYS).flat());
  const ours = [BUILD_KEYS.build, BUILD_KEYS.remove];
  const rowsOf = CONTROLS.flatMap((g) => g.rows), listed = ours.every((c) => rowsOf.some((r) => (r.lab || []).includes(c)));
  check("the build keys (Enter / Backspace): one-shot lab keys, no clash with F / J / U / L, M, R, WASD / ZQSD, the arrows or any riding key; listed in the controls menu; keyClashes() empty",
    ours.every((c) => ONE_SHOT.includes(c) && !forbidden.includes(c) && !riding.has(c)) && listed && keyClashes().length === 0,
    `${ours.join(" / ")}; listed ${listed}; clashes ${keyClashes().join(", ") || "none"}`, "no clash, listed");
  const src = readFileSync(new URL("../../viewer/features.js", import.meta.url), "utf8");
  check("the switches have features.js rows (bikeprops, bikebuild)", /on\("bikeprops"/.test(src) && /on\("bikebuild"/.test(src), "", "both");
  // ?bikeprops=0: no loose prop (the cones posts again: colliders + meshes); ?bikebuild=0: building refused
  const keep = { ...SPOT_PROPS };
  SPOT_PROPS.on = false; SPOT_PROPS.build = false;
  const CL0 = spotColliders(KIND), M0 = buildSpotMeshes({ keepPieces: false });
  const L0 = createLabProps({ base, surface: spotSurface, sets: () => [COL], solidAt: () => false });
  const coneCircles = CONES.filter(([x, z]) => CL0.circles.some((c) => Math.hypot((c.x ?? c[0]) - x, (c.z ?? c[1]) - z) < 0.05)).length;
  const off = { asleep: L0.world.dN, plan: L0.planFor(1, 0, -13.7, 0) };
  Object.assign(SPOT_PROPS, keep);
  const CL1 = spotColliders(KIND), M1 = buildSpotMeshes({ keepPieces: false });
  const coneOn = CONES.filter(([x, z]) => CL1.circles.some((c) => Math.hypot((c.x ?? c[0]) - x, (c.z ?? c[1]) - z) < 0.05)).length;
  const tri = (M) => { const c = M.parts.find((q) => q.name === "cone"); return c ? c.geo.attributes.position.count / 3 : 0; };
  check("?bikeprops=0: no prop placed (nothing settled), the cones posts again (colliders + meshes); ?bikebuild=0: building refused",
    off.asleep === 0 && coneCircles === CONES.length && coneOn === 0 && !off.plan.ok && /off/.test(off.plan.why) && tri(M0) > tri(M1),
    `${off.asleep} placed, cone posts ${coneCircles} off / ${coneOn} on, plan "${off.plan.why}", static cone mesh ${tri(M0)} / ${tri(M1)} tris`, `0, ${CONES.length} / 0, refused`);
}

const ms = performance.now() - T0;
if (!quiet || failed) { console.log("| check | result | got | want |\n|---|---|---|---|"); for (const r of rows) if (!quiet || r[1] !== "PASS") console.log(`| ${r.join(" | ")} |`); }
console.log(failed ? `\n${failed} props check(s) FAIL (${(ms / 1000).toFixed(1)} s)` : `\nall ${rows.length} props checks pass (${(ms / 1000).toFixed(1)} s)`);
process.exit(failed ? 1 : 0);
