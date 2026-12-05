# Drive check: colliders on the carriageway (branch `claude/drivecheck`, 2026-11-18)

Owner playtest 2026-11-18 (car, live site): "the car is blocked here behind lycee francais close to saugrenue where the
bridge is, its like everywhere its blocked". The collider view showed tall wall colliders standing across the cobbled
Rue de Verrewinkel at the hero bridge (models/rail/verrewinkel, `bridge-verrewinkel`, F7, -269, 1308), some hanging down.
Rule 27 (provisional) in docs/QUALITY_RULES.md. Offline turns, no browser. Round 2 (census by cause, the LiDAR trunks, the
deck lanes): section at the end. **Tile worker change in round 2** (tileData.js, streets/roadTrees.js, rail/roadDeck.js,
streets/carriageway.js now in the worker): rebuild the worker bundle in the main repo (rule 12).

## Item 1: WHY IT HAPPENED + FIX

The hero models (landmarks, the hero bridges, the road tunnels) collide for the car by their LOD0 (viewer/heroColliders.js
`carBlockers`): every LOD0 triangle sampled every 12 cm, kept where it stands 0.30-1.30 m over "the drive surface", merged
into 0.25 m rectangles that are walls with NO height (top 1e4 / base -1e4: they stop the car at any height). Two causes
made the Verrewinkel bridge's own deck a field of such walls:

1. **The band was measured from the layer nearest the CAR.** The drive surface given to the builder was
   `driveMode.ground`, which, where there are two layers (a deck over a cutting, a street under a deck), answers with the
   layer nearest the car's current height (`state.y`, for the car's own wheels). The blockers are built ONCE in a 2 s poll,
   whenever the bridge's tiles come in, wherever the car is at that moment. With the car lower than ~73 m (the deck is at
   76.8-78.7 m, the railway cutting under it at ~70 m) the whole deck's band started on the cutting floor: the abutments,
   piers and spandrels became walls standing across the road at both deck ends and through it. The result depended on
   where the player happened to be driving.
2. **"The lowest surface within 1 m" crossed the deck's edge.** To stop a car from a wall's lower side, the builder takes
   the lowest surface within 1 m of each point. On a 4.2 m deck, that is the railway cutting 4-7 m under the deck's edges
   (and the footbridge 0.3 m under the road deck): from anywhere within ~1 m of a parapet the bridge's own brick
   spandrels, its slab and its road surface came into the band. This one held whatever the car's height (both
   `--near` runs below fail on the deck).

**Why no check caught it:** the collider audit (rule 25, tools/audit/colliderAudit.mjs) is offline but leaves the hero
models out ("browser turn"), and the browser collision test drives a few spots; nothing drove every street against the
hero colliders.

**Fix (default; `?heroground=old` = as before, viewer/features.js "hero colliders from the car's layer (old)"):**
- viewer/drive/surfaceLayers.js `surfaceLayers(decks, hm, ground, x, z)` -> `{ top, low, deck }`: the place's own layers
  with no car in them (top = what a car there drives on with no hint: a road deck, else the drive grid's top layer;
  low = the highest other surface > 1.5 m under it, else NaN). driveMode.js `groundLayers(x, z)` hands it to the builder.
- viewer/heroColliders.js `layeredBlockers`: two passes, one over `top` (the blocks carry `base` = their lowest sample:
  a car on a layer under them passes, carEnv heightClear) and one over `low` where there is one (`top` = their highest
  sample: the car on the deck over the piers passes). Rectangles merge only cells of one 0.5 m height step.
- On a deck (`deck` true) the "lowest within 1 m" takes only surfaces within 0.1 m of the point (the deck, the street
  joining it level); a lattice point at a deck's edge (a deck point 0.5 m away, > 1.5 m over it) takes the deck's
  height, so the parapets' samples round to the deck, not to the cutting: the parapets still block, the deck does not.
- The lattice of the drive surface is now built in slices too (rule 22: <= 3 ms a step while playing).
- viewer/rail/roadDeck.js: the hero road decks' frame / deck height / parapet rings moved out of bridgeModel.js (re-exported
  there) so the node check can use them without THREE. No tile worker change in round 1 (round 2 changes the worker: below).

