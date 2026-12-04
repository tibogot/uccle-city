// PERF8 TRAFFIC GATE (claude/perf8, rule traffic-project-flat): viewer/traffic/trafficWorld.js projectInto + the Smi cell
// keys against the old callback project with the >= 2^31 keys (?perf8=old), on real tiles (node, no browser).
//   node --import ./tools/road_audit/register.mjs tools/audit/perf8TrafficCheck.mjs [--quiet] [--self-test]   exit 1 on a failure
// WHY: trafficWorld.project was the largest allocator of ours on the police drive (~40 KB a frame, allocSample
// 2026-12-04): every Map lookup boxed its >= 2^31 key (9 a projection), every hit called a megamorphic callback with
// 5 doubles (boxed when not inlined). It runs for every moving obstacle every 20 Hz step and for each parked car's cache.
// Checks:
//   1. the new keys: one to one over every cell of every tile of the city (+ a 3-cell margin), all < 2^30 (V8 Smi);
//   2. projectInto = project: the same hits in the same order, bit for bit (gid, along, lateral, tx, tz), at 4000 points
//      over 4 linked tiles (lanes, junctions, the tile seams) and 3 radii;
//   3. the sim: TrafficSim on tile I6 with parked cars and a moving box obstacle, 60 s, new vs old in two processes
//      (each its own module instance): the same positions / speeds / states of every car at every 20th step;
//   4. the mechanism: the new keys are Smis and the obstacle projection makes no callback (a counting stand-in); both
//      fail on the old path (--self-test).
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
const argv = process.argv.slice(2);
const QUIET = argv.includes("--quiet"), SELF = argv.includes("--self-test");
const SIM = argv.includes("--sim") ? argv[argv.indexOf("--sim") + 1] : null;
globalThis.location = { search: SIM === "old" ? "?perf8=old" : "" };
const { loadTile, allTiles, tileEntry, ROOT } = await import("../road_audit/tile.mjs");
const imp = (p, q = "") => import(pathToFileURL(join(ROOT, p)).href + q);
const { streetFit } = await imp("viewer/streets/fitCore.js");
const { widthParking } = await imp("viewer/streets/parkPlace.js");
const { tileTrafficGraph } = await imp("viewer/traffic/tileTraffic.js");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else if (!QUIET) console.log("ok  ", m); return c; };
function graph(name) {
  const { roads, feats, bounds, rd, roofs } = loadTile(name);
  if (!rd.surfaceData) return null;
  const wp = widthParking(roads, feats, bounds, streetFit(rd.surfaceData));
  const g = tileTrafficGraph(rd.net, roads, feats, bounds, rd.surfaceData.grid, { parked: wp.sites, roofs });
  return { g, wp, bounds };
}

if (SIM) {
  // ---- one sim run (a child): the state hash every 20th step
  const { TrafficWorld } = await imp("viewer/traffic/trafficWorld.js");
  const { TrafficSim, STEP } = await imp("viewer/traffic/trafficSim.js");
  const { g, wp, bounds } = graph("I6");
  const sites = g.parkedKept ?? wp.sites;
  const cars = sites.map((c) => ({ x: c.x, z: c.z, y: 0, heading: c.yaw + Math.PI / 2, type: "estate", hidden: false, col: { r: 0.5, g: 0.5, b: 0.5, setRGB() {} }, room: 6 }));
  const W = new TrafficWorld(); W.add("I6", g);
  const types = [{ name: "hatch_c", len: 4.31, w: 1.81, h: 1.45, wb: 2.6, wheelR: 0.31, weight: 1 }, { name: "saloon", len: 4.73, w: 1.85, h: 1.44, wb: 2.8, wheelR: 0.32, weight: 1 }];
  const sim = new TrafficSim(W, { cap: 300, types, paints: [[0.5, 0.5, 0.5]], ground: () => 0, seed: 11 });
  sim.typeWeights ??= types.map((t) => t.weight);
  sim.setParking(() => cars, () => 0);
  sim.params.parkRate = 0;
  if (sim.pk) sim.pk.size = () => [1.85, 1.47, 4.70];
  const fx = (bounds.x0 + bounds.x1) / 2, fz = (bounds.z0 + bounds.z1) / 2;
  const ctx = { visible: () => false, fx, fz };
  const h = createHash("sha1");
  const steps = Math.round(60 / STEP);
  let hits = 0;
  for (let s = 0; s < steps; s++) {
    sim.clearObstacles();
    // a "player" box driving a circle through the tile (moving obstacle: the non-parked projection) + a disc
    const a = s * STEP * 0.15, px = fx + Math.cos(a) * 140, pz = fz + Math.sin(a) * 140;
    sim.addBoxObstacle(px, pz, a + Math.PI / 2, 0.95, 2.3, -Math.sin(a) * 21, Math.cos(a) * 21);
    sim.addObstacle(fx + 60, fz - 30 + (s % 200) * 0.3, 0.6, 0, 1.4);
    sim.step(ctx);
    hits += sim.oe.n;
    if (s % 20) continue;
    const row = [];
    for (let i = 0; i < sim.cap; i++) if (sim.alive[i]) row.push(i, sim.x[i], sim.z[i], sim.v[i], sim.d[i], sim.path[i], sim.state[i]);
    h.update(row.join(",") + "|" + sim.oe.n + ";");
  }
  console.log(JSON.stringify({ hash: h.digest("hex"), hits }));
  process.exit(0);
}

