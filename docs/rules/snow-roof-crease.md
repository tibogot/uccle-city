---
status: provisional
added: 2026-12-03
check: `snowedge` (tools/audit/snowEdgeCheck.mjs "ridge", "shed")
---
**Rule.** The overhead shape pass reads a ridge or valley the raster cuts at an angle as a CREASE, never as a step: on
each axis, when the two planes either side (from the 1st and 2nd neighbours) meet between the neighbours and the cell
lies on them, that axis has no drop edge / wall foot and its slope is the plane the cell lies on. The snow layer's
dynamic cut (too little snow: past the shed pitch, the window's rim) is the 4 mm iso-line of the depth itself
interpolated over the triangles, not the iso-line of a 0 / 1 vertex flag. Gable roofs of 40-55 deg at any angle to the
grid keep every roof cell and their pitch's depth (within 0.05); a curved roof's shed line stays within 6 cm of its 1 m
running mean on the 25 cm triangles. `?xmasfix=old` = before.

**Why.** The steep roofs' snow showed saw-teeth near the ridges (the falcon game's start, 2026-12-01): the slope test
took the flatter side of a ridge cell for the plane, so the bend looked like a 15-25 cm drop on every 2nd-3rd ridge cell
of a roof at an angle to the grid; those cells became cliffs (a dotted cut of holes and teeth along the ridge, the
signed distance blurred round each) and their neighbours got a too-low slope (full-depth bumps). The vertex flag of the
dynamic cut drew the 12.5 / 25 cm triangles along the shed line (9-17 cm teeth). Rule no-saw-tooth-terrain for the snow.
