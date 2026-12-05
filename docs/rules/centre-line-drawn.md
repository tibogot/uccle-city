---
added: 2026-12-05
check: `drive5` (tools/audit/drive5Check.mjs: roadArc inside a PI corner, the band on the drawn alignment, driveCheck over the round-5 tiles, self-test `--set drive5=false`) and `drivecheck` (`building=` pin)
---
**Rule.** Every test that asks "is this the carriageway / where does the road run" over ground UrbIS does not measure
(the OSM band of viewer/streets/carriageway.js: the garden pieces, the LiDAR trees, the street props, the drive census's
centre lines) walks the road the engine DRAWS: its alignment through the road's PIs (vendor/roads/roadAlignment.js
fitAlignment with the authored radii, viewer/streets/corridorSnap.js `roadArc`), never the PI polygon itself. On a road
the street model covers, its axis stands for the street only where the model measured it (CONF M / D / X, or measured
ground under it); over unmeasured ground the engine's strip from the tile's own road is the street. `?drive5=old`: the
PI polygon (roads.centreArcs unset). One exception: carriageway()'s full band (not lanesOnly) keeps the PI polygon IN
ADDITION to the drawn line (nearest() reads the drawn line alone): the street-model lanes of an unmeasured street
follow its OSM polyline (data/roads/network.json), and with the drawn line alone they read as off the street at every
bend (streetlanes carriage 105 -> 138 m). The driven band (lanesOnly: the furniture move, the census's depth) is the
drawn line alone.

**Why.** roads.json holds a road as points of intersection (pipeline/build_roads.py pis_from_polyline: the OSM line
simplified, a corner radius per vertex); the engine fits tangents and arcs that cut every corner by R (sec(D/2) - 1),
10.4 m at a right-angled 25 m bend. The band and the census walked the corners, on the outside of every bend, through
the houses there: the drive census of 2026-12-05 counted 11 "car meets a building" places that were only that (C5 Rue de
la Magnanerie, D5 Rue Rittweger, E8 / D9 Rue de la Cueillette, J4 Av. du Vert Chasseur: the drawn road clear, the PI
polygon 12-23 m in the footprints), and the gardens / trees on a bend's outside were judged against a road that is not
there.

**How to apply.** A new consumer of the OSM road lines takes `roadArc(r, N)` (or carriageway(), which does when
roads.centreArcs is set by the tile worker), not `[a, ...pts, b]`. The PI polygon is the engine's INPUT, not a line on
the ground.
A sampled line is dense (every `step` m), straight roads included: a test over its points must see a long road's middle,
not only its ends (J6 Chaussee de Waterloo, 2026-12-05: a two-point road walked end to end along the facades).
A census that reads the tile's raw roads.json (tools/audit/census/roadBumps.mjs) applies the worker's own
fixCentreLines first when the built tile has roads.centreArcs: a stretch the build moved out of the buildings is walked
where it is drawn (merge3 2026-12-05: Rue du Repos F5 moved <= 4.8 m, the old line ran 43 m beside the drawn road and the
roadbumps row lost 87 of its 987 samples, `n > 900` failed; gate row `roadbumps`).