## Item 2: the check (`drivecheck`, tools/audit/driveCheck.mjs, mergeGate)

`node tools/audit/driveCheck.mjs [--all | T ...] [--old [--near Y]] [--out F] [--max N] [--maxhero N]` (5.5-7 min for all
120 tiles, 4 processes). Per tile, the worker's whole build in node, then the car's colliders as the city completes them:
the worker's (buildings, islands, rail fences, deck parapets, trunks), lamps + bollards, the garden pieces the city keeps,
parked cars (soft: info), and every hero model within reach (29 models: the 17 landmarks, the 10 bridges, the 2
tunnels, 34 tile builds; GLB LOD0 = nodes without _far / _xfar / _lodN, placed by its placement) blocked by
heroColliders.js itself. Not covered: the 8 public-art roots and the Lycee front (no GLB + placement file; browser turn),
the kits' stand-ins (debug/drawnAudit.js). It walks every
driven lane / junction turn of the traffic graph AND every driven street's OSM centre line (carriageway.js NOT_DRIVEN
left out) with the car's body (half width 0.9 m) every 0.5 m on the carriageway, at the layer the path is on (followed
along it), and lists every hard collider the body meets that the car does not pass over / under and that reaches
>= 0.3 m INTO the carriageway (on a hero road deck: its roadway between the parapets, 0.5 m in from their faces). Hits are
grouped into places (one source, 6 m), each with tile, street, x / z, source, metres of path blocked.

| all 120 tiles | `--old` (car below, -1000) | `--old --near 1000` (car above) | after |
|---|---|---|---|
| places where a collider blocks the carriageway | **280** (1,600 m of path) | **280** (1,563 m) | **274** (1,466 m) |
| of them hero models | **9** (Verrewinkel 6, 136 m of path) | **9** (Verrewinkel 6, 99 m of path) | **3** (Verrewinkel 0) |

Reports: docs/drivecheck/before.json, before_carhigh.json, after.json (`list`: every place).

The other 271 places are NOT this branch's: buildings 100, garden pieces 73, trees 63, bollards 34, a wall 1 (E10
Kasteelstraat, the service deck's level, docs/DECKRAIL.md open). Many are the lane data cases the collisions browser turn
already judged (docs/COLLIDER_AUDIT.md: Carre Cassimans F1 is a pedestrian alley the data calls roadway, the Avenue Albert
lane runs through a block interior, the Kauwberg connector clips a house, Ch. de Saint-Job E6 a band lane inside a
building): the census for the next jobs (TODO step 1), not fixed here. The gate is a ceiling: no new place anywhere
(274 then; round 2: 211) and no new hero place (3).

The 3 hero places left (E8, Rue des Bigarreaux under the Engeland railway bridge, -688, 1805 / -699, 1794 / -705, 1786):
not the colliders: the drive surface inside the carriageway has a 3-6 m cliff there (67.0 -> 61.3 m within 1.5 m, OSM band
over the embankment beside the street under the bridge), the abutment's foot is measured from the lower side. A terrain /
road-fit defect of its own (open).

Found on the way (info, not counted): the traffic graph's two lanes on the Verrewinkel bridge run at +-1.5 m on a 4.2 m deck
(OSM band 7 m): a car body on them overlaps the parapets by 0.3-0.5 m (864 edge contacts): the lane data, not the
colliders (open).

Browser check (next turn): `?at=-269,1308&view=drive` default vs `&heroground=old`, drive both ways over the bridge with
the collider view (G): no wall across the road on or before the deck; parapets still stop the car at the sides.

## Round 2 (2026-11-18): the census by cause, the biggest generator class fixed

