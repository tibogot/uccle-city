// gate row `heros` (rule one-stop-one-pole, claude/heros): one physical STIB stop is ONE pole.
//
// The owner (2026-12-04): "Square des Heros, where the tram goes, looks wrong: it's like there are two bus/tram stops at
// the same place". The STIB WFS has a record per mode and code; tools/stops/build_stops.py placed the bus record 5058
// (43 / 75) on the square's kerb, 0.63 m from bus 37's pole 1643, while the island the OSM platform names for both
// (ref:STIB_MIVB "5058;5058F") already had the tram record's pole: one stop drawn twice, city-wide 20 stops.
//
//   node tools/audit/herosCheck.mjs [--quiet]
//
// Checks (exit 0 = PASS):
//   census     data/stops as shipped: no group of records the evidence says is one stop (viewer/stops/stopMerge.js
//              stopGroups: one OSM platform names both, or one STIB code family; same name, <= 25 m, same facing)
//              is still drawn as two poles. Self-test: the same census on the data as built (stopsAsBuilt = ?herostops=old)
//              must find them (>= 15 groups, Heros 5058 + 5058F among them).
//   heros      the island pole at Square des Heros carries 4 43 75 92 and the codes 5058 + 5058F; on the square's kerb
//              only bus 37 (1643); no two drawn poles of one name within 3 m city-wide.
//   current    the files are the merge pass's output: mergeStops(stopsAsBuilt(files)) == the files (the builder ran it).
//   old        stopsAsBuilt gives back every record (the summary's `stops` count), each once, at its own spot.
//   real pairs synthetic: the two directions (same code family / OSM pair, opposite facing) and a pair 30 m apart stay
//              two poles; a pair with no evidence 0.5 m apart is not merged (distance alone is no evidence).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stopGroups, mergeStops, stopsAsBuilt, osmRefGroups, sameStop } from "../../viewer/stops/stopMerge.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet");
const DIR = path.join(ROOT, "data/stops");
const fails = [];
const ok = (cond, what) => { if (!cond) fails.push(what); if (!QUIET || !cond) console.log(`${cond ? "ok  " : "FAIL"} ${what}`); };

