// gate row `leafzfacade` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "leafzfacade",
  script: "tools/audit/leafzCheck.mjs",
  node: ["--import", "./tools/road_audit/register.mjs"],
  args: ["--quiet"],
  guards: "the last facade z-fights the owner saw (claude/leafz; rules strip-merge-whole-span, one-parapet-per-edge, one-buttress-per-spot): the strips' merge finds a cluster from every 8 m along its span (Ch. d'Alsemberg 1033A: a 78 m cornice and a 52 m copy, 22 m2) and matches heights within 6 cm where pieces overlap (two parapet inner faces 5 cm apart, Rue Gabrielle 48), one parapet per stretch of edge in a building and across the tile's solids, one buttress per spot whatever its height (Rue Baron Guillaume Van Hamme 56, 16 m2); synthetic strips / parapets through the real code with ?leafz=old self-tests, and the census on D6 H1 C5 with ?leafz=old must see the three (> 10 m2); the new build's ceiling is the zfight row's worstDetails",
  timeout: 900,
  meta: { features: [{ key: "leafz", type: "old" }] },
};
