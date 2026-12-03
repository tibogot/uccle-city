---
status: provisional
added: 2026-12-03
check: `leaves` (tools/audit/leavesCheck.mjs "piles" rows: Wolvendael >= 150, the Sauvagere >= 60, the file current, the field's spot test)
---
**Rule.** The parks have the leaf piles a keeper rakes: data/leaves/piles.json (tools/leaves/buildPiles.mjs, from the OSM
park polygons >= 0.5 ha, their paths and water, the tiles' buildings and LiDAR crowns) puts piles on the verge beside the
paths every 18-32 m where a big deciduous crown is within ~12 m, and under about one big tree (>= 14 m) in five; never on
a path (0.8 m + the pile's radius off its edge), in a building, in water, under a conifer, within 6 m of another. At run
time the leaf field keeps a scripted spot only where leaves lie (rule autumn-leaves: ground, off the carriageway, not on
a bank steeper than ~35 deg) and draws it in season only, hidden by the snow, the scripted spots first among the 16.
A data file a feature reads is never shipped "ready, empty": its builder exists and its gate row fails on an empty park.
`?leafz=old`: no scripted pile.

**Why.** The autumn leaves round (claude/leaves, 2026-11-29) shipped data/leaves/piles.json with no pile ("ready,
empty", round 2) and no builder, so the park had none of its own. Probed live (debug/leafzProbe.js, 13 windows across
the Parc de Wolvendael, ?leafz=old): the field's wind piles were there (13-16 a window, the cap), all under crowns, small
(0.5-1 m, 12-28 cm) and lost in the lawn's grass; nothing on the verges of the paths where a keeper rakes. The leaves row
tested the field on a synthetic street only and never read the file.
