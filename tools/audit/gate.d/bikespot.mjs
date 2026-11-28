// gate row `bikespot` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "bikespot",
  script: "tools/bike/spotTest.mjs",
  node: ["--import","./tools/heap/register.mjs"],
  args: ["--quiet"],
  guards: "bike lab 2, the BMX spot (viewer/bike/bikeSpot.js + bikeSpotMeshes.js, debug/bikeSpot.js; debug/bikeLab.html, ?lab=old the old lab): every mesh of the lab builds in node; every obstacle / furniture mesh closed (each edge shared by two faces: no hollow mesh); every piece on the ground or on its support (nothing floats > 2 cm); the solids' drawn tops = the ridden height (within the 12 mm bevels); the ground pieces never coplanar (far grid cut out under the fine grid, solid tops >= 1 cm over the ground, the fine border level); a scripted rider clears every obstacle: funbox + rail grind, quarter pipe up and back, ledge grind, manual pad, stair block + handrail grind, both wooden kickers over their gaps, a pump-track lap, the table jump, the whoops, the hill, the drift pad; every spot level and clear; (round 3, rule bike-drop-off-rolls-on) drop-offs 0.3-1.2 m at 1.5-7 m/s never crash, a frontal face over the axle still does, the hop works on ramps, landings / pumping / the drift as tuned, the skid marks in the ground plane, the dust soft, the houses detailed (claude/bikelab2); the grind HUD's key hint from the controls menu's lookup (player's layout + remaps; claude/kidposture, rule hud-keys-from-menu)",
};
