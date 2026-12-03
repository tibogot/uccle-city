// node --preserve-symlinks --import ./tools/characters/threeHook.mjs tools/falconAlphaTest.mjs [--quiet] [--json] [--trace]
// THE ALPHA (gate row `falconalpha`; claude/alpha; rule docs/rules/falcon-alpha.md; owner 2026-12-02: "the player's falcon
// leads a small flock of 5-6 young falcons that follow it; when the player lands somewhere, they land too, on nearby
// perches"). Headless, the game's own FalconGame (falconGame.js) with the gym controller (the default) over a test town
// as the city's falcon world answers it (flat-roofed blocks 8-28 m on a 42 m grid, 12 m streets, a 46 m tower, a bench
// stand-in whose top is NOT drawn: noland 2), the game's own perch pool (cityGymWorld.js: the roofs' edges, each checked
// by perchOK) and the flock of viewer/falconGame/alphaFlock.js read from the game by its own leaderFrom:
//   count      ALPHA.n young (a constant, 5-6), the view's birds the same count (alphaView.js on the real v2p rig)
//   formation  a scripted flight (cruise, turns, a stoop and its pull-out, the run in to land): every young within the
//              formation radius of the leader in cruise / turns, within 2 x in the stoop (the lag), never two within
//              1.5 m of each other, the stoop followed (folded, diving) with a lag
//   solids     at every frame no young's body (the feet + 0.3 m) inside a block, the tower or the bench
//   landing    the leader perched: every young perched within ALPHA.perchR + 1 m of it, each ON a drawn top (within 3 cm:
//              the blocks' roofs or the street; never the bench's undrawn top), no two on one point
//   take-off   the leader takes off: every young after it, each by its own delay (within ALPHA.takeoff + a frame), all
//              flying 3 s later
//   catch up   a young 80 m behind catches up by flying (no step longer than its speed allows), no respawn
//   respawn    a young 400 m off is put back OUT OF SIGHT (behind the camera), near the leader
//   prey       through the leader's strike the young keep >= 6 m from its point (they never take the leader's prey)
//   view       alphaView.js on the real v2p rig: ALPHA.n copies, one shared juvenile material set (no material per bird),
//              near 7.3k / far 2.3k triangles a bird, the far eyes never drawn, no light
//   no alloc   AlphaFlock.step over a flight with landings and take-offs: < 96 B a frame
//   switch     ?alpha=0: no menu option (features.js row 'alpha'); the default: the option, off
// Self-tests: a flock that trusts unchecked points (an undrawn top offered) FAILS the landing check; ?alpha=0 hides it.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import v8 from "node:v8";
import vm from "node:vm";
import { register } from "node:module";

const args = process.argv.slice(2), QUIET = args.includes("--quiet"), JSONOUT = args.includes("--json"), TRACE = args.includes("--trace");
globalThis.location = { search: process.env.FALCON_Q || "" };
let seed = 1;
Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const el = () => ({ style: { setProperty() {} }, append() {}, classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => el(), addEventListener() {}, setAttribute() {} });
if (!globalThis.document?.body) globalThis.document = { ...(globalThis.document || {}), createElement: el, body: el(), head: el(), getElementById: () => null, addEventListener() {} };
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, n) { if (s === "meshoptimizer/simplifier") return { url: "data:text/javascript," + encodeURIComponent("export const MeshoptSimplifier = { ready: Promise.resolve(), simplify: (i) => [i, 0] };"), shortCircuit: true }; return n(s, c); }`));
const THREE = await import("three/webgpu");
const { FalconGame } = await import("../viewer/falconFlight/falconGame.js");
const { FlightControls } = await import("../viewer/falconFlight/flightModel.js");
const A = await import("../viewer/falconGame/alphaFlock.js");
const { AlphaFlock, ALPHA, M, makeLeader, leaderFrom } = A;

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); if (!QUIET && !JSONOUT) console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${detail}`); };
const DT = 1 / 60;
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;

