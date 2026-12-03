---
status: provisional
added: 2026-12-03
check: `spawnlayers` (tools/audit/spawnLayersCheck.mjs: main.js's real early-layers helpers over stubs: every file once at the request, taken once, a TTL, nothing early after the boot; self-test ?spawn2=old; loadTile's wiring for each file; the street-life layer's bounded prefetch)
---
**Rule.** What a tile load will wait for is started when the tile is requested, not when its build lands: a full tile prefetched while the boot cover or the play loader is up starts its other files (the street life's worker layout, gardens, plants, stops, furniture, street kit, fuel, two-wheelers, ivy, the street-life doc, the orthophoto) beside its worker build; loadTile takes them once. The early set is bounded (a TTL, the street life at most 16 layouts) and nothing changes after the boot (no cover, no loader: loadTile starts them as before). A layer whose own worker runs one job at a time (the street life) is fed in the order the tiles are wanted, so the spawn's last tile is not queued behind the others at its landing.

**Why.** loadTile started those files at its own start, after the tile worker's answer had waited (parked) for the main thread under the cover / the loader: each ring tile then waited for its gardens' JSON, its photo's decode and its place in the street-life worker's queue (warm police / falcon boots 2026-12-03: 11.4-13.3 s of waits per boot, the ring fully built 9.2-10.8 s after the cover lifted; tilespeed's E4 street life 4.6-8.9 s). Started early: 5.6-7.1 s of waits (all on the start tile under the boot cover, before the lift), the ring built 4.6-7.4 s after the cover. docs/perf/SPAWN2_2026-12-03.md. The time to play did not move: the warm holds are bound by the compile / settle conditions, not the ring.

**Switch.** `?spawn2=old` = as before (with the tile cache's old pair handling).
