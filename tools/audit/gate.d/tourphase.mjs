// gate row `tourphase` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "tourphase",
  script: "tools/tour/tourPhaseCheck.mjs",
  args: [],
  guards: "a tour / quick shot capture lands on ONE fixed phase of the TAA's 16-frame jitter / dither cycle (debug/tourPhase.js; the bare winter crowns flagged run to run by the phase the settle ended on), ?crownpin=old the capture before (rule capture-taa-phase, claude/treeround, docs/TOUR.md)",
  deps: ["debug/tourPhase.js", "debug/tour.js", "debug/quick.js", "viewer/upscale.js", "viewer/main.js", "tools/tour/serve.mjs"],
};
