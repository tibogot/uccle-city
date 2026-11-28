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
are made by the pipeline, never patched into surfaces.json; the gardens are built first (the drives end on the drawn
sidewalk's back edge, which the ramps do not move), then `build_surfaces.py --all`, then `node pipeline/photo_surfaces.mjs` and `python pipeline/build_manifest.py` (check P of garagedrive)
(it adds the orthophoto `photo` look build_surfaces.py does not write: without it the tram sites Brugmann / Churchill
share with the road went back to setts and lost their zebras, seen in the city tour of claude/kerbs; the manifest's new
?v= stamp is what makes the browsers' tile cache rebuild the tiles: surfaces.json is fetched stamped, never re-checked).

**Why.** claude/reality2 drew a paved drive from every garage door the facade paints, but build_surfaces.py only knew the
UrbIS driveway lines (CR42L), which the survey has for about a third of the private drives: 1,833 of 2,937 drives met a
full 13 cm kerb (no car gets in). A patch of surfaces.json in place (2026-11-27) cut ramps outside the pipeline's merge /
smoothing / hole-split order: 2 tiles stopped building and the ground tilt census went 610 -> 4,755; withdrawn. Built in
the pipeline, the ramps go through the same union, sidewalk cut and hole split as every CR42L ramp.
