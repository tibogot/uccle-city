// node --import ./tools/heap/register.mjs tools/bike/trickTest.mjs [--quiet]: BMX AIR TRICKS + THE LAB'S CHALLENGES
// (claude/biketricks, rule bike-tricks-air, gate row `biketricks`). The physics side of the tricks (viewer/bike/bikeTricks.js)
// and the timed lines (viewer/bike/bikeChallenge.js), in node; the rig side (the hands off / back on the grips, no
// poke-through) is kidTest.mjs --model kidA's (row `kida`, tools/bike/trickPoseCheck.mjs).
//   - ONLY IN THE AIR: a trick key on the ground starts nothing (a press waits `buffer` s for the hop, then is dropped),
//     a held no-hander / tabletop key on the ground does nothing
//   - AIRTIME: off the kicker every trick lands CLEAN and scores; a flat hop's tailwhip pressed late = sketchy, never a
//     crash (the soft fall: drops under softH); a tailwhip asked too late off a 2.2 m drop = a BAIL ("not finished")
//   - REST: after each trick (and after a crash mid-trick) every pose weight is EXACTLY 0 (the frame + bars at rest)
//   - the combo (two tricks in one air: x2), the hold bonus
//   - KEYS: no key used twice in one riding state (keyClashes(); a clash made on purpose is found), the gamepad's trick
//     buttons free, the trick hint in the player's layout (AZERTY) + remaps; no key string in the HUD modules
//   - the CHALLENGES: from each line's spot, riding forward = through its start gate (the timer starts); the steps in
//     order; R (restartRun) = the timer 0, step 0, waiting for the start again; the best kept (a line: lower; trick attack:
//     higher), trick attack's time up at 60 s
//   - ?tricks=old: the placeholder (F held = the bike laid flat), no new trick starts
//   - the sound hooks (silent: parameters only): a whoosh as a trick starts, a click at the catch
import fs from "node:fs";
import { DT, BIKE, SURF, createBikeState, stepBike, groundQuery } from "../../viewer/bike/bikePhysics.js";
import { createBikeEnv } from "../../viewer/bike/bikeEnv.js";
import { testGround, testColliders } from "../../viewer/bike/bikeGround.js";
import { buildColliders, KIND } from "../../viewer/drive/colliders.js";
import { TRICKS, TRICK, TRICK_POINTS, BAND } from "../../viewer/bike/bikeTricks.js";
import { KEYS, PAD_BUTTONS, keyClashes, remapKey, resetKeys, ACTION_STATES } from "../../viewer/bike/bikeInput.js";
import { createSoundMem, createSoundParams, soundParams } from "../../viewer/bike/bikeAudio.js";
import { CHALLENGES, CHALLENGE, createRun, restartRun, stepRun, saveBest, loadBest, crossedGate, fmtTime } from "../../viewer/bike/bikeChallenge.js";
import { SPOT_SPOTS, spotGround, spotEdges, spotColliders, withOneWay } from "../../viewer/bike/bikeSpot.js";

const quiet = process.argv.includes("--quiet");
const rows = [];
let failed = 0;
const check = (name, ok, got, want) => { rows.push([name, ok ? "PASS" : "FAIL", got, want]); if (!ok) failed++; };
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : String(v));
const t0 = performance.now();

const L = testColliders(KIND), COL = buildColliders(L.polys, L.circles, L.bounds);
const labEnv = () => createBikeEnv({ sets: () => [COL], ground: testGround });
const flatEnv = () => createBikeEnv({ ground: groundQuery(() => 0, () => SURF.asphalt) });
const spawn = (env, x, z, h) => { const q = {}; env.ground(x, z, q); return createBikeState(x, z, h, q.h); };
const rest = (k) => k.frame === 0 && k.bars === 0 && k.hands === 0 && k.feet === 0 && k.table === 0 && k.lift === 0 && k.armsOut === 0 && k.one < 0 && k.held < 0;
/** ride: input(s, i) per step for secs; returns the most air seen */
function ride(s, env, input, secs) {
  let air = 0;
  for (let i = 0, n = Math.round(secs / DT); i < n; i++) { stepBike(s, input(s, i) || {}, env, BIKE); if (s.air) air = Math.max(air, s.airT); }
  return air;
}
/** off the test ground's kicker at v m/s (7: 0.74 s air, a clean landing; 9: 0.97 s, a hard one = sketchy), the trick
 *  asked `at` s into the air (held for `hold` s) */
