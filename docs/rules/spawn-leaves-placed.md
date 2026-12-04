---
status: provisional
added: 2026-12-04
check: `sharedbuilds` (tools/audit/sharedBuildsCheck.mjs, the leaves part: viewer/leaves/leafHold.js leavesState in node: no field / a field elsewhere / a field baked before a tile over the spot came = not placed, a field over the spot baked after it = placed (a far tile does not count), the camera away from the spot / leaves off / failed / no litter = nothing to wait for; main.js areaReady waits for it, asks the weather for the bake, bounded by LEAF_HOLD_MAX past the other conditions; cityLeaves.js / cityWeather.js keep the tile, bake and field times; self-test: under ?spawn3=old LEAF_HOLD is false)
---
**Rule.** Everything drawn round the spawn point is in place before the play loader lifts, including what a system
builds AFTER the tiles from what was loaded at the time (a worker field, a bake round the camera): the hold (main.js
areaReady) waits for a build that started after the last tile it covers came, asks for it if none is coming, and is
bounded so a system that never answers cannot keep the loader up. The autumn ground leaves are one: their field over
the spawn (cityLeaves.js fieldDone: fOrigin / fSize / fieldOk, fieldBakeAt) is a hold condition (`leaves` and
`leafWhy` in `__areaTrace`).

**Why.** The ground leaves are drawn only inside their field (leafSystem.js `inside`), built in a worker from the
weather's overhead bake round the camera and the crowns of the tiles loaded then. A field baked before the spawn's
tiles came has no leaves there; the next bake (every 30 s when only the leaves need it) put them down in front of the
player. Police start, 2026-12-04 frame strip (docs/perf/SPAWN3_2026-12-04.md): the yard's leaves appeared round the car
5-10 s after the cover lifted; on another boot none within 10 s (the pop came later). With the rule: on the ground from
the first frame, the same at 10 s.

**Switch.** `?spawn3=old` = not waited for (as before).
