---
status: provisional
added: 2026-12-04
check: `xmas3` (tools/audit/xmas3Check.mjs S1, R1)
---
**Rule.** A capping beam on a roof crease (ridge tiles, hip ribs: viewer/facadeGeom.js `beam`) meets both roof faces:
each shoulder's lower edge lies 2 cm INTO its own face at the beam's half-width (the face's real drop across the crease,
from the two faces' normals: `beamDrops`), never at a fixed depth under the crease. The joins rule for a detail sitting
on a slope: no floating edge, no gap to look under. `?xmas3=old`: the fixed section.

**Why.** The beam's shoulders ended 0.35 h (4.9 cm) under the crease whatever the roof: over any slope steeper than
~21 deg across the crease the face fell away faster (a 50 deg roof's hip: 3.5 cm gap, a 45 deg gable's ridge: 8 cm). On
the tiles E4 + I6, 2,355 of 3,002 ribs floated. Under the floating shoulder the shaded roof read as a dark line along the
rib; on the snow days the rib (dark, no weather) stood half out of the snow layer: the dark DASHED line along the hips
west of the parvis Saint-Pierre and on Saint-Job (docs/CHRISTMAS.md, listed by claude/xmasfix as "the roof's hip line").
