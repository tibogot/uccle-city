// gate row `huddeclutter` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "huddeclutter",
  script: "tools/audit/hudDeclutterCheck.mjs",
  args: ["--quiet"],
  guards: "the falcon clean-up run's bin labels never overlap (claude/smallfix2, rule hud-labels-declutter): viewer/falconGame/hudDeclutter.js on ~99k two-bin layouts (offsets 0-160 px, both priorities, short / long texts, the screen's edges): no two shown labels overlap, the hot bin's label always shown, a label hidden only when both its slots are blocked; the old under-the-ring layout must overlap in the sweep (self-test); litter.js wires it unless ?smallfix2=old",
  timeout: 120,
  meta: { features: [{ key: "smallfix2", type: "old" }] },
};