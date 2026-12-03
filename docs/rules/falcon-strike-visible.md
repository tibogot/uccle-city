---
status: provisional
added: 2026-12-03
check: `falconstrike` (tools/falconStrikeTest.mjs: the simple player over a flat square with the gym controller, the strike camera through a real three.js camera, one prey held 50 s, the drop; the old switches fail it) and `falconcity` / `falconfun` (the catch rates)
---
**Rule.** A catch is something the player sees happen, and the falcon holds one bird at a time.
`viewer/falconFlight/falconStrike.js` with `falconGame.js` (strikeFun, beginStrike, strikeStep, strikeOver, strikeCam):

- **The pigeon is readable from far away.** In the city its lock marker (`hunt.js`) is sized from the bird's projected
  size (16-44 px). It carries a pill that says what to do:
  - F STRIKE: in the window
  - CHASE: F is held
  - hold F
  - DODGE!
  It is a soft ring, not a blob.
- **The strike follows from flying at the pigeon.** Hold F to chase the marked bird: the chase flies `STRIKE.chaseOver`
  m/s faster than the bird. The strike starts when the bird is in the window:
  - within `STRIKE.range` m
  - ahead, within the cone
  - closing within `STRIKE.tti` s, or closer than `STRIKE.close` m
  - or, with F held and the gym controller, holding the gap within `STRIKE.lunge` m
  - with a clear line to it
  A press of F counts for 0.35 s (the assist window). Nothing is grabbed at a distance.
- **The strike itself (`StrikeRun`)** is a Hermite path from the falcon's position and velocity to the bird's lead
  point. The talons go forward, and the bird flinches. The game slows to x`kMin`-`kMax` so that the strike takes about
  `STRIKE.real` s, then holds `STRIKE.hold` s and eases out over `STRIKE.out` s.
- **The strike camera** (`falconCamera.js strikeFrame`) sits over the falcon's shoulder along the line to the bird. It
  picks its side once per strike, casts the boom, and looks between the two birds weighted toward the pigeon, so both
  are in frame.
- **No pop, no teleport.** The pigeon flies on in the world until the talons reach it (the grab is within 0.6 m). Then
  it is held in the talons.
- **A miss reads as a miss.** A racer with its dodge ready jinks against a slow closing, as does any bird approached
  wider than `STRIKE.missAngle`. The talons close where it was going to be. It flees, and the banner says DODGED or
  MISSED.
- **One prey at a time.**
  - With a bird in the talons, nothing is locked or caught, and the arrow points home.
  - G (gamepad d-pad down, touch DROP) drops the bird. It falls from the talons and lies where it lands (`PreyFall`; the
    talons get a fresh pooled mesh, so nothing pops).
  - Landing on the eyrie's ledge delivers it.
  - The held bird makes the falcon `STRIKE.carryMass` kg heavier and lowers the throttle's top.
- **The hook for B3 (eat / feed)** is `PreyHold`, at `game.hold`.
  - `on("catch" | "drop" | "deliver" | "stolen" | <any>, fn)` returns `off()`.
  - `take(kind, slot, look, t)` and `release(how, t)`; `release` returns false when nothing is held.
  - It counts the catches, drops and deliveries.
- **A bird that keeps the gap is let go.** If it climbs away and the chase gains less than `STRIKE.giveUpGain` m in
  `FUN.giveUp` s (the gym controller; the current one keeps its 0.5 m), the bird is dropped from the lock-on for 8 s (`Pigeons.skipHard`) and the arrow shows another one.
- **No garbage per frame.** `StrikeRun` keeps its points in its own class (`P3`): an `{x, y, z}` literal shares its
  hidden class with every other one in the page, and one that ever held a non-number boxes every write. Its time scale
  and camera weight are fields (`ts`, `cw`), not returned numbers. Math.hypot is not used per frame.
- `?falconcatch=old` brings back the catch from before.

**Why.** Owner, 2026-12-02: "for the catch pigeon game i feel it still confusing ... we hold F and boom the pigeon appears
in the falcon hands", and "i guess it will look strange if we can catch many pigeons at once".

- The fun catch grabbed within 5.5 m of the talons: the bird jumped into the talons, and the camera showed only the
  falcon.
- A held bird did not stop the next lock, so a second catch replaced the first one.
- The headless reproduction of the new window: a climbing pigeon kept the 18-23 m gap for 20 s (the chase flew at the
  bird's own speed). The give-up also never let it go: a 0.5 m creep reset its timer, and a bird given up was locked
  again at once (the skip was only a score penalty).

- In the browser check, the first drop threw: the game passed its plain `{x, y, z}` to three's `getWorldPosition`,
  and the headless stub had its own `getWorldPosition`, which hid it. The drop now reads the mesh's world matrix, and
  the test's bird hands back a real `Object3D`.

- The lunge and the stricter give-up are for the gym controller only. With the current controller (`?falconctl=current`)
  they changed its chases enough to put one auto-dive of the `falconfun` 150 m stoops into a wall.

**Check.** `falconstrike`, over 3 seeds:

- The strikes happen.
- Both birds are inside the frame every frame the strike camera is in.
- The pigeon is never hidden before the grab, never jumps (each frame's step stays within 1.6 x its own speed), and is
  grabbed within 0.6 m.
- The slow motion lasts 0.5-1.3 real s.
- Holding a bird for 50 s: no lock and no second catch.
- The drop fires its event, the bird falls, the falcon is lighter, and it hunts on.
- The PreyHold hook works.
- No allocation.
- The old switches fail the checks.

`falconcity`: the gym's fun catch still gets 3 or more in 90 s, the first within 30 s, with the bot dropping its prey.
`falconfun`: the current controller's catch rates.
