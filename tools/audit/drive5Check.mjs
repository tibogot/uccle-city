// DRIVE5 CHECK (claude/drive5, rules centre-line-drawn, centre-line-corridor, car-ways-open; docs/DRIVECHECK.md round 5):
// the OSM centre lines kept out of the buildings, in the tile's road network (viewer/streets/corridorSnap.js).
//   1. the helpers on made-up streets: roadArc is the engine's alignment (inside a tight PI corner, not on it); a stale
//      straight line through a house with an open street 8 m beside it moves there (its junction ends kept, no station
//      left in the house); a line beside the houses is left alone; an OSM building passage leaves the car graph and the
//      street it alone joined becomes an island (off too); a dead-end alley narrower than a car between two house rows
//      over a MEASURED roadway is off ("narrow"), the same alley as a through street is left; a continuation node inside a
//      house moves out; carriageway.js notDriven / the band on the drawn alignment
//   2. the wiring (read as text): tileData.js runs it before the road stage under entry.drive5, the Road Checker loader
//      (tools/road_audit/tile.mjs) the same, trafficGraph.js / driveCheck.mjs take notDriven, main.js / features.js
//      carry ?drive5=old
//   3. the drive check over the round-5 tiles: the BUILDING places at most --maxbuilding (the census of 2026-12-05: 42 on
//      these tiles before), and --self-test: the same tiles under --set drive5=false must have MORE (the old path is
//      still caught: the check sees what it guards)
//   4. (info, when data/raw/osm/area.json is there) each moved line against today's OSM way: the mean / max distance
//   node --import ./tools/road_audit/register.mjs --import ./tools/heap/register.mjs tools/audit/drive5Check.mjs
//        [--maxbuilding N] [--tiles F4,F1,...] [--self-test] [--quiet]
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const MAXB = +opt("--maxbuilding", "2"), TILES = opt("--tiles", "F4,F1,E3,E6,C5,D5,E8,D9,J4,F6").split(","), SELF = argv.includes("--self-test"), QUIET = argv.includes("--quiet");
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log(`FAIL ${m}`); } else if (!QUIET) console.log(`  ok ${m}`); };
const imp = (p) => import(pathToFileURL(join(ROOT, p)).href);
const C = await imp("viewer/streets/corridorSnap.js");
const { carriageway, notDriven, NOT_DRIVEN } = await imp("viewer/streets/carriageway.js");

