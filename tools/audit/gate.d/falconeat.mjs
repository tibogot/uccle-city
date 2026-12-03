// gate row `falconeat` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "falconeat",
  script: "tools/falconEatTest.mjs",
  node: ["--preserve-symlinks", "--import", "./tools/characters/threeHook.mjs"],
  args: ["--quiet"],
  guards: "eat, feed the young, the beak and the clean-up run (rules falcon-eat-feed + falcon-cleanup, claude/falconB3; owner 2026-12-02: 'eat: land with prey, mantle over it, pluck it with the beak, feathers fly, no gore, restores energy', 'feed the young', 'the beak carries small light items', 'clean-up runs: grab cans / bottles, drop them in the bins', 'one at a time'): headless, the game's FalconGame with the gym controller over a flat square and the game's FalconLitter: E perched with a pigeon = the meal (EAT.T s, the mantle and 5 plucks in the pose, the falcon stays, Space hurries it), then released 'eat', the weight gone, the energy + the food's value; E with nothing: the take-off; flying drains the energy, at 0 the stamina capped; landing on the eyrie with prey = the feed (3 morsels, the head turned to each eyas) then the delivery and fam.force('feed'), not at once; the meal camera on a ledge stays outside the wall and low (the browser run's feed camera sat 11 m up on the belfry roof); F on litter below = the swoop, the can in the talons with its weight; holding it no second swoop; G over a bin = in the bin, the round scores; G elsewhere = it lands; the beak's pick standing; a sausage is food (E eats it); CleanupRound pass / fail and its points; the key registry's clean-up mode (F / G / E, the card's litter / bin / EAT / FEED); < 96 B a round of the pure parts (MealRun, ItemField, predictFall, CleanupRound); self-test: ?falconeat=old&falconcleanup=0 fails the eat, energy, feed and keys checks",
  meta: {
    features: [{ key: "falconeat", type: "old", group: "ab" }, { key: "falconcleanup", type: "on", group: "ab" }],
    clean: ["viewer/falconFlight/falconEat.js", "viewer/falconGame/falconItems.js", "viewer/falconGame/litter.js", "viewer/falconFlight/falconGame.js", "viewer/falconFlight/falconStrike.js", "viewer/game/gameKeys.js"],
  },
};
