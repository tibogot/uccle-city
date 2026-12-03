# Autumn leaves with physics (claude/leaves, round 1, 2026-11-29)

The owner's request (2026-11-17, again 2026-11-24; plan 8j in docs/TODO.md): leaves falling from the real trees near
the camera, leaves lying where real leaves gather, and leaf piles the walker, the cars, the BMX and the falcon kick up.
Rules: `autumn-leaves`, `leaves-agree-trees`; gate row `leaves` (tools/audit/leavesCheck.mjs).

## Switches

| URL | what |
|---|---|
| (none) | by date: on 1 October - 31 December, Brussels calendar (`viewer/leaves/leafSeason.js`) |
| `?leaves=1` / `?leaves=0` | always on / off (outside the season `?leaves=1` lives on 1 November unless `?day=`) |
| `?day=<1-365>` | the calendar day (colour, fall, litter, age; December = bare crowns: nothing falls) |
| quick mode | `&with=leaves` (brings the weather: the leaves lie on its overhead map) |
| bike lab | `debug/bikeLab.html` (the BMX spot) and `?lab=old` both have piles; `?leaves=0` none |

## How it works

- **One system, one draw** (`viewer/leaves/leafSystem.js`). Three pools in ONE storage buffer of leaf states (4 vec4 a
  leaf): the ground (a toroidal world grid of 0.5 m cells, +-28 m round the camera, 8 candidates a cell: 100,352 slots),
  16 piles x 384 leaves, 3,072 falling leaves. One compute pass a pool appends every leaf that shows (distance fade,
  frustum) to a draw list and counts it with an atomic into ONE indirect draw (4 triangles a leaf, cap 40,000 leaves).
  No CPU per leaf: the CPU writes the camera, <= 12 movers, <= 48 crowns and <= 16 piles as uniforms.
