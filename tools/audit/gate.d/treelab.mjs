// gate row `treelab` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "treelab",
  script: "tools/audit/treeLabCheck.mjs",
  args: [],
  guards: "the Tree Lab catalogue (labs/tree-catalog.js) draws the city's trees through the city's code: the pool, the kit, the species lookup, the shrubs' list, bikeTime, the TAAU pipeline; no lab species copy, no lil-gui, no light made, no DynamicDrawUsage (rule lab-city-path, claude/treeround, docs/TREES.md)",
  deps: ["labs/tree-catalog.js", "labs/tree-lab.html"],
};