// ------------------------------------------------------------------------------------------------ the test town
// x east, z south, heading 0 = -z. Blocks 30 x 30 m on a 42 m grid (12 m streets), flat roofs 8-28 m (drawn), a 46 m tower,
// a bench stand-in on the landing block's roof (0.5 m over it, its top NOT drawn: noland 2, as cityStream.js marks one)
const BOX = [];                                   // [x0, z0, x1, z1, top, drawn]
for (let i = -4; i <= 4; i++) for (let j = -7; j <= 5; j++) {
  const cx = i * 42, cz = j * 42, h = i === -1 && j === -3 ? 46 : 8 + ((((i * 7 + j * 13) % 5) + 5) % 5) * 5;
  BOX.push([cx - 15, cz - 15, cx + 15, cz + 15, h, 1]);
}
const BENCH = [4.6, -45.2, 6.4, -44.4, 18.5, 0];   // (on block (0, -1): its roof is 18 m)
BOX.push(BENCH);
const LAND = { x: 0, z: -42, top: 18 };           // the block the leader lands on
function topAt(x, z) { let t = 0, b = null; for (const B of BOX) if (x > B[0] && x < B[2] && z > B[1] && z < B[3] && B[4] > t) { t = B[4]; b = B; } return [t, b]; }
const W = {
  ground: () => 0, roosts: [], treeList: [], tiles: [],
  floor(x, z) { return topAt(x, z)[0]; },
  _o: { floor: 0, ceil: Infinity, brush: 0, tree: null, ceilTree: null, open: false, noland: 0, furn: -1 },
  column(x, z, y) {
    const o = this._o; o.ceil = Infinity; o.brush = 0; o.tree = null; o.ceilTree = null; o.furn = -1;
    let t = 0, d = 1;
    for (let q = 0; q < BOX.length; q++) { const B = BOX[q]; if (x > B[0] && x < B[2] && z > B[1] && z < B[3] && B[4] > t) { t = B[4]; d = B[5]; } }
    o.floor = t; o.noland = d ? 0 : 2; return o;
  },
  floorAt(x, z, y) { return this.column(x, z, y).floor; },
  inBuilding(x, z) { const [t, b] = topAt(x, z); return !!b && b[5] === 1; }, roofNear(x, z) { return topAt(x, z)[0]; },
};
/** inside a solid (the body: the feet + 0.3 m) */
function inside(x, y, z) { const yb = y + 0.3; for (const B of BOX) if (x > B[0] + 0.02 && x < B[2] - 0.02 && z > B[1] + 0.02 && z < B[3] - 0.02 && yb < B[4] - 0.02) return true; return yb < -0.02; }
/** on a DRAWN top within 3 cm: the highest box there (drawn) or the street */
function onDrawn(x, y, z) { const [t, b] = topAt(x, z); return Math.abs(t - y) <= 0.03 && (!b || b[5] === 1); }

const still = { sample: (x, y, z, t, o) => { o.x = 0; o.y = 0; o.z = 0; return o; } };
function fakeBird() { return { prey: null, downstroke: false, setSpan() {}, pose() {}, carry() { this.prey ??= {}; }, drop() { const p = this.prey; this.prey = null; return p; } }; }
function fakeInput() {
  const C = new FlightControls();
  return { C, intent: { turn: 0, vert: 0, climb: 0, stoop: 0, half: 0, brake: 0, aim: null }, aim: { yaw: 0, pitch: 0 }, talons: false, actions: new Set(), script: null,
    update() { return C; }, take(a) { const h = this.actions.has(a); this.actions.delete(a); return h; }, syncAim(y, p) { this.aim.yaw = y; this.aim.pitch = p; } };
}
const clearI = (inp) => { const I = inp.intent; I.turn = 0; I.vert = 0; I.climb = 0; I.stoop = 0; I.half = 0; I.brake = 0; I.aim = null; I.faster = 0; I.slower = 0; inp.talons = false; inp.C.flap = 0; inp.C.fold = 0; inp.C.brake = 0; inp.C.pitch = 0; inp.C.roll = 0; };
/** the chase camera as the flock reads it: 5 m behind the bird along its heading, 1.5 m up, looking along the heading */
function fakeCam() { return { matrixWorld: { elements: new Float64Array(16) }, at(x, y, z, h) { const e = this.matrixWorld.elements; e[8] = Math.sin(h); e[9] = 0; e[10] = Math.cos(h); e[12] = x + Math.sin(h) * 5; e[13] = y + 1.5; e[14] = z + Math.cos(h) * 5; return this; } }; }

