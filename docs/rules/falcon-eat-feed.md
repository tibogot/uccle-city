---
status: provisional
added: 2026-12-03
check: `falconeat` (tools/falconEatTest.mjs: the game's FalconGame with the gym controller over a flat square: the meal, the energy, the feed at the eyrie, the beak's pick; `?falconeat=old` fails it)
---
**Rule.** Prey is food. The falcon eats it on a perch and feeds it to the eyases at the eyrie, and both take time the
player can see. `viewer/falconFlight/falconEat.js` (the pure state) with `falconGame.js` (beginMeal, mealTick, mealDone):

- **Eat.** Perched anywhere but the eyrie with food in the talons, E eats it. The meal takes `EAT.T` s:
  - the **mantle**: the wings spread and lowered over the prey, the tail fanned, the body bowed (`gymBird.js` /
    `falconBird.js` pose options `eat`, `peck`);
  - `EAT.pecks` **plucks** with the beak: the head down, a tug up, a small puff of feathers at each tug
    (`featherPuff.js`; a sausage has no feathers). The prey shrinks;
  - the swallow. Then the hold is released (`"eat"`), the weight goes, the energy comes back by the food's value
    (`FOOD`) and +10 points.
  - The falcon stays while it eats. E or Space hurries the meal (the rest in 0.25 s); it never takes off mid-meal.
  - **No gore**: plucked feathers and a shrinking body, nothing else.
  - The camera frames it (`falconCamera.js eatFrame`): low, beside and ahead of the falcon, one side per meal, the boom
    cast against walls. Its scale is the falcon's size (not the chase view's distance scale), the feed's side is picked
    on the line to the scrape (not the perch's yaw), and its floor is the one UNDER the camera: the first browser run put
    the feed's camera 11 m over the eyrie's ledge (the belfry roof read as the floor), looking at the street.
- **Energy.** The tiercel's food reserve (0..1, the HUD's energy bar). It drains in flight, more with wingbeats. Under
  `EAT.energy.full` the stamina's top is lowered (`staminaCap`, down to `EAT.energy.capMin`): a hungry falcon tires
  sooner. Under `EAT.energy.low` it says "hungry". On in the game's hunting modes only (`energyOn`), off in the labs.
- **Feed the young.** Landing on the eyrie's ledge with food starts the feed (`EAT.feedT` s): the eyases beg toward the
  tiercel, and he plucks and passes a morsel with his beak to each eyas in turn, his head turned left, middle, right.
  Then the female takes the rest in (`fam.force("feed")`) and the delivery counts, as before.
- **The beak.** Standing on the ground beside a light item (litter, a sausage), F picks it up with the beak (a short
  peck, `EAT.pickT` s). The talons catch; the beak carries small, light things (`ITEM.<kind>.beak`).
- **One item at a time** (`PreyHold`): a held item of any kind blocks every new catch, grab and pick.
- **Switch:** `?falconeat=old` is the game before (no meal, no energy, the delivery at once).

Checks (`falconeat`): the meal (its length, the mantle and the plucks in the pose, the falcon stays, Space hurries it,
the release, the weight, the energy); E with nothing held is the take-off; the energy drain and the stamina cap; the
feed (not at once, three morsels, the head turned, then the delivery and `fam.force("feed")`); the beak's pick; the
sausage eaten; the old switch fails the checks.
