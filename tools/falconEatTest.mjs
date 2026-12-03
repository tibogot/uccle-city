// node --preserve-symlinks --import ./tools/characters/threeHook.mjs tools/falconEatTest.mjs [--quiet] [--json]
// EAT, FEED THE YOUNG, THE BEAK, THE CLEAN-UP RUN (gate row `falconeat`; claude/falconB3; rules
// docs/rules/falcon-eat-feed.md + falcon-cleanup.md; owner 2026-12-02: "eat: land with prey, mantle over it, pluck it with
// the beak, feathers fly, no gore, restores energy", "feed the young", "the beak carries small light items and passes
// food to the young; the talons catch", "clean-up runs: grab cans / bottles, drop them in the bins", "one at a time").
// Headless, the game's own FalconGame (falconGame.js) with the gym controller over a flat test square, and the game's
// own litter (viewer/falconGame/litter.js FalconLitter on a three.js scene, no renderer):
//   eat       perched with a pigeon, E: the meal runs EAT.T s (the mantle, EAT.pecks plucks, the head down), the falcon
//             stays (Space during it: no take-off), then the hold released "eat", the weight gone, the energy + the
//             food's value, the stamina's top back
//   energy    flying drains the energy; at 0 the stamina is capped (staminaCap); nothing of it with ?falconeat=old
//   feed      landing on the eyrie's ledge with prey: the feed (three morsels: the head turned to each eyas), then the
//             delivery (delivered + 1, "deliver", fam.force("feed")); not at once
//   swoop     litter ahead and below, F: the swoop (a StrikeRun onto the item), the can in the talons, its weight
//   one       holding it, a second item in the window: no swoop, nothing else taken
//   bin       G over a bin: the can falls INTO it (the forgiving cone: an offset let-go eased in), the round scores;
//             G elsewhere: it lands on the ground (picked up again later)
//   beak      standing beside a wrapper, F: the beak's pick (EAT.pickT s), in the beak; a sausage: food (E eats it)
//   round     CleanupRound: time up with the goal = "pass", short = "fail"; HIGH / SKY / SWISH / STREAK points
//   keys      the key registry (gameKeys.js): the clean-up mode's codes (F, G, E) allowed, the labels on the H / ?
//             card name the litter, the bin and EAT / FEED
//   no alloc  MealRun.step, ItemField target / inWindow / near / binFor / step, predictFall, CleanupRound: < 96 B a round
// Self-test: ?falconeat=old&falconcleanup=0 FAILS the eat, energy, feed and keys checks.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver } from "node:perf_hooks";

