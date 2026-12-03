// gate row `falconstrike` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "falconstrike",
  script: "tools/falconStrikeTest.mjs",
  node: ["--preserve-symlinks", "--import", "./tools/characters/threeHook.mjs"],
  args: ["--quiet"],
  guards: "the falcon's stoop, throttle and visible strike, one prey at a time (rules falcon-stoop-throttle + falcon-strike-visible, claude/falconB1; owner 2026-12-02: 'we hold F and boom the pigeon appears in the falcon hands', 'i cant really see how to dive very fast and straight', 'slowing down and increase his speed in a better and more friendly way', 'it will look strange if we can catch many pigeons at once'): headless, the game's FalconGame with the gym controller over a flat square: Shift + keys only from 400 m dives >= 60 deg straight (heading <= 3 deg), 200 km/h within 12 s, let go at 100 m: no contact, the path rate <= 3 rad/s; the Throttle monotonic, <= rate x dt a frame, eased in, clamped, the carry top; in the game Space 2 s leaves it >= 4 m/s faster and it stays, Q slower; the simple player's strikes: both birds inside the strike camera's frame every frame (a real three.js camera), the pigeon never hidden before the grab nor jumping, grabbed within 0.6 m, the slow motion 0.5-1.3 real s; holding a bird 50 s: no lock, no second catch; G drops it (the event, the fall, the mass back); the PreyHold hook (catch / drop / deliver / any); no allocation (0 GCs on a settled heap: Throttle, StrikeRun, PreyFall, the strike frame); self-test: ?falcondive=old&falconthrottle=old&falconcatch=old fails the stoop, throttle, strike and one-prey checks",
  meta: {
    features: [{ key: "falcondive", type: "old", group: "ab" }, { key: "falconthrottle", type: "old", group: "ab" }, { key: "falconcatch", type: "old", group: "ab" }],
    clean: ["viewer/falconFlight/falconStoop.js", "viewer/falconFlight/falconStrike.js", "viewer/falconFlight/falconGame.js", "viewer/falconGym/gymFlight.js", "viewer/falconFlight/falconCamera.js", "viewer/falconGame/hunt.js", "viewer/falconFlight/falconInput.js", "viewer/game/gameKeys.js"],
  },
};
