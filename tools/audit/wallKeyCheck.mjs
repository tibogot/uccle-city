// gate row `wallkey` (rule wall-look-stable-key): a retaining-wall run's look (brick tone / coursed stone,
// viewer/streets/retainWalls.js runLooks) does not depend on the order, the direction or the splitting of its edges.
// Synthetic runs: each is built, then shuffled / reversed / split at random points, and must keep its look; the old key
// (the run's first edge, ?walllook=old) is shown to fail the same test (so the test can see the fault it guards).
//   node tools/audit/wallKeyCheck.mjs
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
globalThis.location ??= { search: "" };
const { runLooks } = await import(pathToFileURL(join(ROOT, "viewer/streets/retainWalls.js")).href);
const fails = [];
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
// a run = a polyline of n points (ids unique per run); edges [Ax,Ay,Az,Bx,By,Bz,nx,nz,Aid,Bid]
function makeRuns(nRuns) {
  const runs = [];
  let id = 0;
  for (let r = 0; r < nRuns; r++) {
    const x0 = -2000 + rnd() * 4000, z0 = -2000 + rnd() * 4000, n = 3 + Math.floor(rnd() * 8), pts = [];
    let a = rnd() * 6.28;
    for (let i = 0; i < n; i++) { pts.push([x0 + i * 3 * Math.cos(a), z0 + i * 3 * Math.sin(a), id++]); a += (rnd() - 0.5) * 0.4; }
    runs.push(pts);
  }
  return runs;
}
const edgesOf = (pts) => pts.slice(1).map((p, i) => [pts[i][0], 70, pts[i][1], p[0], 70, p[1], 0, 1, pts[i][2], p[2]]);
function chain(wall) {   // as retainingWalls: runs = edges chained by their vertex ids
  const adj = new Map(); wall.forEach((e, i) => { for (const id of [e[8], e[9]]) { let L = adj.get(id); if (!L) adj.set(id, (L = [])); L.push(i); } });
  const runE = new Int32Array(wall.length).fill(-1); let runs = 0;
  for (let i = 0; i < wall.length; i++) { if (runE[i] >= 0) continue; const st = [i]; runE[i] = runs; while (st.length) { const k = st.pop(); for (const id of [wall[k][8], wall[k][9]]) for (const j of adj.get(id)) if (runE[j] < 0) { runE[j] = runs; st.push(j); } } runs++; }
  return { runE, runs };
}
/** the look of each synthetic run (by its first point's id), for a wall list */
function looks(wall, old) {
  const { runE, runs } = chain(wall), L = runLooks(wall, runE, runs, old), out = new Map();
  wall.forEach((e, i) => { const k = Math.min(e[8], e[9]); const tag = out.get(runE[i]); if (!tag || k < tag.k) out.set(runE[i], { k, look: L[runE[i]] }); });
  const byRun = new Map(); for (const { k, look } of out.values()) byRun.set(k, `${look.kind}:${look.tone}`);
  return byRun;
}
const R = makeRuns(200), base = R.flatMap(edgesOf);
let nextId = 1e6;
function variant(kind) {
  let w = base.map((e) => e.slice());
  if (kind !== "split") for (let i = w.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [w[i], w[j]] = [w[j], w[i]]; }
  if (kind === "reverse") w = w.map((e) => (rnd() < 0.5 ? [e[3], e[4], e[5], e[0], e[1], e[2], e[6], e[7], e[9], e[8]] : e));
  if (kind === "split") w = w.flatMap((e) => { if (rnd() < 0.5) return [e]; const t = 0.2 + rnd() * 0.6, m = [e[0] + (e[3] - e[0]) * t, 70, e[2] + (e[5] - e[2]) * t], id = nextId++;
    return [[e[0], e[1], e[2], ...m, e[6], e[7], e[8], id], [...m, e[3], e[4], e[5], e[6], e[7], id, e[9]]].reverse(); });
  return w;
}
const ref = looks(base, false), refOld = looks(base, true);
const kinds = new Set([...ref.values()]);
if (kinds.size < 4) fails.push(`only ${kinds.size} looks over 200 runs (the hash should spread them)`);
let oldBroke = 0;
for (const v of ["shuffle", "reverse", "split"]) {
  const w = variant(v), now = looks(w, false), old = looks(w, true);
  let diff = 0, diffOld = 0;
  for (const [k, l] of ref) { if (now.get(k) !== l) diff++; if (old.get(k) !== refOld.get(k)) diffOld++; }
  console.log(`${v.padEnd(8)} new key: ${diff} of ${ref.size} runs changed look; old key (first edge): ${diffOld}`);
  if (diff) fails.push(`${v}: ${diff} runs changed look`);
  oldBroke += diffOld;
}
if (!oldBroke) fails.push("the old key never changed under shuffle / split: the test cannot see the fault");
const src = readFileSync(join(ROOT, "viewer/streets/retainWalls.js"), "utf8");
if (!/const look = runLooks\(wall, runE, runs\)/.test(src)) fails.push("retainingWalls does not take its looks from runLooks");
if (/wall\[runE\.indexOf\(r\)\]/.test(src)) fails.push("retainWalls.js still keys a run by its first edge");
for (const f of fails) console.log(`FAIL ${f}`);
console.log(fails.length ? "WALL LOOK: FAIL" : "WALL LOOK: PASS");
process.exitCode = fails.length ? 1 : 0;
