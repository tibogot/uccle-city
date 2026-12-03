// gate row `gamekeys` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "gamekeys",
  script: "tools/audit/gameKeysAudit.mjs",
  args: ["--quiet"],
  guards: "one key registry per game state (rule game-keys-whitelist, claude/gamekeys; owner 2026-12-02: a stray key turned the falcon game into a Villo ride, and the police car changed): viewer/game/gameKeys.js's capture guard + dev-key dispatcher on a stand-in window, every key of a QWERTY and an AZERTY keyboard (plain + Shift) in free roam, the police game, the falcon (free + a ring course) and the kit demo: in a game no dev switch fires (B moto, K scooter, V Villo, E take a Villo), only the game's keys reach the city and all of them do (ZQSD on an AZERTY), '?' = the game's controls card (AZERTY Shift + KeyM never opens the map), the police car never gets R (reset) / G (debug); the controls card = the keys the state lets through, the HUD line in the player's layout, the kit shows them; every keydown listener in viewer/ classified, B / K / V tested nowhere but the registry; --old (?gamekeys=old) fails",
  meta: {
    features: [{ key: "gamekeys", type: "old" }],
    text: [{ file: "viewer/main.js", what: "installs the key guard before any other key listener", test: (s) => /^installKeyGuard\(\); setBootGame\(params\.get\("game"\)\);/m.test(s) }],
  },
};
