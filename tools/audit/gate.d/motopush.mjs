// gate row `motopush` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "motopush",
  script: "tools/motoPushTest.mjs",
  args: ["--quiet"],
  guards: "the traffic's motorbikes / scooters pushed by the player's car (rule traffic-moto-push, claude/gamekeys; owner 2026-12-02: 'every vehicle has physics and i can push them except the motorbike'): the real car (carCtl + carEnv) into a stand-in traffic two-wheeler through viewer/drive/carHit.js: a 30 km/h side hit shoves it (> 1 m) and tips it to the bars' angle, the car slowed by the mass ratio; the drawn bike + rider box (cityTwoWheelers.js's rotation + twoLift) never under the road, down = on the road (not floating), the rider's head low; asleep within 4 s, lifted by its rider after TIP.downT and back in the traffic; a 6 km/h nudge only wobbles it; a rear hit takes it down too; a scooter goes further; a 70 km/h hit leaves a wreck; no allocation in the two-wheeler step (sampling heap profiler: 0 B in carHit.js; GCs counted on a settled heap vs the same as cars / a car hit); --old (?motopush=old) fails",
  meta: {
    features: [{ key: "motopush", type: "old" }],
    clean: ["viewer/drive/carHit.js"],
    text: [{ file: "viewer/moto/cityTwoWheelers.js", what: "draws a knocked traffic two-wheeler's lean, lifted", test: (s) => /sim\.state\[i\] === KNOCKED && sim\.tip/.test(s) && /twoLift\(/.test(s) }],
  },
};
