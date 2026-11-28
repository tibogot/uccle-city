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
