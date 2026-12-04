// gate row `perf8traffic` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "perf8traffic",
  script: "tools/audit/perf8TrafficCheck.mjs",
  node: ["--import","./tools/road_audit/register.mjs"],
  args: ["--quiet"],
  guards: "traffic lane projection without boxing (rule traffic-project-flat, claude/perf8): the cell hash keys one to one and V8 Smis over every cell of the city (old >= 2^31: --self-test), projectInto = the old callback project bit for bit and in order at 4000 points over I6 I5 H6 J6, the traffic sim on I6 (parked cars, a moving box, a disc, 60 s) identical new vs ?perf8=old, the sim's obstacle projection goes through the flat hit buffer",
  meta: {
    features: [{ key: "perf8", type: "old", group: "perf", sub: "Garbage (GC)" }],
    clean: ["viewer/traffic/trafficWorld.js"],
  },
};
