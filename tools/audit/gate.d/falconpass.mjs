// gate row `falconpass` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it): rules falcon-passages-open, open-doors-pass (claude/collide3)
export default {
  name: "falconpass",
  script: "tools/audit/falconPassCheck.mjs",
  node: ["--preserve-symlinks", "--import", "./tools/road_audit/register.mjs", "--import", "./tools/characters/threeHook.mjs"],
  args: ["--quiet"],
  guards: "the falcon flies in where a landmark is drawn open (owner playtest 2026-12-04: blocked at Stalle's open west door, could not fly down into the Calevoet underpass): tiles D5 / D6 built by the worker's own code, the city's falcon world (cityStream.js) with each passage's LAYERED proxy (passages.js, falconWorker.js layerCells) and the gym's sphereHit (r 0.35): the sphere flown 12 m out through Stalle's west door into the nave (0 contacts), a floor in the nave = the drawn floor, the wall beside the door still stops it; the sphere from the street down the underpass's east stairs, along the corridor, up the west stairs to the street (0 contacts), the corridor's floor / soffit as floor / ceiling, the street over the corridor still a floor; every walker hero (heroColliders.js HERO_ROOTS) has a falcon proxy; self-test: ?collide3=old fails all three",
  timeout: 300,
  deps: ["viewer/falconFlight/", "viewer/character/world.js", "viewer/underground/underpass.js", "viewer/heroColliders.js", "viewer/rail/", "models/stalle/", "models/underpass/", "data/tiles/D5/", "data/tiles/D6/", "tools/gate/tileBuild.mjs", "tools/mesh_audit/glb.mjs"],
  meta: {
    features: [{ key: "collide3", type: "old" }],
    clean: ["viewer/falconFlight/passages.js", "viewer/falconFlight/cityStream.js", "viewer/falconFlight/falconWorker.js"],
  },
};
