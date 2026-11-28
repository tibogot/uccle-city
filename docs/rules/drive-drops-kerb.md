---
status: provisional
added: 2026-11-28
check: `garagedrive` (tools/audit/garageDriveCheck.mjs K: the drives over a full kerb, ceilinged); the `ground` census and the tile builds on the rebuilt surfaces
---
**Rule.** Every garage drive (data/gardens/<T>.json `drives`) that crosses a sidewalk to a kerb meets a dropped kerb: the
kerb is cut and ramped where it crosses, like an UrbIS CR42L driveway. pipeline/build_surfaces.py reads the drives of the
tile and its neighbours as driveway input next to CR42L: it walks each drive's axis from its end on the sidewalk's back
edge to the first kerb within 8 m met from its raised side (the same walk as the check; met from its low side, the drive
meets the roadway at grade: nothing to drop), takes where the axis and the drive's two side rays meet it, and drops it
along that span + 0.3 m a side (RAMP_FLARE), 1 m deep (RAMP_DEPTH): the same "ramp" class the viewer already
welds into the road (2 cm at the kerb) and the sidewalk (full height 1 m behind, sloped wings at the flanks). The ramps
are made by the pipeline, never patched by hand: the gardens are built first (the drives end on the drawn sidewalk's
back edge, which the ramps do not move), then `python pipeline/build_surfaces.py --drives-only --all` (the garage-drive
step alone on the committed partition: garage_zones / drop_of / cut_ramps, the same functions the full build runs;
every surface the drop does not reach is written back as it was, photo look included; no scrap is dropped, so no hole;
run again, nothing changes), then `python pipeline/build_manifest.py` (its new ?v= stamp is what makes the browsers'
tile cache rebuild the tiles: surfaces.json is fetched stamped, never re-checked). A FULL rebuild (`--all`) also needs
`node pipeline/photo_surfaces.mjs` after it (the `photo` look build_surfaces.py does not write: without it the tram sites
Brugmann / Churchill share with the road go back to setts and lose their zebras). Check P of garagedrive: photo looks
present, manifest counts equal to the files. Parking (viewer/streets/parkPlace.js, coordinator 2026-11-28): the slots and the side a one-kerb street parks on count
the UrbIS driveways only, as before (the garden drives' ramps carry `drive: 1`, surfaceData.driveRamps): the parked cars
and the lanes, which keep clear of them, stay as on the live site. OPT-IN ?driveslots=1: no car across a garden drive
either (it took ~330 cars, re-fitted the lanes along whole streets and sent trafmix parkClamped 618 -> 1,569: the
follow-up in docs/TODO.md item 6); ?drivepark=old: the garden drives count for the side choice too.
No street lamp on a dropped kerb (viewer/streets/fitCore.js placeLamp: slid along the kerb up to 3 m, else none;
?lampramp=old): one stood on a Kauwberg driveway ramp 0.5 m off the kerb and the moto test crashed into it.

**Why.** claude/reality2 drew a paved drive from every garage door the facade paints, but build_surfaces.py only knew the
UrbIS driveway lines (CR42L), which the survey has for about a third of the private drives: 1,833 of 2,937 drives met a
full 13 cm kerb (no car gets in). A patch of surfaces.json in place (2026-11-27) cut ramps outside the pipeline's merge /
smoothing / hole-split order: 2 tiles stopped building and the ground tilt census went 610 -> 4,755; withdrawn. Built in
the pipeline, the ramps go through the same union, sidewalk cut and hole split as every CR42L ramp.

Why `--drives-only` and not a full rebuild (claude/kerbs round 2): a full rebuild of a tile with NO garage drive did not
give back the committed tile (D1: 338 -> 336 polygons, a few smoothing points more on every tile, names changed). Two
causes, both outside this job: (1) the land cover was re-downloaded on 2026-11-23 (docs/DATA_RESTORE_2026-11-23.md:
footprints within 0.05 m2 per tile, not byte-equal) and the code moved after the 2026-11-05 build, so the partition
drifts by millimetres to a few dm2; (2) build_surfaces.py got fix_text on 2026-11-17 (claude/surfvote) but the tiles were
never rebuilt: the committed names are still double-encoded ("MarÃ©chal"), and viewer/surfaces.js matches those raw
names against OSM to call an engine road "mapped", so repaired names change which engine asphalt is kept. That drift
moved 9 gate rows (sawtooth, roads, moverground, tramrails, streetlanes, drivecheck, ...). Taking it is a separate job
(rebuild all tiles + re-baseline those rows + check the mapped-road change), not a side effect of the dropped kerbs.

Round 5 (claude/kerbs, 2026-11-28): why the ramps moved rows far from any drive. Bisected on the tiles' class raster
and parked cars (branch code + the committed surfaces gives every row its HEAD value: streetlanes register 0 new / 0
stale, trafmix parkClamped 415), three causes, each fixed where it arose:
(1) ORDER. viewer/surfaces.js rasterises the surfaces in list order (a later polygon wins a shared cell) and UrbIS
polygons overlap by a few cm at the kerbs. cut_ramps appended every re-cut sidewalk and new ramp at the END of the list,
so they now painted over roadway cells a later roadway had won: J4 661, G6 350, E6 348, K8 261 cells roadway -> sidewalk.
The parking's kerb rays, the slots and the lanes that keep clear of them moved along whole streets.
`--drives-only` now writes the rows in the committed order (a cut row's pieces where it stood, its ramps right after).
(2) PROBE POINT. parkPlace.js tested a parking probe inside a ramp CELL against the garden ramp POLYGON at the probe
point; a probe 1.2 m behind the kerb in a cell whose centre is inside the 1 m deep ramp fell outside it and read as an
UrbIS driveway (E5 37, C8 25 cars). fitCore.js gardenRamp now tests the cell's centre, within 0.25 m of the ring
(`?driveramp=old`). (3) SLIDE. A slot over an UrbIS driveway slides 1.4 m; the slide was judged against every ramp, so a
garden ramp beside the UrbIS one dropped the car (E4 10 cars) (parkPlace.js: the same driveways as the slot).
The amplifier: parkPlace.js draws a slot's occupancy from `hash(x, z + k++)`, a running count over the tile, so ONE slot
more or less re-draws every later slot of the tile: a 4-cell change moved 11 cars across D6.
Left (not fixed, the follow-up): a cut piece whose new vertex lies inside a curved kerb / edge segment is not refined by
smoothCurves (keyed by the segment's two end vertices) while its neighbour across the line is, so the two lap or open
along the curve: holes in the paving where a sidewalk under ~1 m is cut through (B4 Rue Jean d'Osta ~250 cells, F9 187,
C3 112: 5 -> none), a few cells of roadway -> sidewalk (D6 Rue Engeland 4: 11 parked cars) and tree pits re-placed.
Tried and withdrawn: subdividing every shared edge at the new vertices (12,560 points: the kerbs' splines changed, J4 0
-> 307 cells), and moving a ramp's ends out to the kerb's vertices on curves (D6 unchanged). The fix belongs in
viewer/surfaces.js smoothCurves (refine a sub-edge of a refined segment onto the same spline) with its own A/B on the
UrbIS ramps, which have the same mid-segment vertices (356 in D6 alone).
trafmix: parkClamped (steps) is deterministic run to run but not a measure (per seed on the same committed data 158 / 391
/ 989 / 597 / 171 / 801; one bus held at one place made 964 steps of seed 11; the same seed read 1,747 alone and 1,919 in
the row, the parked objects carrying earlier sims' state). The row now counts clamp PLACES (a vehicle x a 10 m cell) in
fresh sims (parked cars reset) on seeds 7 / 11 / 23 / 31 / 41 and judges the median: committed surfaces 3 / 8 / 6 / 11 /
16 = 8, ceiling 12.

Round 6 (claude/kerbs, 2026-11-28): viewer/surfaces.js smoothCurves refines SUB-EDGES (`?subcurve=old`: as before). A
vertex of a ring the garden-drive step made (`drive` ramps, `cut` sidewalk pieces: build_surfaces.py --drives-only marks
them) lying inside a refined (curved) kerb / edge segment moves onto that segment's refined polyline, and an edge between
two such points takes the polyline's points between them, so the cut piece and its neighbour across the line follow ONE
curve. Limited to those rings: on the committed data it changes nothing (E4 / G6 / J4: raster and parked cars equal);
applied to every ring it also moved the UrbIS ramps' own mid-segment corners (D6 181) and re-drew parked cars on
unchanged tiles (E4 +47 / -38, J4 +10 / -8). Result: D6 Rue Engeland's parked cars equal HEAD again (the 4 cells),
as do E4 / J4 / K8 / B4. NOT fixed by it: the holes where a narrow sidewalk is cut through (B4 256 cells, F9 56, C3 69):
there the back edge's spline bows up to 1.16 m over a 25 m chord into a piece 0.5 m wide whose other side is a straight
chord, so the piece's ring crosses itself and draws nothing; inside the uncut sidewalk the same bow folded within one
large ring and the half-cell clip still covered it.

Round 7 (claude/kerbs, 2026-11-28). The "holes" are not holes: of the 381 cells HEAD paints sidewalk and the drives
data paints nothing (B4 256, F9 56, C3 69), 374 lie outside EVERY prepared sidewalk / ramp ring in HEAD too (a census of
each cell's centre against the refined rings). HEAD painted them through the half-cell clip of a large concave ring
(viewer/surfaces.js prepareSurfaces: clipHalfCell + earcut "keep what earcut made" spills over concave corners); the
smaller cut pieces spill less. The B4 Rue Jean d'Osta strip is a fold HEAD already had (the back edge's spline bows
1.16 m over a 0.5 m strip) that the spill masked. A "narrow remnant goes to the ramp" rule does not reach them (the B4
strip is 50 m from its 1 m2 ramp) and was not added; a fallback to the surveyed ring for a refined ring that crosses
itself was tried and withdrawn (B4 256 -> 403 cells, the bows lost along the whole ring). Also: a garden drive's ramp no
longer puts its wing points into the kerb LINES (rampKerbPoints insK: UrbIS ramps only), as before round 6.
Residuals at round 7 (to re-measure on the gardens of claude/facades5, which drop ~1,000 drives): streetlanes 12 new /
6 stale (C8 Rue Molensteen 4 turns 23 m: only with the round-6 sub-edges, 85 vs 79 parked cars there; E9 / C3 / H7 /
I6 / H10 / I3 / K9 1-5.5 m shifts), roads slalomM 4,571 (E8 Cueillette +14 / Arbrisseau +9, G6 +9, C3 +6, H7 +3,
I3 -7, G7 -3).

Round 8 (claude/kerbs, 2026-11-28): the ramps rebuilt from claude/facades5's gardens (rule garage-needs-drive: 2,937 ->
1,872 drives): `--drives-only` on the committed foundation surfaces cut 963 ramps on 86 tiles (969 drives); garagedrive K
5 (ceiling 6 -> 5). The round-6 sub-edges are OPT-IN now (`?subcurve=1`): on these ramps they changed the parked cars of
35 tiles (+509 / -482) against 17 (+281 / -277) without, and brought the C8 Rue Molensteen turns. Left, registered with
their points in the rows: streetlanes carriage 105 / kerb 369 m (5 new, 6 stale: H10, C3 x2, H7, I3; H7 / C3 / G5 shrank
or went), streetslivers N 2,580 (fewer ramps, fewer buried pieces dropped), moverground parked 129 (a D5 slot beside a
garden drive's ramp). The cause of every one: parkPlace.js re-draws a tile's parked cars when one slot changes (the
occupancy hash's running count `k`); a position-only hash is the follow-up (it re-draws every parked car once).
