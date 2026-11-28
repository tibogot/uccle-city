---
status: provisional
added: 2026-11-28
check: `snowedge` (tools/audit/snowEdgeCheck.mjs: the "exposure:" row, a 3 m overhang at 8 angles)
---
**Rule.** A threshold of a stepped field is taken per CELL before it is filtered, never on the filtered field: the
ground's snow cover (viewer/weather/cityWeatherize.js) under eaves, awnings, shop canopies and at facade feet is the
bilinear blend of the 4 nearest overhead cells' own exposure (`expOf` of each cell's height), not the exposure of the
bilinearly filtered height. The shelter under crowns (a smooth field) stays the one filtered fetch. `?snowexp=old`:
the exposure of the filtered height (the zigzag).

**Why.** The go-live check (claude/xmaslive, 2026-11-28, day 350 / 358 at Place Saint-Job) found a saw-tooth zigzag of
bare paving along every shop front and under every awning not aligned with the 12.5 cm overhead grid. Snowfast
(claude/snow2) had replaced the 4 per-cell exposures with one filtered fetch of the base height and `expOf` after it:
a 3 m step blended over one cell and cut 0.25-0.6 m over the pixel puts the edge at 8-20 % of the step, where the
bilinear iso-line hugs the cells' corners, so the edge came out hard (0.6 cm ramp) along a 5-6 cm staircase. The
per-cell blend gives a 10 cm soft ramp the staircase vanishes in. Cost: 4 texel loads instead of one filtered fetch,
only on non-wall pixels inside the 64 m window (the path snowfast replaced; the shelter keeps its single fetch).
The snowedge row measures the 50 % line's wobble against the ramp's width (old 10.3, now 0.52, limit 0.75).
