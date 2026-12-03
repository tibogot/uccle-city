// node --preserve-symlinks --import ./tools/characters/threeHook.mjs tools/falconStrikeTest.mjs [--quiet] [--json]
// THE STOOP, THE THROTTLE, THE VISIBLE STRIKE, ONE PREY AT A TIME (gate row `falconstrike`; claude/falconB1; rules
// docs/rules/falcon-stoop-throttle.md + falcon-strike-visible.md; owner 2026-12-02: "we hold F and boom the pigeon
// appears in the falcon hands", "i cant really see how to dive very fast and straight", "slowing down and increase his
// speed in a better and more friendly way", "it will look strange if we can catch many pigeons at once").
// Headless, the game's own FalconGame (falconGame.js) with the gym controller over a flat test square:
//   stoop     Shift held, keys only, from 400 m: the path >= 60 deg down and the heading held (straight), 200 km/h within
//             DIVE_T s; let go at 70 m over the ground at full speed: the pull-out with no ground contact, the path angle
//             eased (no snap)
//   throttle  the Throttle (pure): the target only moves the way the key asks, never a step > rate x dt a frame, eased
//             in (no jump when a key goes down), clamped; in the game: Space held 2 s then let go, the bird settles faster
//             and STAYS faster (the target held); Q held: slower
//   strike    the simple player (hold F on the lock): strikes happen; the strike camera (FalconCamera, a real three.js
//             camera) with BOTH birds inside the frame while it is in; the pigeon never hidden before the grab and never
//             jumping (its step a frame <= its own speed); the grab within 0.6 m (no teleport into the talons); the
//             slow motion's real length within STRIKE_REAL
//   one prey  holding a bird: no lock, no second catch in 40 s; G (drop): the "drop" event, the bird falls (not popped
//             away), the falcon lighter again, the next catch possible; the hook: PreyHold on("catch" | "drop" |
//             "deliver")
//   no alloc  Throttle.step, StrikeRun begin / step / tick (scale, camW), PreyFall.step and the strike frame of the
//             camera: no garbage on a settled heap (GC count 0, heap growth < 64 KB over 20 000 rounds)
// Self-test: ?falcondive=old&falconthrottle=old&falconcatch=old FAILS the stoop, throttle, strike and one-prey checks.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver } from "node:perf_hooks";

