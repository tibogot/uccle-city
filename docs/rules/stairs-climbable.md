---
status: provisional
added: 2026-12-04
check: `walkpass` (tools/audit/walkPassCheck.mjs: each drawn stair of the hero villa of tile H9 walked up and down in lanes from wall to wall with the real controller, ending on the other level's floor; the way from the street to the villa entrance stairs; every door-step flight of tiles D5 / I6 climbed to its top tread; every hero's flights found in its LOD0 (tools/audit/stairFlights.mjs) walked up and down, the known model defects in tools/audit/walkPass.allow.json; self-test ?collide3=old) + `underpass` (the Calevoet stairs)
---
**Rule.** Every drawn stair is climbable by the walker, up and down, across its whole width (the lanes from cheek to
cheek, the body's radius in), and the way to its foot is walkable; a walk counts only if it ends on the other level's
floor (not on a roof, a cheek wall or fallen through). A step's rise stays under the controller's stepHeight (0.25 m),
the first one over the drawn pavement too. Every step that is drawn is a walker collider: the door steps the tiles draw
(the façade kit's, the maison de maître's) are prisms (viewer/character/stepColliders.js) and reach the pavement
(placement.js / facadeGeom.js stepsMore: more steps while the ground in front of the last one is more than a riser
under it). A hero flight a model draws wrong is listed with its reason (walkPass.allow.json) until the model is fixed.

**Why.** the owner was blocked on a villa's entrance stairs (playtest 2026-12-04, tile H9); the stairs were fine, the
drive deck's field hole put a wall 6 m before their foot (rule field-hole-no-rim). Checking a stair alone missed it: the
walk starts at the street. The door steps were drawn but no collider (the walker went through them at pavement
level), and up to 3 a door (6 at a raised one) with a tread dropped when either end was under a sloping street: their
first riser was up to 0.6 m (D5: 16 of 119 flights). The hero census (2026-12-04) found three model defects: Saint-Job's
front flight starts 1.15 m over the drawn square, Van Buuren's garden flight has 0.29 m risers, the Rosaire's flight
stands 0.39 m over the falling street at its west end.
