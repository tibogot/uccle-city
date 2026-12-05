---
added: 2026-12-05
check: `drive5` (tools/audit/drive5Check.mjs: a stale line through a house moves onto the measured roadway beside it, its junction ends kept; a line beside the houses stays; driveCheck building places on F4 F1 E3 E6 C5 D5 E8 D9 J4 F6, self-test `--set drive5=false`) and `drivecheck`
---
**Rule.** A residential / living street / unclassified road whose DRAWN line takes a car body (half width 1.1 m) into a
UrbIS building footprint for 4 m or more (a graze of the body's edge is left), over a stretch not measured as carriageway under it, is moved on that stretch
into the open corridor before anything reads the network (viewer/streets/corridorSnap.js `fixCentreLines`, the tile
worker before the road stage, the Road Checker loader the same): one lateral offset per 0.5 m station, at most 0.5 m
sideways per metre, the car body clear of every footprint, cheapest on the MEASURED carriageway (UrbIS roadway / tram
road / parking), then unmeasured open ground, then a measured pavement; the stretch blends back into the old line over
50 m; junction and continuation nodes stay (a continuation node of one way standing in a footprint moves out first);
the offsets get the widest running mean (up to 30 m, twice) that keeps the line as clear, the road's own PIs outside the stretch are kept, and the new line is kept only if it meets fewer footprints. A stretch reaching within 4 m of the tile's edge is left (the
neighbour's buildings are not known there). Buildings are never moved or dropped for a road. Avenues, bridges and
tunnels are not moved. `?drive5=old`: as before.

**Why.** The tiles' roads.json was built from the OSM extract of 2026-11-04 with the dual carriageways collapsed
(pipeline/dual.py moves the nodes they share onto the centre line). Some lines ran 5-25 m off the real street through a
block: F4 Avenue du Manoir (a vertex 20 m into the back gardens; 7 census places), F1 Rue Vanderkindere (its start node
moved 26 m onto Avenue Albert's collapsed centre line, the line diagonal through the block; 9 places, the known "OSM way
307954781 2.5 m inside building 729885"), E6 Chaussee de Saint-Job, F6 Rue Geleytsbeek, H1 / F5 / D6 / C9 streets the
census did not reach (model-covered). Today's OSM (2026-11-23) has every one of them clear of the footprints; the moved
lines lie within 1-3 m of it (drive5Check info lines). Since the engine drew its strip, the traffic its old-fit lanes
and the band its gardens / trees from that line, the car met the houses, the traffic took the lane through the block.

**How to apply.** When the source line contradicts the measured buildings, the road gives way, never the building. A new
stale-line case is a station-level fix in the network (this pass), not a hand override per street; widen SNAP_HIGHWAYS
only with a census A/B.