// ---- 1. helpers on made-up streets (x east, z south; a 200 x 200 m "tile")
const bounds = { x0: -100, x1: 100, z0: -100, z1: 100 };
const box = (x0, z0, x1, z1) => ({ footprint: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]] });
const surfBox = (c, x0, z0, x1, z1) => ({ c, rings: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]] });
const road = (id, a, b, pts = [], meta = {}, type = "local") => ({ id, a, b, type, pts, meta: { highway: "residential", osm: 1, ...meta } });
const node = (id, x, z) => ({ id, x, z });
const fix = (roads, bDoc, surf) => C.fixCentreLines(roads, C.corridorTests({ bDoc, surf, bounds }), { notDriven: (m) => NOT_DRIVEN.has(m?.highway) || !!m?.carOff });
const N = (roads) => new Map(roads.nodes.map((n) => [n.id, n]));
const lineIn = (roads, r, test) => { let k = 0; const A = C.roadArc(r, N(roads), 0.5); for (const [x, z] of A) if (test(x, z)) k++; return k; };
{
  // roadArc: a right-angle PI at (0, 0) between (-60, 0) and (0, 60), radius 25: the arc passes 25 (sec 45 - 1) = 10.4 m
  // inside the corner
  const roads = { nodes: [node("a", -60, 0), node("b", 0, 60)], roads: [road("r", "a", "b", [{ x: 0, z: 0, r: 25 }])] };
  const A = C.roadArc(roads.roads[0], N(roads), 1);
  const dMin = Math.min(...A.map(([x, z]) => Math.hypot(x, z)));
  ok(dMin > 9.5 && dMin < 11.5, `roadArc: the drawn line passes ${dMin.toFixed(1)} m inside a 25 m right-angle PI corner (10.4)`);
  // a straight road (no PI) sampled along its length (J6 Chaussée de Waterloo: a two-point road walked end to end)
  const S = { nodes: [node("s0", 0, 0), node("s1", 0, 60)], roads: [road("s", "s0", "s1")] };
  const SA = C.roadArc(S.roads[0], N(S), 1);
  ok(SA.length >= 61 && SA.every(([x, z], i) => !i || Math.hypot(x - SA[i - 1][0], z - SA[i - 1][1]) <= 1.001), `roadArc: a straight 60 m road sampled every 1 m (${SA.length} points), not its two ends`);
  // the band on it: a point 3 m outside the PI corner is in the PI polygon's band, not in the drawn road's
  const P = carriageway(roads, {}), PL = carriageway(roads, { lanesOnly: true });
  roads.centreArcs = true;
  const Q = carriageway(roads, {}), QL = carriageway(roads, { lanesOnly: true });
  // (the arc's middle: 10.4 m in from the corner along the bisector)
  const mx = -10.4 / Math.SQRT2, mz = 10.4 / Math.SQRT2;
  ok(PL.inside(-1, -1) && !QL.inside(-1, -1) && QL.inside(mx, mz) && !PL.inside(mx, mz), "carriageway: the driven band (lanesOnly) follows the drawn alignment under roads.centreArcs (the PI corner is off the road, the arc on it)");
  ok(P.inside(-1, -1) && Q.inside(-1, -1) && Q.inside(mx, mz), "carriageway: the full band keeps the PI polygon too (the model lanes of an unmeasured street follow its OSM polyline) and adds the drawn road");
  const nq = Q.nearest(-1, -1);
  ok(nq && nq.d > 9, `carriageway: nearest() reads the drawn line alone (${nq?.d.toFixed(1)} m from the PI corner)`);
}
{
  // a stale straight line (0, -80) -> (0, 80) through a house (-6 .. 6, -10 .. 10); a measured roadway at x 6 .. 14
  const bDoc = { buildings: [box(-6, -10, 6, 10), box(-40, -10, -12, 10)] };
  const surf = { surfaces: [surfBox(0, 6, -95, 14, 95)] };
  const roads = { nodes: [node("a", 0, -80), node("b", 0, 80), node("c", -50, -80), node("d", -50, 80)],
    roads: [road("r", "a", "b"), road("j1", "a", "c"), road("j2", "b", "d")] };
  const inB = (x, z) => x > -6 && x < 6 && z > -10 && z < 10;
  const before = lineIn(roads, roads.roads[0], inB);
  const rep = fix(roads, bDoc, surf);
  const r = roads.roads[0], n = N(roads);
  ok(before > 30 && rep.snapped.length === 1 && rep.snapped[0].id === "r", `a stale line through a house is moved (${before} half-metres in it before; snapped ${rep.snapped.map((q) => q.id)})`);
  ok(lineIn(roads, r, (x, z) => x > -7.2 && x < 7.2 && z > -10.5 && z < 10.5) === 0, "  ... the car body clear of the house all along");
  const mid = C.roadArc(r, n, 1).filter(([, z]) => Math.abs(z) < 3).map(([x]) => x);
  ok(mid.length && mid.every((x) => x > 7.5 && x < 12.5), `  ... onto the measured roadway beside it (x ${mid.map((v) => v.toFixed(1)).slice(0, 3)})`);
  ok(n.get("a").x === 0 && n.get("a").z === -80 && n.get("b").x === 0 && n.get("b").z === 80, "  ... its junction nodes where they were");
  ok(roads.centreArcs === true && r.meta.corridor?.shift > 7, `  ... roads.centreArcs on, meta.corridor ${JSON.stringify(r.meta.corridor)}`);
}
{
  // a line 3 m beside a house: left alone
  const roads = { nodes: [node("a", 0, -80), node("b", 0, 80)], roads: [road("r", "a", "b")] };
  const rep = fix(roads, { buildings: [box(3, -10, 15, 10)] }, null);
  ok(!rep.snapped.length && !rep.off.length && !roads.roads[0].pts.length, "a line beside the houses is not moved");
}
{
  // a building passage (5 m) the only link of a 70 m street to the network: the passage off, the street an island
  const roads = { nodes: [node("a", -80, 0), node("b", 0, 0), node("c", 5, 0), node("d", 75, 0), node("e", 0, -50)],
    roads: [road("main", "a", "b"), road("side", "b", "e"), road("pass", "b", "c", [], { tunnel: "building_passage", highway: "living_street" }), road("sq", "c", "d", [], { highway: "living_street" })] };
  const rep = fix(roads, { buildings: [box(-2, -4, 8, 4)] }, null);
  const by = Object.fromEntries(roads.roads.map((r) => [r.id, r.meta.carOff || null]));
  ok(by.pass === "passage" && by.sq === "island" && !by.main && !by.side, `a building passage leaves the car graph, the street it alone joined too (${JSON.stringify(by)})`);
  ok(notDriven(roads.roads[2].meta) && notDriven(roads.roads[3].meta) && !notDriven(roads.roads[0].meta), "notDriven: carOff roads are not driven, the rest are");
  ok(rep.stats.passages === 1 && rep.stats.islands === 1, "  ... counted (passages 1, islands 1)");
}
{
  // a dead-end alley 2 m wide between two house rows, the alley MEASURED as roadway: no car fits -> off; as a through
  // street (both ends joined): left as it is
  const bDoc = { buildings: [box(-30, -60, -1, 60), box(1, -60, 30, 60)] };
  const surf = { surfaces: [surfBox(0, -1, -95, 1, 95)] };
  const dead = { nodes: [node("a", 0, -80), node("b", 0, 40), node("c", -50, -80), node("d", 50, -80)], roads: [road("al", "a", "b"), road("x1", "a", "c"), road("x2", "a", "d")] };
  fix(dead, bDoc, surf);
  ok(dead.roads[0].meta.carOff === "narrow", `a dead-end alley no car fits is off the car graph (${dead.roads[0].meta.carOff})`);
  const thru = { nodes: [node("a", 0, -80), node("b", 0, 80), node("c", -50, -80), node("d", -50, 80)], roads: [road("al", "a", "b"), road("x1", "a", "c"), road("x2", "b", "d")] };
  fix(thru, bDoc, surf);
  ok(!thru.roads[0].meta.carOff && !thru.roads[0].pts.length, "  ... a through street of that kind is left as it is");
}
{
  // a continuation node (two roads of one OSM way) inside a house: moved out first
  const roads = { nodes: [node("a", 0, -80), node("m", 0, 0), node("b", 0, 80)], roads: [road("r1", "a", "m"), road("r2", "m", "b")] };
  const rep = fix(roads, { buildings: [box(-3, -3, 3, 3)] }, null);
  const m = N(roads).get("m");
  ok(rep.stats.nodes === 1 && Math.abs(m.x) >= 4 - 1e-6, `a continuation node in a house moves out (to ${m.x}, ${m.z})`);
}
{
  // a bridge / tunnel / an avenue are never moved
  const roads = { nodes: [node("a", 0, -80), node("b", 0, 80)], roads: [road("r", "a", "b", [], { highway: "secondary" })] };
  const rep = fix(roads, { buildings: [box(-6, -10, 6, 10)] }, { surfaces: [surfBox(0, 6, -95, 14, 95)] });
  ok(!rep.snapped.length, "an avenue (secondary) is not moved (the measured street model owns it)");
}

