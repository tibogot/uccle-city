// node --import ./tools/heap/register.mjs tools/bike/puddleTest.mjs [--quiet]: THE BIKE LAB'S PUDDLES (claude/bikepuddles,
// 2026-12-03, rule bike-puddles, gate row `bikepuddles`):
//   - one field: the shader's (puddleField with any arithmetic) and the physics' / fx' lookup (puddleAt) are the same
//     numbers on a grid over every puddle (and in float32: the GPU's precision); the lab's ground material builds its mask
//     from that field and the city's puddle look (surfaceWeather.js puddleLook / PUDDLE_LOOK, the same numbers the city's
//     cityWeatherize.js uses)
//   - placed where water sits: on the ground (not on a ramp / a lip / a landing), level (< 4 cm of height across the
//     water), clear water on the plaza / the pavement, mud on the dirt line
//   - the grip: the ground query's wet = the water drawn there; a hard brake in a puddle slides further, bounded
//     (<= x 1.35 the dry distance, the grip factor in [1 - wetGrip, 1], wetGrip <= 0.3), deterministic
//   - the splash only from a wheel in the water (more with speed), the wet tracks only after a puddle (outside the water,
//     within the run the tyre carries it), muddy after mud, dried in ~24 s; none on a dry ride
//   - the fx and the physics allocation-free (settled heap); ?bikepuddles=0: no water, no grip change, no fx, no shader node
import { PerformanceObserver } from "node:perf_hooks";
import v8 from "node:v8";
import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { DT, BIKE, createBikeState, stepBike, bikeSpeed } from "../../viewer/bike/bikePhysics.js";
import { spotGround, spotEdges, spotColliders, withOneWay, spotHeight, spotPuddleAt, solidAt, spotDustKind, SOLIDS } from "../../viewer/bike/bikeSpot.js";
import { PUDDLES, PUDDLE, PUDDLE_STATE, puddleAt, puddleField, NUM_KIT, masksOf } from "../../viewer/bike/bikePuddles.js";
import { buildColliders, KIND } from "../../viewer/drive/colliders.js";
import { createBikeEnv } from "../../viewer/bike/bikeEnv.js";
import { applyFeel } from "../../viewer/bike/bikeFeel.js";
import { createSkidFx, FX } from "../../debug/bikeSpotFx.js";

const quiet = process.argv.includes("--quiet");
const rows = [];
let failed = 0;
const check = (name, ok, got, want) => { rows.push([name, ok ? "PASS" : "FAIL", got, want]); if (!ok) failed++; };
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : String(v)), f3 = (v) => (Number.isFinite(v) ? v.toFixed(3) : String(v));
const T0 = performance.now();
applyFeel("new");
const CL = spotColliders(KIND), COL = withOneWay(buildColliders(CL.polys, CL.circles, CL.bounds), CL);
const env = createBikeEnv({ sets: () => [COL], ground: spotGround, edges: spotEdges, wallrides: null });
const W = { water: 0, rim: 0, mud: 0 };
const byName = Object.fromEntries(PUDDLES.map((p) => [p.name, p]));
/** points over a puddle's box (its frame), step m */
function* over(p, k = 1.6, step = 0.05) {
  const R = Math.max(p.rx, p.rz) * k;
  for (let x = p.x - R; x <= p.x + R; x += step) for (let z = p.z - R; z <= p.z + R; z += step) yield [x, z];
}

