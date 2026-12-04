---
status: provisional
added: 2026-12-04
check: `plates` (tools/audit/platesCheck.mjs: the census tools/audit/census/plates.mjs on E6 E3 D7 H7 E8 C7, all 0, ?nodefix=old must fail; the data current)
---
**Rule.** A street-name plate is ON what the city draws and ALONG the street it names. A post plate hangs on its kit post
(same spot, same foot, turned with it); a wall plate's back lies on the wall the tile worker draws (all of it: 5 rays,
at most 8 cm off, never into it: not through a door canopy, a pilaster or a band), never on a solid a hero or the art kit
hides. Its face is within 30 degrees of the axis of the street it names where it stands (that street's nearest OSM
centre-line piece, not the junction arm's first piece) and looks at that street. The bake pass
tools/streetlife/plateFit.mjs (run by tools/streetkit/build_streetkit.py after snapProps) judges every plate against the
drawn walls and the named street: it turns a post plate (and its post) to its street, re-seats a wall plate on the drawn
wall (slid / raised up to 1 m), drops it when another right plate of that name stands at the junction, else puts it on
its own post at that street's kerb (offLane, as snapProps). Every change keeps its old state under `fit0`;
`?nodefix=old` = plateFit.js plateOld.

**Why.** Owner playtest 2026-11-18: "a street-name plate floating away from its pole; signs in the wrong rotation". The
post plates were fixed against their posts (rule 30, 237 -> 0), but nothing compared a plate with what is DRAWN behind it
or with the street it names. Census 2026-12-04 (all 120 tiles, 2,157 plates): 175 wall plates off their drawn wall (56
with no wall at all: on solids the heroes hide, Rue Papenkasteel E6 by the Papenkasteel house; 99 buried in a door
canopy / band / pilaster or behind the drawn face; 20 floating 8-81 cm in front of it) and 100 plates more than 30 degrees
across the street they name (83 wall, 17 post). Causes: build_streetlife.py aimed each plate and chose its wall by the
junction arm's FIRST centre-line piece (a short link, a bend at the node), snapProps.mjs moved post plates out of the
lanes (up to 9 m, round a corner) without turning them, and the builder placed wall plates on UrbIS solids, not on the
walls the city draws (heroes' hidden solids, the façade kit's set-backs, the details' canopies and bands).
