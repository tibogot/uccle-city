// gate row `bikepuddles` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "bikepuddles",
  script: "tools/bike/puddleTest.mjs",
  node: ["--import", "./tools/heap/register.mjs"],
  args: ["--quiet"],
  guards: "the bike lab's puddles (claude/bikepuddles 2026-12-03; rule bike-puddles): ONE field (viewer/bike/bikePuddles.js) - the shader's puddleField (any arithmetic) equals the physics' / fx' lookup puddleAt on a 5 cm grid over every puddle at 3 water levels (float32 within 0.02), the lab's ground material builds its mask from it and the city's puddle look (surfaceWeather.js puddleLook / PUDDLE_LOOK, whose numbers cityWeatherize.js uses: 5/5), no own positions; every puddle on the ground (<= 5 % under a solid: never on a lip / landing), level (< 4 cm relief), clear on the plaza / pavement, mud on the dirt line, the solids dry; the bike's ground query wet = the water drawn, a hard brake slides x 1.01..1.35 further, deterministic, wetGrip in (0, 0.3]; the splash only from a wheel in the water (0 outside), an entry burst, more a second with speed; wet tracks only after a puddle, outside the water, within the tyre's run (~7.6 m), both wheels, muddy after mud, none on grass, dried by 25 s; a dry ride none; level 0 none; still 2 fx objects (0 meshes for the water); allocation-free on a settled heap (fx <= 20 young collections / 200 000 frames, the bike <= 10 / 60 000 steps); ?bikepuddles=0 no water, no grip change, no fx, no shader node",
  meta: {
    features: [{ key: "bikepuddles", type: "on" }],
    clean: ["viewer/bike/bikePuddles.js", "debug/bikeSpotFx.js", "debug/bikeSpotLook.js"],
  },
};
