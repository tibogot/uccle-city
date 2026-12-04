// gate row `coplanargap` (claude/smallfix2, rule coplanar-gap-over-overlap): the roof / wall clean-up
// (viewer/coplanarClean.js) judges two same-facing triangles "in one plane" by their gap OVER THEIR OVERLAP, not by the
// other triangle's corners. Before, a large fan triangle tilted 0.1-0.3 deg from its neighbour had its corners 18.6 mm
// off the other's plane (> 6 mm: skipped) while the two lay 1.4 mm apart over 9.16 m2 (Av. Maxime Van Praag 1, F2,
// UrbIS building 1720668): drawn twice, z-fighting.
//   S1-S4 synthetic: two 30 m triangles 0.15 deg apart overlapping (cut; old mode keeps them), the same 2 cm apart
//         (kept: not one plane), two planes crossing over the overlap (kept: the gap over it > 6 mm), touching
//         neighbours on one edge (nothing cut)
//   R1    the real roof triangles of building 1720668 (data/tiles/F2/buildings.bin, as facadeGeom.js reads them): the
//         new cleaner cuts >= 9 m2, the old one 0
//   C1    the census on the BUILT tile F2 (tools/audit/census/zfight.mjs --child, the worker's build through the tile
//         cache): worstRoofs < 2 m2 now, and with BUILD_OVER {"smallfix2":false} (= ?smallfix2=old) >= 5 m2 on 1720668
//         (the census sees the class: the zfight row's worstRoofs ceiling would fail the old code)
//   node --import ./tools/road_audit/register.mjs tools/audit/coplanarGapCheck.mjs [--quiet] [--no-census]
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { coplanarCleaner } from "../../viewer/coplanarClean.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const QUIET = process.argv.includes("--quiet"), NO_CENSUS = process.argv.includes("--no-census");
const fails = [], lines = [];
const tri = (p) => {
  const u = p[1].map((v, k) => v - p[0][k]), w = p[2].map((v, k) => v - p[0][k]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], L = Math.hypot(...n);
  return { p, n: n.map((v) => v / L), area: L / 2 };
};
const run = (tris, so) => { const c = coplanarCleaner({ sepOverOverlap: so }); c(tris.map((t) => tri(t.p.map((q) => q.slice())))); return c.stats; };
// a flat roof plane y = y0 + s * x (s: the tilt), points listed counter-clockwise seen from above (normal up)
const P = (x, z, y0 = 10, s = 0) => [x, y0 + s * x, z];
const up = (a, b, c) => { const t = tri([a, b, c]); return t.n[1] > 0 ? t : tri([a, c, b]); };

