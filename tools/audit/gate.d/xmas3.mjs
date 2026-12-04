// gate row `xmas3` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "xmas3",
  script: "tools/audit/xmas3Check.mjs",
  node: ["--import", "./tools/road_audit/register.mjs"],
  args: ["--quiet"],
  guards: "claude/xmas3 (?xmas3=old: both old paths): the ridge / hip ribs' shoulders reach 2 cm into their own roof faces (rule rib-shoulders-reach-roof: synthetic gables / hips 15-60 deg, every rib of E4 + I6 0 floating, the old fixed section floating on ~80 % of them as self-test) and the facade details take the weather (rule snow-on-roof-details: the dark DASHED line along the hips on the snow days); the Christmas market chalets' bodies baked as shelter, their roofs solid (rule market-stalls-shelter: the bare cobbles along the chalet fronts on the snow days; the old furniture list takes none as self-test)",
  timeout: 300,
  meta: { features: [{ key: "xmas3", type: "old" }] },
};