The owner: "it's like everywhere it's blocked". Every place now carries its anatomy (driveCheck.mjs `anatomy`): the
paths that meet it (lane / turn / centre line), how deep it reaches into the carriageway (0.3 .. 2.5 m), whether that is
a MEASURED roadway (UrbIS street surfaces) or only the OSM band where nothing is measured, the measured class under it.
Cause per place: tools/audit/driveCause.mjs (one definition, also in the gate's output and the JSON `list[].cause`).

| cause | before (`--set roadTrees=false --set deckLanes=false`) | after |
|---|---|---|
| a. the lane / centre line / OSM band runs through something real (drawn buildings 100; garden pieces where no roadway is measured or beside an alley whose path also runs into buildings 53) | 153 | 153 |
| b. the collider's generator is wrong (LiDAR trunks on the drawn carriageway 63; garden pieces reaching 0.3-2.5 m into a MEASURED roadway 20) | **83** | **20** (gardens) |
| c. a real obstacle where it stands (UrbIS-measured bollards on the roadway: the path should not use it) | 34 | 34 |
| d. the drive surface under the collider (E8 Bigarreaux cliff x 3, E10 Kasteelstraat service deck level) | 4 | 4 |
| **total** | **274** | **211** |

Examples (x, z; the biggest per street):
- a: F1 Carré Cassimans (-473.9, -1545.3, a cobbled alley the data calls roadway); F1 Rue Vanderkindere (-145.1, -1635,
  the Avenue Albert lane through a block interior); E6 Chaussée de Saint-Job (-524.2, 929.3, a band lane inside a building).
- b (after): D5 Rue Camille Van Exter (-1050.7, 151.1, a closed car gate 2.5 m in); G3 Chemin de la Source (259.4, -512.5,
  a garden wall); J4 Opstalweg (1656.5, -270.2, a garden wall). Before also: E6 Dieweg (-968.6, 798.1), C6 Rue Keyenbempt
  (-1680.7, 961), G6 Chaussée de Saint-Job (24.4, 788.4): trunks.
- c: I1 Rue De Praetere (1239.6, -1898.5); F1 Avenue Molière (-269.6, -1917.6); D1 Rue du Mystère (-1442.3, -1554).
- d: E10 Kasteelstraat (-755.4, 2795.4); E8 Rue des Bigarreaux (-688.4, 1804.6) and (-705.3, 1785.8).

**Fixed: b, the LiDAR trunks (63 places, the biggest generator class; `?roadtrees=old` = as before).** WHY: build_trees.py
puts a tree at each canopy-height PEAK; a street tree's crown leans over the road. pipeline/filter_road_trees.py moves
such trees off the carriageway, but only against the MEASURED UrbIS surfaces; where a street has none (private clos,
drèves, the streets past the region's edge, the forest lanes) the road is drawn from the OSM band and the trunk stood in
it, drawn and colliding (53 of the 63 had no measured surface under them; 10 were on a measured roadway the pipeline
missed). Fix: viewer/streets/roadTrees.js `treesOffCarriageway` at the tile build (viewer/tileData.js, after the road
stage, before parking / traffic / colliders / the drawn tree list read feats.trees): a LiDAR tree whose point is on the
DRAWN carriageway (carriageway.js: the measured class where there is one, else the OSM band) moves to the nearest point 0.6 m clear of it within about a crown radius
(clamp(0.8 crown, 1.5, 4) m; not in a building, in the tile), else, or onto another tree (< 1.8 m), it is dropped (the
pipeline's rule). A measured TRAM road keeps its trees (Avenue Churchill's tram reservation is "tram road" in UrbIS and
its two tree rows stand on it). City-wide 448 moved, 212 dropped of 211,330 trees (0.31 %); trees in kerb pits and
medians stay (browser turn: the first cut also moved trunks that only REACHED 0.3 m in and counted tram roads: 697 / 278,
Churchill's rows went; now the point alone decides, roadway / parking where measured, the OSM band elsewhere; the 63
places stay at 0, the reaching ones are "edge" info). Trunk places
63 -> 0 (gate: `--maxsrc tree=0`). Visible: trees shift off drawn roads in clos / drèves (tour views may flag).

**Also (simple): the Verrewinkel deck lanes (`?decklanes=old`).** The traffic lanes over the hero road deck come from the
OSM band (+-1.5 m on a 4.2 m deck): viewer/rail/roadDeck.js `squeezeDeckLanes` (tile worker, after the traffic graph)
holds every traffic point over the deck's span at most parapet_inner - 1.0 = 1.1 m off its axis, tapered back 0.15 m per
m past its ends. Parapet contacts of the lanes 864 -> 416: a car body now clears the drawn parapet face by 0.1 m; what is
left is the blockers' 0.25 m world-axis cells on the diagonal parapet (they reach up to 0.35 m in from the face). Two
cars pass 0.35 m apart there: the real bridge is narrow too.

Left, not generator bugs: a (153, the lane / band data: alleys, lanes through block interiors, connectors clipping houses:
the routing data, TODO step 1), c (34 measured bollards: the path should not use them, routing), d (4, drive surface),
b gardens (20: garden pieces that reach 0.3 m+ into a measured roadway; the strict garden test `?gardenlane=new` was
withdrawn after Carré Cassimans, docs/COLLIDER_AUDIT.md: a next job per spot). Reports: docs/drivecheck/round2_before.json,
after.json. Gate: `--max 211 --maxhero 3 --maxsrc tree=0`.

## Browser turn (2026-11-18, round 1 + 2; worker bundle rebuilt in the worktree only, not committed)

Quick boots `?quick=1&at=..&radius=..&time=midday&still=1&xmas=0`, the car driven by a waypoint follower on
`driver.autoInput` along Rue de Verrewinkel's OSM line (r14386610_5c1 -> the deck r28030783_0 -> r28030784_0).
Screenshots in the session scratchpad (paths in the merge message).

| check | default | old |
|---|---|---|
| Verrewinkel west -> east, over the deck | across, 0 contact frames | `&heroground=old`: stopped at the west deck end (X -20), 90 contact frames |
| Verrewinkel east -> west | across, 0-1 contact frames | stopped at the east deck end (X 18.8), 94 |
| collider view (G) at the west end | parapets along both sides, road open (`dc_verre_new_west.png`) | the owner's picture: rings across the road, "spikes" (`dc_verre_old_west.png`) |
| on the deck | parapets both sides, nothing across (`dc_verre_new_deck.png`) | |

Found and fixed in the browser turn:
- **The collider view drew the layered blockers as a curtain.** viewer/drive/debugDraw.js drew every polygon from the
  ground under the car's layer up 2.5 m: the pier blocks in the cutting (top 73-75 m) were drawn across the deck road
  (78 m) the car drives through. Now an item with a vertical extent is drawn at its own heights, and not at all when the
  car passes over / under it where it is now (`?heroground=old`: as before).
- **Dropped trees re-dressed whole streets.** The street trees' look is picked by the tree's INDEX in the tile's list
  (viewer/treesStylized.js variantOfIndex): one dropped tree shifted every later tree of the tile to another variant
  (tour: orange-villas, churchill-blocks, police-station ... 14 views flagged). roadTrees.js now gives every kept tree
  its index before the drops (`vi`) when it drops one, and treePlacements / the pool / impostors / the kit pick by it.
- **Trunks reaching into the road vs on it, tram roads** (above): the point decides, tram roads keep their trees.
- Spots: E6 Clos du Papenkasteel (-670, 875): old, two trunks in the loop's roadway / parking bays; new, on the island
  and the kerb (`dc_trees_papenkasteel_old/new.png`). K6 Avenue du Fort-Jaco (2208, 940): the trunk at the cobbled
  lane's edge is gone (dropped, a duplicate canopy peak), the verge reads normal (`dc_trees_fortjaco_old/new.png`).
- Not colliders, seen on the way: the west approach of the bridge rises ~1 m in 2 m (X -37..-35 local, beside the
  road's bend) where the car started off the road; the follower on the road line passes.

Tour (`node tools/tour/compare.mjs deckrail drivecheck2`, 22 views, the worktree's own worker bundle; then
`drivecheck3` for 4 views after the tram-road change): 1 flagged of 22. **wolvendael-park**: one corner cell (12.4 %,
top right, 250 m off): a street tree at the park's edge street moved off the drawn road: intended. churchill-blocks
(flagged in drivecheck2: the tram reservation's tree rows had been moved) ok after the tram-road change; the first run
(`drivecheck`, before the `vi` fix) flagged 14 views, all the index re-dress of the trees (orange-villas, police-station,
stjob-railbridge ...), ok in drivecheck2 / 3.

## Trees on traffic paths (claude/moto, 2026-11-19)

The motorbike feel test (docs/MOTO_FEEL.md) rode the Kauwberg x Chaussée de Saint-Job junction into a LiDAR trunk
(urbis-chm 297754_329212, G6 233.75, 787.75) standing 0.11 m from the traffic's junction turn. **Why:** roadTrees.js
moved trunks off the DRAWN CARRIAGEWAY (measured class, else the OSM band) only; a junction turn that cuts an unmeasured
corner runs outside both, and the census walked traffic paths only where they were on the carriageway, so it never saw
it. **Fix:** tileData.js runs a third pass after the traffic graph: LiDAR trees within 1.25 m (car half width + trunk) of
any traffic lane or junction turn (roadTrees.js `pathCorridor`) move off it, never onto the carriageway or a parked car,
else are dropped (city-wide about 108: 90 moved, 18 dropped on the first full run; `?pathtrees=old` = before). **Check:** driveCheck walks the car's body
along every traffic path also OFF the carriageway, counting tree trunks there (`--lanesonly-trees` = the census before);
the gate's `tree=0` fails on `--set pathTrees=false` (G6 + I6: 3 places). The Av. De Fré trunk and the Montagne de
Saint-Job trees / lamp the feel test met stand on the measured sidewalk (class 5), 5.7 / 1.4-1.5 m from the lane centre:
not lane defects (the test line). Tour impact: ~108 street trees moved by 1-4 m.

## Round 4 (claude/drive4, 2026-12-05): the bollards in the lanes (rule bollards-bound-lanes, `?drive4=old`)

Node-only turn (the owner at the laptop). Census at 24956a69 (`node --import ./tools/road_audit/register.mjs --import
./tools/heap/register.mjs tools/audit/driveCheck.mjs --all --jobs 1`, 493 s):

| cause | 24956a69 | after |
|---|---|---|
| a. lane / band data through something real (drawn buildings 54, garden pieces 10) | 64 | 64 |
| c. UrbIS bollards on the roadway | **25** | **8** |
| d. drive surface (E10 Kasteelstraat service deck wall) | 1 | 1 |
| ? a tall hedge (I6 Montagne de Saint-Job 1094.7, 881.2) | 1 | 1 |
| **total** (hero 0, tree 0) | **91** | **74** |

Per tile at 24956a69: B7 a4; C5 a2; C6 a1; C7 c3; D1 c1; D5 a3; D6 a2; D7 c3; D9 a1; E1 c2; E10 d1; E3 a2; E5 c1; E6 a6;
E7 a1; E8 a3; F1 a15 / c10; F4 a7; F6 a3; G1 c5; G6 a5; H6 a2; I6 a3 / ?1; J4 a4. After: C7 c2, D1 c1, D7 c2, E1 c1,
F1 c2, the rest the same (no place added anywhere; reports in the job folder, not committed).

**Why (c was ours).** UrbIS draws the parking strips, the build-outs and the driveway mouths of Avenue Molière as
ROADWAY; the bollards that fence a build-out or ring a parking strip's tree pit stand on it (F1 -270, -1925: a U of
bollards 2.5-4.5 m from the axis of a 16 m roadway; G1 52, -1886: tree-pit rings on the lane; E1 -534, -1802: two rows
flanking a driveway, 3.7 m into the road). The lanes are placed by the driving width (the strips inside it) and the lane
builder knew the kerb lines, the buildings, the trunks and the parked cars, never the bollards: the traffic lanes and
the census path went through them. The census said "c real obstacle, the path should not use it": the obstacle is real,
the lane that ignored it is the generator's.

**Fix.** viewer/roadBuild.js hands the surveyed bollards to the traffic builder (`net.streetBollards`; every audit that
builds through viewer/traffic/tileTraffic.js gets the same). viewer/street/lanes.js: `bollardRuns` (bollards < 2.2 m
apart = one barrier), the street-model lane profile holds each run 1.25 m off on ONE side (the side inside the measured
room, the nearer where both are; no side when neither or when the station is unmeasured: a closure is left alone),
uncapped; `blockedTest` (the G2 turns, the turn repair) counts every bollard. viewer/traffic/trafficGraph.js: the old
fit (lanes next to a roundabout, Av. Molière F1) takes the nearest offset clear of the bollards, the side with more
carriageway room where a run starts, kept along it; the kink rounding does not move a point nearer a run it was clear
of. Three cuts before this one (rule doc "Why"): the runs as kerb rays (no effect: a lane ON a run sees it both
sides), point by point sides (flipped, averaged back in), any room at an unmeasured mouth (Rue du Mystère's lane onto
the pavement). Only the bollards standing ON the carriageway (class raster roadway / tram road / parking) count: with the
pavement's too the turn repair pulled corners onto the pavement (streetlanes turn 160 -> 242 m, trafmix a stuck bus at
D6); and in a turn's choice (g2Turn, repairTurns) a bollard only breaks ties: a turn through a closure is never traded
for one over the pavement (C7 Keyenbempt: turn 160 -> 167 m before). Side effect: the streetlanes register's
`streetlanes.kerb:r307372340_0:16-18` (E4 Av. Wolvendael -566.8, -128, a lane end 2 m by the kerb) is no longer found:
removed from data/gaps.json. A/B switches for the censuses: `roads.mjs --drive4old`, `DRIVE4_OLD=1 trafmixGate.mjs`,
`driveCheck.mjs --set drive4=false`.

**Left (8).** Closures where a centre line / turn crosses a bollard run across the street, the routing's: C7 Rue
Keyenbempt's arm mouth (-1595.8, 1139.7 turn; -1601.8, 1138.3 centre), D1 Rue du Mystère at Av. Victor Rousseau
(-1443.9, -1552.7), D7 Rue Zandbeek (-1463, 1355.4; -1446.2, 1403.8). Connectors grazing one bollard: F1 the Molière
roundabout ring (-344.2, -1882.3; -369.2, -1901.3: engine ring connectors), E1 a continuation connector at a driveway
(-538.8, -1800.2).

**a, not changed, measured:** 33 of the 54 building places are an OSM centre line alone (no traffic lane) over
UNMEASURED ground (F4 Avenue du Manoir x 7: the OSM line runs ~20 m west of the measured street, through the houses,
its traffic lane far-snapped onto the street; F1 Avenue Albert x 6 / the unnamed way x 4: the block interior; E6
Chaussée de Saint-Job, D5 Rue Rittweger, E8 Rue de la Cueillette, J4 Av. du Vert Chasseur): source data, the census's
centre-line proxy for a street the city does not draw there; a next job decides whether such a proxy follows the
traffic's snapped lane. 15 are lanes / turns (Carré Cassimans F1 x 4, Kauwberg G6 x 4, Square Coghen E3 x 2, ...).

**Checks.** Gate row `drive4` (tools/audit/drive4Check.mjs: the helpers, the wiring, driveCheck over F1 G1 E1 C7 D7 E5
D1 <= 8 bollard places; `--self-test`: `--set drive4=false` finds 25). Row `drivecheck`: `--max 74`, `post=8`.
tools/audit/driveProbe.mjs `T x z [half]`: an ASCII map of a spot (class raster, buildings, bollards, lanes, turns,
centre lines) — the evidence per place. WORKER BUNDLE REBUILT (tileData.js, roadBuild.js, lanes.js, trafficGraph.js).

Browser turn (pending): drive Av. Molière F1 (-270, -1921) and G1 (52, -1886) east-west with the collider view (G):
the traffic keeps off the bollards, the lane reads natural; `?drive4=old` A/B; E1 (-534, -1800), E5 Ch. d'Alsemberg
(-996.5, 323); city tour (traffic views).

## Round 5 (claude/drive5, 2026-12-05): the car meets a building, at the root (rules centre-line-drawn, centre-line-corridor, car-ways-open, `?drive5=old`)

Node-only turn (the owner at the laptop). Census on claude/drive4 32188da7 (round 4's "after", 74 places, 54 of them a
drawn building) against this branch (`driveCheck.mjs --all --jobs 1`, 480 s):

| class of the 54 building places | before | after | fix |
|---|---|---|---|
| (i-a) the PI POLYGON in a house, the drawn road clear: C5 Rue de la Magnanerie 2, D5 Rue Rittweger 3, E8 Rue de la Cueillette 3, D9 Rue de la Cueillette 1, J4 Av. du Vert Chasseur 2 | 11 | 0 | rule centre-line-drawn |
| (i-b) a STALE OSM line (2026-11-04 extract or a dual-collapse node; today's OSM runs clear): F1 Avenue Albert / Rue Vanderkindere / the unnamed way 11, F4 Avenue du Manoir 7, E6 Ch. de Saint-Job 5, F6 Rue Geleytsbeek 3 (a continuation node in a house), D6 Ancien Dieweg 1 | 27 | 1 | rule centre-line-corridor |
| (ii) a building passage the city does not build: E3 Square Coghen (tunnel=building_passage, covered) | 2 | 1 | rule car-ways-open |
| (iii) a dead-end alley no car fits (1.5-2 m between the houses): F1 Carré Cassimans | 4 | 0 | rule car-ways-open |
| (iv) lane / turn data, not changed: G6 Kauwberg 4, B7 Brouwerijstraat 1 / Rue des Trois Rois 1, I6 Venelle de Saint-Job, C6 Clos des Myosotis, D6 Rue du Coq, J4 Cité du Vert Chasseur | 10 | 10 | - |
| **building places** | **54** | **12** | |

All places: 74 -> 35 (building 54 -> 12, garden 10 -> 13, posts 8, wall 1, hedge 1; hero 0, tree 0). The 12 left:
the 10 of (iv), D6 Ancien Dieweg (-1179.8, 817; 1 m, its corridor 1 m off the snapped line) and E3 Square Coghen
(-739.8, -849.5; 1 m of a lane on the measured roadway by the passage's mouth).

**Why (i-a).** roads.json holds a road as PIs (pipeline/build_roads.py pis_from_polyline); the engine draws tangents
and arcs that cut each corner by R (sec(D/2) - 1). The OSM band (carriageway.js: gardens, trees, props) and the census
walked the PI polygon, outside every bend, through the houses there. Now roadArc (viewer/streets/corridorSnap.js: the
engine's fitAlignment / sampleAlignment) is the line; a straight road is sampled along its length too (a two-point
road was tested at its two ends: J6 Chaussée de Waterloo). The driven band (lanesOnly: the furniture move, the
census's depth) reads that line alone; the full band keeps the PI polygon as well (the street-model lanes of an
unmeasured street follow its OSM polyline: with the arc alone, streetlanes carriage 105 -> 138 m).

**Why (i-b).** The tile roads come from the 2026-11-04 extract; OSM has since moved F4 Avenue du Manoir ~20 m east onto
the street and F1 Rue Vanderkindere's line (and pipeline/dual.py moved node n30151299 26 m onto Avenue Albert's dual
centre, dragging the side streets across the block). The traffic lanes were far-snapped onto the measured street, the
centre line stayed in the houses. Fix in the tile worker, before the road stage (viewer/tileData.js `centre lines`, the
Road Checker loader tools/road_audit/tile.mjs the same): fixCentreLines on residential / living_street / unclassified
roads (not bridges / tunnels; the avenues belong to the measured street model): stations every 0.5 m of the drawn line,
the car body (+-1.1 m) in a footprint on >= 8 stations (4 m; a graze is left); a Viterbi over lateral offsets (+-25 m, 0.25 m steps, slope 0.5)
with the cost: the body in a footprint (soft-hard 500), the road's half width and the outer lanes' cars (half + 0.9 m)
in a footprint 12 a sample, unmeasured 3, other surface 6, offset 0.1 / m, step 0.3, the ends held where they are joined
(junction nodes never move), 50 m blend; the offsets smoothed by the widest running mean (30 m twice, 15 m twice, 5 m)
that keeps the line and its lanes as clear as a 2 m one; new PIs only on the stretch (simplify 0.3 m, radius clamped
6 m .. the type's), the road's own PIs outside it kept; kept only if the re-fit has fewer bad stations. (First cut:
the whole road re-simplified with a 2 m mean: jagged lines, roadsim perKm 10.0 -> 13.7 on D6 Rue Francois Vervloet,
a 3 m graze moved 5 m; now 9.8, and a graze under 4 m is left.) A continuation node (degree 2, one OSM way) standing in a footprint
moves to the nearest clear spot first (F6). Snapped city-wide: 8 roads (F1 Vanderkindere 230 -> 15 half-metres in a
house, H1 x 2, F4 Manoir 56 -> 0, F5 Rue du Repos, D6 Ancien Dieweg 70 -> 0, E6 Saint-Job 31 -> 0, C9 Rue de Linkebeek); the
snapped lines lie within ~1-3 m of TODAY's OSM (Vanderkindere, Manoir: tools/audit/drive5Check.mjs info). Left alone:
"measured" (half the bad stations on the measured carriageway: the house is the survey's, not the line's: J4 Cité, D6
Rue du Coq, E3), "edge" (the stretch reaches the tile edge), "noCorridor" (B5, B7 Rue des Trois Rois: a junction node
7 m off).

**Why (ii) / (iii).** An OSM `tunnel=building_passage` is a way under a building the city draws whole (no passage
model): the car drove into the facade. A dead-end alley whose bad stations are on the measured roadway with no
corridor a car body fits is a lane between houses (Carré Cassimans). Both get meta.carOff ("passage" / "narrow"):
carriageway.js / trafficGraph.js `notDriven` (no band, no traffic lane, no turn into it), driveCheck no centre line; a
piece of the network only they joined (E3: the middle way 306358823) goes too ("island", the longest piece stays). The
road itself stays drawn. trafmix / roads: no stranded car (rows below).

**Census changes of its own.** Garden 10 -> 13: B6 Rue Professeur Hustin (-2060.1, 964.5, lane), D9 Rue de la
Cueillette (-1031.7, 2002.6, centre), J4 Av. du Vert Chasseur (1603.1, -309.6, centre; its 1616.4, -314.8 place gone): the same garden pier and the
same traffic as before, judged against the drawn road (the old polygon put them < 0.3 m in: "edge" info); F6 Rue
Geleytsbeek (-473.9, 954.3): the moved node's turn now passes the private branch's gate pier instead of the house
(source data: a private way with gate piers). The info counts fell (edge garden wall 263 -> 12, pillar 128 -> 36): the
PI polygon's corners grazed the front gardens all over the city.

**Checks.** Gate row `drive5` (tools/audit/drive5Check.mjs: roadArc in a PI corner and on a straight road, the full /
driven band and nearest(), a stale line moved onto the measured roadway with its junctions kept, a line beside houses
left, passage + island, narrow dead end vs through street, the continuation node, an avenue not moved, the wiring;
driveCheck over F4 F1 E3 E6 C5 D5 E8 D9 J4 F6 <= 2 building places; `--self-test`: `--set drive5=false` finds 44).
Row `drivecheck`: `--max 35`, `building=12`. Row `roads` (A/B `--drive5old`, new flag): slalomM 4497 -> 4470,
wobbleM 2698 -> 2672, inBuildingPlaces 16 -> 11, offCarriagePlaces 162 -> 157, C 7 -> 6 / 138 -> 133 (ceilings
lowered); bandOnPrivateM 550 -> 578 (ceiling raised with the A/B: the band holds the drawn arc as well as the polygon),
gardenDroppedM 1918.6 -> 1958.4 (<= 1972). Row `roadsim` perKm 9.8 (<= 12). Row `streetlanes`: carriage 105 -> 101.5,
kerb 369 -> 358, register rewritten (renamed lane ends, the passages' / Cassimans' building entries and 7 far-tile
entries gone). Row `streetprops`: 4 baked plate posts (A5 / B6 / B7 / E10, unmeasured streets) inside the drawn
band at a bend, registered as carriageway-estimated; the F2 Av. de Floreal sign 0.1 m (renamed). Row `trafmix`: 0
stuck on 7 / 11 / 23 (a first cut met the known E4 priority-starved junction on seed 7: the draws, the E4 graph
unchanged); the delivery-van count moves with the draws (220 / 188 / 181). A/B: `driveCheck.mjs --set drive5=false`,
`DRIVE5_OLD=1` for the Road Checker loader (trafmix, streetprops, roadsim), `roads.mjs --drive5old`. WORKER BUNDLE
REBUILT (tileData.js, corridorSnap.js, carriageway.js, trafficGraph.js).

Browser turn (pending): drive F4 Av. du Manoir (-345, -395), F1 Rue Vanderkindere (-200, -1640), E6 Ch. de Saint-Job
(-522, 930) with the collider view (G): road, traffic and centre line on the street; E3 Square Coghen (-778, -830) and F1
Carré Cassimans (-478, -1555): no car turns into them, the passage / alley still drawn; `?drive5=old` A/B; city tour.
