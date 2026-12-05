// DRIVE4 CHECK (claude/drive4, rule bollards-bound-lanes, docs/DRIVECHECK.md round 4): the traffic lanes / turns keep
// clear of the surveyed bollards on the carriageway.
//   1. the helpers (viewer/street/lanes.js): bollard runs grouped by BOLLARD_GAP, a lone bollard a cross, the flat x, y, z
//      array read as the surfaces json's [[x, z]], blockedTest meets a bollard where it stands and not 1.5 m off
//   2. the wiring: roadBuild.js hands net.streetBollards (none under entry.drive4 false), trafficGraph.js gives them to the
//      model lanes, the old fit, the kink rounding and the turn repair; main.js / features.js carry ?drive4=old
//   3. the drive check (tools/audit/driveCheck.mjs) over the bollard tiles: the post places at most --maxpost (the
//      census of 2026-12-05: 25 before), and --self-test: the same tiles under --set drive4=false must have MORE (the
//      old path is still caught: the check sees what it guards)
//   node --import ./tools/road_audit/register.mjs --import ./tools/heap/register.mjs tools/audit/drive4Check.mjs
//        [--maxpost N] [--tiles F1,G1,...] [--self-test] [--quiet]
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const MAXPOST = +opt("--maxpost", "8"), TILES = opt("--tiles", "F1,G1,E1,C7,D7,E5,D1").split(","), SELF = argv.includes("--self-test"), QUIET = argv.includes("--quiet");
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log(`FAIL ${m}`); } else if (!QUIET) console.log(`  ok ${m}`); };

// 1. helpers
const L = await import(pathToFileURL(join(ROOT, "viewer/street/lanes.js")).href);
{
  const runs = L.bollardRuns([[0, 0], [1.5, 0], [3, 0], [10, 10], [10, 12.5]]);
  ok(runs.length === 3 && runs.some((r) => r.pts.length === 3), `bollardRuns: a 1.5 m row is one run, bollards 2.5 m apart are two (${runs.map((r) => r.pts.length)})`);
  const flat = L.bollardPoints(Float32Array.from([1, 70, 2, 3, 71, 4]));
  ok(flat.length === 2 && flat[0][0] === 1 && flat[0][1] === 2 && flat[1][1] === 4, "bollardPoints: the flat x, y, z array read as [x, z]");
  const lines = L.bollardLines([[0, 0], [1.5, 0], [20, 20]]);
  ok(lines.length === 3, `bollardLines: one line for the pair, a cross for the lone one (${lines.length})`);
  const bt = L.blockedTest(null, null, [[5, 5]]);
  ok(!!bt && bt(5.3, 5) && !bt(6.5, 5), "blockedTest: on a bollard (0.3 m) blocked, 1.5 m off clear");
  ok(L.blockedTest(null, null, null) === null, "blockedTest: nothing given, no test (as before)");
  ok(L.BOLLARD_CLEAR >= 0.9 + 0.1 + 0.15, `BOLLARD_CLEAR ${L.BOLLARD_CLEAR} >= the car's half width + the bollard + 0.15`);
}
// 2. wiring (read as text)
{
  const rb = readFileSync(join(ROOT, "viewer/roadBuild.js"), "utf8"), tg = readFileSync(join(ROOT, "viewer/traffic/trafficGraph.js"), "utf8");
  const td = readFileSync(join(ROOT, "viewer/tileData.js"), "utf8"), mj = readFileSync(join(ROOT, "viewer/main.js"), "utf8"), fj = readFileSync(join(ROOT, "viewer/features.js"), "utf8");
  ok(/net\.streetBollards = o\.drive4 !== false \? \(surf\?\.bollards \|\| \[\]\) : null/.test(rb), "roadBuild.js: net.streetBollards from the surfaces, none under drive4 false");
  ok(/drive4: entry\.drive4 !== false/.test(td), "tileData.js: buildRoadData gets entry.drive4");
  ok(/const posts = net\.streetBollards \? \(grid \? bollardPoints\(net\.streetBollards\)\.filter\(\(\[x, z\]\) => drivableOn\(grid\)\(x, z\)\)/.test(tg), "trafficGraph.js: the bollards ON the carriageway only (the pavement's are the kerb's)");
  ok((tg.match(/posts\)/g) || []).length >= 3 && /kerbIndex\(bollardLines\(posts\)\)/.test(tg), "trafficGraph.js: they reach the model lanes, the old fit, the kink rounding and the turn repair");
  ok(/drive4: params\.get\("drive4"\) !== "old"/.test(mj), "main.js: ?drive4=old reaches the tile entry");
  ok(/old\("drive4", /.test(fj), "features.js: the drive4 row");
}
// 3. the drive check over the bollard tiles
const node = ["--import", "./tools/road_audit/register.mjs", "--import", "./tools/heap/register.mjs", "tools/audit/driveCheck.mjs"];
function posts(set) {
  const r = spawnSync(process.execPath, [...node, ...TILES, "--jobs", "1", "--quiet", "--worst", "0", ...(set ? ["--set", set] : [])], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 << 20 });
  const line = (r.stdout || "").split("\n").find((l) => l.startsWith("driveCheck: tiles"));
  if (!line) { console.log(`FAIL driveCheck${set ? ` --set ${set}` : ""}: no summary (exit ${r.status}) ${(r.stderr || "").split("\n").filter((l) => !/Deprecation|trace-deprecation/.test(l)).slice(-3).join(" / ")}`); fail++; return null; }
  const m = line.match(/post (\d+)/);
  return m ? +m[1] : 0;
}
const now = posts(null);
if (now != null) ok(now <= MAXPOST, `driveCheck ${TILES.join(" ")}: ${now} bollard places <= ${MAXPOST}`);
if (SELF) {
  const old = posts("drive4=false");
  if (old != null) ok(old > MAXPOST, `self-test: under ?drive4=old the check finds ${old} bollard places > ${MAXPOST} (the old path is caught)`);
}
console.log(fail ? `drive4Check: FAIL (${fail})` : "drive4Check: ok");
process.exit(fail ? 1 : 0);
