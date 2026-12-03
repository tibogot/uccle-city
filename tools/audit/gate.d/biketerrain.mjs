// gate row `biketerrain` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "biketerrain",
  script: "tools/bike/terrainTest.mjs",
  node: ["--import", "./tools/heap/register.mjs"],
  args: ["--quiet"],
  guards: "the bike lab's terrain + dressing (claude/biketerrain 2026-12-03; rule bike-terrain-one-field): ONE height field - the drawn ground grid's vertices are terrainH (float32) and the bike's ground query the same function; between the vertices the drawn triangles within 2 cm of the ridden height along every riding line (the jump line's kinks on the grid's 0.25 m lines); the fine grid's border level (no crack with the far grid); 0 under every solid, bench, the street corner and the props' strip; the plaza's verge soft (4-5 cm, < 15 %); scripted rides with a snag watch: the jump line at 24 km/h (airs, no bail) and rolled at 11 km/h, laps of the jump loop (both 1.3 m berms, > 1 m/s), the rollers pumped, the bump trail into the bowl and out, the bowl across, up the north bank, both DIY kickers (airs); every dressing piece's feet 0-12 cm into the ground, level footprints, a collider per standing item; the weed clumps (150-420) off every line; the timed lines' gates on unchanged ground; <= +10 draws, < 260 000 merged triangles; no more garbage than the flat lab (+50 %); ?biketerrain=old flat, no dressing, the old fence / spots (a child process); self-test: a ridden-only bump, a lifted tyre, a gate on a slope caught",
  meta: {
    features: [{ key: "biketerrain", type: "old" }],
    clean: ["viewer/bike/bikeTerrain.js", "debug/bikeDressLook.js", "debug/bikeSpotLook.js", "viewer/bike/bikeSpotMeshes.js", "viewer/bike/bikeSpot.js"],
  },
};
