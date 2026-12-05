---
added: 2026-12-05
check: `drive4` (tools/audit/drive4Check.mjs: the helpers, the wiring, driveCheck over F1 G1 E1 C7 D7 E5 D1 at most 8 bollard places, self-test `--set drive4=false` finds 25) and `drivecheck` (`post=8`, 74 places)
---
**Rule.** A surveyed bollard on the carriageway is an obstacle the traffic lanes know, as they know the kerbs, the
buildings and the trunks. A run of UrbIS bollards (CR5702P points, CR57L lines sampled every 1.5 m; each within 2.2 m
of the next: a car does not pass between) is a street edge: a street-model lane is held 1.25 m off it (the car's half
width 0.9 + the bollard 0.1 + 0.25), on ONE side for the whole run, the side whose bound stays inside the measured
driving room (a tree pit's ring in a parking strip is passed on the street's side), never capped by the ramp limit (a
certain obstacle, as a parked car). An old-fit lane takes the nearest offset clear of the bollards on the side with the
more carriageway room where the run starts, kept along the run. Among junction turns equally on the drawn carriageway
(g2Turn, the turn repair) the one meeting fewer bollards wins; a turn never goes over the pavement to miss one. A run with no room on either side (a closure across a street, or a mouth the street model does not measure)
is NOT a lane problem: the lane is left as it is and the place stays in the census for the routing. `?drive4=old`:
as before.

**Why.** The owner (playtest 2026-11-18): "the car is blocked ... like everywhere". After the hero, tree and garden
rounds the drive census at 24956a69 had 91 places, 25 of them bollards ("c real obstacle on the carriageway"). They
were ours: UrbIS draws the parking strips, the build-outs and the driveway mouths of Avenue Molière (F1 / G1 / E1) as
roadway, and the bollards that fence a build-out or ring a tree pit stand on that roadway; the lanes were placed by the
driving width (the parking strips inside it) and the lane builder had no bollards at all (the kerb lines, the buildings,
the trunks and the parked cars only), so the traffic and the census path ran straight through them (Av. Molière
-270, -1925: a build-out's U of bollards 2.5-4.5 m from the axis of a 16 m roadway, the lane 3.5 m from it; G1 50, -1886:
the rings round the parking strip's tree pits on the lane). A first cut (the runs as kerb lines for the rays) moved
nothing: a lane already ON a run sees it on both sides and the kerb logic centres it inside; a second (point by point
in the old fit) flipped sides along a run and averaged back into it; a third (any room) pushed the Rue du Mystère lane
onto the pavement at an unmeasured mouth the bollards close. Counting the bollards on the pavement too (behind the kerb), and weighing a bollard
like a building in the turn repair, pulled junction turns onto the pavement (streetlanes turn 160 -> 242 m): only the
bollards ON the carriageway count, and in a turn's choice a bollard only breaks ties.

**How to apply.** A new kind of street obstacle from the source data (a planter, a rack, a barrier) is given to the lane
builder (viewer/street/lanes.js modelLaneStage, viewer/traffic/trafficGraph.js fitToSurface / repairTurns / the kink
rounding) through the road network (viewer/roadBuild.js `net.streetBollards`, so every audit that builds the traffic
through viewer/traffic/tileTraffic.js sees the same lanes), never by moving or dropping the obstacle: a bollard stays
where it is surveyed. The drive census (tools/audit/driveCheck.mjs) is the measure; the new kind gets its own `--maxsrc`
pin.
