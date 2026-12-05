// gate row `drive5` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "drive5",
  script: "tools/audit/drive5Check.mjs",
  node: ["--import", "./tools/road_audit/register.mjs", "--import", "./tools/heap/register.mjs"],
  args: ["--quiet", "--self-test", "--maxbuilding", "2"],
  guards: "the OSM centre lines kept out of the buildings in the tile's road network (rules centre-line-drawn, centre-line-corridor, car-ways-open; claude/drive5, docs/DRIVECHECK.md round 5; viewer/streets/corridorSnap.js before the road stage): every carriageway test on the drawn alignment (not the PI polygon), a stale residential line through a block moved into the open corridor (the measured carriageway first, junction nodes kept), a building passage / a dead-end alley no car fits / a piece they cut off off the car graph (meta.carOff, carriageway.js notDriven); the helpers on made-up streets, the wiring and ?drive5=old checked, then driveCheck over F4 F1 E3 E6 C5 D5 E8 D9 J4 F6: building places at most 2 (2026-12-05: 42 -> 2, E3 Square Coghen -739.8, -849.5 and J4 Cité du Vert Chasseur 1690.7, -241.4: lane data, not a centre line); self-test: under --set drive5=false the same tiles have more",
  timeout: 900,
  deps: ["viewer/streets/corridorSnap.js", "viewer/streets/carriageway.js", "viewer/traffic/trafficGraph.js", "viewer/tileData.js", "viewer/main.js", "viewer/features.js", "vendor/roads/roadAlignment.js", "tools/road_audit/tile.mjs", "tools/audit/drive5Check.mjs", "tools/audit/driveCheck.mjs", "data/tiles/F4/", "data/tiles/F1/", "data/tiles/E3/", "data/tiles/E6/", "data/tiles/C5/", "data/tiles/D5/", "data/tiles/E8/", "data/tiles/D9/", "data/tiles/J4/", "data/tiles/F6/"],
};
