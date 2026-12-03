// gate row `falconalpha` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "falconalpha",
  script: "tools/falconAlphaTest.mjs",
  node: ["--preserve-symlinks", "--import", "./tools/characters/threeHook.mjs"],
  args: ["--quiet"],
  guards: "THE ALPHA (rule falcon-alpha, claude/alpha; owner 2026-12-02: 'the player's falcon leads a small flock of 5-6 young falcons that follow it; when the player lands somewhere, they land too, on nearby perches'): headless, the game's FalconGame with the gym controller over a test town (flat-roofed blocks 8-28 m, 12 m streets, a 46 m tower, a bench stand-in whose top is not drawn), the game's own perch pool and viewer/falconGame/alphaFlock.js read from the game by its leaderFrom: ALPHA.n young (5-6, a constant); a scripted flight (cruise, turns, a stoop and its pull-out low between the blocks, the run in): every young within the formation radius (2 x in the stoop), never closer than 0.8 of their drawn span, the stoop followed with a lag; no young's body inside a block / the tower / the bench at any frame; the leader perched: every young perched ON a drawn top within ALPHA.perchR + 1 m of it, no two on one point; the take-off: every young after the leader by its own delay, all flying 3 s later; a young 80 m behind catches up by flying (no step over 45 m/s, no respawn), one 400 m off is respawned out of sight; the young keep >= 6 m from the leader's strike point; alphaView.js on the real v2p rig: ALPHA.n copies sharing the geometry and ONE juvenile material set, near 5-9k / far 1.8-2.6k triangles, the far eyes not drawn, no light; AlphaFlock.step < 96 B a frame; the start-menu option off by default, none with ?alpha=0; self-tests: a flock trusting an unchecked point (the bench's undrawn top) fails the landing check, ?alpha=0 removes the option",
  meta: {
    features: [{ key: "alpha", type: "select" }],
    clean: ["viewer/falconGame/alphaFlock.js", "viewer/falconGame/alphaView.js"],
  },
};
