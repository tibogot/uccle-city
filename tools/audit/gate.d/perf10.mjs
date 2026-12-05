// gate row `perf10` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "perf10",
  script: "tools/audit/perf10Check.mjs",
  node: ["--import","./tools/heap/register.mjs"],
  args: ["--quiet"],
  guards: "a stream pool's refresh uploads only the multi-draw chunks that changed (rule pool-chunk-place, claude/perf10): the real Streamer / MultiStreamPool / merged kit pools / MultiDrawSet over 260 refreshes of a synthetic drive (tiles leaving and coming back, props patched): every chunk's instances bit for bit those of ?perf10=old, records the same but firstInstance (= the chunk's place), boxes / groups / sphere / visibility / view + shadow culls the same, chunks inside their region and not overlapping; three r187's range upload replayed on a GPU mirror = the CPU buffers after every refresh; under half of ?perf10=old's floats at <= 1.25 x its writeBuffer calls, the contiguous fall-back on < 10 % of the writes (all fail on ?perf10=old: --self-test); MultiStreamPool.commit and the merged kits' commit pass the copy log",
  meta: {
    features: [{ key: "perf10", type: "old", group: "perf", sub: "Garbage (GC)" }],
    clean: ["viewer/multiDraw.js"],
  },
};
