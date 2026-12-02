// gate row `biketricks` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "biketricks",
  script: "tools/bike/trickTest.mjs",
  node: ["--import","./tools/heap/register.mjs"],
  args: ["--quiet"],
  guards: "the kid BMX's air tricks + the lab's challenges (claude/biketricks, rule bike-tricks-air; viewer/bike/bikeTricks.js, viewer/bike/bikeChallenge.js): tricks ONLY in the air (every trick key on the ground starts nothing, a press just before the hop waits for it), each trick (tailwhip, barspin, no-hander, tabletop) off the kicker lands clean + scores with the pose back at rest EXACTLY, too little air = sketchy (not finished) never a crash, a flat hop's tailwhip clean or sketchy (the soft fall), a tailwhip asked too late off a 2.2 m drop = a bail with the pose reset at once, the combo x2; no key used twice in one riding state (keyClashes, a made clash found, a remap onto a used key refused), the gamepad's trick buttons free, the tricks air-only; ?tricks=old the placeholder; the whoosh / catch sound hooks (silent); the challenges: each line's start gate from its spot, the street line's steps in order (a wrong edge no step), R = the timer 0 / step 0 / waiting, the best kept (lower time / higher score), trick attack's 60 s; the trick hint from the controls menu's lookup (AZERTY + remaps), no key string in the HUD modules. The rig side (the hands leave + re-catch the grips, no hand through the bars, the frame + bars back at rest, no poke-through of kid and bike mid-trick) is row kida's",
};
