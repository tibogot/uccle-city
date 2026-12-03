---
status: provisional
added: 2026-12-03
check: `falconalpha` (tools/falconAlphaTest.mjs: the game's FalconGame with the gym controller over a test town, the game's perch pool and the flock read from the game: the formation radius, the separation, no body inside a solid, every young perched on a DRAWN top near the leader, the take-off after it, catch up / respawn out of sight, clear of the strike, the view on the real v2p rig, < 96 B a frame; self-tests: a flock trusting an undrawn point fails the landing check, ?alpha=0 removes the option)
---
**Rule.** THE ALPHA: in the falcon game the player's tiercel can lead a small flock of `ALPHA.n` (6, a constant) YOUNG
falcons. It is a start-menu option ("Alpha: lead 6 young falcons", OFF by default); `?alpha=1` forces it on, `?alpha=0`
removes it (no option, nothing built). The flock is `viewer/falconGame/alphaFlock.js` (pure, no allocation per frame);
the birds are `viewer/falconGame/alphaView.js`.

- **Who.** Each young is a COPY of the player's v2 falcon (`GymBird.copy`: the loaded glb's geometry, clips and far LOD
  shared, its own skeleton, mixer and layers) in the JUVENILE plumage of `models/bird/v2p/` (brown, the same face):
  one material set cloned once for all the young (the eyes the player's own material). No light, no
  DynamicDrawUsage; their pipelines warmed under the play loader.
- **Fly.** A loose wedge beside and a little behind the leader, each bird its own slot that wanders slowly (a young
  drifts ahead and back), spread with the speed; the slot's pull plus the leader's velocity, separation from each
  other and from the leader; the speed capped a little over the leader's, more when far: they CATCH UP by flying.
  Between blocks the wedge narrows to a file down the street before a slot is lifted over the roofs; a block between a
  bird and its slot is flown over (the line sampled); a probe ahead (0.5 / 1 / 1.8 s, one a frame) climbs over a solid
  or turns from a tall one; a step that would end in a solid slides along it or climbs: never inside a building.
  The STOOP is followed with a lag: each bird replays the leader's fold 0.2-0.8 s late and the wedge trails along the
  dive. Wingbeats: flap-glide bursts on each bird's own phase, the clips started out of step. While they fly the chase
  camera sits `ALPHA.zoom` (1.8) x further back (the wheel still zooms), so the flanks are in view.
- **Lost.** Farther than `ALPHA.far` m, or out of view and farther than `ALPHA.lost` m for `ALPHA.lostT` s: put back
  OUT OF SIGHT behind the camera (free air, the leader's velocity), from where it catches up. Never a visible jump.
- **Land.** When the leader perches, each young picks a free perch within `ALPHA.perchR` m from the falcon's OWN perch
  pool (`cityGymWorld.js` ledges, each checked by `perchOK` to stand on a drawn top: rule falcon-land-drawn), re-checked
  against the falcon world's column (its floor at the point, not `noland` 2), never the eyrie's ledge, never within
  `ALPHA.landMin` m of the leader or another young; else a level drawn touch-down spot round the leader (column
  `noland` 0 + `perchOK`); else it circles over the leader and tries again. It flies to an approach point whose line to
  the perch is clear, then a Hermite final with the Land clip's flare, then turns round to the perch's way.
- **Idle.** Head turns (the head bone turned about the vertical after the pose), preening (head down and round to the
  shoulder), now and then a wing stretch.
- **Take-off.** When the leader flies again, each perched young launches after its own delay (`ALPHA.takeoff`,
  0.15-1.2 s): a jump up and out (the TakeOff clip), then the wedge.
- **Never in the way.** The young never hunt, never lock or catch anything, never take an item; through the leader's
  strike or swoop the wedge drops back and they keep clear of its point.
- **Cost.** Per young: near LOD 7,268 triangles (body, eyes, feathers: 3 draws), far LOD 2,276 (body + feathers: 2
  draws; the far eyes are never drawn); the near body and feathers cast shadows, the far none. The clips posed every
  frame near and on screen, every 2nd frame far, every 6th off screen. Budget: <= +1 ms CPU, <= +0.5 ms GPU a frame
  (measured with `?gputime=1`, on / off alternated: docs/FALCON_GAME.md "The alpha").

**Why.** Owner, 2026-12-02: "THE ALPHA: the player's falcon leads a small flock of 5-6 young falcons that follow it. When
the player lands somewhere, they land too, on nearby perches. That would be funny." The young must look like birds
(no clipping into each other or into buildings, no popping, no floating perches: rule falcon-land-drawn) and must cost
little enough to keep the falcon game's frame (the playtest's perf #1).

**Check.** `falconalpha`: ALPHA.n young (5-6); in a scripted flight with the game's own gym controller every young
within the formation radius (2 x in the stoop), never closer than 0.8 of their drawn span, the stoop followed with a
lag; no body inside a block, the tower or the bench at any frame; every young perched ON a drawn top within perchR + 1 m
of the leader, no two on one point; each launches after the leader by its own delay; catch up by flying, respawn out
of sight; >= 6 m from the strike's point; the view: ALPHA.n copies, one shared juvenile material set, the LOD budgets,
no light; < 96 B a frame. Self-tests: a flock that trusts unchecked points (an undrawn bench top offered) fails the
landing check; `?alpha=0` removes the option.