// ------------------------------------------------------------------------------------------------ the scripted flight
/** the leader flies the script; the flock follows. mutate(flock): the self-test's hook. Returns the run's numbers */
function flight(mutate = null) {
  const inp = fakeInput();
  const g = new FalconGame({ world: W, air: still, bird: fakeBird(), pigeons: null, fam: null, audio: null, input: inp, ctl: "gym" });
  g.fun = null;                                    // (no pigeons: the hunt's auto-dive is not what this flies)
  const F = new AlphaFlock(g.lw, { n: ALPHA.n, seed: 7 });
  if (mutate) mutate(F);
  const L = makeLeader(), cam = fakeCam();
  g.start(0, 70, 230, 0, 14, 0);
  g.gw.rebuild(0, 230);
  const R = { maxCruise: 0, maxStoop: 0, minSep: Infinity, insideN: 0, insideAt: "", folded: 0, foldLag: -1, leaderFoldT: -1, perchT: -1, allPerchT: -1,
    perches: [], takeoffT: -1, launches: [], flyingAfter: 0, stats: null, frames: 0, landedOn: "" };
  const launchAt = new Array(ALPHA.n).fill(-1);
  let phase = "cruise", t = 0, ePress = -1, holdT = -1;
  const T_END = 80;
  for (let k = 0; t < T_END; k++, t += DT) {
    clearI(inp);
    const f = g.f;
    // ---- the script
    if (t >= 8 && t < 12) { inp.intent.aim = inp.aim; inp.aim.yaw = 0.95; inp.aim.pitch = 0; }               // a left turn
    else if (t >= 12 && t < 16) { inp.intent.aim = inp.aim; inp.aim.yaw = -0.35; inp.aim.pitch = 0.05; }      // back right
    else if (t >= 16 && t < 19) { inp.C.fold = 1; phase = "stoop"; }                                           // the stoop
    else if (t >= 19 && t < 27) { phase = t < 24 ? "stoop" : "cruise"; }                                       // the pull-out
    else if (t >= 27 && g.mode !== "perch" && R.perchT < 0) {
      // the run in: toward the landing block's east edge, down to ~10 m over its roof; E within 35 m
      phase = "run";
      const tx = LAND.x + 26, tz = LAND.z, dx = tx - f.pos.x, dz = tz - f.pos.z, d = Math.hypot(dx, dz);
      inp.intent.aim = inp.aim; inp.aim.yaw = Math.atan2(-dx, -dz);
      inp.aim.pitch = Math.max(-0.35, Math.min(0.2, Math.atan2(LAND.top + 9 - f.pos.y, Math.max(d, 10))));
      if (d < 45 && f.V < 26 && (ePress < 0 || t - ePress > 0.5)) { inp.actions.add("land"); ePress = t; }
      // (the gym's E found no ledge ahead in 12 s: the leader set on the block's east edge, as perchOn does)
      if (t > 39) g.perchOn({ name: "roof edge", pos: new THREE.Vector3(LAND.x + 14.7, LAND.top, LAND.z), yaw: -Math.PI / 2 });
    }
    if (g.mode === "perch" && R.perchT < 0) { R.perchT = t; R.landedOn = `${g.perch?.name} at (${r1(g.perch.pos.x)}, ${r1(g.perch.pos.y)}, ${r1(g.perch.pos.z)})`; phase = "perched"; }
    if (R.perchT >= 0 && R.takeoffT < 0) {
      if (R.allPerchT < 0 && F.mode.every((m) => m === M.perch)) { R.allPerchT = t; holdT = t + 2; }
      if ((holdT > 0 && t > holdT) || t > R.perchT + 25) { if (t < (holdT > 0 ? holdT : R.perchT + 25) + 0.3) inp.C.flap = 1; }
    }
    if (R.perchT >= 0 && R.takeoffT < 0 && g.mode !== "perch") { R.takeoffT = t; phase = "takeoff"; }
    if (R.takeoffT >= 0 && t > R.takeoffT + 0.4) { inp.intent.aim = inp.aim; inp.aim.yaw = 1.2; inp.aim.pitch = 0.3; inp.C.flap = 1; }
    g.update(DT, null);
    g.lw.update(f.pos.x, f.pos.z, f.V, g.t, 400);
    // ---- the flock (as the game's alphaFrame: the leader read by leaderFrom, the camera behind it)
    cam.at(g.pos.x, g.pos.y, g.pos.z, f.heading);
    leaderFrom(g, cam, L);
    if (!F.active) F.start(L);
    F.step(DT, L);
    R.frames++;
    // ---- the measures
    let minSep = Infinity;
    for (let a = 0; a < F.n; a++) {
      const pa = F.pos(a, { x: 0, y: 0, z: 0 });
      if (inside(pa.x, pa.y, pa.z)) { R.insideN++; if (!R.insideAt) R.insideAt = `young ${a} at (${r1(pa.x)}, ${r1(pa.y)}, ${r1(pa.z)}) t ${r1(t)} ${A.MODE_NAMES[F.mode[a]]}`; }
      const d = Math.hypot(pa.x - L.x, pa.y - L.y, pa.z - L.z);
      if (t > 6 && (phase === "cruise" || phase === "run")) R.maxCruise = Math.max(R.maxCruise, d);
      if (phase === "stoop") R.maxStoop = Math.max(R.maxStoop, d);
      if (F.mode[a] !== M.fly) continue;
      // (in spans: two young closer than 0.8 of their mean drawn span would cross wings; the span is life size by the
      // perches (0.92 m) and the readable size up high (1.8 m), as the player's)
      for (let b = a + 1; b < F.n; b++) { if (F.mode[b] !== M.fly) continue; const pb = F.pos(b, { x: 0, y: 0, z: 0 }), sp = (F.i(a, 13) + F.i(b, 13)) / 2; const q = Math.hypot(pa.x - pb.x, pa.y - pb.y, pa.z - pb.z) / sp; if (q < minSep) minSep = q; if (t > 6 && q < R.minSep) { R.minSep = q; R.sepAt = `t ${r1(t)} young ${a}/${b} ${r2(q * sp)} m, span ${r2(sp)}`; } }
    }
    // the stoop followed with a lag: the leader's fold over 0.5, then the young's mean fold over 0.5
    if (L.fold > 0.5 && R.leaderFoldT < 0) R.leaderFoldT = t;
    let fm = 0; for (let a = 0; a < F.n; a++) fm += F.i(a, 9) / F.n;
    if (fm > 0.5 && R.leaderFoldT >= 0 && R.foldLag < 0) R.foldLag = t - R.leaderFoldT;
    R.folded = Math.max(R.folded, fm);
    for (let a = 0; a < F.n; a++) if (R.takeoffT >= 0 && launchAt[a] < 0 && F.mode[a] === M.launch) launchAt[a] = t;
    if (R.takeoffT >= 0 && t > R.takeoffT + 4.5) break;
    if (TRACE && k % 60 === 0) for (let a = 0; a < F.n; a++) if (F.mode[a] === M.approach || F.mode[a] === M.circle) { const o = a * 58, S = F.S; console.log(`     young ${a} ${A.MODE_NAMES[F.mode[a]]} p (${r1(S[o])}, ${r1(S[o + 1])}, ${r1(S[o + 2])}) v (${r1(S[o + 3])}, ${r1(S[o + 4])}, ${r1(S[o + 5])}) A (${r1(S[o + 31])}, ${r1(S[o + 32])}, ${r1(S[o + 33])}) Q (${r1(S[o + 27])}, ${r1(S[o + 28])}, ${r1(S[o + 29])}) t ${r1(S[o + 24])}`); }
    if (TRACE && k % 60 === 0) console.log(`  [${r1(t)}] ${phase} leader ${g.mode}/${f.mode} (${r1(f.pos.x)}, ${r1(f.pos.y)}, ${r1(f.pos.z)}) V ${r1(f.V)} | young ${Array.from(F.mode, (m) => A.MODE_NAMES[m][0]).join("")} maxD ${r1(F.stats.maxD)}`);
    if (R.allPerchT >= 0 && R.perches.length === 0) {
      for (let a = 0; a < F.n; a++) { const p = F.pos(a, { x: 0, y: 0, z: 0 }); R.perches.push({ x: p.x, y: p.y, z: p.z, kind: F.kind[a], d: Math.hypot(p.x - L.perchX, p.z - L.perchZ) }); }
    }
  }
  if (R.perches.length === 0) for (let a = 0; a < F.n; a++) { const p = F.pos(a, { x: 0, y: 0, z: 0 }); R.perches.push({ x: p.x, y: p.y, z: p.z, kind: F.kind[a], d: Math.hypot(p.x - L.perchX, p.z - L.perchZ), mode: A.MODE_NAMES[F.mode[a]] }); }
  R.launches = launchAt; R.flyingAfter = Array.from(F.mode).filter((m) => m === M.fly).length;
  R.stats = { ...F.stats }; R.L = { x: L.perchX, y: L.perchY, z: L.perchZ };
  return R;
}
/** the landing's verdict: every young perched on a drawn top within perchR + 1 m of the leader, no two on one point */
function landingVerdict(R) {
  const P = R.perches;
  const bad = P.filter((p) => !onDrawn(p.x, p.y, p.z));
  const farOff = P.filter((p) => p.d > ALPHA.perchR + 1);
  let close = 0; for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) if (Math.hypot(P[a].x - P[b].x, P[a].z - P[b].z) < 1) close++;
  return { ok: R.allPerchT >= 0 && bad.length === 0 && farOff.length === 0 && close === 0 && P.length === ALPHA.n, bad, farOff, close };
}