// =============================================================================================== ONE FIELD
{
  const F32 = { add: (a, b) => Math.fround(a + b), sub: (a, b) => Math.fround(a - b), mul: (a, b) => Math.fround(a * b), sin: (a) => Math.fround(Math.sin(a)), sqrt: (a) => Math.fround(Math.sqrt(a)), min: Math.min };
  let n = 0, d64 = 0, d32 = 0, wet = 0;
  for (const L of [1, 0.6, 0.25]) {
    PUDDLE_STATE.level = L;
    for (const p of PUDDLES) for (const [x, z] of over(p)) {
      puddleAt(x, z, W);
      const a = masksOf(puddleField(x, z, NUM_KIT), L), b = masksOf(puddleField(Math.fround(x), Math.fround(z), F32), L);
      d64 = Math.max(d64, Math.abs(a[0] - W.water), Math.abs(a[1] - W.rim), Math.abs(a[2] - W.mud) * (W.water > 0.01 ? 1 : 0));
      d32 = Math.max(d32, Math.abs(b[0] - W.water));
      if (W.water > 0.5) wet++;
      n++;
    }
  }
  PUDDLE_STATE.level = 1;
  check("one field: the shader's (puddleField, any arithmetic) = the physics' / fx' lookup (puddleAt) on a 5 cm grid over every puddle at 3 water levels; float32 (the GPU) within 0.02",
    d64 < 1e-9 && d32 < 0.02 && wet > 1000, `${n} points (${wet} in water): max diff ${d64.toExponential(1)} (float64), ${d32.toExponential(1)} (float32)`, "< 1e-9 / < 0.02");
  // the ground shader reads THAT field (no second puddle system) and the city's look
  const look = readFileSync(new URL("../../debug/bikeSpotLook.js", import.meta.url), "utf8");
  const uses = /import \{[^}]*puddleField[^}]*\} from "\.\.\/viewer\/bike\/bikePuddles\.js"/.test(look) && /puddleField\(P\.x, P\.z, TSL_KIT\)/.test(look) && /import \{[^}]*puddleLook[^}]*\} from "\.\.\/viewer\/weather\/surfaceWeather\.js"/.test(look) && /puddleLook\(col, rough, metal, water, rim\)/.test(look);
  const own = PUDDLES.filter((p) => look.includes(String(p.x) + ", " + String(p.z)));
  check("the lab's ground material builds its puddles from that field (bikePuddles.puddleField) and the city's look (surfaceWeather.puddleLook): no puddle position of its own",
    uses && !own.length, uses ? `imports + calls both; ${own.length} own positions` : "not wired", "shared");
  // the city's gated layer uses the same look numbers (PUDDLE_LOOK)
  if (typeof globalThis.location === "undefined") globalThis.location = { search: "" };     // (surfaceWeather reads its switches)
  const { PUDDLE_LOOK } = await import("../../viewer/weather/surfaceWeather.js").catch((e) => { console.warn(String(e).slice(0, 200)); return {}; });
  const city = readFileSync(new URL("../../viewer/weather/cityWeatherize.js", import.meta.url), "utf8");
  const want = PUDDLE_LOOK ? [`rim.mul(${PUDDLE_LOOK.rimDark})`, `rough.mul(${PUDDLE_LOOK.rimRough}), rim`, `col.mul(${PUDDLE_LOOK.dark}), puddle`, `float(${PUDDLE_LOOK.metal}), puddle`, `float(${PUDDLE_LOOK.rough}), puddle`] : [];
  const miss = want.filter((w) => !city.includes(w));
  check("the city's puddles (cityWeatherize.js) use the same look numbers as the lab (surfaceWeather.js PUDDLE_LOOK: rim x 0.75, rough x 0.6, water x 0.42, metal 0.55, rough 0.025)",
    !!PUDDLE_LOOK && want.length === 5 && !miss.length, PUDDLE_LOOK ? `${5 - miss.length}/5 found${miss.length ? ": missing " + miss.join(" | ") : ""}` : "no PUDDLE_LOOK (surfaceWeather needs a browser?)", "5/5");
}

// =============================================================================================== WHERE THE WATER SITS
{
  const bad = [];
  let worst = 0;
  for (const p of PUDDLES) {
    let lo = 9, hi = -9, on = 0, under = 0, kinds = new Set();
    for (const [x, z] of over(p, 1.6, 0.04)) {
      puddleAt(x, z, W);
      if (W.water < 0.5) continue;
      on++;
      if (solidAt(x, z)) { under++; continue; }
      const h = spotHeight(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h);
      kinds.add(spotDustKind(x, z));
    }
    const rel = hi - lo; worst = Math.max(worst, rel);
    const k = [...kinds], mudOk = p.mud ? k.every((v) => v === 2) : k.every((v) => v === 0 || v === 1);
    if (!on || under / on > 0.05 || rel > 0.04 || !mudOk) bad.push(`${p.name}: ${on} pts, ${(under / Math.max(1, on) * 100).toFixed(0)} % under a solid, ${(rel * 100).toFixed(1)} cm relief, kinds ${k}`);
  }
  check("placed where water sits: every puddle on the ground (<= 5 % of it under a ramp / a concrete piece: never on a lip or a landing), level (< 4 cm across the water), clear on the plaza / pavement, mud on the dirt line",
    !bad.length && PUDDLES.length >= 8 && PUDDLES.some((p) => p.mud), bad.length ? bad.join("; ") : `${PUDDLES.length} puddles (${PUDDLES.filter((p) => p.mud).length} mud), worst relief ${(worst * 100).toFixed(1)} cm`, "all on ground, level");
  // a solid over water is dry (the physics' lookup)
  let wetOnSolid = 0;
  for (const S of SOLIDS) for (let x = S.x0; x <= S.x1; x += 0.1) for (let z = S.zmin; z <= S.zmax; z += 0.1) { spotPuddleAt(x, z, W); if (W.water > 0) wetOnSolid++; }
  check("no water on the solids (ramps, the quarter pipe, the stairs): the lookup is dry there", wetOnSolid === 0, `${wetOnSolid} wet samples on ${SOLIDS.length} solids`, "0");
}

