// SPAWN PART 2 PROBE (claude/spawn2, docs/perf/SPAWN2_2026-12-03.md): one boot's cover -> play and what its tile loads
// waited on, for the A/B of ?spawn2=old vs the default (police / falcon, warm / cold). Fresh tab per boot, page in front.
//   const P = await import("/debug/spawn2Probe.js"); JSON.stringify(await P.run())
// -> spawnAB.js's fields + per full tile load before play: early (ms its files were started before its loadTile),
//    data_at, the waits by label (ms), end (ms after the page start); waitsByLabel = their sums; lastEnd; cacheFix.
import { run as ab } from "./spawnAB.js";
export async function run(opt = {}) {
  const r = await ab(opt);
  const T = globalThis.__tileTrace || { loads: [] };
  const play = r.play ?? Infinity;
  const loads = T.loads.filter((L) => L.end != null && L.end <= play + 50);
  const by = {};
  const tiles = loads.map((L) => {
    const w = {};
    for (const [k, ms] of L.waits) if (k !== "frame") { w[k] = (w[k] || 0) + ms; by[k] = (by[k] || 0) + ms; }
    return { tile: L.name, why: L.why, early: L.early ?? null, data_at: L.got.data ?? null, sl_at: L.got.streetlife ?? null, waits: w, busy: L.busy ?? null, t0: Math.round(L.t0), end: Math.round(L.end) };
  });
  return { ...r, loads: tiles, waitsByLabel: by, waitsTotal: Object.values(by).reduce((a, b) => a + b, 0), lastEnd: Math.max(0, ...tiles.map((t) => t.end)), cacheFix: T.cacheFix || [] };
}
