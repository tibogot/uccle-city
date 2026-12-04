---
status: provisional
added: 2026-12-04
check: `falconpass` (tools/audit/falconPassCheck.mjs: real tiles D5 / D6 by the worker's own code, the city's falcon world and the gym's sphereHit: into Stalle's nave, down the Calevoet underpass and out the other side, the corridor's floor / ceiling, every walker hero has a falcon proxy; self-test: ?collide3=old fails)
---
**Rule.** Where a landmark is drawn with a way INTO it (a door to a nave, the stairs and corridor of an underpass), the
falcon's world is open there: its proxy is LAYERED (viewer/falconFlight/passages.js: solid intervals per 25 cm cell,
falconWorker.js layerCells, not the cell's highest point), its collision-only meshes are solid but never a landing, and
the ground's voids (the walker's own, underpassVoids) are no solid for the bird. Every hero the walker collides with
(heroColliders.js HERO_ROOTS) has a falcon proxy.

**Why.** the falcon saw every landmark as a column filled up to its highest point per 1 m cell: Stalle's open door and
nave were solid, and the Calevoet underpass had no proxy at all while the street's ground lay over its wells and corridor,
so the bird could not fly down into it (owner playtest 2026-12-04).
