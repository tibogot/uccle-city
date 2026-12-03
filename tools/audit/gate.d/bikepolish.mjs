// gate row `bikepolish` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "bikepolish",
  script: "tools/bike/polishTest.mjs",
  node: ["--import","./tools/heap/register.mjs"],
  args: ["--quiet"],
  guards: "the bike lab's feel polish (claude/bikepolish 2026-12-02; rules bike-ground-fx, bike-ramp-hop, bike-lab-houses): the dust only where the ground throws it (dirt / gravel; concrete a faint grey; asphalt / wood / grass none) from a skid, a 1 m landing and a hard sprint; the skid marks a ribbon laid ON the surface (every corner and middle 1 mm - 3 cm off the ground along its normal on the funbox ramp, the quarter pipe, the hill, the berm's cross slope, the rollers, a kicker's lip, the table's lip; a step breaks the ribbon), the fx pools fixed (2 objects, the same buffers after the 512-quad ring wrapped 8 times, all StaticDraw), a laid quad uploads only itself (update ranges), the slow shader fade (full 10 s, gone by 70 s) with the ring's oldest faded before reuse, <= 20 young collections over 200 000 skidding frames (a settled heap); ?bikedust=0 / ?skids=0 none; the ramp hop: Space at a kicker's lip pops +15..50 cm (0.8 m kicker) / +8..40 cm (0.45 m) over rolling off, less early / late, never lower, clean landings, ?ramphop=old the old flat pop (> +1 m: the rocket); the lab houses: >= 12 houses with front gardens (walls + copings, piers, paths, fences), closed, welded to the ground (bodies >= 0.3 m in, pieces 3-15 cm in, caps 2-20 mm into their support), >= 4 m from every obstacle / spot / challenge step / the drift pad / the dirt line / the street corner / the plaza, solid to the bike, ?labhouses=0 none",
  meta: {
    features: [{ key: "bikedust", type: "on" }, { key: "skids", type: "on" }, { key: "ramphop", type: "old" }, { key: "labhouses", type: "on" }],
    clean: ["debug/bikeSpotFx.js", "viewer/bike/bikeSpot.js", "viewer/bike/bikeSpotMeshes.js"],
  },
};
