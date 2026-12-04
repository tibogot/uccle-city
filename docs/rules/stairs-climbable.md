---
status: provisional
added: 2026-12-04
check: `walkpass` (tools/audit/walkPassCheck.mjs: each drawn stair of the hero villa of tile H9 walked up and down in lanes from wall to wall with the real controller, ending on the other level's floor; the way from the street to the villa entrance stairs; the steps' rise under stepHeight) + `underpass` (the Calevoet stairs)
---
**Rule.** Every drawn stair is climbable by the walker, up and down, across its whole width (the lanes from cheek to
cheek, the body's radius in), and the way to its foot is walkable; a walk counts only if it ends on the other level's
floor (not on a roof, a cheek wall or fallen through). A step's rise stays under the controller's stepHeight (0.25 m).

**Why.** the owner was blocked on a villa's entrance stairs (playtest 2026-12-04, tile H9); the stairs were fine, the
drive deck's field hole put a wall 6 m before their foot (rule field-hole-no-rim). Checking a stair alone missed it: the
walk starts at the street.
