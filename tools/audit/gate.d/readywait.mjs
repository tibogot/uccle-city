// gate row `readywait` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "readywait",
  script: "tools/tour/readyWaitCheck.mjs",
  args: [],
  guards: "the quick boot's build wait tells slow-but-progressing from stuck: past the 90 s base limit it waits on only while tiles / compiles / fades progress, up to a 240 s cap; a stuck build still fails at the base limit; the tour's outer limit is over the cap and compare.mjs says stuck vs cap (rule ready-wait-adaptive, docs/TOUR.md)",
};
