---
status: provisional
added: 2026-12-04
check: `walkpass` (Stalle's west door walked in and out through the walker's hero soup, heroTriangles) + `falconpass` (tools/audit/falconPassCheck.mjs: the gym's sphere flown in through the door; self-tests: ?collide3=old fails)
---
**Rule.** A door drawn to OPEN (its leaves swing as the player comes: userData.door on the mesh) is never a collider in a
soup taken once: the walker's hero triangles (viewer/heroTris.js `opens`) and the falcon's proxies (cityStream.js
addProxy) leave its leaves out, and the room behind it carries its own colliders (the interior cell). The falcon opens
the door too, from further out than the walker (stalleCity.js: within 16 m, it comes at 10 m/s and more).

**Why.** Stalle's LOD0 west door leaves, drawn closed, were in the walker's soup (taken once, in the closed pose) and in
the falcon's raster: the walker stopped on the threshold of the open door and the falcon hit a door that was drawn open
(owner playtest 2026-12-04).