const args = process.argv.slice(2), QUIET = args.includes("--quiet"), JSONOUT = args.includes("--json");
const OLDQ = "?falcondive=old&falconthrottle=old&falconcatch=old";
const IS_OLD = process.env.FALCON_Q === OLDQ;
globalThis.location = { search: process.env.FALCON_Q || "" };
let seed = 1;
Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const el = () => ({ style: { setProperty() {} }, append() {}, classList: { add() {}, remove() {}, toggle() {} } });
if (!globalThis.document?.body) globalThis.document = { ...(globalThis.document || {}), createElement: el, body: el(), head: el() };
const THREE = await import("three/webgpu");
const { FalconGame } = await import("../viewer/falconFlight/falconGame.js");
const { Pigeons } = await import("../viewer/falconFlight/pigeons.js");
const { FlightControls } = await import("../viewer/falconFlight/flightModel.js");
const { FalconCamera } = await import("../viewer/falconFlight/falconCamera.js");
const { CAM_FUN } = await import("../viewer/falconFlight/falconFun.js");
const { DIVE, THROTTLE, Throttle } = await import("../viewer/falconFlight/falconStoop.js");
const { STRIKE, StrikeRun, PreyFall, PreyHold } = await import("../viewer/falconFlight/falconStrike.js");

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); if (!QUIET && !JSONOUT) console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${detail}`); };
const DT = 1 / 60, G = 9.81;
const DIVE_T = 12;
const STOOP_LET_GO = 100;          // m: Shift let go this high at full stoop speed: the pull-out clears the ground                 // s: 200 km/h from 400 m, Shift held, keys only
const STRIKE_REAL = [0.5, 1.3];    // real s: the strike's slow motion, ~1 s (time under x0.9: in + the strike + held + some of the out)

// ------------------------------------------------------------------------------------------------ a flat square
const W = {
  floor: () => 0, ground: () => 0, roosts: [], treeList: [], tiles: [],
  _o: { floor: 0, ceil: Infinity, brush: 0, tree: null, ceilTree: null, open: true },
  column() { const o = this._o; o.floor = 0; o.ceil = Infinity; o.brush = 0; o.tree = null; o.ceilTree = null; return o; },
  floorAt() { return 0; }, inBuilding() { return false; }, roofNear() { return 0; },
  treePerches() { return []; },
};
function roosts() {
  const out = [];
  for (let k = 0; k < 160; k++) out.push({ x: -50 + Math.random() * 100, y: 0.01, z: -250 + Math.random() * 80, yaw: k * 3.1, kind: "ground" });
  return out;
}
const still = { sample: (x, y, z, t, o) => { o.x = 0; o.y = 0; o.z = 0; return o; } };
// (release(): the real bird's, falconBird.js: the held mesh handed to the world where it is; here a stub at the falcon)
function fakeBird() {
  return { prey: null, downstroke: false, at: null, setSpan() {}, pose() {}, carry() { this.prey ??= {}; }, drop() { const p = this.prey; this.prey = null; return p; },
    // (a real Object3D: the drop reads its world matrix; a stub with its own getWorldPosition hid that the game passed a
    // plain {x, y, z} to three's, which threw in the browser)
    release() { if (!this.prey) return null; this.prey = null; const a = this.at, m = new THREE.Object3D(); m.position.set(a.x, a.y - 0.3, a.z); return m; } };
}
function fakeInput() {
  const C = new FlightControls();
  return { C, intent: { turn: 0, vert: 0, climb: 0, stoop: 0, half: 0, brake: 0, aim: null }, aim: { yaw: 0, pitch: 0 }, talons: false, actions: new Set(), script: null,
    update() { return C; }, take(a) { const h = this.actions.has(a); this.actions.delete(a); return h; }, syncAim(y, p) { this.aim.yaw = y; this.aim.pitch = p; } };
}
function game(pigeons = null) {
  const inp = fakeInput();
  const bird = fakeBird();
  const g = new FalconGame({ world: W, air: still, bird, pigeons, fam: null, audio: null, input: inp, ctl: "gym" });
  bird.at = g.f.pos;
  return { g, inp };
}
const clearI = (inp) => { const I = inp.intent; I.turn = 0; I.vert = 0; I.climb = 0; I.stoop = 0; I.half = 0; I.brake = 0; I.aim = null; I.faster = 0; I.slower = 0; inp.talons = false; inp.C.flap = 0; inp.C.fold = 0; inp.C.brake = 0; inp.C.pitch = 0; inp.C.roll = 0; };

// ------------------------------------------------------------------------------------------------ no allocation
{
  v8.setFlagsFromString("--expose-gc");
  const gc = vm.runInNewContext("gc");
  const T = new Throttle(), S = new StrikeRun(), F = new PreyFall(), COL0 = { floor: 0, ceil: Infinity };
  const fp = { x: 0, y: 30, z: 0 }, fv = { x: 0, y: -5, z: -25 }, pp = { x: 0, y: 25, z: -14 }, pvv = { x: 2, y: 0, z: -12 };
  const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.05, 8000), fc = new FalconCamera(cam, new THREE.Scene());
  Object.assign(fc.params, CAM_FUN);
  const b = { pos: new THREE.Vector3(0, 30, 0), va: { x: 0, y: -5, z: -25 }, V: 25, phi: 0, heading: 0, gamma: -0.2, span: 1, stun: 0, liftRate: 0, fold: 0.3, n: 1 };
  const prey = { w: 1, x: 0, y: 25, z: -14, n: 1 };
  const o = { aim: null, steady: true, look: { yaw: 0, pitch: 0 }, zoom: 1, perched: false, perchYaw: 0, floor: () => 0, col: () => COL0, sight: () => 0, prey };
  // (the harness itself allocation-free: positions from a table, integer maths only)
  const BZ = new Float64Array(64), PZ = new Float64Array(64);
  for (let j = 0; j < 64; j++) { BZ[j] = -j * 0.2; PZ[j] = -j * 0.2 - 10 + Math.sin(j); }
  const round = (k) => {
    T.step(DT, k % 200 < 100 ? 1 : 0, k % 200 >= 150 ? 1 : 0, k % 400 < 200);
    if (!S.on) S.begin(1, fp, fv, pp, pvv, 12, k % 3 === 0);
    S.step(DT * 0.5, pp, pvv, 0); S.tick(DT); if (S.t >= S.T) S.end("caught");
    if (!F.on || F.rest) F.begin(0, 30, 0, 3, 0, -10); F.step(DT, 0);
    const j = k & 63; b.pos.z = BZ[j]; prey.z = PZ[j]; if (k % 60 === 0) prey.n++;      // (a new strike a second)
    fc.strikeFrame(b, o, 1, 1, cam);
  };
  fc.update(DT, b, o);                                       // (the camera set up once: its own lazy objects)
  for (let k = 0; k < 100000; k++) round(k);               // (warm: the JIT's own allocations, the field types settled)
  gc(); gc();
  let gcs = 0;
  const obs = new PerformanceObserver((l) => { gcs += l.getEntries().length; });
  obs.observe({ entryTypes: ["gc"] });
  const h0 = process.memoryUsage().heapUsed;
  for (let k = 0; k < 20000; k++) round(k);
  const h1 = process.memoryUsage().heapUsed;
  await new Promise((r) => setTimeout(r, 50));
  obs.disconnect();
  check("no allocation: Throttle.step, StrikeRun begin / step / tick (scale, camW), PreyFall.step and the strike frame (FalconCamera.strikeFrame): 0 GCs and < 64 KB heap growth over 20 000 rounds on a settled heap (first, in a fresh heap; a strike a second)",
    gcs === 0 && h1 - h0 < 64 * 1024, `GCs ${gcs}, heap ${((h1 - h0) / 1024).toFixed(1)} KB`);
}

// ------------------------------------------------------------------------------------------------ the stoop
function stoopRun() {
  const { g, inp } = game();
  g.start(0, 400, 0, 0, 20, 0);
  let t200 = -1, steepest = 0, hd = 0, released = -1, minAgl = Infinity, contact = 0, gStep = 0, g0 = NaN, vRel = 0, tRel = 0;
  const h0 = g.f.heading;
  for (let k = 0; k < 40 * 60; k++) {
    clearI(inp);
    const f = g.f, t = k * DT;
    if (released < 0) { inp.intent.stoop = 1; inp.C.fold = 1; }
    g.update(DT, null);
    const a = f.pos.y;
    if (released < 0) {
      steepest = Math.min(steepest, f.gamma);
      if (t > 3) hd = Math.max(hd, Math.abs(Math.atan2(Math.sin(f.heading - h0), Math.cos(f.heading - h0))));
      if (t200 < 0 && f.V >= 200 / 3.6) t200 = t;
      if (a < STOOP_LET_GO) { released = t; vRel = f.V; tRel = t; }
    } else {
      minAgl = Math.min(minAgl, a);
      if (g0 === g0) gStep = Math.max(gStep, Math.abs(f.gamma - g0) / DT);
      if (a < 0.3) contact++;
      if (t - tRel > 8) break;
    }
    g0 = released >= 0 ? f.gamma : NaN;
  }
  return { t200, steepest, hd, vRel, minAgl, contact, gStep };
}
const SR = stoopRun();
check(`stoop (Shift held, keys only): straight and steep: the path >= 60 deg down, the heading held (<= 3 deg) after the push-over`,
  SR.steepest <= -60 * Math.PI / 180 && SR.hd <= 3 * Math.PI / 180, `steepest ${(-SR.steepest * 180 / Math.PI).toFixed(0)} deg down, heading drift ${(SR.hd * 180 / Math.PI).toFixed(1)} deg`);
check(`stoop: 200 km/h within ${DIVE_T} s from 400 m (DIVE.push ${DIVE.push}, faded ${DIVE.fadeFrom}-${DIVE.top} m/s)`, SR.t200 >= 0 && SR.t200 <= DIVE_T, `200 km/h at ${SR.t200 >= 0 ? SR.t200.toFixed(1) + " s" : "never"}`);
check(`stoop: let go at ${STOOP_LET_GO} m at full speed: the pull-out with no ground contact (>= 5 m), the path angle eased (<= 3 rad/s, no snap)`,
  SR.vRel > 50 && SR.minAgl >= 5 && SR.contact === 0 && SR.gStep <= 3, `let go at ${(SR.vRel * 3.6).toFixed(0)} km/h, lowest ${SR.minAgl.toFixed(1)} m, contacts ${SR.contact}, path rate max ${SR.gStep.toFixed(2)} rad/s`);

// ------------------------------------------------------------------------------------------------ the throttle (pure)
{
  const T = new Throttle();
  let mono = true, maxStep = 0, first = Infinity, v = T.vT;
  const press = (frames, fa, sl, carry = false) => {
    for (let k = 0; k < frames; k++) {
      T.step(DT, fa, sl, carry); const nv = T.vT, d = nv - v;
      if ((fa > 0 && d < -1e-9) || (sl > 0 && d > 1e-9) || (!fa && !sl && Math.abs(d) > T.r * DT + 1e-6 && Math.abs(d) > 1e-6 && Math.sign(d) !== Math.sign(T.r))) mono = false;
      maxStep = Math.max(maxStep, Math.abs(d)); v = nv;
    }
  };
  T.reset(); v = T.vT;
  T.step(DT, 1, 0); first = T.vT - v; v = T.vT;
  press(120, 1, 0); const up = T.vT;
  press(60, 0, 0); const held = T.vT;
  press(600, 1, 0); const top = T.vT;
  press(900, 0, 1); const bot = T.vT;
  press(240, 0, 0, true); press(600, 1, 0, true); const carryTop = T.vT;
  const X = THROTTLE.rate * DT + 1e-6;
  check(`throttle: the target monotonic the way the key asks, no step > ${X.toFixed(3)} m/s a frame (rate ${THROTTLE.rate} m/s per s), eased in (the first frame <= 0.03 m/s), clamped ${THROTTLE.min}-${THROTTLE.max} m/s, ${THROTTLE.carryMax} with prey`,
    mono && maxStep <= X && first <= 0.03 && up > THROTTLE.def + 8 && held >= up && Math.abs(top - THROTTLE.max) < 1e-6 && Math.abs(bot - THROTTLE.min) < 1e-6 && Math.abs(carryTop - THROTTLE.carryMax) < 0.01,
    `monotonic ${mono}, max step ${maxStep.toFixed(4)}, first ${first.toFixed(4)}, 2 s up ${THROTTLE.def} -> ${up.toFixed(1)} (let go: ${held.toFixed(1)}), top ${top.toFixed(1)}, bottom ${bot.toFixed(1)}, carrying top ${carryTop.toFixed(1)}`);
}
// the throttle in the game: Space held 2 s, then let go: the bird faster and staying faster; Q held 3 s: slower
{
  const { g, inp } = game();
  g.start(0, 120, 0, 0, 21, 0);
  const fly = (s, fa, sl) => { for (let k = 0; k < s * 60; k++) { clearI(inp); inp.intent.faster = fa; inp.intent.slower = sl; if (fa) inp.C.flap = 1; g.update(DT, null); } return g.f.V; };
  const v0 = fly(6, 0, 0), vUp = fly(2, 1, 0), vStay = fly(10, 0, 0), vDown = fly(3, 0, 1), vSlow = fly(8, 0, 0);
  check("throttle in the game: Space 2 s then let go: the falcon settles >= 4 m/s faster and stays (the target held); Q 3 s: slower than at the start",
    vStay >= v0 + 4 && vSlow <= v0 - 2, `start ${v0.toFixed(1)}, after Space ${vUp.toFixed(1)}, 10 s later ${vStay.toFixed(1)}, after Q ${vDown.toFixed(1)} -> ${vSlow.toFixed(1)} m/s`);
}

// ------------------------------------------------------------------------------------------------ the strike
function strikeHunt(sd, T, drop) {
  seed = sd;
  W.roosts = roosts();
  const P = new Pigeons({ world: W, roosts: W.roosts, home: { x: 0, z: -210 }, count: 120, scale: 1.4, ground: 0.4 });
  P.flockHomes = [{ x: 0, z: -210, r: 45, h: 28, w: 0.12 }, { x: 25, z: -230, r: 38, h: 40, w: -0.14 }];
  const { g, inp } = game(P);
  g.start(0, 30, -120, 0, 14, 0);
  const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.05, 8000), fc = new FalconCamera(cam, new THREE.Scene());
  Object.assign(fc.params, CAM_FUN);
  const f0 = g.f;
  const cb = { pos: g.pos, va: f0.va, V: 0, phi: 0, heading: 0, gamma: 0, span: 1, stun: 0, liftRate: 0, fold: 0, n: 1 };
  const flat = (x, z) => ({ floor: 0, ceil: Infinity });
  const co = { aim: null, steady: true, look: { yaw: 0, pitch: 0 }, zoom: 1, perched: false, perchYaw: 0, floor: () => 0, col: flat, sight: () => 0, prey: null };
  const ev = { catch: 0, drop: 0, deliver: 0 };
  if (g.hold) for (const k of Object.keys(ev)) g.hold.on(k, () => ev[k]++);
  const tmp = { x: 0, y: 0, z: 0 }, last = { x: 0, y: 0, z: 0 }, pv = new THREE.Vector3(), falcon = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, speed: 0, stoop: false };
  const R = { strikes: 0, caught: 0, camFrames: 0, preyOut: 0, falconOut: 0, hidden: 0, jumpMax: 0, grabMax: 0, slowReal: [], heldLock: 0, heldCatch: 0, heldFrames: 0, ev, fallOk: 0, fallN: 0, massHeld: 0, massDrop: 0, dropT: -1, after: 0 };
  let lastN = 0, lastI = -1, slowAcc = -1, catchesAtHold = -1, lastDt = DT, lastRes = "";
  for (let real = 0; real < T; real += DT) {
    clearI(inp);
    const f = g.f;
    if (g.mode === "perch") inp.C.flap = (Math.floor(real * 4) % 2) ? 1 : 0;
    let tx = null;
    if (g.target >= 0) { P.pos(g.target, tmp); tx = tmp; } else if (g.fun.arrow.on) tx = g.fun.arrow;
    inp.talons = g.target >= 0;
    if (tx) {
      const dx = tx.x - f.pos.x, dy = tx.y - f.pos.y, dz = tx.z - f.pos.z, hd = Math.hypot(dx, dz), a = f.pos.y;
      inp.aim.yaw = Math.atan2(-dx, -dz); inp.aim.pitch = Math.max(-1.4, Math.min(0.5, Math.atan2(dy, hd)));
      if (g.target < 0) inp.aim.pitch = a < 22 ? 0.2 : a > 45 ? Math.max(-1.2, Math.min(0, Math.atan2(dy, hd))) : 0;
      inp.intent.aim = inp.aim;
    }
    const heldNow = !!g.hold?.held;
    if (drop && heldNow && R.dropT < 0 && real - (R.caughtAt ?? 0) > 3) { inp.actions.add("drop"); R.dropT = real; R.massHeld = f.extraMass; }
    const S = g.sr;
    const n0 = g.score.catches;
    g.update(DT, null);
    if (g.score.catches > n0) { R.caughtAt = real; if (catchesAtHold < 0) catchesAtHold = g.score.catches; }
    if (heldNow) { R.heldFrames++; if (g.target >= 0) R.heldLock++; if (g.score.catches > n0) R.heldCatch++; }
    if (R.dropT >= 0 && real - R.dropT < DT * 1.5) { R.massDrop = g.f.extraMass; R.fallOk = g.fall?.on ? 1 : 0; }
    if (!S) { P.update(DT * g.timeScale * g.fun.slowK, real, falcon, null, false); continue; }
    // the strike: its pigeon each frame (never hidden before the grab, never jumping), the camera with both in frame
    if (S.n !== lastN) { lastN = S.n; R.strikes++; lastI = S.i; P.pos(lastI, last); slowAcc = 0; lastRes = ""; }
    // (the slow motion: real time under x0.9)
    if (slowAcc >= 0) { if (g.timeScale < 0.9) slowAcc += DT; if (!S.on && S.after < 0) { R.slowReal.push(slowAcc); slowAcc = -1; } }
    if (S.on && lastI >= 0) {
      if (P.state[lastI] === 3) R.hidden++;
      else {
        P.pos(lastI, tmp); P.vel(lastI, pv);
        const step = Math.hypot(tmp.x - last.x, tmp.y - last.y, tmp.z - last.z), allow = pv.length() * lastDt * 1.6 + 0.05;
        R.jumpMax = Math.max(R.jumpMax, step / allow);
        last.x = tmp.x; last.y = tmp.y; last.z = tmp.z;
      }
    }
    if (S.result && S.result !== lastRes) { lastRes = S.result; if (S.result === "caught") { R.caught++; R.grabMax = Math.max(R.grabMax, S.grabD); } }
    // the camera (cityFlyer.update's call)
    if (g.mode === "fly") {
      Object.assign(cb, { V: f.V, phi: f.phi, heading: f.heading, gamma: f.gamma, span: g.span, stun: f.stun, liftRate: f.lift, fold: f.fold, n: f.n });
      co.prey = g.strikeView;
      fc.update(DT, cb, co);
      cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      if (S.on && g.strikeView.w > 0.9 && P.state[lastI] !== 3) {
        R.camFrames++;
        P.pos(lastI, tmp); pv.set(tmp.x, tmp.y, tmp.z).project(cam);
        if (pv.z > 1 || Math.abs(pv.x) > 0.95 || Math.abs(pv.y) > 0.95) R.preyOut++;
        pv.copy(g.pos).project(cam);
        if (pv.z > 1 || Math.abs(pv.x) > 0.95 || Math.abs(pv.y) > 0.95) R.falconOut++;
      }
    }
    Object.assign(falcon, { x: f.pos.x, y: f.pos.y, z: f.pos.z, vx: f.vel.x, vy: f.vel.y, vz: f.vel.z, speed: f.V, stoop: f.fold > 0.7 });
    lastDt = DT * g.timeScale * g.fun.slowK;
    P.update(lastDt, real, falcon, null, false);
  }
  R.catches = g.score.catches; R.catchesAtHold = catchesAtHold; R.held = !!g.hold?.held; R.drops = g.hold?.drops ?? 0;
  return R;
}
const HUNTS = [1, 2, 3].map((sd) => strikeHunt(sd, 75, true));
const sum = (k) => HUNTS.reduce((a, r) => a + r[k], 0);
check("strike: the strikes happen (the simple player holding F on the lock): >= 2 strikes and >= 1 catch every seed",
  HUNTS.every((r) => r.strikes >= 2 && r.caught >= 1), HUNTS.map((r) => `${r.strikes} strikes, ${r.caught} caught`).join("; "));
check("strike camera: BOTH birds inside the frame (95 % of the half view) every frame it is in",
  sum("camFrames") > 30 && sum("preyOut") === 0 && sum("falconOut") === 0, `${sum("camFrames")} frames, the pigeon out ${sum("preyOut")}, the falcon out ${sum("falconOut")}`);
check("strike: the pigeon never hidden before the grab, never jumping (its step a frame <= 1.6 x its own speed), grabbed within 0.6 m (no teleport into the talons)",
  sum("hidden") === 0 && HUNTS.every((r) => r.jumpMax <= 1 && r.grabMax <= 0.6), `hidden ${sum("hidden")}, worst step ${Math.max(...HUNTS.map((r) => r.jumpMax)).toFixed(2)} of its allowance, grab ${Math.max(...HUNTS.map((r) => r.grabMax)).toFixed(2)} m`);
const SL = HUNTS.flatMap((r) => r.slowReal);
check(`strike: the slow motion lasts ${STRIKE_REAL[0]}-${STRIKE_REAL[1]} real s (in ${STRIKE.in}, the strike, held ${STRIKE.hold}, out ${STRIKE.out}; x${STRIKE.kMin}-${STRIKE.kMax})`,
  SL.length >= 3 && SL.every((s) => s >= STRIKE_REAL[0] && s <= STRIKE_REAL[1]), `${SL.length} strikes: ${SL.length ? `${Math.min(...SL).toFixed(2)}-${Math.max(...SL).toFixed(2)} s` : "none"}`);
// one prey at a time: never dropped (40 s+) / dropped with G
const KEEP = strikeHunt(1, 50, false);
check("one prey at a time: holding a bird, no lock and no second catch (50 s, never dropped)",
  KEEP.catches === 1 && KEEP.held && KEEP.heldLock === 0 && KEEP.heldCatch === 0 && KEEP.heldFrames > 30 * 60, `catches ${KEEP.catches}, still held ${KEEP.held}, frames held ${KEEP.heldFrames} with a lock ${KEEP.heldLock}`);
const D = HUNTS[0];
check(`the drop (G): the "drop" event, the bird falls from the talons (PreyFall), the falcon lighter again (carried ${STRIKE.carryMass} kg), hunting on`,
  D.drops >= 1 && D.ev.drop >= 1 && D.ev.catch >= 2 && D.fallOk === 1 && Math.abs(D.massHeld - STRIKE.carryMass) < 1e-6 && D.massDrop === 0,
  `drops ${D.drops}, events catch ${D.ev.catch} / drop ${D.ev.drop}, falling ${!!D.fallOk}, mass held ${D.massHeld} -> ${D.massDrop}`);
{
  const H = new PreyHold(), got = [];
  const offs = ["catch", "drop", "deliver", "eat"].map((e) => H.on(e, (a) => got.push(`${e}:${a.kind}`)));
  H.take("feral pigeon", "pigeons", null, 1); const second = H.held;
  H.release("deliver", 2); const r2 = H.release("drop", 3);
  H.take("racer", "pigeons", null, 4); H.release("eat", 5);
  offs.forEach((o) => o()); H.take("x", "", null, 6); H.release("drop", 7);
  check("the hook for B3 (eat / feed): PreyHold on(catch | drop | deliver | any) -> off(), one held at a time, release() false when empty",
    second && r2 === false && got.join(",") === "catch:feral pigeon,deliver:feral pigeon,catch:racer,eat:racer" && H.delivers === 1 && H.drops === 1, got.join(", "));
}

// ------------------------------------------------------------------------------------------------ the self-test: the old controls fail
if (!IS_OLD) {
  const me = fileURLToPath(import.meta.url);
  const r = spawnSync(process.execPath, ["--preserve-symlinks", "--import", "./tools/characters/threeHook.mjs", me, "--json"], { encoding: "utf8", env: { ...process.env, FALCON_Q: OLDQ }, maxBuffer: 1 << 26 });
  let old = null;
  try { old = JSON.parse(r.stdout.trim().split("\n").pop()); } catch { /* reported below */ }
  const want = [/^stoop \(Shift held/, /^throttle in the game/, /^strike: the strikes happen/, /^one prey at a time/];
  const failed = old ? want.map((re) => old.find((x) => re.test(x.name))).map((x) => x && !x.ok) : [];
  check(`self-test: ${OLDQ} FAILS the stoop, throttle, strike and one-prey checks (the cause)`, old && failed.length === want.length && failed.every(Boolean),
    old ? want.map((re, k) => `${re.source.replace(/[\^\\]/g, "").slice(0, 28)}: ${failed[k] ? "fails" : "PASSES"}`).join("; ") : `no result (${(r.stderr || "").slice(-300)})`);
}

if (JSONOUT) { console.log(JSON.stringify(results.map(({ name, ok }) => ({ name, ok })))); process.exit(0); }
const bad = results.filter((r) => !r.ok);
if (QUIET) for (const r of bad) console.log(`FAIL  ${r.name}: ${r.detail}`);
console.log(`falconstrike: ${results.length - bad.length}/${results.length} PASS${bad.length ? ` (FAIL: ${bad.map((r) => r.name.split(":")[0]).join("; ")})` : ""}`);
process.exit(bad.length ? 1 : 0);
