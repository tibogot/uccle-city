// gate row `bushtop` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "bushtop",
  script: "tools/audit/bushTopCheck.mjs",
  node: ["--import", "./tools/characters/threeHook.mjs"],
  args: ["--quiet"],
  guards: "every bush is one piece (claude/bushblob, owner 2026-11-29/30 \"green blob doing some psychedelic movement\" in the police + falcon games; rule bush-top-attached): each of the 8 bush shapes built by the vendor's builder as the city builds it, at LOD 0 through the card morph (t1 0 / 0.25 / 0.5 / 0.75 / 0.95) and LOD 1: every card reaches the foot through touching cards (no floating top clump), the silhouette under a top clump >= 0.5 x its width from 8 sides (no ball on a stalk); the bushes' sway reads no camera input and leans <= 35 % of the height at a 20 m/s gust; ?bushtop=old (no neck clumps: the tall / clipped-tall top detached at LOD 1) must fail",
  timeout: 120,
  meta: {
    features: [{ key: "bushtop", type: "old", group: "world" }],
    clean: ["viewer/plants/bushes.js"],
  },
};