function kicker(key, { at = 0.04, hold = 0.03, key2 = null, at2 = 0, hold2 = 0, v = 7 } = {}) {
  const env = labEnv(), s = spawn(env, 0, 8, 0); s.vz = v;
  const air = ride(s, env, (q, i) => {
    const a = q.air && i > 30 ? q.airT : -1, inp = {};      // (past the spawn's settle: the kicker's air)
    if (a >= at && a < at + hold) inp[key] = true;
    if (key2 && a >= at2 && a < at2 + hold2) inp[key2] = true;
    return inp;
  }, 4);
  return { s, k: s.flow.k, air };
}

// ---------------------------------------------------------------- only in the air
{
  const env = flatEnv(), s = spawn(env, 0, 0, 0); s.vz = 4;
  let started = 0, posed = false;
  ride(s, env, (q, i) => ({ pedal: 0.2, trick: i % 40 < 3, barspin: i % 40 > 20 && i % 40 < 23, nohand: i > 200, table: i > 100 && i < 200 }), 3);
  started = s.flow.k.starts; posed = !rest(s.flow.k);
  check("tricks only in the air: every trick key on the ground (taps + holds, 3 s) starts nothing", started === 0 && !posed && s.crashes === 0, `${started} started, pose ${posed ? "off rest" : "at rest"}, crashes ${s.crashes}`, "0, at rest, 0");
  // the buffer: F pressed 0.1 s before a hop leaves the ground = the tailwhip in the air
  const s2 = spawn(env, 0, 0, 0); s2.vz = 5; ride(s2, env, () => ({ pedal: 0.2 }), 0.5);
  const charge = Math.round(0.3 / DT), press = charge - Math.round(0.1 / DT);
  let first = -1;
  ride(s2, env, (q, i) => { if (first < 0 && q.flow.k.one >= 0) first = q.air ? 1 : 0; return { pedal: 0.2, hop: i < charge, trick: i >= press && i < press + 3 }; }, 2.5);
  check("tricks only in the air: a press just before the hop waits for it (the buffer) and starts in the air", first === 1 && s2.flow.k.starts === 1, `started ${first === 1 ? "in the air" : first === 0 ? "ON THE GROUND" : "never"} (${s2.flow.k.starts})`, "in the air, once");
}