// ---- 1. the keys over the whole city
globalThis.location = { search: "" };
const NEW = await imp("viewer/traffic/trafficWorld.js", "?new");
globalThis.location = { search: "?perf8=old" };
const OLD = await imp("viewer/traffic/trafficWorld.js", "?old");
globalThis.location = { search: "" };
ok(NEW.PROJ_FLAT === true && OLD.PROJ_FLAT === false, "?perf8=old gives the old projection");
{
  const tiles = allTiles();
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
  for (const t of tiles) { const e = tileEntry(t); if (!e) continue; const b = { x0: e.bounds.x[0], x1: e.bounds.x[1], z0: e.bounds.z[0], z1: e.bounds.z[1] }; i0 = Math.min(i0, Math.floor(b.x0 / 8) - 3); i1 = Math.max(i1, Math.floor(b.x1 / 8) + 3); j0 = Math.min(j0, Math.floor(b.z0 / 8) - 3); j1 = Math.max(j1, Math.floor(b.z1 / 8) + 3); }
  const seen = new Set(); let dup = 0, big = 0;
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = NEW.cellKey(i, j); if (seen.has(k)) dup++; seen.add(k); if (!(k >= 0 && k < 2 ** 30 && Number.isInteger(k))) big++; }
  ok(Number.isFinite(i0) && dup === 0 && big === 0 && i0 >= -NEW.KEY_LIM && i1 <= NEW.KEY_LIM && j0 >= -NEW.KEY_LIM && j1 <= NEW.KEY_LIM, `the new keys: one to one and Smis over the city's ${seen.size} cells (i ${i0}..${i1}, j ${j0}..${j1}, limit +-${NEW.KEY_LIM})`);
  if (SELF) { const k = OLD.cellKey(i0, j0); ok(!(k < 2 ** 30), `self-test: the old key is not a Smi (${k})`); }
}
// ---- 2. projectInto = project on 4 linked tiles
{
  const names = ["I6", "I5", "H6", "J6"], G = names.map(graph).filter(Boolean);
  const wN = new NEW.TrafficWorld(), wO = new OLD.TrafficWorld();
  G.forEach((x, n) => { wN.add(names[n], x.g); });
  const G2 = names.map(graph).filter(Boolean); G2.forEach((x, n) => { wO.add(names[n], x.g); });
  let seed = 99; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const B = G.map((x) => x.bounds), X0 = Math.min(...B.map((b) => b.x0)), X1 = Math.max(...B.map((b) => b.x1)), Z0 = Math.min(...B.map((b) => b.z0)), Z1 = Math.max(...B.map((b) => b.z1));
  const H = { n: 0, a: new Float64Array(10) };
  let same = true, total = 0, firstBad = null, calls = 0;
  const f64 = new Float64Array(5), u = new Uint32Array(f64.buffer);
  for (let p = 0; p < 4000; p++) {
    const x = X0 + rnd() * (X1 - X0), z = Z0 + rnd() * (Z1 - Z0), lat = [1.2, 3.4, 7.9][p % 3];
    const ref = [];
    wO.project(x, z, lat, (gid, along, l, tx, tz) => { ref.push(gid, along, l, tx, tz); });
    wN.projectInto(x, z, lat, H);
    total += H.n;
    if (H.n * 5 !== ref.length) { same = false; firstBad ??= [x, z, lat, H.n, ref.length / 5]; continue; }
    for (let q = 0; q < ref.length; q++) { f64[0] = ref[q]; const a0 = u[0], a1 = u[1]; f64[0] = H.a[q]; if (a0 !== u[0] || a1 !== u[1]) { same = false; firstBad ??= [x, z, lat, q]; break; } }
    calls++;
  }
  ok(same && total > 2000, `projectInto = the old project at 4000 points over ${names.join(" ")} (${total} hits, the same order, bit for bit)${firstBad ? " first diff " + JSON.stringify(firstBad) : ""}`);
}
// ---- 3. the sim, new vs old, each in its own process
{
  const me = fileURLToPath(import.meta.url);
  const run = (v) => { const r = spawnSync(process.execPath, ["--import", "./tools/road_audit/register.mjs", me, "--sim", v], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 24 }); const line = (r.stdout || "").trim().split("\n").pop(); try { return JSON.parse(line); } catch { console.log(r.stderr?.slice(-800)); return null; } };
  const a = run("new"), b = run("old");
  ok(a && b && a.hash === b.hash && a.hits > 0, `the traffic sim on I6 (parked cars + a moving box + a disc, 60 s): the same cars, speeds and states new vs old (${a?.hash?.slice(0, 10)} / ${b?.hash?.slice(0, 10)}, ${a?.hits} obstacle entries)`);
}
// ---- 4. the mechanism: the sim's obstacle projection makes no callback on the new path
{
  const src = (await import("node:fs")).readFileSync(join(ROOT, "viewer/traffic/trafficSim.js"), "utf8");
  ok(/projectObs\(k\) \{[\s\S]{0,200}if \(!PROJ_FLAT\) \{ this\.W\.project\(/.test(src) && /this\.W\.projectInto\(O\.x\[k\], O\.z\[k\], O\.r\[k\] \+ 1\.15, this\._ph\)/.test(src), "trafficSim.projectObs goes through projectInto (no callback a hit)");
  ok(!/if \(!O\.park\[k\]\) \{ this\.W\.project\(/.test(src), "projectObstacles calls projectObs for moving obstacles too");
}
console.log(fails ? `${fails} perf8 traffic check(s) FAILED` : "perf8 traffic checks pass");
process.exit(fails ? 1 : 0);
