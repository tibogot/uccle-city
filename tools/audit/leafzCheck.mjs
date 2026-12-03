// GATE ROW `leafzfacade` (claude/leafz, rules strip-merge-whole-span, one-parapet-per-edge, one-buttress-per-spot): the
// last facade z-fights the owner saw (Chaussee d'Alsemberg 1033A, Rue Gabrielle 48, Rue Baron Guillaume Van Hamme 56).
//   S  synthetic strips through viewer/facadeGeom.js emitStrips (the real code): a 52 m piece lying on the south end
//      of a 78 m cornice merges into it (the merge's index held a cluster at its seed's two ends and middle only: a
//      piece whose middle lay > 8 m from those never met it); two parapet inner faces over one edge, the same top,
//      bottoms 5 cm apart, merge; pieces that only touch keep their own heights; ?leafz=old (whole = false) fails both
//   P  oneParapetPerEdge: one parapet per stretch of edge (the longest kept, a shorter one cut to what is free), in
//      one building and across the tile's buildings (two solids of one house); parapets in other planes / heights kept
//   C  the census (tools/audit/census/zfight.mjs, the real tiles through the gate tile cache) on D6 H1 C5 with
//      BUILD_OVER {"leafz":false} (= ?leafz=old): the worst building's detail pairs must be > 10 m2 (the detector's
//      self-test: it sees the three); the new build's ceiling is the `zfight` row's (worstDetails=2)
//     node --import ./tools/road_audit/register.mjs tools/audit/leafzCheck.mjs [--quiet] [--no-census]
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const quiet = process.argv.includes("--quiet"), noCensus = process.argv.includes("--no-census");
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; if (!c || !quiet) console.log(`${c ? "ok  " : "FAIL"} ${msg}`); };
const G = await import(pathToFileURL(path.join(ROOT, "viewer/facadeGeom.js")).href);

// ------------------------------------------------------------------ S: the strips' merge
{
  const strips = (whole, list) => {
    const S = list.map((s) => ({ ...s })), D = { position: [], normal: [], color: [] }, stats = { stripMerged: 0, stripJoins: 0 };
    G._test.emitStrips(D, S, stats, true, whole);
    return G._dbg.strips;
  };
  // the Alsemberg 1033A cornice: the edge (-1244.57, 566.50) -> (-1215.16, 493.68), a 52 m piece on its south end
  const n = [-0.9272, -0.3745], cu = (ax, az, bx, bz, y = 73.79, h = 0.3) => ({ kind: "cu", ax, az, bx, bz, y, h, d: 0.06, off: 0, nx: n[0], nz: n[1], col: [0.5, 0.5, 0.5] });
  const long = cu(-1244.57, 566.50, -1215.16, 493.68), part = cu(-1234.73, 542.15, -1215.16, 493.68);
  const a = strips(true, [long, part]), b = strips(false, [long, part]);
  ok(a.length === 1, `S1 a 52 m piece on a 78 m cornice merges into it: ${a.length} strip(s) (?leafz=old: ${b.length})`);
  ok(b.length === 2, `S1 self-test: the old index leaves the two overlapping (${b.length})`);
  // 9 short pieces along one 60 m edge, in any order: one strip
  const pieces = []; for (let k = 0; k < 9; k++) { const t0 = k * 6.5, t1 = t0 + 7; pieces.push(cu(-1244.57 + 0.374 * t0 * 1.0, 566.50 - 0.927 * t0, -1244.57 + 0.374 * t1, 566.50 - 0.927 * t1)); }
  const c = strips(true, [long, ...pieces.reverse()]);
  ok(c.length === 1, `S2 a long cornice + 9 overlapping pieces anywhere along it: ${c.length} strip(s)`);
  // Gabrielle 48: two parapets' inner faces, the same top, bottoms 5 cm apart (two flat regions under one edge)
  const pi = (ax, az, bx, bz, h) => ({ kind: "pi", ax, az, bx, bz, y: 105.217, h, d: 0.25, off: -0.25, nx: -0.9768, nz: 0.214, col: [0.3, 0.3, 0.3], mask: "b" });
  const p1 = pi(720.94, -1656.49, 718.14, -1669.27, 0.917), p2 = pi(720.94, -1656.49, 719.6, -1662.62, 0.967);
  const d1 = strips(true, [p1, p2]), d2 = strips(false, [p1, p2]);
  ok(d1.length === 1, `S3 two parapet inner faces over one edge (h 0.92 / 0.97 m) merge: ${d1.length} (?leafz=old: ${d2.length})`);
  ok(d2.length === 2, `S3 self-test: the old height key leaves them apart (${d2.length})`);
  // a terrace stepping down a street: pieces that only touch keep their own heights / sections
  const t1 = cu(0, 0, 0, 8, 10, 0.3), t2 = cu(0, 8, 0, 16, 10.04, 0.34);
  t1.nx = t2.nx = 1; t1.nz = t2.nz = 0;
  const e = strips(true, [t1, t2]);
  ok(e.length === 2 && Math.abs(e[0].y - e[1].y) > 0.03, `S4 touching pieces of two heights stay two (${e.length}, y ${e.map((s) => s.y).join(" / ")})`);
}

