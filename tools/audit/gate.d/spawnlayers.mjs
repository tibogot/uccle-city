// gate row `spawnlayers` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "spawnlayers",
  script: "tools/audit/spawnLayersCheck.mjs",
  args: ["--quiet"],
  guards: "a full tile prefetched under the boot cover / the play loader starts its other files at its worker request (rule spawn-layers-early, claude/spawn2: they started only when loadTile started, after the parked worker answer: 11-13 s of waits per warm police / falcon boot, the ring done 9-11 s after the cover): main.js's real helper block over stubs (all 11 files once at the request, taken once by loadTile, a TTL with the photo disposed, nothing early after the cover without a loader, early again under a loader; self-test: ?spawn2=old starts nothing early), loadTile takes every file from the early set else starts it, the street-life layer posts a tile's worker layout once, bounded, and addTile uses it",
  timeout: 60,
};
