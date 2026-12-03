// gate row `tilecachepair` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "tilecachepair",
  script: "tools/audit/tileCachePairCheck.mjs",
  args: ["--quiet"],
  guards: "a browser tile-cache entry's meta and blob live and die together (rule tile-cache-pair, claude/spawn2: the blind LRU bump brought a meta back after another worker's sweep removed its tile, 'meta without its tile' x7 in one falcon boot, read again on every visit and its bytes counted by the sweep; a blob whose meta never landed was outside the cap for ever): the real viewer/tileCache.js over an in-memory Cache API: fill past the cap leaves no orphan and the LRU pairs go, the bump after a racing sweep brings nothing back, meta without tile / old tile without meta / a stale pair / a short or corrupted blob / an unreadable meta are clean misses that remove what is left, a young blob (a write in progress) is kept, the sweep removes orphan blobs, a failed second put leaves nothing, the fixes reach __tileTrace.cacheFix; self-tests: ?spawn2=old leaves the orphan meta after the race and the half entry in place, the old sweep never sees an orphan blob; the committed worker bundle has the code; ?spawn2=old",
  timeout: 60,
  meta: {
    features: [{ key: "spawn2", type: "old", group: "streaming", sub: "Boot & loading" }],
  },
};
