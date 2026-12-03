---
status: provisional
added: 2026-12-03
check: `falconeat` (tools/falconEatTest.mjs: the game's FalconLitter on the gym controller over a flat square: the swoop, one at a time, the bin, the drop elsewhere, the round; `?falconcleanup=0` fails the keys check)
---
**Rule.** Litter is a light, cheap game layer: real bins, one draw, one item at a time, a forgiving drop.
`viewer/falconGame/falconItems.js` (the pure state) with `viewer/falconGame/litter.js` (the view, the glue):

- **Where.** Cans, bottles and wrappers lie round the real bins of `data/furniture` (the tiles within 420 m of the
  eyrie), the basketball hoops and the Place Saint-Job, on open ground at street level (`placeLitter`, a seeded
  random). In the Christmas season a sausage lies on a counter in front of a market chalet at the Place (food).
- **Cost.** One `InstancedMesh` for all four shapes (`ikind` per instance; the other shapes collapse to a point in the
  vertex stage), a pool of `FIELD_N` items, no shadow cast, static buffers with update ranges, motion vectors through
  `InstancePrev`. No light, no `DynamicDrawUsage`, nothing allocated per frame in the pure parts.
- **Grab.** Flying, the item nearest the view is marked (its pill: F GRAB in the window). F starts the **swoop**: a
  `StrikeRun` onto the still item, the strike camera on it, a light slow motion; the talons take it within
  `GRAB.grip` m, else MISSED. Standing beside an item, F picks it up with the beak (rule falcon-eat-feed).
- **The weight.** A held item makes the falcon its mass heavier (`ITEM.<kind>.mass`).
- **One at a time** (`PreyHold`): holding anything, no swoop, no pick, no pigeon lock.
- **The bin.** Holding litter in flight, the two nearest bins are ringed (BIN · m, G DROP! when the drop goes in), an
  aim cross shows where a let-go falls, and the arrow points to the nearest bin. G lets go: the item falls with the
  falcon's velocity (`predictFall`, the same integrator as the fall). It goes in when it crosses the opening within
  `BIN.catch0 + BIN.catchK x height` m (at most `BIN.catchMax`): the correction is eased in over the whole fall, with
  no snap. Elsewhere it lands and lies there, to be picked up again.
- **The clean-up run** (the mode "Clean-up run"): timed rounds of `ROUND.T` s with a goal (`ROUND.goal`). Points per
  item by kind, x1.5 from `ROUND.skyH` m, x2 from `ROUND.skyH2` m, SWISH +5 near the centre, a STREAK bonus. Pigeons
  are not hunted. The HUD card shows the round, the time and the score. Passed: the next round is offered; failed: the
  same again.
- **Switch:** `?falconcleanup=0`: no litter and no clean-up mode.

Checks (`falconeat`): the swoop and the grab with the weight, no second swoop while holding, G over a bin scores, G
elsewhere lands, the round's pass / fail and points, the key registry's clean-up mode, the allocation of the pure parts.