// ---------------------------------------------------------------- airtime: clean off the kicker, each trick
{
  const names = { trick: "tailwhip", barspin: "barspin", nohand: "no-hander", table: "tabletop" };
  const out = [];
  let ok = true;
  for (const key of Object.keys(names)) {
    const held = key === "nohand" || key === "table";
    const { s, k, air } = kicker(key, { hold: held ? 0.42 : 0.03 });
    const good = s.crashes === 0 && k.lands === 1 && k.lastBand === BAND.clean && k.lastN === 1 && k.lastPts >= TRICK_POINTS[TRICK[{ trick: "whip", barspin: "bar", nohand: "nohand", table: "table" }[key]]] && rest(k) && s.trick === 0;
    ok &&= good;
    out.push(`${names[key]} ${good ? "clean" : `FAIL (band ${k.lastBand}, n ${k.lastN}, crashes ${s.crashes}, rest ${rest(k)})`} +${k.lastPts} (air ${f2(air)} s)`);
  }
  check("airtime: off the kicker each trick (tailwhip, barspin, no-hander, tabletop) lands CLEAN, scores, the pose back at rest EXACTLY", ok, out.join("; "), "4 clean, rest 0");
  // too little air: the tailwhip off the kicker at 6 m/s (0.63 s air, the trick 0.7 s) = sketchy, not a crash
  const lo = kicker("trick", { v: 6 });
  check("airtime: too little air (the kicker at 6 m/s: 0.63 s, the tailwhip 0.7 s) = a SKETCHY landing (not finished), no crash, no points", lo.s.crashes === 0 && lo.s.lastLanding?.band === "sketchy" && /trick/.test(lo.s.lastLanding?.why) && lo.k.lastPts === 0 && rest(lo.k),
    `${lo.s.lastLanding?.band} (${lo.s.lastLanding?.why}), ${lo.k.lastPts} pts, crashes ${lo.s.crashes}`, "sketchy, 0, 0");
  // the combo: a barspin then a no-hander in one air (the kicker at 10 m/s: 1.1 s air, a hard landing = sketchy, x 0.5) = x2
  const c = kicker("barspin", { at: 0.03, hold: 0.03, key2: "nohand", at2: 0.47, hold2: 0.4, v: 10 });
  check("the combo: a barspin + a no-hander in one air scores x2", c.k.lastN === 2 && c.k.lastMult === 2 && c.k.lastPts === Math.round(c.k.lastBase * 2 * (c.k.lastBand === BAND.clean ? 1 : 0.5) / 10) * 10 && c.k.lastBand !== BAND.bail, `n ${c.k.lastN}, base ${c.k.lastBase}, x${c.k.lastMult} = ${c.k.lastPts}, band ${c.k.lastBand}`, "2 tricks, x2 (x 0.5 sketchy)");
}

// ---------------------------------------------------------------- airtime: too low / too late
{
  // a flat hop (the smallest air there is): the tailwhip pressed late = not done in time, sketchy at worst, no crash
  const env = flatEnv(), res = [];
  let ok = true;
  for (const [charge, late] of [[0.05, 0], [0.3, 0], [0.3, 0.15], [0.1, 0.1]]) {
    const s = spawn(env, 0, 0, 0); s.vz = 5;
    ride(s, env, () => ({ pedal: 0.2 }), 0.5);          // (settled first: the spawn's own little drop is not the hop)
    const n0 = Math.round(charge / DT);
    let pressed = false;
    ride(s, env, (q, i) => { const inp = { pedal: 0.2, hop: i < n0 }; if (!pressed && q.air && q.airT >= late) { inp.trick = true; pressed = true; } return inp; }, 2.5);
    const L2 = s.lastLanding, k = s.flow.k;
    ok &&= s.crashes === 0 && (L2?.band === "clean" || L2?.band === "sketchy") && rest(k);
    res.push(`hop ${charge} s, F at +${late} s: ${L2?.band}${L2?.band === "sketchy" ? ` (${L2.why})` : ""}, ${k.lastPts} pts`);
  }
  check("airtime: a tailwhip off a flat hop (small / big, pressed early / late) is clean or sketchy, never a crash (the soft fall)", ok, res.join("; "), "no crash, at rest");
  // a 2.2 m drop (over softH): the tailwhip asked just before touch-down = not finished = a bail
  const drop = createBikeEnv({ ground: groundQuery((x, z) => (z < 4 ? 2.2 : 0), () => SURF.asphalt) });
  const s = spawn(drop, 0, 0, 0); s.vz = 6;
  let pressed = false, resetAfter = null;
  ride(s, drop, (q) => { const inp = { pedal: q.air ? 0 : 0.2 }; if (!pressed && q.air && q.airT > 0.45) { inp.trick = true; pressed = true; } if (q.crashed && resetAfter === null) resetAfter = rest(q.flow.k); return inp; }, 2.5);
  check("airtime: a tailwhip asked too late off a 2.2 m drop = a BAIL (trick not finished), the pose reset at once", s.crashes === 1 && /trick/.test(s.crashCause) && s.flow.k.lastFail === TRICK.whip && resetAfter === true,
    `crashes ${s.crashes} ("${s.crashCause}"), fail ${s.flow.k.lastFail}, rest at the crash ${resetAfter}`, "1 bail, tailwhip not finished, rest");
  // the same drop without a trick: ridden (the bail is the trick's)
  const s0 = spawn(drop, 0, 0, 0); s0.vz = 6; ride(s0, drop, (q) => ({ pedal: q.air ? 0 : 0.2 }), 2.5);
  check("airtime: the same 2.2 m drop with no trick is ridden (the bail above is the trick's)", s0.crashes === 0, `crashes ${s0.crashes}, ${s0.lastLanding?.band}`, "0");
}

