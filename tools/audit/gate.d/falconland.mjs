// gate row `falconland` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "falconland",
  script: "tools/falconLandTest.mjs",
  node: ["--preserve-symlinks", "--import", "./tools/road_audit/register.mjs", "--import", "./tools/characters/threeHook.mjs"],
  args: ["--quiet"],
  guards: "the falcon lands ONLY on what is drawn (rule falcon-land-drawn, claude/falconfixA; owner 2026-12-02: 'it lands on a not visible mesh making it look he's floating'): 4 real tiles (I6 H6 at the game's start, F4 L8 a sample) built by the worker's own code, the city's falcon world over them (the drawn ground and roofs, the façade kit, the lamps, the gardens' stand-ins, the street trees in today's season, Saint-Job's DRAWN LOD0 as its proxy); every perch the pool offers (~5,400: roof edges, chimneys, sills, railings, walls, pillars, lamps, the church's roosts) ON a drawn top within 3 cm at its point and, for a pad, over its whole shape (3,200 edge points: the sill's top face, the handrail's moulded top, the lantern's knob); every touch-down floor (3,600 random points, 900 round the church) on a drawn top within 3 cm (no landing by a roof edge / ridge / step: the grid off one plane; no landing on a bare crown, a trunk, a bench's / hedge's / gate's box, a landmark raster's sloped cell); bare crowns in December give no perch, summer crowns do; a bench stand-in solid with no touch-down, a shelter's slab a landing; self-test + --old (?falconland=old: 12,310 bad: 5,117 perches on bare crowns, 2,261 sill / 242 railing / 504 lamp pad edges in the air, 290 analytic Saint-Job roof edges, 3,304 crown touch-downs, 570 off-plane roof touch-downs) fail",
  timeout: 300,
  meta: {
    features: [{ key: "falconland", type: "old" }],
    clean: ["viewer/falconFlight/cityStream.js", "viewer/falconFlight/cityGymWorld.js", "viewer/falconFlight/falconWorker.js"],
  },
};
