---
status: provisional
added: 2026-12-03
check: `coplanargap` (tools/audit/coplanarGapCheck.mjs S1-S4, R1, C1) + `zfight` (worstRoofs)
---
**Rule.** Two same-facing triangles are "in one plane" when their planes lie within the separation (6 mm) OVER THEIR
OVERLAP (the gap is linear over it: its largest at a corner of the clipped overlap), not when the other triangle's
corners lie within it. The corners only serve as a quick reject, wide enough for any pair that can be within 6 mm over
some overlap (4 x 6 mm + 2 cm, the census's own). The census measures the same way (coplanarPairs: separation over the
overlap), so the clean-up and the census agree. `?smallfix2=old`: the corner test.

**Why.** Av. Maxime Van Praag 1 (F2, UrbIS building 1720668): its flat roof is a fan of large triangles a few tenths of
a degree apart (UrbIS rounding). Two of them overlap over 9.16 m2 and lie 1.4 mm apart there, but the kept one's corners
were 18.6 mm off the other's plane: viewer/coplanarClean.js skipped the pair and both were drawn (a shimmering roof,
left open by claude/leafz). The zfight row gated tile totals, so one building's 9 m2 hid under the 45 m2 ceiling.