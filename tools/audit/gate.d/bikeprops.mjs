// gate row `bikeprops` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "bikeprops",
  script: "tools/bike/propsTest.mjs",
  node: ["--import", "./tools/heap/register.mjs"],
  args: ["--quiet"],
  guards: "the bike lab's loose props and built ramps (claude/bikeprops 2026-12-03; rules bike-props, bike-build-ramps): the models closed and standing 0..5 mm into the ground; the 14 props (cones, wheelie bins, a football, crates, buckets) settle on the ground, asleep, no jitter at rest (10 s: nothing wakes, nothing moves), woken they sleep again within 3 s with no creep; every kind hit at 4.5 / 6 / 58 km/h never under the ground (the drawn vertices >= -2 cm; a step's edge measured sideways) and settles lying on it; a cone flies, a bin tips and slows the bike a little (5..25 %), the football rolls on, light props cost less than the bin; R puts them home; one fixed pool (the bodies' arrays and the drawn buffers never replaced, <= 10 young collections over 6000 ride-through frames, StaticDraw + an update range per moved item, nothing written while all sleep, 2 meshes for every prop + the ghost); a built ramp enters the bike's ground query (its board top), the bike rides up levels 1 / 2 / 3 at 6 m/s into the air with clean landings, the ramp hop pops at a built lip (+5..60 cm), a side hit at 4 m/s / 58 km/h knocks it over (the pieces never under the ground, settled within 15 s), a cap of 6 (the oldest goes), remove, refused on bumpy ground / a box / a built ramp; the built-ramp ground lookup allocation-free (<= 2 young collections over 2 000 000 samples with 6 ramps up); Enter / Backspace one-shot, listed, no clash (keyClashes empty, not F / J / U / L, M, R, WASD / ZQSD, arrows, Space); features rows; ?bikeprops=0 no prop (the cone posts back) / ?bikebuild=0 building refused",
  meta: {
    features: [{ key: "bikeprops", type: "on" }, { key: "bikebuild", type: "on" }],
    clean: ["viewer/bike/bikeProps.js", "viewer/bike/bikePropsMeshes.js", "debug/bikeProps.js"],
  },
};
