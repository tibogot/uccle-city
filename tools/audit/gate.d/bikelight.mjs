// gate row `bikelight` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "bikelight",
  script: "tools/bike/lightTest.mjs",
  node: ["--import", "./tools/heap/register.mjs"],
  args: ["--quiet"],
  guards: "the bike lab's light (claude/bikelight 2026-12-03; rules shadow-fit-bounded + lab-time-of-day): the sun shadow fitted to the lab (viewer/shadowFit.js) - texel <= 4 cm across / <= 9 cm on the ground along the sun at every sun >= 5 deg of a summer + a winter day (the old 90 m box: 32 cm at the winter golden sun), every receiver inside the box and its depth range, the box the stepped sun's alone (bit-identical refits, centre on whole texels, no camera / focus read: no shimmer), bias <= 5 + 3 cm (old 24 + 5 cm), the PCSS filter a shader only (<= 24 taps, no pass, set before any compile); the time of day = the city's Lighting presets + sun (sunDirection, Brussels) for every preset x 3 days, the city's URL params; no light added / removed by a time change (the lamps' 6 pool lights at boot); the twilight lift 0 at every city preset sun, continuous, <= 1.4 EV; 6 lamps >= 2 m off every line, colliders, instanced; ?biketime=old / ?bikeshadow=old / ?bikesky=old the old paths (the old shadow fails the limits)",
  meta: {
    features: [{ key: "bikeshadow", type: "old" }, { key: "biketime", type: "old" }, { key: "bikesky", type: "old" }],
    clean: ["viewer/shadowFit.js", "viewer/shadowPCSS.js", "viewer/twilightEV.js", "viewer/bike/bikeTime.js"],
  },
};
