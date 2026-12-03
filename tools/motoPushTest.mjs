// node tools/motoPushTest.mjs [--quiet] [--old]: the traffic's motorbikes / scooters pushed by the player's car (claude/gamekeys,
// rule traffic-moto-push, docs/CARHIT.md "Traffic two-wheelers"). The player's car is the real one (carCtl.js stepCtl through
// carEnv.js with the CarHitWorld, 60 fps frames, 120 Hz substeps); the traffic is a small stand-in of trafficSim's arrays
// (the fields carHit.js reads / writes) holding one two-wheeler; the lean is drawn as cityTwoWheelers.js draws it (the same
// rotation, twoLift()). Checks (exit 1 on a failure; --old = ?motopush=old, must fail):
//   30 km/h side hit   the moto shoved (> 1 m), tipped over (|lean| at the bars' angle), the car slowed by the mass ratio
//   ground             no corner of the bike + rider box (w x h x len) under the road at any frame; down, the lowest one ON
//                      the road (<= 3 cm: not floating), the rider's head low (lying with the bike, not sitting in the air)
//   sleep + recover    settled (its body slot free) within 4 s; the rider lifts it after TIP.downT s and it rides on (rejoin)
//   nudge              a 6 km/h touch: a wobble (lean < keep), it stays up
//   from behind        a 30 km/h rear hit: down too (a straight shove still takes the balance)
//   scooter            the same 30 km/h hit on a scooter: shoved further (lighter), down
//   wreck              a 70 km/h hit: a wreck (stays down, cleared out of sight as the cars)
//   no allocation      the solver alone, 480 000 frames of 8 two-wheelers knocked, falling, sliding: <= 1 young collection on a
//                      settled heap (forced gc before counting); a full moto hit allocates no more than a car hit (+2)
import { register } from "node:module";
import v8 from "node:v8";
import { runInNewContext } from "node:vm";
import { PerformanceObserver } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const STUB = `export class Vector3 { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;} }`;
register("data:text/javascript," + encodeURIComponent(`
export async function resolve(s, c, n) { if (s === "three/webgpu") return { url: "data:text/javascript," + encodeURIComponent(${JSON.stringify(STUB)}), shortCircuit: true }; return n(s, c); }`));
globalThis.addEventListener = () => {};

const { createCtlState, stepCtl } = await import("../viewer/drive/carCtl.js");
const { createCarEnv } = await import("../viewer/drive/carEnv.js");
const { HANDLING } = await import("../viewer/drive/carPhysics.js");
const { CarHitWorld, massOf, MOTOPUSH, TIP, twoLift } = await import("../viewer/drive/carHit.js");

const QUIET = process.argv.includes("--quiet"), OLD = process.argv.includes("--old");
MOTOPUSH.old = OLD;
const DT = 1 / 60, KMH = 1 / 3.6;
const KNOCKED = 5;
const NO_SETS = [];
let fails = 0;
const out = [];
const check = (name, ok, msg) => { out.push(`| ${name} | ${ok ? "pass" : "**FAIL**"} | ${msg} |`); if (!ok) { fails++; console.log(`  FAIL ${name}: ${msg}`); } };
const f2 = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : String(x));
// the traffic types as viewer/moto/cityTwoWheelers.js TRAFFIC_TYPES (+ a car)
const TYPES = [
  { name: "moto", len: 2.12, w: 0.8, h: 1.45, wb: 1.45, two: true },
  { name: "scooter", len: 1.95, w: 0.76, h: 1.55, wb: 1.37, two: true },
  { name: "hatch_c", len: 4.31, w: 1.81, h: 1.5, wb: 2.66 },
];