// =============================================================================================== THE GRIP
{
  // the ground query's wet = the water drawn there
  let d = 0; const q = {};
  for (const p of PUDDLES) for (const [x, z] of over(p, 1.4, 0.13)) { spotGround(x, z, q); spotPuddleAt(x, z, W); d = Math.max(d, Math.abs(q.wet - W.water)); }
  check("the bike's ground query reads the same water (groundQuery wet = spotPuddleAt water)", d < 1e-12, `max diff ${d.toExponential(1)}`, "0");
  // a hard brake (both levers full) from 5 m/s along the plaza dip's long axis: wet vs dry stopping distance
  // (the kicker's run-out: open plaza both ways - the plaza dip lies against the stair block's side wall, which stops a bike)
  const P = byName["kicker run-out"];
  const brake = (level) => {
    PUDDLE_STATE.level = level;
    const x0 = P.x - P.c * 1.0, z0 = P.z - P.s * 1.0, h = Math.atan2(P.c, P.s);
    spotGround(x0, z0, q); const s = createBikeState(x0, z0, h, q.h); s.vx = Math.sin(h) * 5; s.vz = Math.cos(h) * 5;
    let n = 0; for (; n < 6 / DT && bikeSpeed(s) > 0.05; n++) stepBike(s, { pedal: 0, steer: 0, brakeF: 1, brakeR: 1 }, env);
    const dist = Math.hypot(s.x - x0, s.z - z0);
    PUDDLE_STATE.level = 1;
    return { dist, crashed: s.crashes || 0, wall: s.envContacts || 0 };
  };
  const dry = brake(0), wet = brake(1), wet2 = brake(1);
  const ratio = wet.dist / dry.dist;
  check(`a hard brake in a puddle slides a bit further, bounded and deterministic (5 m/s, the kicker's run-out puddle): wet / dry 1.01..1.35 (the front brake is rarely grip-limited: the locked rear takes the loss), no crash, the same twice (wetGrip ${BIKE.wetGrip}: the grip x ${(1 - BIKE.wetGrip).toFixed(2)} in full water, <= 0.3)`,
    ratio >= 1.01 && ratio <= 1.35 && !wet.crashed && wet.dist === wet2.dist && BIKE.wetGrip > 0 && BIKE.wetGrip <= 0.3, `dry ${f2(dry.dist)} m, wet ${f2(wet.dist)} m (x ${f3(ratio)}), again ${f2(wet2.dist)} m`, "x 1.01..1.35, same");
}