// ---------------------------------------------------------------- keys
{
  resetKeys();
  const now = keyClashes();
  const made = keyClashes({ ...KEYS, barspin: ["KeyC"] });      // C = pump on the ground ... but the barspin is air-only:
  const made2 = keyClashes({ ...KEYS, barspin: ["KeyZ"] });     // Z = lean forward in the air too: a clash
  const r = remapKey("barspin", "KeyF");                        // F = the tailwhip: refused (the menu warns)
  resetKeys();
  check("keys: no key used twice in one riding state (keyClashes, the lab's one-shot keys included); a clash made on purpose is found; a remap onto a used key is refused",
    now.length === 0 && made.length === 0 && made2.length > 0 && !r.ok && r.owner === "trick",
    `now [${now.join(", ")}]; barspin on C (air-only vs ground-only pump): ${made.length}; on Z: [${made2.join(", ")}]; remap to F: ${r.ok ? "taken!" : `refused (${r.owner})`}`, "[], 0, found, refused");
  const used = [0, 1, 3, 4, 5, 6, 7, 8, 10], pads = Object.values(PAD_BUTTONS);
  check("keys: the gamepad's trick buttons (X, D-pad left / up / down) are free of the other buttons", pads.every((b) => !used.includes(b)) && new Set(pads).size === pads.length, `trick buttons ${pads.join(", ")}; used ${used.join(", ")}`, "distinct");
  check("keys: the tricks are air-only actions", ["trick", "barspin", "nohand", "table"].every((a) => ACTION_STATES[a].join() === "air"), ["trick", "barspin", "nohand", "table"].map((a) => `${a}: ${ACTION_STATES[a]}`).join("; "), "air");
}

// ---------------------------------------------------------------- ?tricks=old
{
  TRICKS.on = 0;
  const { s, k } = kicker("barspin", { hold: 0.3 });
  const env = labEnv(), s2 = spawn(env, 0, 8, 0); s2.vz = 8;
  let flat = 0; ride(s2, env, (q) => { flat = Math.max(flat, q.trick); return { trick: q.air && q.airT < 0.3 }; }, 4);
  TRICKS.on = 1;
  check("?tricks=old: no new trick starts (the barspin key does nothing), F held = the old placeholder (s.trick)", k.starts === 0 && rest(k) && flat > 0.5 && s.crashes === 0, `starts ${k.starts}, placeholder s.trick up to ${f2(flat)}`, "0, > 0.5");
}

// ---------------------------------------------------------------- the sound hooks (parameters only: never played)
{
  const env = labEnv(), s = spawn(env, 0, 8, 0); s.vz = 8;
  const mem = createSoundMem(s), out = createSoundParams();
  let whoosh = 0, click = 0;
  ride(s, env, (q) => { soundParams(q, BIKE, mem, out); if (out.whoosh > 0) whoosh++; if (out.catchGain > 0) click++; return { trick: q.air && q.airT > 0.03 && q.airT < 0.06 }; }, 3);
  check("sound hooks: one whoosh as the tailwhip starts, one click at the catch (silent: parameters only)", whoosh === 1 && click === 1, `whoosh ${whoosh}, click ${click}`, "1, 1");
}

