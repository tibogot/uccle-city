// gate row `sharedbuilds` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "sharedbuilds",
  script: "tools/audit/sharedBuildsCheck.mjs",
  args: ["--quiet"],
  guards: "materials that differ only by values share their node objects, so three builds their shader once (rule shared-node-builds, claude/spawn3: ~half of a game start's node builds repeated an earlier WGSL, 6-9 s of main thread under the play loader): the city's library copies (materials/shipped.js) share one build key, a call with its own look builds its own; the hero bridges' slot copies and their fading copies share one key with each bridge's AO through aoMap (UV1, the old 0.95 weight); the far-LOD merge bakes two materials sharing their nodes once; and (rule spawn-leaves-placed) the play loader waits for the spawn's ground leaves (leafHold.js leavesPlaced: no field / a field elsewhere = not placed; main.js areaReady bounded by LEAF_HOLD_MAX); self-test: under ?spawn3=old the same checks find the repeats and the leaves hold is off",
  timeout: 120,
  meta: {
    features: [{ key: "spawn3", type: "old", group: "streaming", sub: "Boot & loading" }],
  },
};
