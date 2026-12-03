---
status: provisional
added: 2026-12-03
check: `huddeclutter` (tools/audit/hudDeclutterCheck.mjs)
---
**Rule.** Screen labels the game draws next to each other (the falcon clean-up run's two bin labels, and any new
world-anchored HUD label set) go through one layout pass that places them in priority order (the hot / the nearest first)
in a slot that misses every label already placed (under its marker, then over it; a slot clear of the other markers
first) and hides a label with no free slot; its marker stays. Two labels are never drawn over each other. The width is
estimated from the text (no DOM read per frame). `?smallfix2=old`: every label under its ring as before.

**Why.** viewer/falconGame/litter.js marked the two bins nearest the falcon with a ring and a label under each, each
placed on its own: two bins a few metres apart (a pair on the Place, one behind the other along the view) projected a
few pixels apart and "BIN · 120 m" was drawn over "BIN · 125 m" (owner, the clean-up run's HUD). Nothing compared one
label's box with the other's.