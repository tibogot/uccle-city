// gate row `perf8` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "perf8",
  script: "tools/audit/perf8Check.mjs",
  node: ["--import","./tools/heap/register.mjs"],
  args: ["--quiet"],
  guards: "multi-draw part writes upload only what changed (rule multidraw-write-diff, claude/perf8): over 400 synthetic fleet frames (cars in / out / fading, parts emptied, grows in place and with new buffers) the diff path gives the old path's buffers bit for bit, records, chunks / groups / boxes, sphere, visibility and view + shadow cull lists; three r187's range upload replayed on a GPU mirror equals the CPU buffers every frame; an unchanged part uploads 0 floats and no record, the cull entries are kept, one refresh per set per frame (all four fail on ?perf8=old: --self-test); carFleet.update and MultiStreamPool.commit bracket their writes",
  meta: {
    features: [{ key: "perf8", type: "old", group: "perf", sub: "Garbage (GC)" }],
    clean: ["viewer/multiDraw.js"],
  },
};
