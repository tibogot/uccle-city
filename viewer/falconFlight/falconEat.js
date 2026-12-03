// EAT, FEED THE YOUNG, THE BEAK (claude/falconB3, rule docs/rules/falcon-eat-feed.md; ?falconeat=old = before).
// Owner 2026-12-02 (falcon round B): "eat: land with prey, mantle over it, pluck it with the beak, feathers fly, no gore,
// restores energy"; "feed the young: carry food to the eyrie, the young eat"; "the beak carries small light items and
// passes food to the young; the talons catch".
// Before: landing on the eyrie's ledge with prey dropped it there at once (the female took it in off screen), the falcon
// could not eat at all, and nothing needed food: stamina came back in a few seconds of rest whatever happened.
// Now (falconGame.js mealTick / beginMeal / mealDone, the pure state here):
//   EAT     perched anywhere but the eyrie with food in the talons, E eats it: the MANTLE (wings spread and lowered over
//           the prey, the tail fanned, the body bowed: a real peregrine hides its kill so), then EAT.pecks plucks with the
//           beak (the head down, a tug up: feathers fly at each tug, featherPuff.js; a sausage: no feathers), the prey
//           shrinking, then the swallow. EAT.T s, a camera that frames it (falconCamera.js eatFrame). Then the hold is
//           released ("eat") and the ENERGY refills by the food's value (FOOD).
//   ENERGY  the tiercel's food reserve (0..1): it drains in flight (more with wingbeats); under EAT.energy.full the
//           stamina's top is lowered (staminaCap: a hungry falcon tires sooner), down to EAT.energy.capMin. A warning
//           under EAT.energy.low ("hungry: eat").
//   FEED    landing on the eyrie's ledge with food: the eyases beg toward the tiercel (falconGameDef.js feeds their
//           begging), he plucks and passes a morsel with his beak to each eyas in turn (EAT.feedT s), then the female
//           takes the rest in (fam.force("feed"), as before) and the delivery counts.
//   PICK    standing on the ground beside a light item (litter: viewer/falconGame/falconItems.js), F picks it up with the
//           beak: a short peck (EAT.pickT s).
// Pure JS (no three), no allocation per frame. Tested headless: tools/falconEatTest.mjs (gate row falconeat).

const Q = typeof location !== "undefined" ? location.search : "";
export const EAT_OLD = /[?&]falconeat=old(&|$)/.test(Q);

export const EAT = {
  T: 3.4,                 // s: the meal (mantle, plucks, swallow)
  mantle: [0, 0.55],      // s: the mantle comes in over this (and goes over the last 0.5 s)
  pluck: [0.6, 2.8],      // s: the plucks between these
  pecks: 5,               // plucks in a meal
  feedT: 4.2,             // s: feeding the three eyases (three morsels)
  pickT: 0.55,            // s: picking an item up with the beak
  energy: { start: 0.85, drain: 1 / 600, flap: 1 / 420, full: 0.5, capMin: 0.35, low: 0.25 },   // (~4-5 min of flight from full to hungry)
  eyrieR: 3,              // m: a perch this near the eyrie's ledge is the eyrie (feed, not eat)
};

/** the energy a food gives back (0..1 of the reserve), by the held kind (hunt.js PreyMux kinds, the litter's sausage) */
export const FOOD = { "feral pigeon": 0.6, racer: 0.6, pigeon: 0.6, jackdaw: 0.6, "carrion crow": 0.6, starling: 0.3, "ring-necked parakeet": 0.45, parakeet: 0.45, sausage: 0.5 };
export const foodValue = (kind) => FOOD[kind] ?? 0.45;
/** the kinds with feathers to pluck (a sausage has none) */
export const feathered = (kind) => kind !== "sausage";

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** the stamina's top for an energy (a hungry falcon tires sooner): 1 at EAT.energy.full and over, EAT.energy.capMin at 0 */
export function staminaCap(energy) {
  const E = EAT.energy;
  return E.capMin + (1 - E.capMin) * clamp(energy / E.full, 0, 1);
}

/** one meal at a time: "eat" (on a perch), "feed" (the eyrie), "pick" (an item up with the beak). One reused object.
 *  Per frame (step): mantle 0..1 (wings over the prey), peck 0..1 (the head down), turn -1..1 (the head toward an eyas:
 *  the feed), eaten 0..1 (the prey's shrink), and plucked = true on the frame a pluck tugs (the feathers) */
