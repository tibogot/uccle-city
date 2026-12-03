// gate row `chimneysmoke` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "chimneysmoke",
  script: "tools/audit/chimneySmokeTest.mjs",
  node: ["--import", "./tools/characters/threeHook.mjs"],
  args: ["--quiet"],
  guards: "winter chimney smoke (owner 2026-12-03 'in winter we need smoke from chimneys ... very optimized', rule chimney-smoke-winter, claude/chimney): smoke only in the cold season of the city's one resolver (seasonMode SEASON.day: none on day 200 / ?day=200 in December / ?season=summer / June-August, smoke on the real December days, January, February, November), ?chimneysmoke=0 none; the share (a December noon 22-36 %, a January evening more, never over maxShare, July 0), the candidates the seeded share of the roof kit's pots / cowls (deterministic per position); the gather keeps at most SMOKE.cap flues, the nearest, within gatherR >= the fade's end + 40 m (fade <= 350 m, >= 80 m wide), cap x puffs <= 6400 cards; start() adds ONE mesh (transparent, no depth write, no shadow, no light), static instanced buffers uploaded through one update range over the live count, frames between gathers touch no buffer, a gather after SMOKE.regather m, an empty gather hides the mesh; ?chimneysmoke=0 / day 200: nothing added; no DynamicDrawUsage / light in chimneySmoke*.js, cityRoofs hands the tiles over, main.js starts it; self-test: cap 100 000, smoke in July, an injected DynamicDrawUsage and a gather without the cap are each caught",
  timeout: 60,
  deps: ["viewer/roofs/chimneySmoke.js", "viewer/roofs/chimneySmokePlan.js", "viewer/roofs/cityRoofs.js", "viewer/seasons/seasonMode.js", "viewer/christmas/xmasDate.js", "viewer/main.js", "tools/audit/chimneySmokeTest.mjs"],
  meta: {
    features: [{ key: "chimneysmoke", type: "on" }],
    clean: ["viewer/roofs/chimneySmoke.js", "viewer/roofs/chimneySmokePlan.js"],
  },
};