// =============================================================================================== THE SPLASH + THE WET TRACKS
const sceneStub = () => { const kids = []; return { kids, add(...o) { kids.push(...o); } }; };
/** a rider state rolling along (dx, dz) at v; the wheels 0.95 m apart */
const roll = (x, z, hd, v) => ({ wheelPos: [x + Math.sin(hd) * 0.95, z + Math.cos(hd) * 0.95, x, z], contact: [true, true], skid: false, crashed: false, surf: [0, 0], vx: Math.sin(hd) * v, vz: Math.cos(hd) * v, vy: 0, slip: 0, heading: hd, air: false, pedalling: 0, x, z });
const move = (s, d) => { const fx = Math.sin(s.heading), fz = Math.cos(s.heading); for (let i = 0; i < 2; i++) { s.wheelPos[i * 2] += fx * d; s.wheelPos[i * 2 + 1] += fz * d; } };
function rideThrough(p, v, len = 14, opt = {}) {
  const seen = { framesWet: 0, dropsOutside: 0, inFrames: 0 };
  const wet = (x, z, out) => spotPuddleAt(x, z, out);
  const fx = createSkidFx(sceneStub(), spotHeight, { dustKind: spotDustKind, wet: opt.noWet ? null : wet });
  const h = opt.h ?? Math.atan2(p.c, p.s), x0 = p.x - Math.sin(h) * (len / 2 + 1), z0 = p.z - Math.cos(h) * (len / 2 + 1);
  const s = roll(x0, z0, h, v), dt = 1 / 60;
  for (let t = 0; t < len / v; t += dt) {
    const before = fx.S.drops;
    let inW = false; for (let i = 0; i < 2; i++) { spotPuddleAt(s.wheelPos[i * 2], s.wheelPos[i * 2 + 1], W); if (W.water > 0.5) inW = true; }
    if (inW) seen.inFrames++;
    if (opt.surf) { s.surf[0] = opt.surf; s.surf[1] = opt.surf; }
    fx.update(s, dt);
    if (fx.S.drops > before) { if (inW) seen.framesWet++; else seen.dropsOutside += fx.S.drops - before; }
    move(s, v * dt);
  }
  return { fx, seen, s };
}
{
  const P = byName["plaza dip"];
  const slow = rideThrough(P, 2.5), fast = rideThrough(P, 7);
  const rate = (r) => r.fx.S.drops / Math.max(1, r.seen.inFrames) * 60;      // drops a second while a wheel is in the water
  check("the splash: drops only from a wheel in the water, an entry burst, more a second with speed (2.5 vs 7 m/s)",
    slow.fx.S.drops > 5 && rate(fast) > rate(slow) * 2 && fast.fx.S.bursts >= 1 && slow.seen.dropsOutside === 0 && fast.seen.dropsOutside === 0,
    `2.5 m/s ${slow.fx.S.drops} drops (${rate(slow).toFixed(0)} /s, ${slow.fx.S.bursts} burst), 7 m/s ${fast.fx.S.drops} (${rate(fast).toFixed(0)} /s, ${fast.fx.S.bursts}); ${slow.seen.dropsOutside + fast.seen.dropsOutside} outside the water`, "more with speed, 0 outside");
  // the wet tracks: after the water only, outside it, within the run the tyre carries it
  const f = fast.fx, wetQ = [];
  for (let q = 0; q < FX.marks; q++) if (f.isWet(q) && f.mk[q * 16] > -1e8) wetQ.push(q);
  let inside = 0, far = 0, maxRun = 0;
  const h = Math.atan2(P.c, P.s), ax = Math.sin(h), az = Math.cos(h);
  // the exit: the last point along the line with water
  let exitS = -9; for (let t = -6; t <= 6; t += 0.01) { spotPuddleAt(P.x + ax * t, P.z + az * t, W); if (W.water > 0.5) exitS = t; }
  const runMax = FX.wetRun * Math.log(1 / FX.wetMin) + 0.3;
  for (const q of wetQ) for (let k = 0; k < 4; k++) {
    const x = f.pos[q * 12 + k * 3], z = f.pos[q * 12 + k * 3 + 2], t = (x - P.x) * ax + (z - P.z) * az;
    spotPuddleAt(x, z, W); if (W.water > 0.5) inside++;
    if (t < exitS - 0.05 || t > exitS + runMax) far++;
    maxRun = Math.max(maxRun, t - exitS);
  }
  check(`the wet tracks: laid only after the puddle, outside the water, within ${runMax.toFixed(1)} m of its edge (the tyre's water fades over ${FX.wetRun} m), both wheels`,
    wetQ.length >= 20 && inside === 0 && far === 0 && maxRun > 2, `${wetQ.length} wet quads, ${inside} corners in the water, ${far} out of range, the run ${f2(maxRun)} m`, "after, outside, bounded");
  // drying in the shader: full at 5 s, gone by 25 s (the CPU twin)
  const q0 = wetQ[0], a0 = f.markAlpha(q0);
  const age = (secs) => { const st = roll(-30, 40, 0, 0); st.contact = [false, false]; for (let t = 0; t < secs; t += 0.5) f.update(st, 0.5); return f.markAlpha(q0); };
  const a5 = age(4), a15 = age(10), a25 = age(10);
  check("the wet tracks dry: full for ~6 s, fading by 15 s, gone by 25 s (in the shader, from the birth time: no re-upload)", a0 > 0.1 && a5 > 0.97 * a0 && a15 < 0.8 * a0 && a25 === 0, `${f3(a0)} -> 5 s ${f3(a5)}, 15 s ${f3(a15)}, 25 s ${f3(a25)}`, "slow, gone");
  // a dry ride: the same line beside the puddles (the plaza, west of the funbox): nothing
  const dry = rideThrough({ x: -3.5, z: -12, c: 0, s: 1 }, 7);
  check("a dry ride (the plaza beside the puddles at 7 m/s): no drop, no wet track", dry.fx.S.drops === 0 && dry.fx.S.wetMarks === 0, `${dry.fx.S.drops} drops, ${dry.fx.S.wetMarks} wet quads`, "0 / 0");
  // mud: through the pump track's trough -> muddy drops, muddy tracks; no track on grass
  const M = byName["pump track trough"];
  const mud = rideThrough(M, 5, 8, { h: Math.PI / 2, surf: 2 });
  let mq = 0, cq = 0; for (let q = 0; q < FX.marks; q++) if (mud.fx.isWet(q) && mud.fx.mk[q * 16] > -1e8) { if (mud.fx.mk[q * 16 + 2] > 3.5) mq++; else cq++; }
  const grass = rideThrough(M, 5, 8, { h: Math.PI / 2, surf: 3 });
  check("a mud puddle (the pump track's trough): splash + MUDDY wet tracks; out onto grass no track (it soaks in)", mud.fx.S.drops > 5 && mq > 5 && cq === 0 && grass.fx.S.wetMarks === 0, `${mud.fx.S.drops} drops, ${mq} muddy / ${cq} clear wet quads; on grass ${grass.fx.S.wetMarks}`, "mud, none on grass");
  // the level: dried up (0) = no water, no fx, no grip change
  PUDDLE_STATE.level = 0;
  const dried = rideThrough(P, 7); const q = {}; spotGround(P.x, P.z, q);
  PUDDLE_STATE.level = 1;
  check("the panel's water level 0 (dried up): no water anywhere, no splash, no wet track, the grip as dry", dried.fx.S.drops === 0 && dried.fx.S.wetMarks === 0 && q.wet === 0, `${dried.fx.S.drops} drops, ${dried.fx.S.wetMarks} wet, wet ${q.wet}`, "0 / 0 / 0");
  // the pools: still 2 objects
  const sc = sceneStub(); createSkidFx(sc, spotHeight, { dustKind: spotDustKind, wet: spotPuddleAt });
  check("draw calls: the splash shares the dust pool and the wet tracks the ribbon - still 2 fx objects; the puddles are in the ground's shader (0 meshes)", sc.kids.length === 2, `${sc.kids.length} objects (${sc.kids.map((o) => o.name).join(", ")})`, "2");
}