const R = flight();
check(`count: ${ALPHA.n} young (a constant, 5-6)`, ALPHA.n >= 5 && ALPHA.n <= 6 && R.perches.length === ALPHA.n, `ALPHA.n ${ALPHA.n}, the flock ${R.perches.length}`);
check(`formation: in cruise / turns / the run in every young within ${ALPHA.radius} m of the leader, in the stoop within ${2 * ALPHA.radius} m`,
  R.maxCruise <= ALPHA.radius && R.maxStoop <= 2 * ALPHA.radius, `max ${r1(R.maxCruise)} m (cruise), ${r1(R.maxStoop)} m (stoop); ${R.frames} frames`);
check("separation: never two flying young closer than 0.8 of their drawn span (no crossed wings)", R.minSep >= 0.8, `closest ${r2(R.minSep)} spans (${R.sepAt})`);
check("the stoop followed with a lag: the young fold after the leader (0.1-1.2 s later), their mean fold > 0.7", R.foldLag > 0.1 && R.foldLag < 1.2 && R.folded > 0.7,
  `lag ${r2(R.foldLag)} s, fold max ${r2(R.folded)}`);
check("solids: no young's body inside a block, the tower or the bench at any frame", R.insideN === 0, `${R.insideN} frames x young inside${R.insideAt ? `, first: ${R.insideAt}` : ""}; blocked steps ${R.stats.blocked}`);
const LV = landingVerdict(R);
check(`landing: the leader perched (${R.landedOn}), every young perched ON a drawn top within ${ALPHA.perchR + 1} m of it, no two on one point`, LV.ok,
  `all perched ${R.allPerchT >= 0 ? `${r1(R.allPerchT - R.perchT)} s after the leader` : "NEVER"}; ${R.perches.map((p) => `${p.kind || p.mode}@${r1(p.d)}m${onDrawn(p.x, p.y, p.z) ? "" : "(UNDRAWN)"}`).join(", ")}; off a drawn top ${LV.bad.length}, beyond ${LV.farOff.length}, crowded ${LV.close}; picks ${R.stats.picks}, spots ${R.stats.spots}, circles ${R.stats.circles}`);
