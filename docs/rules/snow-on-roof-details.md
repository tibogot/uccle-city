---
status: provisional
added: 2026-12-04
check: `xmas3` (tools/audit/xmas3Check.mjs W1)
---
**Rule.** Every material drawn on a roof or a facade's exposed tops takes the weather (cityWeatherize.js `wxMat`): the
facade detail mesh (ridge tiles, hip ribs, cornices, sills, copings, eaves boards) included, its snow range reaching the
ribs' skirted shoulders (0.12-0.4 up). A detail that stays dry on a white roof is a dark line by construction.
`?xmas3=old`: the details dry.

**Why.** The detail material (facades.js `buildingMeshes`) was the one building material without `wxMat`: on the snow
days the roofs were white and every ridge / hip rib kept its dark cap colour (0.72 x the roof's), half buried in the
6-12 cm snow layer: a dark dashed line along every hip (E4 west of the parvis, Saint-Job, day 356). The weather is
uniform-gated: a dry day costs nothing.