// =============================================================================================== ALLOCATION-FREE
{
  let gcs = 0; const obs = new PerformanceObserver((l) => { gcs += l.getEntries().length; }); obs.observe({ entryTypes: ["gc"] });
  const tick = () => new Promise((r) => setImmediate(r));
  const P = byName["plaza dip"], h = Math.atan2(P.c, P.s);
  const fx = createSkidFx(sceneStub(), spotHeight, { dustKind: spotDustKind, wet: spotPuddleAt });
  const s = roll(P.x, P.z, h, 6), K = new Float64Array(1);
  // back and forth through the water: splash, entry bursts, wet tracks (the ring wraps)
  const run = () => { K[0] += 1; const t = (K[0] % 240) / 240 * 8 - 4; const fx_ = Math.sin(h), fz_ = Math.cos(h); s.wheelPos[0] = P.x + fx_ * (t + 0.95); s.wheelPos[1] = P.z + fz_ * (t + 0.95); s.wheelPos[2] = P.x + fx_ * t; s.wheelPos[3] = P.z + fz_ * t; fx.update(s, 1 / 60); fx.posA.clearUpdateRanges(); fx.mkA.clearUpdateRanges(); };
  for (let i = 0; i < 2e4; i++) run();
  v8.setFlagsFromString("--expose-gc"); runInNewContext("gc")(); v8.setFlagsFromString("--no-expose-gc");
  await tick(); gcs = 0;
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 2e5; i++) run();
  const us = Number(process.hrtime.bigint() - t0) / 1000 / 2e5;
  await tick();
  const fxGcs = gcs;
  // the physics: rolling through the puddles (the wet lookup in every ground query)
  const q = {}; spotGround(P.x - 3, P.z, q);
  const b = createBikeState(P.x - 3 * Math.sin(h), P.z - 3 * Math.cos(h), h, q.h);
  const inp = { pedal: 0.4, steer: 0, brakeF: 0, brakeR: 0 };
  const step = () => { stepBike(b, inp, env); if (Math.hypot(b.x - P.x, b.z - P.z) > 4) { b.x = P.x - 3 * Math.sin(h); b.z = P.z - 3 * Math.cos(h); b.heading = h; } };
  for (let i = 0; i < 5000; i++) step();
  v8.setFlagsFromString("--expose-gc"); runInNewContext("gc")(); v8.setFlagsFromString("--no-expose-gc");
  await tick(); gcs = 0;
  const t1 = process.hrtime.bigint();
  for (let i = 0; i < 60000; i++) step();
  const usStep = Number(process.hrtime.bigint() - t1) / 1000 / 60000;
  await tick(); obs.disconnect();
  // the lookup alone
  const t2 = process.hrtime.bigint(); let acc = 0;
  for (let i = 0; i < 1e6; i++) { puddleAt(P.x + (i % 100) * 0.03 - 1.5, P.z + ((i / 100) | 0) % 100 * 0.03 - 1.5, W); acc += W.water; }
  const nsLook = Number(process.hrtime.bigint() - t2) / 1e6;
  check("allocation-free (a settled heap): the fx through the water <= 20 young collections over 200 000 frames, < 25 us a frame; the bike rolling through the puddles <= 10 over 60 000 steps; the lookup cheap",
    fxGcs <= 20 && us < 25 && gcs <= 10 && nsLook < 400, `fx ${fxGcs} collections, ${us.toFixed(2)} us a frame (${fx.S.drops} drops, ${fx.S.wetMarks} wet quads); bike ${gcs} collections, ${usStep.toFixed(1)} us a step; puddleAt ${nsLook.toFixed(0)} ns (${acc > 0 ? "wet" : "dry"})`, "<= 20 / <= 10");
}