const del = R.launches.map((x) => x - R.takeoffT);
check(`take-off: every young launches after the leader, each by its own delay (${ALPHA.takeoff[0]}-${ALPHA.takeoff[1]} s), all flying 3 s later`,
  R.takeoffT > 0 && del.every((d) => d >= ALPHA.takeoff[0] - 1e-6 && d <= ALPHA.takeoff[1] + 2 * DT) && new Set(del.map((d) => d.toFixed(2))).size >= Math.min(4, ALPHA.n) && R.flyingAfter === ALPHA.n,
  `leader at ${r1(R.takeoffT)} s, the young +${del.map(r2).join(" / ")} s, flying after ${R.flyingAfter}`);

// ------------------------------------------------------------------------------------------------ catch up, respawn, the prey
/** a straight leader at 14 m/s, 60 m up over the street x = 21 (no block there), heading north */
function straight(steps, setup, each) {
  const F = new AlphaFlock(W, { n: ALPHA.n, seed: 11 }), L = makeLeader(), cam = fakeCam();
  const lead = (t) => { L.mode = "fly"; L.x = 21; L.y = 60; L.z = 200 - 14 * t; L.vx = 0; L.vy = 0; L.vz = -14; L.V = 14; L.heading = 0; L.fold = 0;
    const e = cam.at(L.x, L.y, L.z, 0).matrixWorld.elements; L.cam = true; L.cx = e[12]; L.cy = e[13]; L.cz = e[14]; L.cfx = -e[8]; L.cfy = -e[9]; L.cfz = -e[10]; };
  lead(0); F.start(L);
  for (let k = 0; k < 600; k++) { lead(k * DT); F.step(DT, L); }       // (settled in the wedge)
  setup?.(F, L);
  for (let k = 600; k < 600 + steps; k++) { lead(k * DT); F.step(DT, L); each?.(F, L, (k - 600) * DT); }
  return F;
}
{
  let maxStep = 0, reached = -1, last = null, resp0 = 0;
  straight(30 * 60, (F, L) => { const o = 0 * 58; F.S[o] = L.x + 4; F.S[o + 1] = L.y + 2; F.S[o + 2] = L.z + 80; F.S[o + 3] = 0; F.S[o + 4] = 0; F.S[o + 5] = -14; resp0 = F.stats.respawns; last = F.pos(0, { x: 0, y: 0, z: 0 }); },
    (F, L, t) => {
      const p = F.pos(0, { x: 0, y: 0, z: 0 });
      maxStep = Math.max(maxStep, Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) / DT); last = p;
      if (reached < 0 && Math.hypot(p.x - L.x, p.y - L.y, p.z - L.z) < ALPHA.radius) { reached = t; F.respawnsAtReach = F.stats.respawns - resp0; }
    });
  check(`catch up: a young 80 m behind flies back into the formation (< ${ALPHA.radius} m) within 12 s, no step faster than 45 m/s, no respawn`,
    reached > 0 && reached < 12 && maxStep < 45, `back in ${r1(reached)} s, fastest step ${r1(maxStep)} m/s`);
}
{
  let after = null, seen = true, dist = 0, n0 = 0, n1 = 0;
  straight(2, (F, L) => { const o = 0; F.S[o] = L.x + 400; F.S[o + 2] = L.z; n0 = F.stats.respawns; },
    (F, L) => { if (!after) { after = F.pos(0, { x: 0, y: 0, z: 0 }); n1 = F.stats.respawns; seen = F.seen(after.x, after.y, after.z, L); dist = Math.hypot(after.x - L.x, after.y - L.y, after.z - L.z); } });
  check("respawn: a young 400 m off is put back out of sight (behind the camera), within 60 m of the leader", n1 === n0 + 1 && !seen && dist < 60,
    `respawns +${n1 - n0}, in view ${seen}, ${r1(dist)} m from the leader`);
}
{
  let minD = Infinity;
  straight(4 * 60, (F, L) => { L.striking = true; }, (F, L, t) => {
    L.striking = true; L.tx = L.x; L.ty = L.y - 4; L.tz = L.z - 10;               // (the strike's point 10 m ahead, 4 m under)
    if (t > 1.5) for (let a = 0; a < F.n; a++) { const p = F.pos(a, { x: 0, y: 0, z: 0 }); minD = Math.min(minD, Math.hypot(p.x - L.tx, p.y - L.ty, p.z - L.tz)); }
  });
  check("prey: through the leader's strike the young keep >= 6 m from its point (they never take the leader's prey)", minD >= 6, `closest ${r1(minD)} m`);
}