const args = process.argv.slice(2), QUIET = args.includes("--quiet"), JSONOUT = args.includes("--json");
const OLDQ = "?falconeat=old&falconcleanup=0";
const IS_OLD = process.env.FALCON_Q === OLDQ;
globalThis.location = { search: process.env.FALCON_Q || "" };
let seed = 1;
Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const el = () => ({ style: { setProperty() {} }, append() {}, classList: { add() {}, remove() {}, toggle() {} } });
if (!globalThis.document?.body) globalThis.document = { ...(globalThis.document || {}), createElement: el, body: el(), head: el() };
const THREE = await import("three/webgpu");
const { FalconGame } = await import("../viewer/falconFlight/falconGame.js");
const { FlightControls } = await import("../viewer/falconFlight/flightModel.js");
const { FalconCamera } = await import("../viewer/falconFlight/falconCamera.js");
const { STRIKE } = await import("../viewer/falconFlight/falconStrike.js");
const { EAT, MealRun, staminaCap, foodValue } = await import("../viewer/falconFlight/falconEat.js");
const { ItemField, CleanupRound, ITEM, ST, ROUND, BIN, predictFall } = await import("../viewer/falconGame/falconItems.js");
const { FalconLitter } = await import("../viewer/falconGame/litter.js");
const GK = await import("../viewer/game/gameKeys.js");

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); if (!QUIET && !JSONOUT) console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${detail}`); };
const DT = 1 / 60;
const r2 = (x) => Math.round(x * 100) / 100;

// ------------------------------------------------------------------------------------------------ a flat square
const W = {
  floor: () => 0, ground: () => 0, roosts: [], treeList: [], tiles: [],
  _o: { floor: 0, ceil: Infinity, brush: 0, tree: null, ceilTree: null, open: true },
  column() { const o = this._o; o.floor = 0; o.ceil = Infinity; o.brush = 0; o.tree = null; o.ceilTree = null; return o; },
  floorAt() { return 0; }, inBuilding() { return false; }, roofNear() { return 0; },
  treePerches() { return []; },
};
const still = { sample: (x, y, z, t, o) => { o.x = 0; o.y = 0; o.z = 0; return o; } };
function fakeBird() {
  return { prey: null, at: null, hold: { eaten: 0 }, maxEat: 0, maxPeck: 0, setSpan() {},
    pose(dt, pos, f, o) { this.maxEat = Math.max(this.maxEat, o.eat || 0); this.maxPeck = Math.max(this.maxPeck, o.peck || 0); },
    carry() { this.prey ??= {}; }, drop() { const p = this.prey; this.prey = null; return p; },
    release() { if (!this.prey) return null; this.prey = null; const a = this.at, m = new THREE.Object3D(); m.position.set(a.x, a.y - 0.3, a.z); return m; } };
}
function fakeInput() {
  const C = new FlightControls();
  return { C, intent: { turn: 0, vert: 0, climb: 0, stoop: 0, half: 0, brake: 0, aim: null }, aim: { yaw: 0, pitch: 0 }, talons: false, actions: new Set(), script: null,
    update() { return C; }, take(a) { const h = this.actions.has(a); this.actions.delete(a); return h; }, syncAim(y, p) { this.aim.yaw = y; this.aim.pitch = p; } };
}
// the eyrie: a ledge at (30, 20, 30), the scrape a metre behind it (fam: the church family's surface the game reads)
function fakeFam() {
  return { forced: [], perch: { ledge: { pos: new THREE.Vector3(30, 20, 30), facing: new THREE.Vector3(0, 0, -1) } }, group: { rotation: { y: 0 } },
    toWorld: (v) => v, nestPoint: (x, y, z) => new THREE.Vector3(30 + x, 20 + y, 31 + z), force(k) { this.forced.push(k); } };
}
function game(fam = null) {
  const inp = fakeInput(), bird = fakeBird();
  const g = new FalconGame({ world: W, air: still, bird, pigeons: null, fam, audio: null, input: inp, ctl: "gym" });
  bird.at = g.f.pos;
  return { g, inp };
}
const clearI = (inp) => { const I = inp.intent; I.turn = 0; I.vert = 0; I.climb = 0; I.stoop = 0; I.half = 0; I.brake = 0; I.aim = null; I.faster = 0; I.slower = 0; inp.talons = false; inp.C.flap = 0; inp.C.fold = 0; inp.C.brake = 0; inp.C.pitch = 0; inp.C.roll = 0; };
const giveBird = (g, kind = "feral pigeon") => { g.bird.carry(); g.hold.take(kind, "pigeons", null, g.t); g.f.extraMass = STRIKE.carryMass; };
const evs = (g) => { const e = []; for (const k of ["catch", "drop", "deliver", "eat"]) g.hold.on(k, (H) => e.push(`${k}:${H.kind}`)); return e; };

// ------------------------------------------------------------------------------------------------ eat
{
  const { g, inp } = game();
  g.energyOn = true; g.energy = 0.2;
  const ev = evs(g);
  let plucks = 0, began = 0, eaten = 0;
  g.onMeal = (what) => { if (what === "pluck") plucks++; if (what === "begin") began++; if (what === "eaten") eaten++; };
  g.start(0, 30, 0, 0, 12, 0);
  g.perchOn({ name: "ground", pos: new THREE.Vector3(0, 0, 0), yaw: 0 });
  giveBird(g);
  const e0 = g.energy, m0 = g.f.extraMass;
  let mealT = 0, leftPerch = 0, onFrames = 0, t = 0;
  for (; t < 6; t += DT) {
    clearI(inp);
    if (t < DT) inp.actions.add("land");                         // E
    g.update(DT, null);
    if (g.meal?.on) { onFrames++; mealT += DT; if (g.mode !== "perch") leftPerch++; }
    if (began && !g.meal?.on) break;
  }
  const ok = began === 1 && eaten === 1 && !g.hold.held && g.hold.last.how === "eat" && g.f.extraMass === 0 && !g.bird.prey
    && Math.abs(g.energy - Math.min(1, e0 + foodValue("feral pigeon"))) < 1e-6 && g.score.eaten === 1 && leftPerch === 0 && plucks >= 3
    && g.bird.maxEat > 0.8 && g.bird.maxPeck > 0.8 && mealT > 0.25 && mealT <= EAT.T + 0.05 && ev.join(",") === "catch:feral pigeon,eat:feral pigeon";
  check(`eat: perched with a pigeon, E: the mantle + ${EAT.pecks} plucks (feathers), the falcon stays, then released "eat", the weight gone, energy + ${foodValue("feral pigeon")}`,
    ok, `meal ${r2(mealT)} s (${onFrames} frames, left the perch ${leftPerch}), plucks ${plucks}, pose mantle ${r2(g.bird.maxEat)} peck ${r2(g.bird.maxPeck)}, events ${ev.join(",") || "none"}, held ${g.hold.held}, mass ${m0} -> ${g.f.extraMass}, energy ${r2(e0)} -> ${r2(g.energy)}, eaten ${g.score.eaten}`);
  // (Space during a meal: it hurries the meal (the rest in 0.25 s), no take-off on that press)
  {
    const { g: g3, inp: i3 } = game();
    g3.start(0, 30, 0, 0, 12, 0); g3.perchOn({ name: "ground", pos: new THREE.Vector3(0, 0, 0), yaw: 0 }); giveBird(g3);
    let endT = -1, left = 0;
    for (let t3 = 0; t3 < 3; t3 += DT) {
      clearI(i3); if (t3 < DT) i3.actions.add("land"); if (t3 > 1 && t3 < 1.2) i3.C.flap = 1;
      g3.update(DT, null);
      if (endT < 0 && g3.score.eaten) endT = t3;
      if (g3.mode !== "perch" && endT < 0) left++;
    }
    check("eat: Space during the meal hurries it (done within 0.4 s), no take-off before it ends", endT > 1 && endT < 1.45 && left === 0, `eaten at ${r2(endT)} s, left the perch mid-meal ${left}`);
  }
  // (no food, E: nothing to eat: the take-off as before)
  const { g: g2, inp: i2 } = game();
  g2.start(0, 30, 0, 0, 12, 0); g2.perchOn({ name: "ground", pos: new THREE.Vector3(0, 0, 0), yaw: 0 });
  for (let k = 0; k < 90; k++) { clearI(i2); if (!k) i2.actions.add("land"); g2.update(DT, null); }
  check("eat: E with nothing held on a perch: no meal, the take-off as before", !g2.meal?.on && g2.score.eaten === 0 && g2.f.mode !== "ground", `mode ${g2.mode} / ${g2.f.mode}, meal ${!!g2.meal?.on}`);
}

// ------------------------------------------------------------------------------------------------ energy
{
  const { g, inp } = game();
  g.energyOn = true; g.energy = 0.6;
  g.start(0, 300, 0, 0, 14, 0);
  const e0 = g.energy;
  for (let t = 0; t < 30; t += DT) { clearI(inp); inp.C.flap = t % 2 < 1 ? 1 : 0; g.update(DT, null); }
  const drained = e0 - g.energy;
  g.energy = 0; g.f.stamina = 1;
  for (let k = 0; k < 10; k++) { clearI(inp); g.update(DT, null); }
  const cap = staminaCap(0);
  check(`energy: flying drains it (30 s: >= ${r2(30 * EAT.energy.drain)}), hungry (0): the stamina capped at ${cap}`,
    drained >= 30 * EAT.energy.drain - 1e-9 && drained < 0.3 && g.f.stamina <= cap + 1e-9 && staminaCap(1) === 1, `drained ${drained.toFixed(4)}, stamina at 0 energy ${r2(g.f.stamina)}`);
}

// ------------------------------------------------------------------------------------------------ feed
{
  const fam = fakeFam();
  const { g, inp } = game(fam);
  const ev = evs(g);
  let fedT = -1, plucks = 0, turnMax = 0, turnMin = 0;
  g.onMeal = (what, M) => { if (what === "pluck") plucks++; };
  const q = g.perches.find((x) => x.eyrie);
  g.start(q.pos.x, q.pos.y + 5, q.pos.z + 5, 0, 10, 0);
  giveBird(g);
  g.perchOn(q);
  const atOnce = g.score.delivered;
  let t = 0;
  for (; t < 8; t += DT) {
    clearI(inp); g.update(DT, null);
    if (g.meal?.on) { turnMax = Math.max(turnMax, g.meal.turn); turnMin = Math.min(turnMin, g.meal.turn); }
    if (g.score.delivered && fedT < 0) fedT = t;
  }
  check(`feed: landing on the eyrie with prey: the feed (${EAT.feedT} s, a morsel to each eyas, the head turned left and right), then delivered ("deliver", fam.force("feed"))`,
    atOnce === 0 && g.score.delivered === 1 && fedT > EAT.feedT - 0.2 && fedT < EAT.feedT + 0.3 && plucks === 3 && turnMax > 0.5 && turnMin < -0.5
      && ev.join(",") === "catch:feral pigeon,deliver:feral pigeon" && fam.forced.join(",") === "feed" && !g.hold.held,
    `delivered at once ${atOnce}, then ${g.score.delivered} at ${r2(fedT)} s, morsels ${plucks}, turn ${r2(turnMin)}..${r2(turnMax)}, events ${ev.join(",") || "none"}, fam ${fam.forced.join(",") || "none"}`);
}

// ------------------------------------------------------------------------------------------------ the meal camera on a ledge
{
  // (the browser check, 2026-12-03: at the church's eyrie the feed's camera sat 11 m over the falcon looking at the
  // street: the floor clamp read the column's TOP floor (the belfry's roof over the ledge) and the side was picked on the
  // perch's yaw before the body turned to the scrape. Here: a ledge at 20 m on a tower wall (the tower's solid z < 0.8
  // up to 32 m), the scrape behind it (-z); the camera must stay outside, low, by the falcon)
  const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.05, 8000), fc = new FalconCamera(cam, new THREE.Scene());
  const col = { floor: 0, ceil: Infinity };
  const colY = (x, z, y) => { col.floor = Math.abs(x) < 4 && z < 0.8 ? 32 : 0; col.ceil = Infinity; return col; };
  const b = { pos: new THREE.Vector3(0, 20, 1.0) };
  const o = { eat: { w: 1, x: 0, y: 20, z: 0.1, yaw: 0, feed: true, n: 1 }, colY, col: (x, z) => colY(x, z, 20) };
  cam.position.set(0, 22, 4); fc.look.set(0, 20, 0);
  for (let k = 0; k < 120; k++) fc.eatFrame(b, o, 8, 1, cam);           // (span 8: the perched view's distance scale)
  const p = cam.position;
  check("the meal camera on a ledge (the feed): outside the wall, within 2.5 m over the falcon, beside it (not on the roof's top)",
    p.z > 0.8 && p.y > 20 && p.y < 22.5 && Math.hypot(p.x, p.z - 1) < 4, `camera at (${r2(p.x)}, ${r2(p.y)}, ${r2(p.z)}), side ${fc.eatSide}`);
}

// ------------------------------------------------------------------------------------------------ the litter: swoop, one at a time, the bin, the beak
function litterGame() {
  const { g, inp } = game();
  const L = new FalconLitter({ flyer: null, scene: new THREE.Scene(), camera: null });
  L.attach(g);
  return { g, inp, L, F: L.field };
}
{
  const { g, inp, L, F } = litterGame();
  const can = F.add("can", 0, 0.02, -40), can2 = F.add("can", 3, 0.02, -75), far = F.add("bottle", 200, 0.02, 200);
  F.bins.push({ x: 0, y: 0, z: -140 });
  L.round.start(1, 60);
  let scores = 0; L.onScore = () => scores++;
  g.start(0, 14, -20, 0, 11, 0);
  // (fly at it; F held once the item is in the window)
  let swoops = 0, grabT = -1, secondSwoop = 0, mass = 0, t = 0;
  for (; t < 12; t += DT) {
    clearI(inp);
    inp.intent.aim = inp.aim; inp.aim.yaw = 0; inp.aim.pitch = -0.1;
    inp.talons = true; inp.actions.add("strike");
    const was = g.sw?.on; g.update(DT, null); L.frame(DT);
    if (g.sw?.on && !was) { swoops++; if (g.hold.held) secondSwoop++; }
    if (g.hold.held && grabT < 0) { grabT = t; mass = g.f.extraMass; }
    if (grabT >= 0 && t > grabT + 4) break;
  }
  check(`swoop: litter below and ahead, F: the swoop, the can in the talons (its weight ${ITEM.can.mass} kg)`,
    swoops >= 1 && grabT > 0 && g.hold.held && g.hold.kind === "can" && !g.hold.beak && !g.hold.food && Math.abs(mass - ITEM.can.mass) < 1e-9 && F.state[can] === ST.held && g.score.grabs === 1,
    `swoops ${swoops}, grabbed at ${r2(grabT)} s, held ${g.hold.kind || "nothing"} (beak ${g.hold.beak}, food ${g.hold.food}), mass ${mass}, state ${F.state[can]}`);
  check("one at a time: holding the can, F over a second can in the window: no swoop, nothing else taken",
    secondSwoop === 0 && F.state[can2] === ST.ground && L.heldI === can && L.stats.grabs === 1, `swoops while held ${secondSwoop}, the second can ${F.state[can2] === ST.ground ? "still on the ground" : "taken"}, grabs ${L.stats.grabs}`);
  // over the bin: G (place the falcon 18 m over it, slow, level)
  // (the falcon placed so the let-go's fall (falconItems.js predictFall, the item's own integrator) ends 0.4 m off the
  // bin's centre: a player's drop a little early / late, inside the forgiving cone)
  g.start(0, 18 + BIN.top, -130, 0, 6, 0);
  for (let k = 0; k < 2; k++) { clearI(inp); g.update(DT, null); L.frame(DT); }
  { const f = g.f, P = { x: 0, z: 0, t: 0 }; predictFall(f.pos.x, F.y[can], f.pos.z, f.vel.x * 0.85, f.vel.y * 0.85, f.vel.z * 0.85, BIN.top, P);
    f.pos.x += 0.4 - P.x; f.pos.z += -140 - P.z; L.frame(0); }
  clearI(inp); inp.actions.add("drop"); g.update(DT, null); L.frame(DT);
  const dropped = !g.hold.held, m1 = g.f.extraMass;
  for (let k = 0; k < 240; k++) { clearI(inp); g.update(DT, null); L.frame(DT); }
  check(`the bin: G 18 m over it, flying: the can falls into it (the forgiving cone), the round scores (HIGH DROP: x1.5)`,
    dropped && m1 === 0 && F.state[can] === ST.binned && F.binned === 1 && L.round.binned === 1 && scores === 1 && L.round.score >= Math.round(ITEM.can.pts * 1.5),
    `dropped ${dropped}, mass ${m1}, state ${F.state[can]}, binned ${F.binned}, round ${L.round.binned} for ${L.round.score} pts (${L.round.last.labels})`);
  // (the far bottle: the beak? no: bottles are talons-only (ITEM.bottle.beak false); a G elsewhere: it lands)
  L.take(can2, false); F.x[can2] = 60; F.y[can2] = 20; F.z[can2] = 60;
  g.start(60, 20, 60, 0, 10, 0);
  clearI(inp); inp.actions.add("drop"); g.update(DT, null);
  for (let k = 0; k < 240; k++) { clearI(inp); g.update(DT, null); L.frame(DT); }
  check("the drop elsewhere: G away from any bin: it falls and lies on the ground (pick it up again), no score",
    F.state[can2] === ST.ground && F.landed >= 1 && F.binned === 1 && L.round.binned === 1 && Math.abs(F.y[can2] - 0.02) < 1e-6 && L.stats.missedBins === 1,
    `state ${F.state[can2]}, at y ${r2(F.y[can2])}, landed ${F.landed}, binned ${F.binned}, missed bins ${L.stats.missedBins}`);
  void far;
}
{
  const { g, inp, L, F } = litterGame();
  g.energyOn = true; g.energy = 0.3;
  g.start(0, 20, 0, 0, 12, 0);
  g.perchOn({ name: "ground", pos: new THREE.Vector3(0, 0, 0), yaw: 0 });
  const w = F.add("wrapper", -Math.sin(g.f.heading) * 0.45, 0.02, -Math.cos(g.f.heading) * 0.45);
  let pickT = -1, t = 0;
  for (; t < 2; t += DT) { clearI(inp); if (t < DT) inp.actions.add("strike"); g.update(DT, null); L.frame(DT); if (g.hold.held && pickT < 0) pickT = t; }
  const beak = g.hold.held && g.hold.beak && g.hold.kind === "wrapper" && F.state[w] === ST.held && g.mode === "perch";
  check(`the beak: standing beside a wrapper, F: the pick (${EAT.pickT} s), in the beak, still standing`, beak && pickT > EAT.pickT - 0.1 && pickT < EAT.pickT + 0.2,
    `held ${g.hold.kind || "nothing"} (beak ${g.hold.beak}) at ${r2(pickT)} s, mode ${g.mode}`);
  // (a sausage: food: E on the perch eats it, the item gone, the energy back)
  g.hold.release("gone", g.t); L.heldI = -1; g.f.extraMass = 0;
  const s = F.add("sausage", -Math.sin(g.f.heading) * 0.4, 0.02, -Math.cos(g.f.heading) * 0.4);
  for (let k = 0; k < 90; k++) { clearI(inp); if (!k) inp.actions.add("strike"); g.update(DT, null); L.frame(DT); }
  const food = g.hold.held && g.hold.food && g.hold.kind === "sausage";
  const e0 = g.energy;
  for (let k = 0; k < 300; k++) { clearI(inp); if (!k) inp.actions.add("land"); g.update(DT, null); L.frame(DT); }
  check(`a sausage (the Christmas market): food in the beak, E eats it: the item gone, energy + ${foodValue("sausage")}`,
    food && !g.hold.held && F.state[s] === ST.gone && Math.abs(g.energy - (e0 + foodValue("sausage"))) < 1e-6 && L.stats.eaten === 1,
    `held as food ${food}, after: held ${g.hold.held}, state ${F.state[s]}, energy ${r2(e0)} -> ${r2(g.energy)}`);
}

// ------------------------------------------------------------------------------------------------ the round
{
  const R = new CleanupRound();
  R.start(1, 20);
  let res = "";
  for (let k = 0; k < 6; k++) { R.t += 1; R.add("can", 0, 1); }
  for (let t = 0; t < 21 && !res; t += DT) res = R.tick(DT);
  const pass = res === "pass" && R.binned === 6;
  R.start(2, 10); let res2 = ""; R.add("can", 0, 1);
  for (let t = 0; t < 11 && !res2; t += DT) res2 = R.tick(DT);
  const R3 = new CleanupRound(); R3.start(1, 60);
  const p1 = R3.add("can", 0, 1), p2 = R3.add("bottle", ROUND.skyH + 1, 1), p3 = R3.add("wrapper", ROUND.skyH2 + 1, 0.1);
  check(`the round: time up with the goal (${ROUND.goal[0]}) = pass, short = fail; points: base / HIGH x1.5 + streak / SKY x2 + SWISH + streak`,
    pass && res2 === "fail" && p1 === ITEM.can.pts && p2 === Math.round(ITEM.bottle.pts * 1.5) + 5 && p3 === ITEM.wrapper.pts * 2 + 5 + 10 && R3.binned === 3,
    `round 1 ${res} (${R.binned}), round 2 ${res2}, points ${p1} / ${p2} / ${p3}`);
}

// ------------------------------------------------------------------------------------------------ keys
{
  const codes = GK.allowedCodes("falcon", "cleanup"), free = GK.allowedCodes("falcon", "free");
  const has = (s, c) => s && (s.has ? s.has(c) : s.includes?.(c));
  const T = GK.GAME_KEYS.falcon;
  const rows = [...(T.keys || T.rows || [])].flat ? JSON.stringify(T) : "";
  const card = rows;
  const ok = ["KeyF", "KeyG", "KeyE"].every((c) => has(codes, c)) && has(free, "KeyG") && /bin/i.test(card) && /EAT/.test(card) && /FEED/.test(card) && /litter/i.test(card)
    && GK.menuEntries("falcon", "cleanup").some((e) => e.id === "reset");
  check("keys: the clean-up mode allows F / G / E, the H / ? card names the litter, the bin, EAT and FEED (gameKeys.js)", ok,
    `cleanup codes ${["KeyF", "KeyG", "KeyE"].map((c) => `${c} ${has(codes, c) ? "on" : "OFF"}`).join(", ")}; card: bin ${/bin/i.test(card)}, EAT ${/EAT/.test(card)}, FEED ${/FEED/.test(card)}, litter ${/litter/i.test(card)}`);
}

// ------------------------------------------------------------------------------------------------ no allocation
{
  v8.setFlagsFromString("--expose-gc");
  const gc = vm.runInNewContext("gc");
  const M = new MealRun(), F = new ItemField(40), R = new CleanupRound(), P = { x: 0, z: 0, t: 0 };
  for (let i = 0; i < 30; i++) F.add(["can", "bottle", "wrapper", "sausage"][i & 3], (i % 6) * 9 - 25, 0.02, -(i >> 1) * 7);
  for (let b = 0; b < 8; b++) F.bins.push({ x: b * 20 - 70, y: 0, z: -60 });
  const floor = () => 0;
  const XS = new Int32Array(64); for (let j = 0; j < 64; j++) XS[j] = ((j * 7) % 61) - 30;     // (the harness allocation-free: integer positions)
  // (one small function a part, as the game calls them: each its own call site, optimised on its own)
  const pMeal = (k) => { if (!M.on) M.begin(k % 3 === 0 ? "feed" : k % 3 === 1 ? "eat" : "pick", "racer"); M.step(DT); };
  const pLook = (x) => { const i = F.target(x, 20, 10, 0, -0.5, -0.86, 0.7, true); F.inWindow(i, x, 20, 10, 0, -4, -10, 11); F.near(x, 0, -14); };
  const pDrop = (x) => { F.binFor(x, 18, -55, 3, 0, -6); predictFall(x, 30, 0, 4, -2, -10, 1.05, P); };
  const pStep = (k, x) => {
    if (k % 50 === 0) { const q = k % 30; if (F.state[q] !== 2) F.drop(q, x, 18, -55, 2, 0, -5); }
    F.step(DT, floor);
    if (k % 40 === 0) { for (let q = 0; q < 30; q++) if (F.state[q] === 3) F.state[q] = 0; }
  };
  const pRound = (k) => { if (!R.on) R.start(1 + (k & 1), 30); R.tick(DT); if (k % 90 === 0) R.add("can", k % 50, 0.3); };
  const round = (k) => { const x = XS[k & 63]; pMeal(k); pLook(x); pDrop(x); pStep(k, x); pRound(k); };
  for (let k = 0; k < 300000; k++) round(k);
  gc(); gc();
  let gcs = 0;
  const obs = new PerformanceObserver((l) => { gcs += l.getEntries().length; });
  obs.observe({ entryTypes: ["gc"] });
  // (twice: the lower; the first pass after the warm-up can still carry the JIT's own late compiles)
  let h0 = 0, h1 = Infinity;
  for (let pass = 0; pass < 2; pass++) {
    gc(); const a = process.memoryUsage().heapUsed;
    for (let k = 0; k < 20000; k++) round(k);
    const b = process.memoryUsage().heapUsed;
    if (b - a < h1 - h0) { h0 = a; h1 = b; }
  }
  await new Promise((r) => setTimeout(r, 50));
  obs.disconnect();
  // (a few boxed doubles across the round's ~12 calls are V8's JIT (runs measure 18 or 53 B): < 96 B a round; a per-call array / closure
  // in every call is >= 150 B a round; the falcon flight's whole budget is ~1.4 MB a frame, allocbudget)
  const per = (h1 - h0) / 20000;
  check("no allocation: MealRun, ItemField (target / inWindow / near / binFor / drop / step), predictFall, CleanupRound: < 96 B a round over 20 000 rounds",
    per < 96, `GCs ${gcs}, heap +${((h1 - h0) / 1024).toFixed(1)} KB (${per.toFixed(1)} B a round)`);
}

// ------------------------------------------------------------------------------------------------ the self-test: the old switches fail
if (!IS_OLD) {
  const me = fileURLToPath(import.meta.url);
  const r = spawnSync(process.execPath, ["--preserve-symlinks", "--import", "./tools/characters/threeHook.mjs", me, "--json"], { encoding: "utf8", env: { ...process.env, FALCON_Q: OLDQ }, maxBuffer: 1 << 26 });
  let old = null;
  try { old = JSON.parse(r.stdout.trim().split("\n").pop()); } catch { /* reported below */ }
  const want = [/^eat: perched with a pigeon/, /^energy:/, /^feed:/, /^keys:/];
  const failed = old ? want.map((re) => old.find((x) => re.test(x.name))).map((x) => x && !x.ok) : [];
  check(`self-test: ${OLDQ} FAILS the eat, energy, feed and keys checks (the cause)`, old && failed.length === want.length && failed.every(Boolean),
    old ? want.map((re, k) => `${re.source.replace(/[\^\\]/g, "").slice(0, 26)}: ${failed[k] ? "fails" : "PASSES"}`).join("; ") : `no result (${(r.stderr || "").slice(-400)})`);
}

if (JSONOUT) { console.log(JSON.stringify(results.map(({ name, ok }) => ({ name, ok })))); process.exit(0); }
const bad = results.filter((r) => !r.ok);
if (QUIET) for (const r of bad) console.log(`FAIL  ${r.name}: ${r.detail}`);
console.log(`falconeat: ${results.length - bad.length}/${results.length} PASS${bad.length ? ` (FAIL: ${bad.map((r) => r.name.split(":")[0]).join("; ")})` : ""}`);
process.exit(bad.length ? 1 : 0);
