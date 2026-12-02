// gate row `tilespeed` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "tilespeed",
  script: "tools/audit/tileSpeedCheck.mjs",
  args: ["--quiet"],
  guards: "the tile cache reads back what it stores and never misses silently (rule tile-cache-roundtrip, claude/tilespeed: an empty buffer shared the next one's offset, 6 of 9 police ring tiles were rebuilt on every visit): a node round trip of viewer/tilePack.js, the unreadable blob said + dropped, the miss reason to the page; one worker build per tile (rule tile-request-once: requests join a running untaken build, prefetch / pumpBoot skip tiles in flight, loaded or loading); ?tilepack=old, ?tileonce=old, ?tiletrace=0",
  timeout: 60,
  meta: {
    features: [
      { key: "tilepack", type: "old", group: "streaming", sub: "Boot & loading" },
      { key: "tileonce", type: "old", group: "streaming", sub: "Boot & loading" },
      { key: "tiletrace", type: "on", group: "streaming", sub: "Boot & loading" },
    ],
  },
};