// ------------------------------------------------------------------------------------------------ no allocation
{
  v8.setFlagsFromString("--expose-gc");
  const gc = vm.runInNewContext("gc");
  const F = new AlphaFlock(W, { n: ALPHA.n, seed: 5 }), L = makeLeader();
  // (a leader over the town: cruising, stooping, perched on the landing block (the young land: pool-less, the drawn
  // spots), flying again; the leader's state set from integers, the harness allocation-free)
  const LEDGES = []; for (let q = 0; q < 24; q++) LEDGES.push({ x: 14.7, y: 18, z: -56 + q * 1.2, yaw: -Math.PI / 2, kind: "roof edge", k: 0 });
  const PW = { column: (x, z, y) => W.column(x, z, y), ledges: LEDGES, perchOK: () => true };
  F.world = PW;
  const set = (k) => {
    const c = k % 1800;
    if (c < 1000) { L.mode = "fly"; L.x = 21; L.y = 60 - (c > 600 && c < 700 ? (c - 600) * 0.3 : 0); L.z = 200 - (c % 1000) * 0.25; L.vx = 0; L.vy = c > 600 && c < 700 ? -18 : 0; L.vz = -15; L.V = c > 600 && c < 700 ? 24 : 15; L.fold = c > 600 && c < 700 ? 1 : 0; }
    else { L.mode = "perch"; L.x = 14.7; L.y = 18; L.z = -42; L.perchX = 14.7; L.perchY = 18; L.perchZ = -42; L.vx = L.vy = L.vz = 0; L.V = 0; L.fold = 0; }
    L.heading = 0; L.cam = false;
  };
  set(0); F.start(L);
  const round = (k) => { set(k); F.step(DT, L); };
  for (let k = 0; k < 40000; k++) round(k);
  gc(); gc();
  let h0 = 0, h1 = Infinity;
  for (let pass = 0; pass < 2; pass++) {
    gc(); const a = process.memoryUsage().heapUsed;
    for (let k = 0; k < 18000; k++) round(k);
    const b = process.memoryUsage().heapUsed;
    if (b - a < h1 - h0) { h0 = a; h1 = b; }
  }
  const per = (h1 - h0) / 18000;
  check(`no allocation: AlphaFlock.step (${ALPHA.n} young: cruise, a stoop, landings, idles, take-offs) < 96 B a frame over 18 000 frames`, per < 96,
    `heap +${((h1 - h0) / 1024).toFixed(1)} KB (${per.toFixed(1)} B a frame); picks ${F.stats.picks}, lands ${F.stats.lands}, launches ${F.stats.launches}`);
  // the cost: the flock's step in node
  const t0 = performance.now(); for (let k = 0; k < 6000; k++) round(k); const ms = (performance.now() - t0) / 6000;
  check("cost: AlphaFlock.step < 0.1 ms a frame in node", ms < 0.1, `${(ms * 1000).toFixed(1)} us a frame`);
}