const osm = osmRefGroups(JSON.parse(fs.readFileSync(path.join(ROOT, "data/raw/osm/area.json"), "utf8")).elements);
const files = {};
for (const f of fs.readdirSync(DIR).sort()) if (/^[A-Z]\d+\.json$/.test(f)) files[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
const summary = JSON.parse(fs.readFileSync(path.join(DIR, "summary.json"), "utf8"));
const items = (docs) => Object.entries(docs).flatMap(([tile, d]) => (d.stops || []).map((rec) => ({ tile, rec })));
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---- census: as shipped vs as built
const built = Object.fromEntries(Object.entries(files).map(([t, d]) => [t, stopsAsBuilt(d)]));
const gOld = stopGroups(items(built), osm), gNew = stopGroups(items(files), osm);
const extra = (gs) => gs.reduce((n, g) => n + g.members.length - 1, 0);
console.log(`census one-stop-one-pole: as built (?herostops=old) ${gOld.length} stops drawn twice (${extra(gOld)} extra poles); shipped ${gNew.length} (${extra(gNew)})`);
ok(gNew.length === 0, `no stop drawn as two poles in data/stops (${gNew.map((g) => g.members.map((m) => m.rec.id).join("+")).join(", ") || "none"})`);
ok(gOld.length >= 15, `self-test: the census finds the duplicates in the data as built (${gOld.length} >= 15)`);
ok(gOld.some((g) => g.members.some((m) => m.rec.id === "stib:5058") && g.members.some((m) => m.rec.id === "stib:5058F")), "self-test: Heros 5058 + 5058F found as one stop in the data as built");

// ---- Square des Heros
const all = items(files).map((i) => i.rec);
const isl = all.find((s) => (s.ids || [s.id]).includes("stib:5058F"));
ok(!!isl && isl.pole.platform === true, "Heros: the 5058F pole stands on the tram island");
ok(!!isl && ["4", "43", "75", "92"].every((n) => isl.lines.some((l) => l.n === n)), `Heros: the island pole lists 4 43 75 92 (${isl?.lines.map((l) => l.n).join(" ")})`);
ok(!!isl && (isl.ids || []).includes("stib:5058"), "Heros: the island pole carries the bus code 5058");
const kerb = all.filter((s) => s.fr === "Héros" && !s.pole.platform && Math.hypot(s.pole.x + 553, s.pole.z + 503) < 6);
ok(kerb.length === 1 && kerb[0].id === "stib:1643", `Heros: one pole on the square's kerb by the island, bus 37 (${kerb.map((s) => s.id).join(", ")})`);
let close = [];
for (let i = 0; i < all.length; i++) for (let k = i + 1; k < all.length; k++) {
  const a = all[i], b = all[k];
  if (a.fr === b.fr && Math.hypot(a.pole.x - b.pole.x, a.pole.z - b.pole.z) < 3) close.push(`${a.id}+${b.id}`);
}
ok(close.length === 0, `no two drawn poles of one name within 3 m (${close.join(", ") || "none"})`);
const builtAll = items(built).map((i) => i.rec);
let closeOld = 0;
for (let i = 0; i < builtAll.length; i++) for (let k = i + 1; k < builtAll.length; k++) { const a = builtAll[i], b = builtAll[k]; if (a.fr === b.fr && Math.hypot(a.pole.x - b.pole.x, a.pole.z - b.pole.z) < 3) closeOld++; }
ok(closeOld >= 8, `self-test: the 3 m test finds the pairs in the data as built (${closeOld} >= 8)`);

// ---- current: the files are the pass's output
const re = clone(files);
mergeStops(re, osm);
const diff = Object.keys(files).filter((t) => JSON.stringify(re[t]) !== JSON.stringify(files[t]) && JSON.stringify(sortKeys(re[t])) !== JSON.stringify(sortKeys(files[t])));
ok(diff.length === 0, `data/stops is the merge pass's output (tools/stops/mergeStops.mjs; differs: ${diff.join(" ") || "none"})`);
function sortKeys(x) { return Array.isArray(x) ? x.map(sortKeys) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortKeys(x[k])])) : x; }

// ---- old: every record back, once, at its own spot
const ids = builtAll.map((s) => s.id);
ok(builtAll.length === summary.stats.stops, `?herostops=old gives back every placed record (${builtAll.length} = summary ${summary.stats.stops})`);
ok(new Set(ids).size === ids.length, "?herostops=old: each record once");
const s5058 = builtAll.find((s) => s.id === "stib:5058");
ok(!!s5058 && Math.hypot(s5058.pole.x + 552.84, s5058.pole.z + 502.51) < 0.05 && s5058.lines.map((l) => l.n).join(" ") === "43 75", "?herostops=old: 5058 back on the kerb as built, lines 43 75");
ok(stopsAsBuilt(stopsAsBuilt(files.E3)).stops.length === stopsAsBuilt(files.E3).stops.length, "stopsAsBuilt is idempotent");