// ------------------------------------------------------------------ P: one parapet per stretch of edge
{
  const P = (ax, ay, az, bx, by, bz, h = 0.9, nx = 1, nz = 0) => ({ A: [ax, ay, az], B: [bx, by, bz], nx, nz, h, t: 0.25 });
  const one = G.oneParapetPerEdge([P(0, 10, 0, 0, 10, 13), P(0, 9.95, 0, 0, 9.95, 6.3)]);
  ok(one.length === 1 && Math.abs(one[0].B[2] - 13) < 1e-6, `P1 a parapet inside a longer one over the same edge: ${one.length} kept`);
  const part = G.oneParapetPerEdge([P(0, 10, 0, 0, 10, 10), P(0, 10, 6, 0, 10, 14)]);
  const rest = part.find((q) => q.A[2] > 9);
  ok(part.length === 2 && rest && Math.abs(rest.A[2] - 10) < 1e-6 && Math.abs(rest.B[2] - 14) < 1e-6, `P2 a partial overlap keeps only the free run (10 -> 14 m): ${part.map((q) => `${q.A[2].toFixed(1)}-${q.B[2].toFixed(1)}`).join(", ")}`);
  const high = G.oneParapetPerEdge([P(0, 10, 0, 0, 10, 10), P(0, 9.66, 0, 0, 9.66, 9.5)]);
  ok(high.length === 1, `P3 a lower region's parapet inside the other's height band (34 cm lower) goes: ${high.length}`);
  const apart = G.oneParapetPerEdge([P(0, 10, 0, 0, 10, 10), P(0.3, 10, 0, 0.3, 10, 10), P(0, 13, 0, 0, 13, 10), P(0, 10, 0, 0, 10, 10, 0.9, -1, 0)]);
  ok(apart.length === 4, `P4 parapets 30 cm apart, 2 m higher or facing the other way are all kept: ${apart.length}`);
  const tile = { grid: new Map() }, first = G.oneParapetPerEdge([P(0, 10, 0, 0, 10, 13)], {}, tile);
  for (const q of first) G.parapetDrawn(tile, q);
  const second = G.oneParapetPerEdge([P(0, 10.05, 2, 0, 10.05, 8)], {}, tile);
  ok(second.length === 0, `P5 a second solid's parapet over a drawn one (the tile index): ${second.length} kept`);
}

// ------------------------------------------------------------------ C: the census sees the three on the old build
if (!noCensus) {
  const r = spawnSync(process.execPath, ["--import", "./tools/road_audit/register.mjs", "tools/audit/census/zfight.mjs", "D6", "H1", "C5", "--jobs", "3", "--quiet", "--max", "worstDetails=10"],
    { cwd: ROOT, encoding: "utf8", env: { ...process.env, BUILD_OVER: JSON.stringify({ leafz: false }) }, timeout: 900000 });
  const line = (r.stdout || "").split("\n").find((l) => /^(PASS|FAIL) zfight/.test(l)) || "";
  const wd = +((line.match(/worstDetails ([\d.]+)/) || [])[1] ?? NaN);
  ok(r.status === 1 && wd > 10, `C1 self-test: ?leafz=old's worst building on D6 H1 C5 has ${wd} m2 of detail pairs (> 10: the census sees Alsemberg 1033A / Gabrielle 48 / Van Hamme 56)`);
}

console.log(`${fails ? "FAIL" : "PASS"} leafzfacade: ${fails} failure(s)`);
process.exit(fails ? 1 : 0);