/** trafficSim's arrays carHit.js uses, cap 4; index 0 = the two-wheeler under test */
function fakeTraffic() {
  const cap = 4, F = () => new Float64Array(cap), U = () => new Uint8Array(cap);
  const S = { cap, alive: U(), gen: new Uint32Array(cap), type: U(), state: U(), knock: U(), kT: F(), x: F(), z: F(), yaw: F(), px: F(), pz: F(), pyaw: F(),
    y: F(), py: F(), pitch: F(), ppitch: F(), v: F(), spin: F(), pspin: F(), wr: F().fill(0.3), steer: F(), bits: U(), dmg: new Uint16Array(cap), ctl: U(), keep: U(),
    slot: new Array(cap).fill(null), freeSlots: [], onPath: new Int32Array(cap), room: F(), offX: F(), offZ: F(), acc: F(), handoff: U(), wb: F(),
    rejoined: 0, killed: 0,
    rejoin(i) { this.knock[i] = 0; this.state[i] = 0; this.kT[i] = 0; this.rejoined++; return 1; },
    kill(i) { this.alive[i] = 0; this.killed++; } };
  const T = { types: TYPES, sim: S, alpha: 1, fleet: { shown: new Int32Array(cap).fill(0) },
    boxesNear(x, z, r, o, idx = null) {
      let n = 0;
      for (let i = 0; i < cap && n < o.length / 7; i++) {
        if (!S.alive[i] || (S.x[i] - x) ** 2 + (S.z[i] - z) ** 2 > r * r) continue;
        const ty = TYPES[S.type[i]], q = n * 7;
        o[q] = S.x[i]; o[q + 1] = S.z[i]; o[q + 2] = S.yaw[i]; o[q + 3] = ty.w / 2; o[q + 4] = ty.len / 2; o[q + 5] = S.y[i]; o[q + 6] = ty.h;
        if (idx) idx[n] = i;
        n++;
      }
      return n;
    } };
  return { S, T };
}
function scene(kind = "moto", { x = 0, z = 0, yaw = 0, v = 0 } = {}) {
  const sets = () => NO_SETS;                  // (one array: the stand-in must not allocate in the step either)
  const world = new CarHitWorld({ sets, ground: () => 0 });
  world.player.m = massOf("hatch_c");
  const { S, T } = fakeTraffic();
  world.attachTraffic(T);
  const i = 0;
  S.alive[i] = 1; S.gen[i] = 1; S.type[i] = TYPES.findIndex((t) => t.name === kind); S.state[i] = 0;
  S.x[i] = S.px[i] = x; S.z[i] = S.pz[i] = z; S.yaw[i] = S.pyaw[i] = yaw; S.y[i] = S.py[i] = 0; S.v[i] = v; S.wb[i] = TYPES[S.type[i]].wb;
  const env = createCarEnv({ sets, ground: () => 0, handling: HANDLING, feel: true, carHit: world });
  return { world, env, S, T, i };
}
function player(W, x, z, h, v) {
  const c = createCtlState(x, z, h);
  c.y = 0;
  stepCtl(c, { throttle: 0, steer: 0 }, DT, W.env);
  c.x = x; c.z = z; c.heading = h; c.speed = v; c.vx = c.vz = 0; c.angularVel = 0;
  return c;
}
/** the drawn bike + rider box (cityTwoWheelers.js: R = Ry(yaw) Rz(-lean), lifted by twoLift): its lowest corner, the head */
const drawnLow = (ty, lean) => {
  const lift = twoLift(ty.w / 2, lean), c = Math.cos(-lean), s = Math.sin(-lean);
  let lo = Infinity;
  for (const ux of [-ty.w / 2, ty.w / 2]) for (const uy of [0, ty.h]) lo = Math.min(lo, ux * s + uy * c + lift);   // y' = x sin(phi) + y cos(phi)
  return { lo, head: ty.h * c + lift };
};
/** run: the moto (sim index 0) under the player's car; per frame the lean and the drawn box. stopAfter: s after the hit with no car input */
function run(W, c, secs, input = () => ({ throttle: 0, steer: 0 })) {
  const S = W.S, ty = TYPES[S.type[0]], r = { maxLean: 0, low: Infinity, hitT: -1, sleptT: -1, downLow: -Infinity, downHead: 0, v1: null, upT: -1, rejoinT: -1, t: 0 };
  for (let f = 0, t = 0; f < secs / DT; f++, t += DT) {
    if (c) stepCtl(c, input(t, c), DT, W.env);
    W.world.frame(DT, c ? c.x + 200 : 200, c ? c.z : 0);     // (the focus far: the rejoin's 4 m rule never holds it)
    if (r.hitT < 0 && W.world.player.hits) { r.hitT = t; r.v1 = c?.speed; }
    const lean = S.state[0] === KNOCKED ? S.tip[0] : 0, d = drawnLow(ty, lean);
    r.maxLean = Math.max(r.maxLean, Math.abs(lean));
    r.low = Math.min(r.low, d.lo);
    if (r.hitT >= 0 && r.sleptT < 0 && S.state[0] === KNOCKED && W.world.bodyOf[0] < 0) { r.sleptT = t; r.downLow = d.lo; r.downHead = d.head; r.restLean = lean; }
    if (r.sleptT >= 0 && r.upT < 0 && Math.abs(lean) < 0.005 && S.knock[0] !== 0) r.upT = t;
    if (r.hitT >= 0 && r.rejoinT < 0 && S.rejoined) r.rejoinT = t;
    r.t = t;
  }
  r.dx = W.S.x[0]; r.dz = W.S.z[0];
  return r;
}