// ---- real pairs stay two poles (synthetic)
const rec = (id, x, z, yaw, extra = {}) => ({ id, fr: "Test", mode: "Bus", lines: [{ n: "1", bg: "#000", fg: "#fff" }], pole: { x, y: 0, z, yaw }, shelter: null, ...extra });
const osmT = new Map([["9001", new Set(["9001", "9001F"])], ["9001F", new Set(["9001", "9001F"])]]);
ok(sameStop(rec("stib:9001", 0, 0, 0), rec("stib:9001F", 0, 8, 0, { mode: "Tram" }), osmT) === "osm", "synthetic: an OSM-listed pair 8 m apart, same facing = one stop");
ok(sameStop(rec("stib:7001B", 0, 0, 0), rec("stib:7001G", 0, 3, 0), new Map()) === "code", "synthetic: a code family pair 3 m apart = one stop");
ok(sameStop(rec("stib:9001", 0, 0, 0), rec("stib:9001F", 0, 12, Math.PI), osmT) === null, "synthetic: the two directions (opposite facing) stay two poles");
ok(sameStop(rec("stib:9001", 0, 0, 0), rec("stib:9001F", 0, 30, 0), osmT) === null, "synthetic: 30 m apart stays two poles");
ok(sameStop(rec("stib:1111", 0, 0, 0), rec("stib:2222", 0.5, 0, 0), new Map()) === null, "synthetic: two codes with no evidence 0.5 m apart are not merged (distance is no evidence)");
ok(sameStop(rec("stib:7001B", 0, 0, 0), { ...rec("stib:7001G", 0, 2, 0), fr: "Other" }, new Map()) === null, "synthetic: another name stays apart");
const syn = { T1: { stops: [rec("stib:9001", 0, 0, 0), rec("stib:9001F", 0, 8, 0, { mode: "Tram", pole: { x: 0, y: 0.25, z: 8, yaw: 0, platform: true }, lines: [{ n: "4", bg: "#000", fg: "#fff" }] })], counts: { stops: 2, shelters: 0 } } };
const r = mergeStops(syn, osmT);
ok(r.mergedAway === 1 && syn.T1.stops.length === 1 && syn.T1.stops[0].id === "stib:9001F" && syn.T1.stops[0].lines.map((l) => l.n).join(" ") === "1 4", "synthetic: the platform pole is kept with both lines in STIB order");
ok(stopsAsBuilt(syn.T1).stops.length === 2, "synthetic: stopsAsBuilt restores both");

// ---- the traffic's buses (data/transit/trafmix.json, tools/trafmix/build_trafmix.py --repole): no bus stop at a pole
//      that is no longer drawn; the old file (?herostops=old) is the self-test; nothing but the stops changed
const away = new Set(Object.values(files).flatMap((d) => (d.mergedAway || []).map((s) => s.id)));
const tm = JSON.parse(fs.readFileSync(path.join(ROOT, "data/transit/trafmix.json"), "utf8"));
const tmOld = JSON.parse(fs.readFileSync(path.join(ROOT, "data/transit/trafmix_old.json"), "utf8"));
const atAway = (d) => d.routes.flatMap((r) => r.stops.filter((s) => away.has(s.id)).map((s) => `${r.ref}:${s.id}`));
ok(atAway(tm).length === 0, `trafmix: no bus stop at a merged-away pole (${atAway(tm).join(" ") || "none"})`);
ok(atAway(tmOld).length >= 15, `self-test: the old trafmix file has its buses at merged-away poles (${atAway(tmOld).length} >= 15)`);
const drawn = new Set(all.map((s) => s.id));
const notDrawn = tm.routes.flatMap((r) => r.stops.filter((s) => s.id.startsWith("stib:") && !drawn.has(s.id)).map((s) => `${r.ref}:${s.id}`));
ok(notDrawn.length === 0, `trafmix: every STIB pole a bus stops at is drawn (${notDrawn.join(" ") || "none"})`);
ok(tm.routes.some((r) => r.ref === "75" && r.stops.some((s) => s.id === "stib:5058F")), "trafmix: bus 75 stops at the Heros island pole (5058F)");
const strip = (d) => JSON.stringify({ ...d, stats: null, sources: null, routes: d.routes.map((r) => ({ ...r, stops: null })) });
ok(strip(tm) === strip(tmOld), "trafmix: only the stops changed against the old file (lines, headways, places as they were)");
const kept = tm.routes.flatMap((r) => r.stops.filter((s) => !s.id.startsWith("stib:")).map((s) => r.rel + s.id + s.at)).join();
ok(kept === tmOld.routes.flatMap((r) => r.stops.filter((s) => !s.id.startsWith("stib:")).map((s) => r.rel + s.id + s.at)).join(), "trafmix: the OSM-node stops untouched");

if (fails.length) { console.log(`heros: ${fails.length} FAIL`); process.exit(1); }
console.log(`heros: PASS (${gOld.length} stops drawn twice as built -> 0)`);
