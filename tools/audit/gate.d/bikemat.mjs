// gate row `bikemat` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "bikemat",
  script: "tools/bike/matTest.mjs",
  node: ["--import", "./tools/heap/register.mjs"],
  args: ["--quiet"],
  guards: "the shared CC0 PBR sets + the bike lab's materials (claude/bikemat 2026-12-03; rule textures-licensed): every texture in viewer/materials/textures/pbr/ has its licence record in pbr.json (official Poly Haven / ambientCG URL, CC0 1.0 + its licence page, authors, download date, metres per repeat, bytes = the file's, <= 2K) and its CREDITS.md line, no stray texture, the sets' download <= budget_mb (10 MB); the calibrated albedos (gain x mean = target, worn asphalt 0.10-0.18 / concrete 0.20-0.40 / dirt 0.10-0.25 / steel F0 0.3-0.7); materialUse.js lists every PBR set, shipped scan and ground cover; the shared module builds its hex / single / triplanar samples and both material mappings in node; ?bikemat=old the old lab path (the library asphalt / paving concrete, woodMat / concreteMat / flat steel); the Material Lab's default the catalogue (shared module, panelUI, the city's time of day), the review lab at ?review=1; self-test: a missing / non-CC0 licence, a stray texture, an over-budget set, a non-official URL are caught",
  meta: {
    features: [{ key: "bikemat", type: "old" }],
    clean: ["viewer/materials/pbrSets.js", "viewer/materials/materialUse.js", "labs/material-catalog.js", "debug/bikeSpotLook.js"],
  },
};
