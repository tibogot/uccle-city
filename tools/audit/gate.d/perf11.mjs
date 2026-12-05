// gate row `perf11` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "perf11",
  script: "tools/audit/perf11Check.mjs",
  node: ["--expose-gc", "--preserve-symlinks", "--import", "./tools/road_audit/register.mjs", "--import", "./tools/characters/threeHook.mjs"],
  args: ["--quiet"],
  guards: "per-frame scratch (rule per-frame-scratch, claude/perf11), new vs ?perf11=old on the real modules, each part in fresh processes: the trams' pose (tramline makeTramPoser / makeYAlong -> tramPose / tramPoseReuse on the real T3000 layout) through tram2Model's fleet, instMotion put, the park fence's step on the real plan (with its band test = the old hypot test at 200000 spheres, edges included), a cell-culled mesh's per-pass lists, the ivy columns and the walker's instance boxes: every result the same bit for bit over hundreds of frames, and less JS allocated (v8 total_allocated_bytes); --self-test: the allocation checks fail on the old path",
  deps: ["viewer/tramline.js", "viewer/tramModel.js", "viewer/tram2Model.js", "viewer/tramSched.js", "viewer/instMotion.js", "viewer/parkFence.js", "viewer/parkFenceLayout.js", "viewer/cellCull.js", "viewer/plants/cityIvy.js", "viewer/character/boxRing.js", "viewer/character/cityHook.js", "data/parkfence/parkfence.json", "models/tram2/t3000.json", "tools/audit/perf11Check.mjs"],
  meta: {
    features: [{ key: "perf11", type: "old", group: "perf", sub: "Garbage (GC)" }],
    clean: ["viewer/tram2Model.js", "viewer/parkFence.js", "viewer/cellCull.js", "viewer/instMotion.js"],
  },
};
