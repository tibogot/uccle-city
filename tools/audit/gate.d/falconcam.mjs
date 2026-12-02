// gate row `falconcam` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "falconcam",
  script: "tools/falconCamTest.mjs",
  args: ["--quiet"],
  guards: "the falcon's chase camera never goes through what is solid (rule falcon-cam-collide, claude/falconfixA; owner 2026-12-02: 'the camera collision might be not so good'): falconCamera.js as cityFlyer.js drives it (the fun params, the steady view, o.colY = the city column's semantics) through a test street: gliding 1.5 m off a 15 m façade, the free look swung out to the street (the boom into the wall), round a building's corner at 2.2 m, into the 5 m gap of a Saint-Job-like tower and pitched wing, low over a row of crowns, under a rail bridge's 5.5 m deck, perched 0.25 m off a wall facing out and facing it, perched on a sill in a window recess (jambs beside it, the façade over it: the boom >= 1 m off the bird; the first boom fell onto its head there in the browser); each 60 Hz frame the lens's 0.2 m sphere in no solid, no jump (< 0.45 m a frame relative to the bird), <= 6 distance reversals (no jitter), the bird in view, at rest on the perch (< 0.1 mm); --old / self (?falconcam=old: the floor-lift camera) fails (the free look: 28 frames in the façade; perched against the wall: 13 frames in it, the bird hidden 175 frames)",
  meta: {
    features: [{ key: "falconcam", type: "old" }],
    clean: ["viewer/falconFlight/falconCamera.js"],
  },
};
