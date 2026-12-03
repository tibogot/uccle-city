---
status: provisional
added: 2026-12-03
check: `falconstrike` (tools/falconStrikeTest.mjs: the stoop from 400 m with Shift and the keys only, the pull-out from 100 m, the Throttle alone and in the game; the old switches fail it)
---
**Rule.** The falcon's speed is the player's, and easy to find. `viewer/falconFlight/falconStoop.js`, flown by
`viewer/falconGym/gymFlight.js` in the city game and the gym lab:

- **The stoop is one held key.** Shift (gamepad LT, touch DIVE, right mouse button) tucks the wings. The falcon dives
  STRAIGHT. With the mouse aim it follows the view, at least 35 deg down. With the keys only it dives 66 deg down: W
  makes it 83 deg, S makes it 49 deg. The heading holds (A / D only nudge it).
- **The keys push over smoothly.** The path turns down at `DIVE.pushIn` rad/s, so there is no lurch. Gravity and the
  tuck build the speed (`DIVE.push`, fading out from 85 to 107 m/s). The 389 km/h record stays the ceiling.
- **Letting go pulls out smoothly.** With the keys, the path comes up at `DIVE.pullRate` rad/s to at least
  `DIVE.pullTo`. That is a minimum pull-out: W cannot keep it diving into the street. With the mouse aim, the path comes
  up at `DIVE.pullAim` to the aim. The ground guard still pulls out harder by itself when the floor is close.
- **Shift never chases a pigeon.** F does.
- **The feel of the stoop.** In the city the stoop adds a FOV kick (`DIVE.fov`) and the air streaks (`DIVE.streak`). No
  new passes. The HUD shows the speed in km/h.
- **The throttle is a target airspeed**, from `THROTTLE.min` to `THROTTLE.max` (40-122 km/h).
  - Space (RT / RB) held ramps the target up. Q (LB / B) held ramps it down. Above the target, the wings glide and then
    flare with the tail.
  - Let go and the target stays where it is.
  - The ramp itself is eased: the target never moves more than `THROTTLE.rate` x dt in a frame, and it only moves the
    way the key asks.
  - Carrying prey lowers the top to `THROTTLE.carryMax`.
  - A small bar on the HUD shows the target and the speed.
  - The keys are physical codes, so they also work on AZERTY.
- **No garbage.** `Throttle.step` returns nothing (the target is in `.vT`): a number returned from a call that is not
  inlined is a heap box.
- `?falcondive=old` and `?falconthrottle=old` bring back the controls from before.

**Why.** Owner, 2026-12-02: "i cant really see how to dive very fast and straight ... slowing down and increase his
speed in a better and more friendly way, also always be careful with the shortcuts that they are all easy to access".

- The gym's Shift only asked for "at least 35 deg down". With the keys, W gave 40 deg at most.
- With a pigeon locked, which near a square is most of the time, Shift was taken by the auto-dive onto that pigeon.
- Releasing Shift handed the full pull to the wing at once: up to 8 g in a frame or two.
- There was no speed control. Space was full wingbeats only while held, and Q was a full flare only while held: two
  extremes, nothing in between.
- A first push of 2.6 g overshot the ring course's turns (the stoop course failed with the gym). The push is 2.0 again
  (the old stoop's), and the aimed stoop follows the aim.

- In the browser check, a keys-only stoop let go around 35 m sank into the street trees with a 1.1 rad/s pull-out.
  At 2.0 rad/s it bottoms out 13 m over them (still eased: the wing's own limit holds the g).

**Check.** `falconstrike`:

- **Stoop:** from 400 m with Shift and the keys only, the path is at least 60 deg down with the heading held (3 deg at
  most), and the falcon reaches 200 km/h within 12 s.
- **Pull-out:** let go at 100 m at full speed. There is no ground contact (5 m or more), and the path rate stays at
  3 rad/s or less.
- **Throttle (alone):** the target is monotonic, never moves more than rate x dt in a frame, is eased in (0.03 m/s or
  less on the first frame), and is clamped (with the carrying top).
- **Throttle (in the game):** Space held 2 s and let go leaves the falcon at least 4 m/s faster, and it stays there. Q
  held makes it slower.
- **No allocation:** 0 GCs on a settled heap.
- **Self-test:** the old switches fail the checks.
