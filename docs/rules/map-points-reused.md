---
status: provisional
added: 2026-12-04
check: `perf9` (tools/audit/perf9Check.mjs part 4: the minimap's draw with the GPS route and markers overlay on a recording 2D context over 200 redraws, every canvas call and value the same in the same order new vs ?perf9=old; JS allocated per redraw lower; `--self-test` fails on the old path) + `allocbudget`
---
**Rule.** A point mapping called per drawn point on a per-frame canvas path writes into one reused `[X, Y]` and returns it; the caller reads both values at once (`const q = map(x, z), X = q[0], Y = q[1]`) before the next call and never keeps the array. The minimap's overlay `toScreen` (viewer/map/minimap.js) and the full map's mapping in viewer/game/mapMarkers.js drawFull follow it; a value that is stored (a tram's last position in `trams.drawn`) still gets its own array. The arithmetic is unchanged, so every canvas call gets the same numbers. `?perf9=old` keeps a new array per point.

**Why.** The perf8 audit (docs/perf/AUDIT_2026-12-04.md row 10): the minimap redraws about every frame while driving, and its toScreen returned a new `[X, Y]` for every street label, tram, landmark, marker and GPS route point (~400 on a long route), through a callback passed to the overlay (not inlined, so the arrays were really made): ~19 KB a redraw.