{ // S1 a big triangle kept first, a smaller one tilted 0.02 deg from it over their overlap (x 4-26): the big one's far
  // corners ~2 cm off the small one's plane (as Van Praag 1's 18.6 mm), the two within 4 mm over the overlap
  const s = Math.tan(0.02 * Math.PI / 180);
  const big = up(P(-40, -30, 10 - s * 15, s), P(70, -30, 10 - s * 15, s), P(15, 70, 10 - s * 15, s)), small = up(P(4, 0), P(26, 0), P(15, 20));
  const nw = run([big, small], true), od = run([big, small], false);
  lines.push(`S1 tilted 0.02 deg: new cut ${nw.m2.toFixed(1)} m2, old ${od.m2.toFixed(1)} m2`);
  if (!(nw.m2 > 200)) fails.push(`S1 a triangle 0.02 deg off a kept one over its whole area not cut (${nw.m2.toFixed(2)} m2)`);
  if (od.m2 > 0) fails.push(`S1 self-test: the old cleaner cut it too (${od.m2.toFixed(2)} m2): the case does not show the class`);
}
{ // S2 the same overlap 2 cm apart: two planes, not one
  const A = up(P(0, 0), P(30, 0), P(0, 30)), B = up(P(-10, -5, 10.02), P(40, -5, 10.02), P(14, 40, 10.02));
  const nw = run([A, B], true);
  if (nw.m2 > 0) fails.push(`S2 two parallel planes 2 cm apart cut (${nw.m2.toFixed(2)} m2)`);
}
{ // S3 two planes crossing over the overlap (1.5 deg): within 6 mm only along a line, not over the overlap
  const s = Math.tan(1.5 * Math.PI / 180);
  const A = up(P(0, 0), P(30, 0), P(0, 30)), B = up(P(-10, -5, 10 - s * 10, s), P(40, -5, 10 - s * 10, s), P(14, 40, 10 - s * 10, s));
  const nw = run([A, B], true);
  if (nw.m2 > 0) fails.push(`S3 two planes crossing at 1.5 deg cut (${nw.m2.toFixed(2)} m2)`);
}
{ // S4 touching neighbours (one shared edge, slightly tilted): nothing cut
  const s = Math.tan(0.2 * Math.PI / 180);
  const A = up(P(0, 0), P(30, 0), P(0, 30)), B = up(P(30, 0, 10 - s * 30, s), P(30, 30, 10 - s * 30, s), P(0, 30, 10 - s * 30, s));
  const nw = run([A, B], true);
  if (nw.m2 > 0.01) fails.push(`S4 edge neighbours cut (${nw.m2.toFixed(3)} m2)`);
}
{ // R1 the real roof of building 1720668 (F2), as facadeGeom.js analyseBuildings reads it (b.roof.first / count)
  const doc = JSON.parse(readFileSync(path.join(ROOT, "data/tiles/F2/buildings.json"), "utf8"));
  const b = doc.buildings.find((q) => (q.attrs?.BU_ID || "").endsWith("/1720668"));
  if (!b) fails.push("R1 building 1720668 not in data/tiles/F2/buildings.json");
  else {
    const buf = readFileSync(path.join(ROOT, "data/tiles/F2", doc.bin || "buildings.bin")), V = buf.readUInt32LE(0), T = buf.readUInt32LE(4);
    const Pp = new Float32Array(buf.buffer.slice(buf.byteOffset + 8, buf.byteOffset + 8 + V * 12)), I = new Uint32Array(buf.buffer.slice(buf.byteOffset + 8 + V * 12, buf.byteOffset + 8 + V * 12 + T * 12));
    const rt = [];
    for (let t = b.roof.first; t < b.roof.first + b.roof.count; t++) {
      const p = [0, 1, 2].map((q) => { const i = I[t * 3 + q]; return [Pp[i * 3], Pp[i * 3 + 1], Pp[i * 3 + 2]]; });
      const u = p[1].map((v, k) => v - p[0][k]), w = p[2].map((v, k) => v - p[0][k]);
      if (Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) > 1e-9) rt.push(tri(p));
    }
    const nw = run(rt, true), od = run(rt, false);
    lines.push(`R1 Van Praag 1 roof (${rt.length} tris): new cut ${nw.m2.toFixed(2)} m2, old ${od.m2.toFixed(2)} m2`);
    if (!(nw.m2 >= 9)) fails.push(`R1 the Van Praag 1 overlap not cut (${nw.m2.toFixed(2)} m2 < 9)`);
    if (od.m2 > 0.5) fails.push(`R1 self-test: the old cleaner already cut ${od.m2.toFixed(2)} m2`);
  }
}
if (!NO_CENSUS) { // C1 the census on the built tile, both modes
  const census = (over) => {
    const r = spawnSync(process.execPath, ["--max-old-space-size=3072", "--import", "./tools/road_audit/register.mjs", "tools/audit/census/zfight.mjs", "--child", "F2"],
      { cwd: ROOT, encoding: "utf8", env: { ...process.env, BUILD_OVER: JSON.stringify(over) }, maxBuffer: 64 << 20 });
    const line = (r.stdout || "").trim().split("\n").filter((l) => l.startsWith("{")).pop();
    if (r.status !== 0 || !line) throw new Error(`census child F2 exit ${r.status}: ${(r.stderr || "").trim().split("\n").slice(-3).join(" / ")}`);
    return JSON.parse(line).worstRoofs || { m2: 0 };
  };
  const nw = census({}), od = census({ smallfix2: false });
  lines.push(`C1 census F2 worstRoofs: new ${nw.m2} m2${nw.bu ? ` (${nw.bu})` : ""}, ?smallfix2=old ${od.m2} m2 (${od.bu || "-"})`);
  if (!(nw.m2 < 2)) fails.push(`C1 the built F2's worst roof pairs ${nw.m2} m2 >= 2 (bu ${nw.bu})`);
  if (!(od.m2 >= 5 && od.bu === "1720668")) fails.push(`C1 self-test: ?smallfix2=old's worst roof pairs ${od.m2} m2 on ${od.bu} (want >= 5 on 1720668)`);
}
console.log(`${fails.length ? "FAIL" : "PASS"} coplanargap: ${lines.join("; ")}${fails.length ? ": " + fails.join("; ") : ""}`);
if (!QUIET) for (const f of fails) console.log("  " + f);
process.exit(fails.length ? 1 : 0);
