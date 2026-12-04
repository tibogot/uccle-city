---
status: provisional
added: 2026-12-04
check: `walkpass` (tools/audit/walkPassCheck.mjs: a synthetic field hole crossed in and out, the census of every layer that cuts the walker's field in viewer/, Stalle's west door and the hero villa of tile H9 walked with the real controller; self-test: ?collide3=old fails)
---
**Rule.** A layer that cuts the walker's terrain field out under a room, a deck or a cell (Heightfield.height returning
-1e4) makes a HOLE, not a cliff: the field (viewer/character/world.js capsule) treats a sample at or under `HOLE` as no
ground, so its slope next to a hole is the ground's own on the other side. Every such cut returns a height <= `HOLE`
(the census counts them), and every region cut out this way can be walked into AND out of on its own floor (the model's
triangles).

**Why.** the field's slope was a central difference across the rim (~-2e4 over 0.5 m): a vertical wall 0.25 m outside
every cut-out region, its normal pointing into it. A body walked into such a region but never out: out of Stalle's nave
through its open west door, and off a hero villa's drive deck onto its forecourt, 6 m before its entrance stairs (owner
playtest 2026-12-04, "blocked on the villa's stairs"). The stairs themselves were climbable; the way to them was not.
