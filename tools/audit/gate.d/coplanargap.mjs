// gate row `coplanargap` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "coplanargap",
  script: "tools/audit/coplanarGapCheck.mjs",
  node: ["--import", "./tools/road_audit/register.mjs"],
  args: ["--quiet"],
  guards: "the roof / wall clean-up (viewer/coplanarClean.js) judges 'one plane' by the gap over the overlap, not at the other triangle's corners (claude/smallfix2, rule coplanar-gap-over-overlap): synthetic tilted / parallel / crossing / edge-neighbour pairs (the old corner test as a self-test), the real roof of Av. Maxime Van Praag 1 (F2, 1720668: 9.16 m2 cut, old 0), and the census on the built F2: worstRoofs 0 now, 9.16 m2 on 1720668 with ?smallfix2=old",
  timeout: 600,
  meta: { features: [{ key: "smallfix2", type: "old" }] },
};