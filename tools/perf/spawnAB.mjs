// SPAWN A/B MEDIANS (claude/tilespeed, docs/perf/TILESPEED_2026-11-29.md).
// The recipe (quiet machine: tools/perf/preflight.ps1 GREEN / YELLOW, node tools/perf/gpuWatch.mjs start ... stop):
//   for each boot, alternated OLD / NEW, a FRESH tab, page in front (one city tab; browser.lock held):
//     OLD = /viewer/index.html?game=police&spawnboot=old&tilepack=old&tileonce=old    NEW = /viewer/index.html?game=police
//     in the page: const A = await import("/debug/spawnAB.js"); JSON.stringify(await A.run())
//   append each result as one line to a .jsonl file (add "cold": true to a boot on an empty cache key space), then
//   node tools/perf/spawnAB.mjs runs.jsonl           medians per URL (warm boots; the cold ones listed apart)
import fs from "node:fs";
const file = process.argv[2];
if (!file) { console.log("usage: node tools/perf/spawnAB.mjs <runs.jsonl>"); process.exit(2); }
const runs = fs.readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
const med = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const sec = (v) => (v == null ? "-" : (v / 1000).toFixed(1));
const groups = new Map();
for (const r of runs) { const k = `${r.url}${r.cold ? "  (COLD)" : ""}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
for (const [k, rs] of groups) {
  const bad = rs.filter((r) => !r.freshTab || r.focus === false).length;
  console.log(`\n${k}   n=${rs.length}${bad ? `  (${bad} not fresh / not in front)` : ""}`);
  console.log(`  cover->play ${sec(med(rs.map((r) => r.coverToPlay)))} s   spawn hold ${sec(med(rs.map((r) => r.spawnHold)))} s   spawn boot ${sec(med(rs.map((r) => r.spawnBoot)))} s   police spawn ${sec(med(rs.map((r) => r.spawnTotal)))} s`);
  console.log(`  each: ${rs.map((r) => `${sec(r.coverToPlay)}/${sec(r.spawnHold)}/${sec(r.spawnBoot)} hits ${r.hits}/${r.hits + r.misses}`).join("  ")}`);
  const per = new Map();
  for (const r of rs) for (const t of r.tiles || []) { const p = per.get(t.tile) || { h: 0, n: 0, w: [] }; p.n++; if (t.hit) p.h++; p.w.push(t.worker_ms); per.set(t.tile, p); }
  console.log(`  per tile (hits / boots, median worker ms): ${[...per].map(([t, p]) => `${t} ${p.h}/${p.n} ${med(p.w)}`).join(", ")}`);
}