// ---------------------------------------------------------------- the challenges
{
  const CL = spotColliders(KIND), C2 = withOneWay(buildColliders(CL.polys, CL.circles, CL.bounds), CL);
  const env = createBikeEnv({ sets: () => [C2], ground: spotGround, edges: spotEdges, wallrides: null });
  const res = [];
  let ok = true;
  for (const ch of CHALLENGES.filter((c) => c.kind === "line")) {
    const [x, z, h, v] = ch.spot, q = {}; env.ground(x, z, q);
    const s = createBikeState(x, z, h, q.h); s.vx = Math.sin(h) * v; s.vz = Math.cos(h) * v;
    const run = createRun(ch);
    let started = -1;
    for (let i = 0; i < 240 && started < 0; i++) { stepBike(s, { pedal: 0.3 }, env, BIKE); stepRun(run, s, DT); if (run.events.includes("start")) started = i * DT; }
    ok &&= started >= 0 && run.state === "running" && s.crashes === 0;
    res.push(`${ch.id}: ${started >= 0 ? `through the start gate at ${f2(started)} s` : "NOT started"}`);
  }
  check("challenges: from each line's spot, riding on = through its start gate (the timer starts)", ok, res.join("; "), "both started");
  // a scripted run of the street line (positions only): the steps in order, the finish, R
  const ch = CHALLENGE.street, run = createRun(ch);
  const st = (x, z, o = {}) => ({ x, z, air: false, crashed: false, grindSeg: -1, grindType: -1, t: 0, flow: { k: { score: 0 } }, ...o });
  const tick = (s, info) => { s.t = (tick.t = (tick.t || 0) + DT); return stepRun(run, s, DT, info); };
  const evs = [];
  const go = (s, info, n = 1) => { for (let i = 0; i < n; i++) evs.push(...tick(s, info)); };
  go(st(11.5, -16.9)); go(st(12.5, -16.9));                       // the start gate
  go(st(14, -16.9, { grindSeg: 3, grindType: 1 }), { grindWhat: "bench" }, 5);          // a ledge, not a bench: no step
  const afterLedge = run.step;
  go(st(14, -16.9, { grindSeg: 3, grindType: 2 }), { grindWhat: "bench" });          // the bench
  go(st(16, -21), {}); go(st(16, -22, { air: true }), {});            // the kerb run, in the air
  go(st(24, -23, { grindSeg: 9, grindType: 4 }), { grindWhat: "flat rail" }, 5);       // the wrong rail
  const afterFlat = run.step;
  go(st(24, -23, { grindSeg: 9, grindType: 4 }), { grindWhat: "kinked rail" });
  go(st(24.35, -20), {}, 30); go(st(24.35, -19), {});                 // the finish gate (heading 0: +z)
  const order = evs.join(" ");
  const store = new Map(), S = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const b1 = saveBest(run, S), t1 = run.result?.time;
  const slower = { ...run, result: { time: t1 + 5 } }, b2 = saveBest(slower, S), faster = { ...run, result: { time: t1 - 0.1 } }, b3 = saveBest(faster, S);
  check("challenges: the street line's steps in order (the start, a BENCH grind, the kerb hopped, the KINKED rail, the finish); a wrong edge is no step; the best = the lower time",
    order === "start check check check finish" && afterLedge === 0 && afterFlat === 2 && run.state === "done" && b1 && !b2 && b3 && loadBest(S).street === Math.round((t1 - 0.1) * 100) / 100,
    `events "${order}", ledge -> step ${afterLedge}, flat rail -> step ${afterFlat}; ${fmtTime(t1)}; best kept ${b1}, slower ${b2}, faster ${b3}`, "in order, best kept");
  // R: the timer 0, step 0, waiting at the start gate again
  restartRun(run);
  check("challenges: R (restartRun) = the timer back to 0, no step done, waiting for the start gate", run.t === 0 && run.step === 0 && run.state === "ready" && run.splits.length === 0 && run.result === null, `t ${run.t}, step ${run.step}, ${run.state}`, "0, 0, ready");
  // trick attack: 60 s, the points landed since its start, time up, the best = the higher score
  const at = createRun(CHALLENGE.attack), sa = st(0, -16, { flow: { k: { score: 1200 } } });
  let up = -1;
  for (let i = 0; i < 61 / DT && up < 0; i++) { if (i === 600) sa.flow.k.score = 2700; const e = stepRun(at, sa, DT); if (e.includes("timeup")) up = at.t; }
  const S2 = new Map(), st2 = { getItem: (k) => S2.get(k) ?? null, setItem: (k, v) => S2.set(k, v) };
  const kb = saveBest(at, st2), worse = saveBest({ ...at, result: { score: 100 } }, st2);
  check("challenges: trick attack - 60 s, the points since its start, time up, the best = the higher score", Math.abs(up - 60) < 1e-6 && at.score === 1500 && kb && !worse && loadBest(st2).attack === 1500, `time up at ${f2(up)} s, ${at.score} pts, kept ${kb}, a worse one ${worse}`, "60 s, 1500, kept");
  // a gate only counts forward
  check("challenges: a gate counts only ridden through forward, inside its width", crossedGate([0, 0, 0, 2], 0, -1, 0, 1) && !crossedGate([0, 0, 0, 2], 0, 1, 0, -1) && !crossedGate([0, 0, 0, 2], 3, -1, 3, 1), "forward yes, backward no, outside no", "yes, no, no");
  // the spots are free (not in the menu's numbered spots: the lab's place keys keep their order)
  check("challenges: every challenge has a spot on the ground of the lab", CHALLENGES.every((c) => Array.isArray(c.spot) && c.spot.length === 4) && Object.keys(SPOT_SPOTS).length > 0, CHALLENGES.map((c) => c.id).join(", "), "3");
}