- **The leaf field** (`leafFieldCore.js`, in `leafFieldWorker.js` after each bake of the weather's overhead map): ground
  = cells at the terrain's level (roofs, car tops, copings and indoors never get leaves); more at a step's foot (the
  gutter, along kerbs, walls, trunks: exact distance, blurred, read bilinear: no stair-steps), more under crowns, few on
  the carriageway (swept), fewer far from trees, none on banks steeper than ~30 deg; patches by a world-anchored noise.
  Piles: one candidate a 7 m world cell at the best gutter / under-crown spot (stable: world hashes), + scripted spots
  (`data/leaves/piles.json`: the parks' raked piles, claude/leafz below). The weather bakes its map for the leaves in clear weather too (every 30 s
  when only the leaves need it; the weather's own 12 s otherwise).
- **Species** (`leafSpecies.js`): plane, maple, horse chestnut, oak, beech (+ hornbeam), lime (+ the small-leaved street
  trees), copper beech. `data/leaves/leaf_species.json` (`node tools/leaves/buildLeafSpecies.mjs`): 1,588 live trees of
  the Bruxelles Mobilite street-tree inventory (CC0) + 216 OSM trees with a genus (ODbL); a LiDAR crown takes the labelled
  tree within 4.5 m, else Uccle's mix by a stable hash. Ground leaves take the nearest crown's species (20 % mixed).
- **The atlas** (`textures/leaves/leaf_atlas.png`, `node tools/leaves/makeLeafAtlas.mjs [--preview out.png]`): eight leaf
  shapes drawn by script (lobes, teeth, notches, midribs, secondary veins, areoles), data channels: R detail, G the
  browning order (margins, tip, leaf-miner blotches first), B veins, A shape. Colour in the shader: the species' green ->
  its two autumn colours (per leaf) by the date, browning from the atlas order with the litter's age.
- **Physics.** The disturbance field (`leafPush.js`: 48 m, 0.5 m cells, toroidal, a kick that fades in ~0.12 s and a dent
  that settles in ~40 s) is stamped by the movers (`cityLeaves.js feedMovers`): the player's car / two-wheeler (two axles
  + a wake behind it), the walker, the third-person character, the 25 m nearest traffic cars, the player's falcon below
  3.5 m (an outward + upward downwash). A kicked leaf flies with the push's velocity + a lift, drags toward the wind, falls
  at its species' terminal speed, flutters (a swing across its heading, glide pauses), tumbles with the kick's energy,
  lands, lies where it fell, and after ~1 minute shrinks back home (the pile re-forms while its dent settles).
- **Motion vectors**: each drawn leaf carries last frame's pose (`setMotionDelta`, docs/UPSCALE.md "Moving objects").
- **Far** (past the cards, 19-27 m): the ground families' weather layer has a texture-free litter splat
  (`cityWeatherize.js litterOn`) behind its own uniform (`leaves/leafLook.js`), faint near the camera.
- **Snow / Christmas**: in December the crowns are bare (season mode) and nothing falls; the ground keeps old brown
  litter; on the snow days the snow cover hides the ground leaves, piles and splat.

## Costs (structural; no timing taken: the owner was present, the laptop GPU runs hot)

- Draws: 1 in the main pass, 0 in the shadow pass (castShadow off), 0 new lights.
- Triangles: 4 a leaf; 6-15 k leaves drawn at street views (24-60 k triangles), cap 40 k leaves (160 k triangles).
- Compute: 5-6 dispatches a frame (push field 9,216 cells, ground 100,352, piles 6,144, falling 3,072, reset / clamp).
  Nothing runs with the camera > 45 m over its ground (the overview, the falcon high up).
- Memory: states 7.0 MB (109,568 slots), draw list 3.2 MB, push field 0.3 MB, field texture 256 KB, atlas 2.8 MB with mips.
- CPU: the field worker ~150-300 ms off the main thread a bake (every 30 s, or when the camera has moved ~14 m); the
  main thread samples the terrain under the window (65 x 65) and the crowns twice a second.

## Autumn crowns (claude/autumncrowns, owner 2026-11-29; rule autumn-crowns, gate row `crowns`)

The crowns turn with their leaves. Switches: `?crowns=summer` the old summer crowns; `?day=` the date (default the
Brussels date); on 15 July - 30 November, off in the Christmas season (December's bare crowns).

- **One table** (`viewer/leaves/crownSeason.js`, three-free; its TSL twin `crownLook.js`): per species (leafSpecies.js
  `turn`, `drop`, `patch`, `miner`, `ownGreen`) the turned share, the thinning and the hues (turnA / turnB / dead as
  the crown draws them: x 0.74, luminance softly capped, 4 % desaturated). Uccle's timing: horse chestnut first (leaf-miner
  browning of the lower / inner leaves from late July, brown-rust by mid-October, bare by mid-November), lime yellow
  early, maple yellow to orange-red, beech / copper beech copper (the copper beech purple from 15 July: its leaves are),
  plane yellow-brown late and patchy, oak brown late and last to thin; every crown bare on 30 November.
- **The same species per crown** everywhere: `speciesAt` (the inventory / OSM within 4.5 m, else Uccle's mix by hash),
  used by the tree pool (the code in `treeSlot` x 1024), the impostor kit (`ikTint.y`) and the falling leaves.
- **Per card** (vertex stage, one vec4 varying, the same graph in the depth, colour and shadow passes and in every LOD
  of the nested card set): the tree's hash shifts its timing +-5 days, outer / top cards first (+-6), a per-card patch
  (planes +-8); a card turns its HUE at its own luminance (the summer crown's light / shade kept), the light through the
  leaves too. Thinning: a card whose hash is under the crown's thin keeps only its twigs (the winter RG mask, built from
  day 262 on; the bare crowns' colour), monotonic: the depth pass and the shadow pass drop the same texels.
- **Far**: the impostors (baked from the leaves alone) take the mean of 8 stratified cards: colour + light through, and
  their coverage x (leafy share + the twigs' 0.5 of the rest) (impostorKit material.js `alphaScale`); the far tiles'
  orthophoto and the full tiles' far ground blend tint their canopy texels (dark, green-dominated) with the city's mean
  look of the day (`orthoAutumn`), the kit's far-fade ground mean the same in JS.
- **Leaves**: each falling / ground leaf turns by its species' share of the day (the table's `speciesTurn`, leafSystem
  `bySpecies`), so a chestnut drops brown leaves while the planes' are still green-yellow.
- **Hedges / bushes**: while the crowns are on, the plants' season follows the crowns' day (cityPlants.js): beech /
  hornbeam hedges copper and holding, privet duller, laurel / box / yew green; the pool's bushes unchanged.
- **Cost**: 0 draws, 0 passes, 0 lights, 0 new textures or attributes (the R leaf mask becomes the winter RG mask + an R
  leaf-only copy for the bakes from day 262: +~120 KB), 0 triangles; a uniform table (40 vec4) + ~60 ALU per card vertex
  and per impostor vertex (x 8 samples), one RG tap per leaf fragment in the depth / shadow passes while thinning.
- **Not covered**: `?treepool=old` / `?prepass=0` / `?impkit=0` (the old paths keep the summer crowns), the Tree Lab's
  hero species; December's far orthophoto keeps the photo's green (as before).

## No moving blobs (claude/foliageblob, owner 2026-12-02; rule crown-thin-by-leaf, gate row `crowns`)

The owner saw "moving blobs that appear" in the autumn trees while driving (police game) and flying (falcon game).
Cause: the autumncrowns thinning dropped WHOLE leaf cards (each a dense ~70-leaf cluster about a pad wide), so a nearly
bare crown kept a few card-sized leaf blobs, coloured by one random number per card; the nested LODs grow a clump's kept
cards over the ones they shrink as the camera moves, so the blobs grew, moved and came and went. Its gate rows compared
mean colours, which a blob does not move.

- **Leaf levels**: the thinning mask is one RGBA texture (.r all leaves + twigs, .b two thirds, .a a third, .g twigs);
  a card steps down a level at a time by its hash (crownSeason.js cardLook `level`, THIN_LEVELS 3), its colour toward
  the twigs' by its level; the far impostors take the levels' twig share (bareShare). Leaf share = 1 - thin as before.
- **Patch field**: the turn / hue mix / leaf-miner hashes come from a smooth field over the crown (crownField, 3 m value
  noise through its own CDF), read at the cards' drawn corners: a card grown over its neighbours has their colour.
- **Gate**: synthetic crowns at 11 steps through both morph bands, blocks of ~1.5 m: <= 6 % flip per step (before: up
  to 8.4 %, worst maple day 312; now <= 5 %), the --old-thin mutation fails.
- **Switch**: `?crownthin=old` (features.js row) = whole cards and one hash per card. Cost: the RG mask becomes RGBA
  (+~170 KB), ~40 ALU more per card vertex (8 lattice taps), no draw / pass / light.
- **Day 334 (30 Nov) and December**: every crown is twigs only (thin 1), with no leaf card left, so a blob seen on the
  real 30 November is not the thinning (see the foliageblob report for what was checked).

## Round 2 (left)
- Fast-spinning kicked leaves still smear a little under the TAAU at 0.75 render scale (crisp at native).
- (done, claude/leafz) Scripted piles at Wolvendael / park edges; falling leaves in the bike spot
  from its own trees; leaves on parked cars / roofs (the falling ones do land there).
- A wind gust that lifts the litter on its own (the push field from the wind); the leaf rustle sound (hook only, never
  unmuted in tests).
- A timing run with tools/perf/gpuWatch.mjs when the owner is away.

## The parks' raked piles (claude/leafz, 2026-12-03; rule park-leaf-piles, gate row `leaves` "piles")

Round 1 shipped `data/leaves/piles.json` empty and no builder; the field's own piles need a step's foot (kerb, wall) or a
crown over the spot: probed live in the Parc de Wolvendael (?leafz=old, 13 windows) the field gave 13-16 wind piles a
window, all under crowns, small and lost in the lawn's grass; no raked heap on a path's verge.

- **Builder**: `node tools/leaves/buildPiles.mjs [--check]` from the OSM park polygons >= 0.5 ha (`data/raw/osm/area.json`,
  ODbL), their paths and water, the tiles' buildings and LiDAR crowns: piles on the verge beside a path every 18-32 m
  where a big deciduous crown (>= 14 m, not a labelled conifer) is within ~12 m, and under about one big tree in five
  (0.5-0.8 of its crown radius); never on a path (0.8 m + radius off its edge), in a building or water, within 6 m of
  another. 981 piles in the parks the tiles cover: Wolvendael 397, Brugmann 195, the Sauvagere 144, Fond'Roy 108, ...
- **Run time**: the field (`leafFieldCore.js`) keeps a scripted spot only where leaves lie (ground, off the carriageway,
  < ~35 deg); the scripted ones go first among the 16 piles drawn round the camera; season / snow as every leaf.
- **Switch**: `?leafz=old` (features.js row `leafz`): no scripted pile (the round-1 state).
- **Probe**: `debug/leafzProbe.js` (`field()`: what the last field job saw, why a pile is there or not).