// ---- 2. wiring (read as text)
{
  const rd = (p) => readFileSync(join(ROOT, p), "utf8");
  const td = rd("viewer/tileData.js"), tm = rd("tools/road_audit/tile.mjs"), tg = rd("viewer/traffic/trafficGraph.js"), cw = rd("viewer/streets/carriageway.js");
  const dc = rd("tools/audit/driveCheck.mjs"), mj = rd("viewer/main.js"), fj = rd("viewer/features.js");
  ok(/entry\.drive5 !== false \? await step\("centre lines", \(\) => fixCentreLines\(roads, corridorTests\(\{ bDoc, surf: surf \|\| surfDoc, bounds \}\)/.test(td), "tileData.js: fixCentreLines before the road stage under entry.drive5");
  ok(td.indexOf("fixCentreLines(roads") < td.indexOf("buildRoadData({") && td.indexOf("fixCentreLines(roads") < td.indexOf("bridgeDecks(roads"), "tileData.js: ... before the decks and the road stage read the roads");
  ok(/opts\.build\?\.drive5 !== false && !process\.env\.DRIVE5_OLD\) \{ const fx = fixCentreLines\(/.test(tm), "tools/road_audit/tile.mjs: the Road Checker loader the same (DRIVE5_OLD=1 / build.drive5 false: old)");
  ok(/notDriven\(net\.roadsById\.get\(p\.roadId\)\?\.src\?\.meta\)/.test(tg), "trafficGraph.js: no traffic lane on a carOff road (notDriven)");
  ok(/const arcs = !!roads\?\.centreArcs/.test(cw) && /if \(notDriven\(r\.meta\)\) continue;/.test(cw), "carriageway.js: the band on the drawn alignment under roads.centreArcs, no band on a carOff road");
  ok(/d\.roads\.centreArcs\) for \(const \[x, z\] of roadArc\(r, N, 1\)\)/.test(dc) && /notDriven\(r\.meta\)/.test(dc), "driveCheck.mjs: the centre lines walked on the drawn alignment, none on a carOff road");
  ok(/drive5: params\.get\("drive5"\) !== "old"/.test(mj), "main.js: ?drive5=old reaches the tile entry");
  ok(/old\("drive5", /.test(fj), "features.js: the drive5 row");
}

// ---- 3. the drive check over the round-5 tiles
const nodeArgs = ["--import", "./tools/road_audit/register.mjs", "--import", "./tools/heap/register.mjs", "tools/audit/driveCheck.mjs"];
function census(set) {
  const r = spawnSync(process.execPath, [...nodeArgs, ...TILES, "--jobs", "1", "--quiet", "--worst", "0", ...(set ? ["--set", set] : [])], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 << 20 });
  const line = (r.stdout || "").split("\n").find((l) => l.startsWith("driveCheck: tiles"));
  if (!line) { console.log(`FAIL driveCheck${set ? ` --set ${set}` : ""}: no summary (exit ${r.status}) ${(r.stderr || "").split("\n").filter((l) => !/Deprecation|trace-deprecation/.test(l)).slice(-3).join(" / ")}`); fail++; return null; }
  const m = line.match(/building (\d+)/);
  return m ? +m[1] : 0;
}
const now = census(null);
if (now != null) ok(now <= MAXB, `driveCheck ${TILES.join(" ")}: ${now} building places <= ${MAXB}`);
if (SELF) {
  const old = census("drive5=false");
  if (old != null) ok(old > MAXB, `self-test: under ?drive5=old the check finds ${old} building places > ${MAXB} (the old path is caught)`);
}

// ---- 4. (info) the moved lines against today's OSM
const RAW = join(ROOT, "data/raw/osm/area.json");
if (!QUIET && existsSync(RAW)) {
  const { toLocal } = await imp("tools/embassy/geo.mjs");
  const raw = JSON.parse(readFileSync(RAW, "utf8")), nd = new Map(), W = new Map();
  for (const e of raw.elements) { if (e.type === "node") nd.set(e.id, e); else if (e.type === "way") W.set(e.id, e); }
  const man = JSON.parse(readFileSync(join(ROOT, "data/tiles/manifest.json"), "utf8"));
  for (const T of TILES) {
    const t = man.tiles.find((q) => q.name === T), d = join(ROOT, "data/tiles", T);
    const roads = JSON.parse(readFileSync(join(d, "roads.json"), "utf8"));
    const rep = fix(roads, JSON.parse(readFileSync(join(d, "buildings.json"), "utf8")), existsSync(join(d, "surfaces.json")) ? JSON.parse(readFileSync(join(d, "surfaces.json"), "utf8")) : null);
    void t;
    for (const s of rep.snapped) {
      const w = W.get(s.osm); if (!w) continue;
      const P = w.nodes.map((i) => nd.get(i)).filter(Boolean).map((q) => toLocal(q.lon, q.lat));
      const dist = (x, z) => { let b = Infinity; for (let k = 1; k < P.length; k++) { const [ax, az] = P[k - 1], [bx, bz] = P[k], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); b = Math.min(b, Math.hypot(x - ax - dx * u, z - az - dz * u)); } return b; };
      const r = roads.roads.find((q) => q.id === s.id), A = C.roadArc(r, N(roads), 2).map(([x, z]) => dist(x, z));
      console.log(`  info ${T} ${s.id} ${s.name}: moved up to ${s.maxShift} m; today's OSM way ${s.osm} from the new line mean ${(A.reduce((a, b) => a + b, 0) / A.length).toFixed(1)} m, max ${Math.max(...A).toFixed(1)} m`);
    }
  }
}
console.log(fail ? `drive5Check: FAIL (${fail})` : "drive5Check: ok");
process.exit(fail ? 1 : 0);