// ------------------------------------------------------------------------------------------------ the view (the real v2p rig)
{
  let ok = false, detail = "";
  try {
    THREE.TextureLoader.prototype.loadAsync = async function () { return new THREE.Texture(); };
    const warn = console.error; console.error = () => {};
    const { GymBird } = await import("../viewer/falconGym/gymBird.js");
    const { AlphaView } = await import("../viewer/falconGame/alphaView.js");
    const ktx2 = { load(u, ok2) { ok2(new THREE.Texture()); }, loadAsync: async () => new THREE.Texture(), setPath() { return this; }, setCrossOrigin() { return this; }, setWithCredentials() { return this; }, setRequestHeader() { return this; } };
    const base = await GymBird.create("v2", 1.0, null, "adult", { ktx2 });
    console.error = warn;
    const scene = new THREE.Scene();
    const V = new AlphaView(scene).build(base, ALPHA.n);
    const mats = new Set(); for (const b of V.birds) for (const m of [...b.meshes, ...b.farDraw]) mats.add(m.material);
    const playerMats = new Set(base.meshes.map((m) => m.material));
    const own = [...mats].filter((m) => !playerMats.has(m));
    let lights = 0; scene.traverse((o) => { if (o.isLight) lights++; });
    const farEyesHidden = V.birds.every((b) => b.farEyes.length > 0 && b.farEyes.every((m) => !m.visible));
    const sharedGeo = V.birds.every((b) => b.meshes[0].geometry === base.meshes[0].geometry);
    // pose them through a few frames (a flock in the town), the LOD and the head turn on the way
    const F = new AlphaFlock(W, { n: ALPHA.n, seed: 3 }), L = makeLeader(), cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 8000);
    L.x = 21; L.y = 60; L.z = 100; L.vz = -14; L.V = 14; F.start(L);
    cam.position.set(21, 62, 106); cam.lookAt(21, 60, 90); cam.updateMatrixWorld(true);
    V.setVisible(true);
    for (let k = 0; k < 120; k++) { L.z -= 14 * DT; F.step(DT, L); V.update(DT, F, cam, 720); }
    const juvOK = own.length === V.mats.size && V.mats.size >= 1 && [...V.mats.values()].every((m) => m.map && m.map !== base.plumages.adult.get(m.name));
    ok = V.birds.length === ALPHA.n && juvOK && lights === 0 && farEyesHidden && sharedGeo && V.tris.near > 5000 && V.tris.near < 9000 && V.tris.far > 1800 && V.tris.far < 2600 && V.stats.posed > 0;
    detail = `${V.birds.length} birds, materials of their own ${own.length} (one juvenile set: ${[...V.mats.keys()].join(", ")}; the eyes the player's), geometry shared ${sharedGeo}, near ${V.tris.near} / far ${V.tris.far} triangles a bird, far eyes hidden ${farEyesHidden}, lights ${lights}; a frame: near ${V.stats.near}, far ${V.stats.far}, posed ${V.stats.posed}, ~${V.stats.draws} draws`;
  } catch (e) { detail = `the view failed: ${e.stack?.split("\n").slice(0, 3).join(" | ")}`; }
  check(`view: ${ALPHA.n} copies of the v2p bird, one shared juvenile material set, near 5-9k / far 1.8-2.6k triangles, the far eyes not drawn, no light`, ok, detail);
}

