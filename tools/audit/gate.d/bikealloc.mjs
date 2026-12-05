// gate row `bikealloc` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "bikealloc",
  script: "tools/bike/groundAlloc.mjs",
  node: ["--import", "./tools/heap/register.mjs"],
  args: ["--quiet"],
  guards: "the bike lab's ground lookups allocate nothing (claude/bikealloc, rules bike-lookups-no-garbage + gc-count-minor-best-of): the lab as ridden (createLabProps over the spot's ramped height, surface and puddles, 6 built ramps, bikeEnv's ground query), each lookup (height, height.P, builtTop, env.ground, env.ground.P, spotSurface, spotPaint, spotDustKind, spotWetP and the bikeprops row's combined sample) in a fresh process per variant, new vs ?bikealloc=old: a sha256 of every result over 100 000 points (the ramps + the riding area) the same bit for bit; new <= 2 bytes a sample over the built ramps and <= 10 % of the old over the riding area (floor 1 B) (v8 total_allocated_bytes, the better of two windows; a failed limit re-measured in at most two more processes); the combined sample <= 2 young collections over 2 000 000 samples (minor gc entries read after 30 ms, best of 3 windows); --self-test (the old lookups on both sides) fails the limits",
  deps: ["viewer/bike/bikeAlloc.js", "viewer/bike/bikeSpot.js", "viewer/bike/bikeTerrain.js", "viewer/bike/bikePuddles.js", "viewer/bike/bikeProps.js", "viewer/bike/bikePhysics.js", "viewer/bike/bikeEdges.js", "viewer/bike/bikeEnv.js", "tools/bike/groundAlloc.mjs"],
  meta: {
    features: [{ key: "bikealloc", type: "old", group: "perf", sub: "Garbage (GC)" }],
    clean: ["viewer/bike/bikeAlloc.js"],
  },
};
