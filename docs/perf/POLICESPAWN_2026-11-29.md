# The police spawn's character boot (claude/policespawn, 2026-11-29)

Rule spawn-boot-lazy, gate row `spawnboot`, switch `?spawnboot=old` (features.js row).

## Where the 8-14 s "spawn third person boot" went (before)

New `__gameTimes` marks (viewer/main.js thirdPerson, viewer/character/cityHook.js buildCityCollision / buildTile;
`col tile <name>` = [wall, gather wall, gather main-thread busy, worker BVH, worker prisms] ms). One diagnostic
`?game=police` load (2026-11-29 ~04:10, owner present, machine loaded):

| part | ms |
|---|---|
| `import("./character/cityHook.js")` (the character code, under the boot's load) | 2679 |
| collision world: manifest.json fetched again | 344 |
| collision world: first sync, 6 tiles one after another (E4 1008, F4 1396, E3 1088, F3 710, E5 507, F5 487) | 5199 |
| (per tile: gather wall 107-877 ms for 8-136 ms of main-thread work: rAF-paced 4 ms slices under slow hold frames; worker BVH 114-304 ms) | |
| ThirdPerson construction, the rest | ~150 |
| **spawn third person boot** | **8396** |

Not in it: KTX2 / model parse and pipelines. The character model (`tp.useCharacter`) already loads and compiles in the
background (not awaited), during the area hold. The police player starts seated in the car; the character is needed
at the first E (get out), on the spawn's tiles.

## The change

- The character code is fetched during the boot cover of a `?game=police` start (main.js `loadThirdMod`), reused by
  the spawn.
- The kit's third-person spawn (kit.js spawnPlayer) boots the character `lazy`: `cityCollision` returns at once (the
  terrain heightfield in, the viewer's manifest, no fetch), builds its tiles in the background one at a time, the one
  nearest the camera target first (re-read after every tile: the teleport's destination as soon as it jumps); while the
  play loader is up only the tiles within 150 m of it (the rest after the loader lifts: no competition with the ring's
  tiles the loader waits for); the landmark hook is not awaited.
- The teleport (main.js) waits, after its area hold and before the loader closes, for `collidersNear(spawn, 150 m)` (the
  tiles' own colliders), then stands the character on them again (it stood on the heightfield until its tile's kerbs
  were in). The landmarks' character BVHs are not waited for (as before): in a first version they were, and 2 of 4
  starts sat at the 30 s limit.
- The old path (`?spawnboot=old`, and every non-kit caller: the button, ?view=third, the walk mode) is unchanged.

## Numbers (one session 04:15-04:55, alternated, fresh tab each, page in front, `hasFocus` true at every poll)

Machine: system preflight RED before the session (1.1 of 15.7 GB free, Chrome 6.1 GB in 44 processes: the owner's
Chrome, left alone; CPU / GPU at rest OK once our tab was parked; servers 8840 = this job, 8841 = another job).
gpuWatch over the session: median 65 C, max 83 C, power-capped 52 % of samples, verdict HOT. Owner present. Absolute
times are high and noisy; only the A/B pairs mean anything.

| run | boot (spawn third person boot) | spawn teleport (+ area) | of which colliders wait | police spawn total | cover -> play | ring tiles ready (ms into the spawn hold) |
|---|---|---|---|---|---|---|
| OLD 1 | 13.8 s | 25.0 | - | 39.0 | 45.8 | 15.6 |
| NEW 1 | 0.9 | 31.0 | 0.0 | 32.5 | 38.8 | 27.1 |
| OLD 2 | 10.9 | 22.0 | - | 33.0 | 38.0 | 16.4 |
| NEW 2 (hero wait bug) | 0.07 | 69.9 | 30.0 (limit) | 70.1 | 72.6 | 38.4 |
| NEW 3 | 1.3 | 31.2 | 0.0 | 32.6 | 37.8 | 30.9 |
| OLD 3 | 11.1 | 19.9 | - | 31.0 | 42.9 | 15.2 |
| NEW 4 (hero wait bug) | 0.08 | 61.1 | 30.0 (limit) | 61.3 | 70.8 | 29.9 |

- **Boot: OLD median 11.1 s -> NEW median 0.5 s** (all four NEW runs 0.07-1.3 s).
- **Police spawn total: OLD median 33.0 s, NEW (the two runs without the hero-wait bug, which is fixed) 32.5 / 32.6 s.
  Cover -> play: OLD median 42.9 s, NEW 38.8 / 37.8 s** (the cover -> play spread is mostly the kit's own steps before
  the spawn: map wait 2-4 s, waypoint 0.5-1 s).
- The time to play does not fall with the boot: the spawn hold's ring tiles end **~27-31 s after the spawn starts in
  both** (OLD: boot 11-14 s + tiles 15-16 s into the hold; NEW: 27-31 s into the hold). The old blocking boot never
  held the tiles back: they kept streaming beside it (the boot tile is already E4, the yard's tile). The ring's full
  tiles are the critical path: 8-25 s each under the loader (`+ tile F5 (19181 ms)`, `G3 (24797 ms)`) although they
  come from the tile cache (`cache: true`) and their main-thread work is 0.2-0.5 s each.
- The fixed hero wait was not re-timed as an A/B (owner present, browser needed by another job). One functional load
  of the final code (04:58): boot 0.8 s, colliders wait 3 ms, no time limit hit, the colliders built by play = exactly
  the 4 tiles within 150 m (E4, E3, F4, F3; the rest after the loader lifted), the player seated in the car.

## Next lever (not done here)

The ring's full tiles under the spawn hold: 8 tiles in `settle` mode (the whole ring, main.js areaReady SETTLE_RING),
cache hits, little main-thread work, yet 8-25 s each wall clock. Find what each waits on between the worker answer and
`+ tile` (the per-tile fetches started in loadTile: street life worker, gardens, plants, ivy, stops, furniture, street
kit, fuel, two-wheelers, the ortho; the hold's 3-at-a-time limit; the throttled main loop) with a per-step timeline of
one slow ring tile.

## Correction (functional check, 2026-11-29 later)

A get-out / walk / get-in check found a bug in the NEW path as timed above: the character is booted lazily and
teleported in the same moment, so it has drawn no frame and `getPlayer()` reads its interpolated sample (`tp.x / z`)
as 0, 0. The teleport's area hold therefore waited for the ring round the map's origin (G3-G5 appear in the NEW runs'
tile lists), and collidersNear(0, 0) sat at its 30 s limit (the two "hero wait" runs: that was this, not the
landmarks). Fixed: the hold's point for a third-person arrival is the controller's own position (main.js teleport,
gate line in spawnBootCheck.mjs). So the NEW area-hold / spawn-total / cover-to-play numbers above are NOT valid; only
the boot times (0.07-1.3 s vs 10.9-13.8 s) are. A re-timed A/B is still to do.

Functional check after the fix (one load each, same scripted walk, machine very loaded: play at 107-116 s): out of the
car at once after play (4 spawn tiles built, the rest building), 35 m across the yard, a strafe, 46 m back until stopped
at the same wall / corner as ?spawnboot=old (-493.6, -375.7), no fall-through, no airborne glitch, steps of <= 0.5 m per
0.25 s on the kerbs / slopes, back in the car with E: NEW and ?spawnboot=old behave the same.
