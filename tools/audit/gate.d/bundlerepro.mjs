// gate row `bundlerepro` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "bundlerepro",
  script: "tools/audit/bundleReproCheck.mjs",
  args: ["--quiet"],
  deps: ["tools/build_worker.mjs", "tools/tour/freshBundle.mjs", "viewer/tileWorker.js", "viewer/tileWorker.bundle.js", "tools/audit/bundleReproCheck.mjs"],
  guards: "the tile-worker bundle is the same bytes whatever checkout builds it (rule bundle-same-everywhere, claude/smallfix1: tools/build_worker.mjs run in a worktree wrote \"// ../../uccle-city/tools/worker/node_modules/...\" module comments through the node_modules junction, another __TILE_CODE_HASH than the main checkout's, so tools/merge.mjs committed a \"Rebuild viewer/tileWorker.bundle.js after merging ...\" after nearly every merge): build_worker.mjs only calls freshBundle.mjs buildBundle (one builder) and takes --out; the committed bundle has only repo-relative module comments; in place = a git-archive copy elsewhere on disk = the same copy with CRLF sources (one hash); self-test: esbuild's raw output for the copy has the \"../\" comments, canonical() fixes a junction / absolute comment and CRLF, idempotent; build_worker.mjs --out writes the same bytes and leaves the committed file alone",
  timeout: 240,
};