export class MealRun {
  constructor() {
    this.on = false; this.how = ""; this.kind = ""; this.t = 0; this.T = 1; this.n = 0;
    this.mantle = 0; this.peck = 0; this.turn = 0; this.eaten = 0; this.plucked = false; this.plucks = 0; this.chick = -1;
    this.lastU = -1; this.skipped = false; this.n0 = 0;
  }
  begin(how, kind) {
    this.on = true; this.how = how; this.kind = kind || ""; this.t = 0; this.n++;
    this.T = how === "feed" ? EAT.feedT : how === "pick" ? EAT.pickT : EAT.T;
    this.mantle = 0; this.peck = 0; this.turn = 0; this.eaten = 0; this.plucked = false; this.plucks = 0; this.chick = -1;
    this.lastU = -1; this.skipped = false; this.n0 = 0;
  }
  /** E / Space during a meal: hurry it (the rest in 0.25 s; the effect is the same) */
  skip() { if (this.on && this.T - this.t > 0.25) { this.t = this.T - 0.25; this.skipped = true; } }
  /** dt game s; true on the frame it ends */
  step(dt) {
    if (!this.on) return false;
    this.t = Math.min(this.T, this.t + dt);
    const t = this.t, T = this.T;
    this.plucked = false;
    if (this.how === "pick") {
      // one peck: down, the item taken at the bottom, back up
      const s = t / T;
      this.mantle = 0; this.turn = 0; this.eaten = 0;
      this.peck = s < 0.45 ? smooth(s, 0, 0.45) : 1 - smooth(s, 0.55, 1);
      if (s >= 0.5 && this.lastU < 0.5) this.plucked = true;     // (the beak closes on it)
      this.lastU = s;
    } else if (this.how === "feed") {
      // three morsels: at each, the head down to the prey (a tug), up and turned to an eyas (left, middle, right)
      this.mantle = 0.35 * smooth(t, 0, 0.4) * (1 - smooth(t, T - 0.4, T));
      const k = clamp((t - 0.2) / (T - 0.5), 0, 1) * 3, i = Math.min(2, Math.floor(k)), u = k - i;
      this.chick = k >= 3 ? 2 : i;
      const down = u < 0.4 ? smooth(u, 0, 0.18) * (1 - smooth(u, 0.28, 0.4)) : 0;
      this.peck = t < 0.2 || t > T - 0.3 ? 0 : Math.max(down, 0.35 * smooth(u, 0.45, 0.6) * (1 - smooth(u, 0.85, 1)));
      this.turn = (i - 1) * smooth(u, 0.35, 0.55) * (1 - smooth(u, 0.9, 1));
      if (u >= 0.3 && this.lastU < 0.3 && k < 3) { this.plucked = true; this.plucks++; }
      this.lastU = u;
      this.eaten = 0.5 * clamp(k / 3, 0, 1);
    } else {
      // the mantle in, the plucks, the swallow (the mantle eased out over the last 0.5 s)
      this.mantle = smooth(t, EAT.mantle[0], EAT.mantle[1]) * (1 - smooth(t, T - 0.5, T));
      const P = EAT.pluck, u = clamp((t - P[0]) / (P[1] - P[0]), 0, 1) * EAT.pecks, f = u - Math.floor(u);
      // a pluck: the head down (0.45 of the cycle), the tug up (the feathers fly), a pause
      this.peck = t < P[0] || t > P[1] ? smooth(t, P[1], P[1] + 0.2) * 0.2 * (1 - smooth(t, T - 0.35, T)) : f < 0.45 ? smooth(f, 0, 0.3) : 1 - smooth(f, 0.45, 0.7);
      if (t >= P[0] && t <= P[1] && f >= 0.5 && (this.lastU < 0.5 || Math.floor(u) !== this.n0) && this.plucks < EAT.pecks) { this.plucked = true; this.plucks++; }
      this.n0 = Math.floor(u);
      this.lastU = f;
      this.turn = 0;
      this.eaten = smooth(t, P[0], T - 0.2);
    }
    if (t >= T) { this.on = false; this.mantle = 0; this.peck = 0; this.turn = 0; return true; }
    return false;
  }
}