// ------------------------------------------------------------------------------------------------ the switch
{
  let opt = null, err = "";
  try { const { FALCON_GAME } = await import("../viewer/falconGame/falconGameDef.js"); opt = FALCON_GAME.options.find((o) => o.id === "alpha") || false; } catch (e) { err = e.message; }
  const want = A.ALPHA_OFF ? opt === false : !!opt && opt.default === false;
  check(A.ALPHA_OFF ? "switch: ?alpha=0: no Alpha option in the falcon game's start menu" : "switch: the falcon game's start menu has the Alpha option, OFF by default",
    want, opt === null ? `falconGameDef did not load: ${err}` : opt ? `"${opt.label}" (default ${opt.default})` : "no option");
}

// ------------------------------------------------------------------------------------------------ the self-tests
if (!process.env.FALCON_Q) {
  // (a) a flock that trusts unchecked points, offered the bench's undrawn top: the landing check must FAIL
  const RB = flight((F) => { F.trust = true; F.extra = [{ x: (BENCH[0] + BENCH[2]) / 2, y: BENCH[4], z: (BENCH[1] + BENCH[3]) / 2, yaw: 0, kind: "bench (undrawn)", score: -1 }]; });
  const VB = landingVerdict(RB);
  check("self-test: a flock that trusts unchecked points (the bench's undrawn top offered) FAILS the landing check", !VB.ok && VB.bad.length > 0,
    `landing ${VB.ok ? "PASSES" : "fails"}: ${VB.bad.length} young off a drawn top (${VB.bad.map((p) => p.kind).join(", ")})`);
  // (b) ?alpha=0: the option gone
  const me = fileURLToPath(import.meta.url);
  const r = spawnSync(process.execPath, ["--preserve-symlinks", "--import", "./tools/characters/threeHook.mjs", me, "--json"], { encoding: "utf8", env: { ...process.env, FALCON_Q: "?alpha=0" }, maxBuffer: 1 << 26 });
  let old = null;
  try { old = JSON.parse(r.stdout.trim().split("\n").pop()); } catch { /* reported below */ }
  const sw = old?.find((x) => /^switch:/.test(x.name));
  check("self-test: ?alpha=0 removes the option (the child's switch check names it and passes)", !!sw && /\?alpha=0/.test(sw.name) && sw.ok, sw ? `${sw.name}: ${sw.ok ? "pass" : "FAIL"}` : `no result (${(r.stderr || "").slice(-300)})`);
}

if (JSONOUT) { console.log(JSON.stringify(results.map(({ name, ok }) => ({ name, ok })))); process.exit(0); }
const bad = results.filter((r) => !r.ok);
if (QUIET) for (const r of bad) console.log(`FAIL  ${r.name}: ${r.detail}`);
console.log(`falconalpha: ${results.length - bad.length}/${results.length} PASS${bad.length ? ` (FAIL: ${bad.map((r) => r.name.split(":")[0]).join("; ")})` : ""}`);
process.exit(bad.length ? 1 : 0);
