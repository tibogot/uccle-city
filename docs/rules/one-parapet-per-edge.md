---
status: provisional
added: 2026-12-03
check: `leafzfacade` (tools/audit/leafzCheck.mjs P1-P5, C1) + `zfight` (worstDetails on H1)
---
**Rule.** One parapet per stretch of roof edge, in a building and across the tile's solids: before a building's flat-roof
parapets are drawn (viewer/facadeGeom.js, the roof kit's `parapets`), the longest is kept and a shorter one in the same
plane (5 cm, 2.5 deg), facing the same way, whose height band overlaps a kept or already drawn one is cut to the runs it
leaves free (>= 0.6 m); the tile keeps an index of the drawn ones (`parapetDrawn`). `?leafz=old`: every flat region's own.

**Why.** Owner flicker spot Rue Gabrielle 48 (H1, building 1714307): UrbIS gives its flat roof twice (two solids /
regions 5 cm and 34 cm apart in height over the same footprint edge). The roof kit put a parapet on each region's edge:
two outer faces in the wall's plane (walls+walls pairs), two inner faces and two copings over each other (20.6 m2 of
pairs, visible from the street as a shimmering parapet band). Nothing compared one region's parapets with another's.
