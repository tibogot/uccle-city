// gate row `wallkey` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "wallkey",
  script: "tools/audit/wallKeyCheck.mjs",
  args: [],
  guards: "a retaining-wall run's look (brick tone / coursed stone) is keyed by the run's lowest end point, not by its first edge in the list: shuffled, reversed and split edges keep every run's look (the old key fails the same test); the Lycee Francais wall's red-brown <-> sand flip in the tour (rule wall-look-stable-key, docs/TOUR.md)",
};
