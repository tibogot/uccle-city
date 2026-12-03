---
status: provisional
added: 2026-12-03
check: `leafzfacade` (tools/audit/leafzCheck.mjs C1) + `zfight` (worstDetails on C5)
---
**Rule.** One buttress per spot (0.9 m) on a landmark's walls, whatever its height: the faces' buttress candidates are
collected for the tile and the TALLEST one per spot is drawn. `?leafz=old`: a second one when the tops differ by >= 1 m.

**Why.** Owner flicker spot Rue Baron Guillaume Van Hamme 56 (C5, landmark building 1583087): two faces of one wall plane
with different tops each placed a buttress at the same spot (tops 45.4 and 42.8 m); the old "one per spot" test kept both
because their heights differed by more than 1 m, so their four sides were coplanar from the foot up to the lower top
(49 pairs, 16.3 m2), a flickering pier from the street.