// ---------------------------------------------------------------- the HUD: keys from the menu's lookup (rule hud-keys-from-menu)
await (async () => {
  const C = await import("../../debug/bikeControls.js");
  C.setLayoutMap(new Map([["KeyA", "q"], ["KeyQ", "a"], ["KeyW", "z"], ["KeyZ", "w"], ["KeyF", "f"], ["KeyJ", "j"], ["KeyU", "u"], ["KeyL", "l"], ["KeyT", "t"], ["KeyM", ","]]));
  const az = C.trickHelpText();
  remapKey("barspin", "KeyY"); const rm = C.trickHelpText(); resetKeys(); C.setLayoutMap(null);
  const lit = ["debug/bikeTricksHud.js", "debug/bikeChallenges.js"].filter((f) => /<kbd>[A-Z0-9]<\/kbd>|\b(hold|press|tap) [A-Z]\b|"[A-Z] (tailwhip|barspin|restart)/.test(fs.readFileSync(new URL(`../../${f}`, import.meta.url), "utf8")));
  check("HUD: the trick hint from the controls menu's lookup (an AZERTY map, a remap show); no key string in the trick HUD / the challenges", /F tailwhip · J barspin · hold U no-hander · hold L tabletop · T 180/.test(az) && /Y barspin/.test(rm) && lit.length === 0,
    `AZERTY "${az}"; remapped "${rm}"; ${lit.length ? `key strings in ${lit.join(", ")}` : "no key string"}`, "the live keys");
})();

if (!quiet || failed) {
  console.log("| check | result | got | want |\n|---|---|---|---|");
  for (const r of rows) console.log("| " + r.join(" | ") + " |");
}
console.log(failed ? `\n${failed} trick check(s) FAIL` : `\nall ${rows.length} trick checks pass (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
process.exitCode = failed ? 1 : 0;
