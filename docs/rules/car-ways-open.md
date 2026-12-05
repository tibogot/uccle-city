---
added: 2026-12-05
check: `drive5` (tools/audit/drive5Check.mjs: a building passage and the street it alone joined leave the car graph; a dead-end alley no car fits is off, a through one is left; notDriven) and `drivecheck`
---
**Rule.** A way on the car graph is one a car can take. An OSM car way tagged `tunnel=building_passage` (we build no
passage through a building), a DEAD-END way whose measured carriageway runs between footprints with no corridor a car
fits (1 m or more of its drawn line with the car body in a footprint while the line is ON the measured carriageway: an
alley between two house rows), and any driven road that those cut off from the network it belonged to (the shorter
pieces of a component that falls apart) leave the car graph: `meta.carOff` ("passage" / "narrow" / "island"),
viewer/streets/carriageway.js `notDriven(meta)` (no OSM band, no traffic lane / turn: viewer/traffic/trafficGraph.js,
no census path). They are still drawn as they were. A through street of the narrow kind is left as it is (routing, not
geometry). `?drive5=old`: as before.

**Why.** The drive census of 2026-12-05: E3 Square Coghen's two porches (OSM living_street, tunnel=building_passage,
covered) put the traffic lanes and the census path through the building that spans them (16 + 18 m of path); with them
off, the 74 m middle of the square was joined to nothing (cars spawned on it would have stood at both ends for good), so
it leaves too. F1 Carré Cassimans (OSM residential, setts) is a 1.5-2 m alley between two rows of small houses, measured
as roadway by UrbIS: four census places (127 m of path), a car does not fit; it is a dead end off Rue de Boetendael.

**How to apply.** Taking a way off the car graph goes through `meta.carOff` on the tile's network and `notDriven`, never
by deleting the way (it is drawn, walked and mapped) nor by deleting buildings. Every new reason runs the island pass
after it, so no car is stranded.
