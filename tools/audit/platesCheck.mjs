// GATE ROW `plates` (claude/nodefix, rule plate-on-mount-along-street): the street-name plates on their mount and along
// the street they name, as the city draws them.
//   A  synthetic: viewer/streetlife/plateFit.js (streetAxisAt / faceToStreet / plateOld / drawnPlates) on a toy doc
//   B  the census (tools/audit/census/plates.mjs) on the owner's tile E6 (Rue Papenkasteel: the wall plate on the hidden
//      Papenkasteel solid) and the worst tiles of the 2026-12-04 census: postGap 0, wallGap 0, facing 0;
//      SELF-TEST: the same tiles with --old (?nodefix=old) must fail (wallGap and facing both over 0)
//   C  the data is current: tools/streetlife/plateFit.mjs --dry on those tiles changes nothing
//   node --import ./tools/road_audit/register.mjs tools/audit/platesCheck.mjs [--quiet]
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(fileURLToPath(import.meta.url), "..", "..", "..");
const QUIET = process.argv.includes("--quiet");
const TILES = ["E6", "E3", "D7", "H7", "E8", "C7"];
let fails = 0;
const ok = (c, what) => { if (!c) fails++; if (!c || !QUIET) console.log(`${c ? "ok  " : "FAIL"} ${what}`); };

// ---- A: synthetic
{
  const PF = await import(pathToFileURL(join(ROOT, "viewer/streetlife/plateFit.js")).href);
  const rd = { nodes: [{ id: "a", x: 0, z: 0 }, { id: "b", x: 100, z: 0 }, { id: "c", x: 0, z: 100 }], roads: [{ id: "r1", a: "a", b: "b", meta: { name: "Rue X" } }, { id: "r2", a: "a", b: "c", meta: { name: "Rue Y" } }] };
  const segs = PF.namedSegments(rd);
  const ax = PF.streetAxisAt(segs, "Rue X", 30, 6, 40);
  ok(ax && Math.abs(Math.abs(ax.ux) - 1) < 1e-9 && Math.abs(ax.d - 6) < 1e-9, "A streetAxisAt: Rue X along x, 6 m off");
  ok(PF.streetAxisAt(segs, "Rue X", 3, 60, 40) === null, "A streetAxisAt: only the street of that NAME (Rue Y is nearer)");
  const [nx, nz] = PF.faceToStreet(ax, 30, 6);
  ok(Math.abs(nx) < 1e-9 && nz < -0.999, "A faceToStreet: parallel to the street, looking at it (-z from z = 6)");
  const sl = { plates: [{ name: "Rue X", x: 1, y: 2, z: 3, nx: 0, nz: -1, mount: "post", tx: -1, tz: 0, fit0: [5, 6, 7, 1, 0, "wall"] }, { name: "Rue X", x: 1, y: 1, z: 1, nx: 0, nz: 1, mount: "wall", drop: true, fit0: [1, 1, 1, 0, 1, "wall"] }] };
  const sk = { posts: [{ x: 1, y: 2, z: 3, yaw: 0, fit0: null }, { x: 9, y: 9, z: 9, yaw: 1, fit0: [8, 8, 8, 0.5] }] };
  ok(PF.drawnPlates(sl.plates).length === 1, "A drawnPlates: a dropped plate is not drawn");
  PF.plateOld(sl, sk);
  ok(sl.plates.length === 2 && sl.plates[0].mount === "wall" && sl.plates[0].x === 5 && sl.plates[0].tx === undefined && !("fit0" in sl.plates[0]) && !sl.plates[1].drop, "A plateOld: plates back as built (wall, spot, no tx, none dropped)");
  ok(sk.posts.length === 1 && sk.posts[0].x === 8 && sk.posts[0].yaw === 0.5, "A plateOld: the added post gone, the turned one back");
}

// ---- B / C: the census on the real tiles, new and old; the data current
const node = (args) => spawnSync(process.execPath, ["--max-old-space-size=3072", "--import", "./tools/road_audit/register.mjs", ...args], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 });
const sumOf = (out) => { const l = out.split("\n").find((s) => s.startsWith("{\"plates\"")); return l ? JSON.parse(l) : null; };
const neu = node(["tools/audit/census/plates.mjs", ...TILES, "--quiet", "--max", "postGap=0,wallGap=0,facing=0"]);
const sN = sumOf(neu.stdout);
ok(neu.status === 0 && sN, `B census ${TILES.join(" ")}: postGap ${sN?.postGap} wallGap ${sN?.wallGap} facing ${sN?.facing} (all 0)`);
if (neu.status !== 0 && !QUIET) console.log(neu.stdout.slice(-3000));
const old = node(["tools/audit/census/plates.mjs", ...TILES, "--quiet", "--old"]);
const sO = sumOf(old.stdout);
ok(sO && sO.wallGap > 0 && sO.facing > 0, `B self-test: ?nodefix=old fails (wallGap ${sO?.wallGap}, facing ${sO?.facing} > 0)`);
const dry = node(["tools/streetlife/plateFit.mjs", ...TILES, "--dry"]);
const last = dry.stdout.trim().split("\n").filter((l) => l.startsWith("{\"sum\"")).pop();
const ch = last ? JSON.parse(last).changed : null;
ok(dry.status === 0 && Array.isArray(ch) && ch.length === 0, `C data current: plateFit.mjs --dry changes ${ch ? ch.length : "?"} of ${TILES.length} tiles`);
console.log(`plates: ${fails ? "FAIL" : "PASS"} (${fails} failed)`);
process.exit(fails ? 1 : 0);
