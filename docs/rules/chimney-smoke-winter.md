---
status: provisional
added: 2026-12-03
check: `chimneysmoke` (tools/audit/chimneySmokeTest.mjs)
---
**Rule.** Chimney smoke is a winter thing of the city's ONE calendar and costs one draw. It smokes only in the cold
season of the day the city boots with (viewer/seasons/seasonMode.js `SEASON.day`: a heating-degree proxy of Brussels'
mean daily temperature, `coldness(day)` >= 0.25, about 25 October - 10 April; day 200 / summer: none; `?day=` moves it
with the city) and only from flues that exist: the roof kit's clay pots and steel cowls (viewer/roofs/roofPlace.js),
read from the tile's own instances on the main thread. A seeded share of them smokes (seed = a hash of the flue's
position; the shader compares it with the share of the day and hour, so a flue starts / stops smoothly): ~27 % on a
December noon, ~40 % on a January evening, never over `SMOKE.maxShare`. The drawing (viewer/roofs/chimneySmoke.js) is
ONE instanced draw of soft camera-facing puff cards (SMOKE.puffs per flue, at most SMOKE.cap flues, the nearest),
animated entirely in the vertex shader from the time and the flue's seed (rise, the weather's wind drift, wobble, grow,
thin out); the CPU only lists a tile's flues when it loads and gathers the nearest every SMOKE.regather m of travel or on
a tile change, into STATIC instanced buffers with one update range (never DynamicDrawUsage); per frame a few uniforms.
It fades smoothly with distance (170 -> ~300 m; when the cap cuts the gather the fade's end eases inside the farthest
flue kept, never a jump), near the camera, and over 3 s when a tile arrives: nothing pops. Lit by the city's key light
(sun or moon, the side away from it darker) and the sky, with the scene's fog: dim at night, never glowing. No light,
no shadow, no depth write. `?chimneysmoke=0`: none.

**Why.** The owner (2026-12-03): "in winter we need smoke from chimneys ... of course it should be very optimized".
The city had chimneys on every terrace (the roof kit) but nothing came out of them in December. Smoke done naively is
expensive (a particle system per chimney, CPU-updated matrices, sorting, hundreds of draws) and pops (chimneys
appearing at a hard distance, a tile's smoke switching on in view). Tying it to its own calendar would drift from the
city's (summer smoke under leafy trees, the tours' pinned July days changing).
