// SPAWN A/B PROBE (claude/tilespeed, docs/perf/TILESPEED_2026-11-29.md): one boot's time to play and its tile-cache
// reads, for the quiet-machine A/B of the police spawn (OLD = ?game=police&spawnboot=old&tilepack=old&tileonce=old vs
// the default). Fresh tab per load (rule perf-fresh-tab), page in front. In the page's console (or evaluate_script):
//   const A = await import("/debug/spawnAB.js"); JSON.stringify(await A.run())
// -> { url, freshTab, focus, cover, play, coverToPlay, spawnBoot, spawnHold, spawnTotal, tiles: [{ tile, hit, miss, worker_ms }],
//      hits, misses, dupBuilds }; tools/perf/spawnAB.mjs prints the medians of a set of these.
import { tabInfo } from "./tabLoads.js";
tabInfo();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const gt = (k) => { const r = (globalThis.__gameTimes || []).find((x) => x[0] === k); return r ? r[1] : null; };
export async function run({ maxWait = 240000, settle = 1500 } = {}) {
  const t0 = performance.now();
  let focus = true;
  while (!globalThis.__playAt && performance.now() - t0 < maxWait) { if (!document.hasFocus()) focus = false; await sleep(500); }
  await sleep(settle);
  const play = globalThis.__playAt ?? null, cover = window.__coverAt ?? null;
  const reqs = (globalThis.__tileTrace?.reqs || []).filter((q) => !q.lite && q.req <= (play ?? Infinity));
  const by = new Map();
  for (const q of reqs) { const a = by.get(q.name) || []; a.push(q); by.set(q.name, a); }
  const tiles = [...by].map(([tile, qs]) => {
    const last = qs.filter((q) => q.recv != null).pop() || qs[qs.length - 1];
    return { tile, reqs: qs.length, hit: last.hit ?? null, miss: last.miss ?? null, worker_ms: last.wOut != null && last.wIn != null ? Math.round(last.wOut - last.wIn) : null, why: last.why };
  });
  const police = gt("police spawn (teleport + area, third person)") ?? gt("police spawn (teleport + area)");
  return {
    ...tabInfo(), url: location.search, focus, cover: cover != null ? Math.round(cover) : null, play: play != null ? Math.round(play) : null,
    coverToPlay: play != null && cover != null ? Math.round(play - cover) : null,
    spawnBoot: gt("spawn third person boot"), spawnHold: gt("spawn teleport (+ area)"), spawnTotal: police,
    tiles, hits: tiles.filter((t) => t.hit === true).length, misses: tiles.filter((t) => t.hit === false).length,
    dupBuilds: tiles.filter((t) => t.reqs > 1).map((t) => `${t.tile}x${t.reqs}`).join(" "),
  };
}
