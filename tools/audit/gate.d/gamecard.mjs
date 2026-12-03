// gate row `gamecard` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "gamecard",
  script: "tools/christmas/gameCardCheck.mjs",
  args: ["--quiet"],
  guards: "the falcon game's loading card matches the season it renders (owner 2026-12-03 'switch to a winter card', rule game-card-matches-season, claude/wintercard): for dates across the year (Brussels instants, the go-live midnights) and the overrides (?day= / ?xmas= / ?season= / ?wx= / ?snowsched=old / ?weather=old) viewer/loader/seasonCard.js picks stjob (summer) / stjob_xmas (the Christmas season, dry: 1-14 Dec, 27 Dec - 6 Jan) / stjob_snow (the snow schedule's 15-26 Dec or a snowy ?wx=), the same answer as seasonMode + snowSchedule (what the game starts with); the three cards (.avif + .jpg) exist, the .jpg 1920 x 1080, each <= 310 kB; the play loader resolves every still through cardStill, the falcon game asks for stjob on the kit start and the ?game=falcon boot; self-test: ?cardseason=old (July always) disagrees with a December game",
  timeout: 30,
  deps: ["viewer/loader/", "viewer/seasons/", "viewer/christmas/xmasDate.js", "viewer/falconGame/falconGameDef.js", "viewer/game/kit.js", "viewer/main.js", "tools/christmas/gameCardCheck.mjs"],
  meta: {
    features: [{ key: "cardseason", type: "old" }],
  },
};