// ---------------------------------------------------------------- 1 the 30 km/h side hit (a moto standing across the car's path)
{
  const W = scene("moto", { x: 9, z: 0, yaw: 0 }), c = player(W, 0, 0, Math.PI / 2, 30 * KMH);
  const r = run(W, c, 14);
  const shove = Math.hypot(r.dx - 9, r.dz);
  check("30 km/h side hit: shoved + tipped", shove > 1 && r.maxLean > TIP.max - 0.02, `moto shoved ${f2(shove)} m, lean up to ${f2(r.maxLean)} rad (the bars' angle ${TIP.max}); hits ${W.world.player.hits}`);
  check("30 km/h: the car slowed by the mass ratio", r.v1 !== null && r.v1 < 0.97 * 30 * KMH && r.v1 > 0.55 * 30 * KMH, `car 8.33 -> ${f2(r.v1)} m/s at the hit (moto ${massOf("moto")} kg, car ${massOf("hatch_c")} kg)`);
  check("ground: nothing under the road, down = on the road", r.low > -0.01 && r.sleptT >= 0 && r.downLow < 0.03 && r.downHead < 0.95,
    `lowest drawn corner ${f2(r.low * 100, 1)} cm over every frame; settled: lowest ${f2(r.downLow * 100, 1)} cm, the rider's head ${f2(r.downHead)} m (lean ${f2(r.restLean)})`);
  check("sleeps, then the rider lifts it and rides on", r.sleptT >= 0 && r.sleptT - r.hitT < 4 && r.upT > 0 && r.rejoinT > 0 && r.rejoinT - r.hitT < TIP.downT + 6 && W.S.knock[0] === 0,
    `hit at ${f2(r.hitT)} s, asleep ${f2(r.sleptT - r.hitT)} s after, upright ${f2(r.upT - r.hitT)} s, back in the traffic ${f2(r.rejoinT - r.hitT)} s after (knock ${W.S.knock[0]})`);
}
// ---------------------------------------------------------------- 2 a nudge: 6 km/h into its side: a wobble
{
  const W = scene("moto", { x: 4, z: 0, yaw: 0 }), c = player(W, 0, 0, Math.PI / 2, 6 * KMH);
  let lost = 0;
  // (rolling at 6 km/h until the touch, then braking)
  const r = run(W, c, 6, (t, cc) => (W.world.player.hits ? { throttle: -1, steer: 0 } : { throttle: cc.speed < 6 * KMH ? 0.3 : 0, steer: 0 }));
  for (let k = 0; k < 16; k++) lost |= W.world.lost[k];
  check("6 km/h nudge: a wobble, it stays up", W.world.player.hits > 0 && r.maxLean > 0.005 && r.maxLean < TIP.keep && !lost && r.low > -0.01, `lean up to ${f2(r.maxLean, 3)} rad (keep ${TIP.keep}), hits ${W.world.player.hits}`);
}
// ---------------------------------------------------------------- 3 from behind: 30 km/h into the back of a moto waiting at a light
{
  const W = scene("moto", { x: 0, z: 9, yaw: 0 }), c = player(W, 0, 0, 0, 30 * KMH);
  const r = run(W, c, 8);
  check("30 km/h from behind: down too", r.maxLean > TIP.max - 0.02 && r.low > -0.01 && Math.abs(r.dz - 9) > 2, `shoved ${f2(r.dz - 9)} m along, lean ${f2(r.maxLean)} rad, lowest ${f2(r.low * 100, 1)} cm`);
}
// ---------------------------------------------------------------- 4 a scooter: lighter, shoved further
let motoShove = 0;
{
  const a = scene("moto", { x: 9, z: 0 }), ca = player(a, 0, 0, Math.PI / 2, 30 * KMH); const ra = run(a, ca, 6);
  const b = scene("scooter", { x: 9, z: 0 }), cb = player(b, 0, 0, Math.PI / 2, 30 * KMH); const rb = run(b, cb, 6);
  motoShove = Math.hypot(ra.dx - 9, ra.dz); const sc = Math.hypot(rb.dx - 9, rb.dz);
  check("scooter: shoved further, down", sc > motoShove && rb.maxLean > TIP.max - 0.02 && rb.low > -0.01, `scooter ${f2(sc)} m vs motorbike ${f2(motoShove)} m (${massOf("scooter")} / ${massOf("moto")} kg), lean ${f2(rb.maxLean)}`);
}
// ---------------------------------------------------------------- 5 a 70 km/h hit: a wreck, it stays down
{
  const W = scene("moto", { x: 12, z: 0 }), c = player(W, 0, 0, Math.PI / 2, 70 * KMH);
  const r = run(W, c, 12, (t, cc) => (W.world.player.hits ? { throttle: -1, steer: 0 } : { throttle: 0, steer: 0 }));
  check("70 km/h: a wreck, stays down", W.S.knock[0] === 3 && Math.abs(W.S.tip[0]) > 1 && !W.S.rejoined && r.low > -0.01, `knock ${W.S.knock[0]} (3 = wreck), lean ${f2(W.S.tip[0])}, rejoined ${W.S.rejoined}`);
}
// ---------------------------------------------------------------- 6 no allocation in the step (a settled heap: forced gc first)
{
  let gcs = 0;
  const obs = new PerformanceObserver((l) => { gcs += l.getEntries().length; }); obs.observe({ entryTypes: ["gc"] });
  const tick = () => new Promise((r) => setImmediate(r));
  const settle = async () => { v8.setFlagsFromString("--expose-gc"); runInNewContext("gc")(); v8.setFlagsFromString("--no-expose-gc"); await tick(); gcs = 0; };
  // (a) the solver alone: 8 bodies knocked every 2 s (shoved across, kicked over, falling, sliding, settling), as two-wheelers
  // and the same as cars (the solver as it was: its frame() timing already makes a few scavenges per 480 000 frames)
  const solver = async (two) => {
    const W = scene("moto", { x: 500, z: 0 }), w = W.world, kick = new Float64Array(1);
    const o = { x: 0, z: 0, h: 0, type: "moto", w: 0.8, len: 2.12, wb: 1.45, vx: 0, vz: 0, two };   // (one options object: the test's own garbage out of the count)
    const loop = (n) => {
      for (let f = 0; f < n; f++) {
        if (f % 120 === 0) for (let q = 0; q < 8; q++) {
          if (w.act[q]) w.free(q);
          kick[0] = (kick[0] * 1103515245 + 12345 + q) % 2147483648;
          o.x = q * 6; o.h = q * 0.7; o.type = q & 1 ? "scooter" : "moto"; o.vx = (kick[0] % 13) - 6; o.vz = (q % 5) - 2;
          const k = w.addBody(o);
          if (k >= 0) w.tipKick(k, Math.cos(q), Math.sin(q), (kick[0] % 9));
        }
        w.frame(DT, 0, 0);
      }
    };
    loop(2400); await settle();
    const t0 = process.hrtime.bigint(); loop(480000); const us = Number(process.hrtime.bigint() - t0) / 1000 / 480000;
    await tick();
    return { gcs, us };
  };
  const st = await solver(true), sc = await solver(false);
  // (b) the whole hit (the real car's step + the traffic hand-over) vs the same loop on a traffic car (the carhit path as it was)
  const hits = async (kind) => {
    const W = scene(kind, { x: 9, z: 0 }), w = W.world, S = W.S;
    const c = player(W, 0, 0, Math.PI / 2, 30 * KMH);
    const input = { throttle: 0, steer: 0 };
    const loop = (n) => {
      for (let k = 0; k < n; k++) {
        if (k % 240 === 0) {                         // a new hit every 4 s: the car back, the vehicle put back on its lane
          S.state[0] = 0; S.knock[0] = 0; S.tip[0] = 0; S.x[0] = S.px[0] = 9; S.z[0] = S.pz[0] = 0; S.yaw[0] = S.pyaw[0] = 0; S.gen[0]++;
          c.x = 0; c.z = 0; c.heading = Math.PI / 2; c.speed = 30 * KMH; c.vx = c.vz = 0; c.angularVel = 0;
        }
        stepCtl(c, input, DT, W.env); w.frame(DT, 200, 0);
      }
    };
    loop(2400); await settle();
    loop(240 * 1000);
    await tick();
    return gcs;
  };
  const gm = await hits("moto"), gc = await hits("hatch_c");
  obs.disconnect();
  check("the moto hit allocates no more than a car hit", gm <= gc + 2, `${gm} collections over 1 000 moto hits (240 000 frames: car + carEnv + solver) vs ${gc} over 1 000 car hits (the car's own step: carCtl / carEnv)`);
  // the bytes the solver's step makes (V8's sampling heap profiler, carHitTest.mjs's way): garbage per step would show in
  // every run (>= 16 B a step = 320 KB a run); the young-collection counts above are the whole process (its timing too)
  const { Session } = await import("node:inspector/promises");
  const W = scene("moto", { x: 500, z: 0 }), w = W.world;
  const set = () => {
    for (let q = 0; q < 8; q++) {
      if (!w.act[q]) w.setBody(q, q * 4, 0, q * 0.7, 0, 0, 0, 265, 0.4, 1.06, 0.72);
      w.two[q] = 1; w.lost[q] = 0; w.ln[q] = 0; w.lv[q] = 0; w.x[q] = q * 4; w.z[q] = 0; w.vx[q] = (q % 3) * 3 - 3; w.vz[q] = 4 + q; w.w[q] = 0.3 * (q % 2); w.y[q] = 0;
      w.tipKick(q, q & 1 ? 1 : -1, 0, 1 + q);
    }
  };
  const run = () => { for (let r = 0; r < 20; r++) { set(); for (let i = 0; i < 1000; i++) w.substep(1 / 120); w.frame(DT, 0, 0); } };
  run(); run(); run();
  const ses = new Session(); ses.connect(); await ses.post("HeapProfiler.enable");
  const runs = [];
  for (let m = 0; m < 3; m++) {
    await ses.post("HeapProfiler.startSampling", { samplingInterval: 64 });
    run();
    const { profile } = await ses.post("HeapProfiler.stopSampling");
    let bytes = 0;
    const walk = (n, inOurs) => { const o = inOurs || /\/carHit\.js$/.test(n.callFrame.url); if (o) bytes += n.selfSize; for (const c of n.children) walk(c, o); };
    walk(profile.head, false); runs.push(bytes);
  }
  ses.disconnect();
  check("no allocation in the solver's two-wheeler step", Math.min(...runs) < 2048 && st.gcs <= sc.gcs + 4,
    `20 000 substeps x 8 two-wheelers kicked over per run: ${runs.join(" / ")} bytes in carHit.js (sampling heap profiler, 64 B); settled heap: ${st.gcs} young collections over 480 000 frames (${f2(st.us)} us) vs ${sc.gcs} for the same bodies as cars`);
}
// the old version must fail this test (the row proves it catches the defect)
if (!OLD) {
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--old", "--quiet"], { encoding: "utf8" });
  const line = (r.stdout || "").trim().split("\n").pop();
  check("the old version fails it (?motopush=old: the moto a wall)", r.status === 1, line || `exit ${r.status}`);
}

if (!QUIET || fails) { console.log("| check | result | detail |\n|---|---|---|"); for (const l of out) console.log(l); }
console.log(`motoPushTest${OLD ? " (--old: ?motopush=old)" : ""}: ${out.length - fails}/${out.length} pass`);
process.exit(fails ? 1 : 0);
