---
status: provisional
added: 2026-11-29
check: `leaves` (tools/audit/leavesCheck.mjs: calendar, field, sawtooth, budget, data rows)
---
**Rule.** The autumn leaves (viewer/leaves/, docs/LEAVES.md) are GPU particles with ONE indirect draw for every leaf
(falling, on the ground, in the piles): one storage buffer of leaf states, a compute pass per pool, the draw count
appended by the compute pass with an atomic (rule indirect-pool's GPU-written exception), no CPU work per leaf (the CPU
writes uniforms: the camera, <= 12 movers, <= 48 crowns, <= 16 piles). A leaf lies only where leaves lie: the leaf field
(leafFieldCore.js) from the overhead map's topmost-solid heights says ground = at the terrain's level (no roofs, car
tops, copings; indoors is never seen from above), more at a step's foot (gutter, kerb, wall, trunk: the EXACT distance to
the step cells, blurred, read bilinear: no raster stair-steps, rule no-saw-tooth-terrain), more under a crown, few on the
carriageway (swept), fewer far from any tree, none on a bank steeper than ~30 deg. No pop: ground leaves dither out and
sink over 19-27 m (falling 32-42 m), grow in over 1 s when the field / the litter / the snow lets them lie, the field's
window has a 4 m soft border; past the cards the ground families keep a texture-free far splat behind a uniform branch
(cityWeatherize.js litterOn). No light added, no DynamicDrawUsage, no shadow cast (the piles' own AO darkens). The
season is the Brussels calendar (1 Oct - 31 Dec; rule xmas-season-date), ?leaves=0 / 1, a features.js row.

**Why.** The owner asked for autumn leaves with physics (2026-11-17, again 2026-11-24): falling by species, lying where
real leaves gather, piles the walker, the cars, the BMX and the falcon kick up. The laptop GPU runs hot and the city is
near its draw / pipeline budget: a second draw a kind, a texture on the ground families (17 sampled textures > WebGPU's
16 on the facade kit, docs/QUICKTEST.md) or CPU-side leaves would cost frames; a rasterized density mask would draw the
12.5 cm overhead grid along every diagonal kerb (the snow layer's saw-teeth of 2026-11-27).
