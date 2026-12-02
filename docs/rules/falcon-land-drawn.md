---
status: provisional
added: 2026-12-02
check: `falconland` (tools/falconLandTest.mjs: 4 real tiles, the game's start I6 / H6 and a sample F4 / L8, every perch the pool offers and every touch-down floor checked against the DRAWN geometry under it; self-test and --old: ?falconland=old fails) + `falconperch` (the toe pads on the drawn top, the lamp's knob measured on its triangles)
---
**Rule.** The falcon lands only where a DRAWN surface is under its feet, within 3 cm, at the LOD drawn at landing
distance. A collision solid that is not drawn there (or is bigger than what is drawn) may stop the falcon, but it is
never a floor it touches down or perches on. The falcon's world (`cityStream.js` column) marks each floor `noland`:
0 = a drawn top, 1 = the roof grid off one plane (no touch-down; a perch is still checked on its own by perchOK),
2 = no drawn top. Both controllers read it (the gym's touch-down and "any level top ahead", the current one's touch-down
and spot ahead), and the perch pool (`cityGymWorld.js` perchOK) rejects 2. In detail:

- **Trees as drawn today.** A crown is a floor and a perch only while it is drawn leafy: not in the winter season's bare
  crowns (`BARE_TREES`: `SEASON.winter`, not `?baretrees=0`), not past half thinned in the autumn crowns
  (`crownSeason.js` speciesThin at the crown). A bare crown is brushed through. A trunk's top (inside the limbs) is
  never a landing.
- **Pads are the piece's drawn top**, not a 0.35 m disc: a sill = the window's width x its top face (from the wall to its
  nose), a railing = the handrail's moulded top (+-1.5 cm), a lamp = the lantern's knob (1 cm, ON its axis: the drawn
  triangle there, `lampTopOf`; the old cap was the arm's hook 2.6 cm higher), a ridge = the ridge line between its
  points, a church point 12 cm, the eyrie 25 cm. The lamps' pigeon roosts are not falcon perches.
- **Landmarks from the LOD drawn near** (`levels[0]`, not the far LOD), and only their meshes that draw. The 1 m height
  raster keeps each cell's highest point (solid), but only its FLAT cells are landings: the drawn top at 5 points of the
  cell within 3 cm, and its 4 neighbours flat at its height (`falconWorker.js` raster `land`).
- **Saint-Job from its drawn LOD0**, placed as main.js places it. It replaces church.js's analytic proxy (flat 14.7 m wing
  tops over the drawn pitched wing roofs) as a solid; church.js stays for the roosts' footprint tests.
- **Collision stand-ins whose box top is not drawn there** are solid but no landing: a gate, a hedge, and the street
  props (a bench's box holds its backrest's top over the seat, a café terrace, parked two-wheelers, a Villo dock, a pump,
  a round bin or glass bubble). A garden wall's coping, a pillar's cap, a shelter's slab, an ad panel, a bike box: drawn
  as their box.
- **Roofs: a touch-down only on one plane.** Where the drawn roof grid's 4 x 4 samples round the point are not within
  2 cm of one plane (an edge, a ridge, a step to a higher part, a stack), its value is not the drawn triangle's (up to
  1.5 m over it beside a step, 16 cm under a ridge's crest): no touch-down there.
- `?falconland=old`: the world before. `?falconperch=old` (round 4) implies it.

**Why.** Owner, 2026-12-02: "a lot of time when landing the falcon lands on a not visible mesh making it look he's
floating and that looks bad". Round 5 made the floors match the drawn roofs, ground, sills and garden walls, but its
check measured each perch against the same rule the perch was made by. On real tiles (`tools/falconLandTest.mjs`, the
world before this round): 12,310 bad landing places. 5,117 tree perches and 3,304 touch-down floors were on December's
bare crowns (the falcon world kept the leafy crowns' cores after the bare-winter-trees round); 2,261 sill, 242 railing and
504 lamp pad points stood in the air (the 0.35 m discs round a 7 cm sill, a 5 cm handrail, a 3 cm knob); 290 roof edges on
Saint-Job's analytic proxy; 570 touch-downs where the roof grid was off the drawn roof by an edge or a step; the lamp
perches 2.6 cm over the knob. The landmarks' proxies were rasterised from their far LOD, as cell maxima.

**Check.** `falconland`: 4 real tiles; ~5,400 perches at their point, 3,200 pad edge points over their shapes, 3,600
touch-down floors (900 round Saint-Job) each on a drawn top within 3 cm, measured on the drawn geometry itself (the drawn
roof triangles, the drive surface, the kit's sill / handrail mesh, the lamp's triangles, the roof kit's boxes, the garden
walls, Saint-Job's LOD0 triangles); 0 bad. No tree perch on bare crowns, perches again with summer crowns; a bench's box
solid with no touch-down, a shelter's slab a landing. ?falconland=old: 12,310 bad.
