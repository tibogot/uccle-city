// gate row `perf9` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "perf9",
  script: "tools/audit/perf9Check.mjs",
  node: ["--expose-gc", "--preserve-symlinks", "--import", "./tools/road_audit/register.mjs", "--import", "./tools/characters/threeHook.mjs"],
  args: ["--quiet"],
  guards: "falcon lookups once + map points reused (rules falcon-lookups-once, map-points-reused, claude/perf9), new vs ?perf9=old on the real modules over a synthetic 16-tile city: the falcon world's column() (plain + outer) and floor() at 60000 points every field bit for bit, the tile found once a column / a floor (tileAt 1 vs 3 / 2); the boom camera's cast at 4000 casts the same [hard, soft], fewer columns asked; the pigeons (200 birds, 1500 frames, a falcon diving through) the same positions / velocities / states / instance buffers every frame, fewer world.floor calls, less JS a frame (v8 total_allocated_bytes); the minimap + GPS route + markers over 200 redraws the same canvas calls and values in order, less JS a redraw; --self-test: the counts and allocations fail on the old path",
  deps: ["viewer/falconFlight/cityStream.js", "viewer/falconFlight/falconCamera.js", "viewer/falconFlight/pigeons.js", "viewer/map/minimap.js", "viewer/game/mapMarkers.js", "viewer/instMotion.js", "tools/audit/perf9Check.mjs"],
  meta: {
    features: [{ key: "perf9", type: "old", group: "perf", sub: "Garbage (GC)" }],
    clean: ["viewer/falconFlight/pigeons.js", "viewer/map/minimap.js"],
  },
};