// =============================================================================================== ?bikepuddles=0
{
  const code = `globalThis.location = { search: "?bikepuddles=0" };
const P = await import(${JSON.stringify(new URL("../../viewer/bike/bikePuddles.js", import.meta.url).href)});
const S = await import(${JSON.stringify(new URL("../../viewer/bike/bikeSpot.js", import.meta.url).href)});
const F = await import(${JSON.stringify(new URL("../../debug/bikeSpotFx.js", import.meta.url).href)});
const p = P.PUDDLES[2], o = {}, q = {}; P.puddleAt(p.x, p.z, o); S.spotGround(p.x, p.z, q);
console.log(JSON.stringify({ on: P.PUDDLE_STATE.on, level: P.PUDDLE_STATE.level, water: o.water, wet: q.wet, fx: F.FX_SWITCH.puddles }));`;
  const r = spawnSync(process.execPath, ["--import", "./tools/heap/register.mjs", "--input-type=module", "-e", code], { encoding: "utf8", cwd: new URL("../../", import.meta.url) });
  let j = null; try { j = JSON.parse(r.stdout.trim().split("\n").pop()); } catch { /* */ }
  const look = readFileSync(new URL("../../debug/bikeSpotLook.js", import.meta.url), "utf8"), page = readFileSync(new URL("../../debug/bikeSpot.js", import.meta.url), "utf8");
  const gated = /if \(PUDDLE_STATE\.on\) \{\s*\n\s*const f = puddleField/.test(look) && /wet: PUDDLE_STATE\.on \? wetAt : null/.test(page);
  check("?bikepuddles=0: no water (level 0, the lookup dry), the ground query's wet 0 (no grip change), no splash / wet track, no puddle node in the ground shader",
    j && !j.on && j.level === 0 && j.water === 0 && j.wet === 0 && j.fx === false && gated, j ? `${JSON.stringify(j)}, shader + fx gated ${gated}` : `child failed: ${r.stderr.slice(0, 300)}`, "none");
}

const ms = performance.now() - T0;
if (!quiet || failed) {
  console.log("| check | result | got | want |\n|---|---|---|---|");
  for (const r of rows) console.log(`| ${r.join(" | ")} |`);
}
console.log(`\n${failed ? `${failed} of ${rows.length} puddle checks FAIL` : `all ${rows.length} puddle checks pass`} (${(ms / 1000).toFixed(1)} s)`);
process.exit(failed ? 1 : 0);
