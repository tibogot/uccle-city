---
status: provisional
added: 2026-11-28
check: `wallkey` (tools/audit/wallKeyCheck.mjs)
---
**Rule.** A look picked by a hash (a material, a tone, a variant) is keyed by something that belongs to the object itself and does not move when unrelated data changes: a quantised point of its own geometry chosen order-independently (its lowest end point, x then z), its own id. Never by its position in a list (the first edge, the index of a polygon), which any change elsewhere in the same build re-orders. Retaining walls (viewer/streets/retainWalls.js `runLooks`): the run's lowest end point, rounded to the cm.

**Why.** The tour's lycee-front view had a low brick wall under the Lycée Français railing that came back red-brown in some runs and sand-coloured ("lit") in others; its tolerance was loosened to 30 % of a cell with "source not found" (2026-11-17), and claude/kerbs accepted it as "a known unstable spot" (2026-11-28). It was not lighting: the retaining wall's tone was hashed from its run's FIRST edge, and claude/kerbs' garden-drive cuts re-ordered the sidewalk's edges, so the run's first edge changed and the wall went from tone 0 (red-brown) to tone 3 (sand). On a fixed build it never changed (21 foundation runs, the same colour); every branch that touched the sidewalk cut could flip it, and any wall in the city with it.
