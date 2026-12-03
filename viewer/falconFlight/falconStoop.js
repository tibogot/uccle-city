// THE STOOP AND THE THROTTLE (claude/falconB1, rules falcon-stoop-throttle; owner 2026-12-02: "i cant really see how to
// dive very fast and straight with the falcon maybe its me, so i think we should rethink the falcon control a bit also
// being able to slowing down and increase his speed in a better and more friendly way, also always be careful with the
// shortcuts that they are all easy to access for the player").
// Root causes:
//   the dive   Shift folded the wings, but the gym controller only asked for "at least 35 deg down" (keys only: W gave
//              40 deg at most), so a key player never dived steeply; and with ANY pigeon locked (most of the time near a
//              square) Shift was taken by the auto-dive onto that pigeon (falconGame.js funSteer: stoop + a lock = the
//              chase): the stoop the player asked for went somewhere else. Releasing it handed the full pull to the
//              wing at once (up to 8 g in a frame or two: a snap).
//   the speed  no speed control: hands off the gym held 76 km/h, Space was full wingbeats (a climb or ~110 km/h) only
//              while held, Q a full flare (a brake to the stall) only while held: two extremes, nothing in between.
// Now (both pure JS, no allocation; viewer/falconGym/gymFlight.js reads them, the city game and the gym lab alike):
//   STOOP     hold Shift (gamepad LT, touch DIVE, right mouse button): the wings tuck and the falcon dives STRAIGHT along
//             the view (the mouse aim's pitch, at least 35 deg down, followed as it is) or, keys only, 66 deg down (W:
//             83 deg, S: 49 deg), the heading held (A / D only nudge it). Keys: pushed over at DIVE.pushIn rad/s (no lurch); gravity +
//             the tuck's compression build the speed (DIVE.push: the arcade stoop: 50 m of drop ~170 km/h). Let go: the
//             PULL-OUT, the path angle eased up at DIVE.pullRate rad/s to at least DIVE.pullTo (a minimum pull-out: W
//             does not keep it diving into the street; with the mouse aim at DIVE.pullAim up to the aim), the round-A ground guard still pulls out by itself, harder,
//             when the floor is close. Shift never chases a pigeon (F does).
//   THROTTLE  a TARGET airspeed (THROTTLE.min..max, 40-122 km/h): Space held ramps it up (and flaps hard now), Q held
//             ramps it down (the wings glide, then flare with the tail fanned when the bird is faster than the target);
//             let go and the target stays: the flap-glide cruise holds it. The ramp's rate is eased (no step): the
//             target moves at most THROTTLE.rate x dt a frame. Carrying prey: a lower top (THROTTLE.carryMax).
// ?falcondive=old / ?falconthrottle=old: the controls before.

const Q = typeof location !== "undefined" ? location.search : "";
export const DIVE_OLD = /[?&]falcondive=old(&|$)/.test(Q);
export const THROTTLE_OLD = /[?&]falconthrottle=old(&|$)/.test(Q);

export const DIVE = {
  pitch: -1.15,          // rad: the keys-only stoop (66 deg down)
  steep: -1.45,          // rad: W held (83 deg)
  shallow: -0.85,        // rad: S held (49 deg)
  minAim: -0.6,          // rad: the mouse aim's stoop is at least this steep (35 deg)
  turn: 0.35,            // rad: what A / D add to the heading target in the stoop (a nudge: it dives straight)
  pushIn: 1.8,           // rad/s: the push-over (the path target eased toward the dive)
  pullRate: 2.0,         // rad/s: the pull-out (the path target eased up after the release; 1.1 sank ~20 m into the crowns)
  pullAim: 2.6,          // rad/s: the pull-out with the mouse aim (up to the aim: a ring course's quick turn after a dive)
  pullTo: -0.12,         // rad: the minimum pull-out (the path comes up at least to this, whatever W says)
  push: 2.0,             // x g x sin(dive) x tuck: the stoop's compression (as gymFlight.js GYM.stoopPush; 2.6 overshot the ring course's turns)
  top: 107,              // m/s (385 km/h): the push fades out from fadeFrom to here (the 389 km/h record stays the ceiling)
  fadeFrom: 85,
  fov: 9,                // deg: the camera's FOV kick at a full stoop (falconCamera.js)
  streak: 0.85,          // the air streaks' opacity at a full stoop, whatever the speed (falconCamera.js)
  hintDives: 2,          // the on-screen "hold Shift: stoop" hint until the player has stooped this many times (per browser)
};
export const THROTTLE = {
  min: 11,               // m/s (40 km/h): the slowest target (a slow glide, the wings spread)
  max: 34,               // m/s (122 km/h): the fastest (hard wingbeats, level)
  def: 21,               // m/s (76 km/h): the start (the gym's cruise)
  carryMax: 30,          // m/s: the top with prey in the talons (a bit heavier, a bit slower)
  rate: 9,               // m/s per s: the target's ramp with the key held
  ease: 0.18,            // s: the ramp's own ease in / out (the rate eased: no step when a key goes down / up)
  brake: 1 / 6,          // flare per m/s over the target while slowing (Q held), at most brakeMax
  brakeMax: 0.85,
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** the target airspeed: faster / slower 0..1 (held), carrying = prey in the talons. step() per substep (the target in
 *  .vT: no number returned, a double returned from a call that is not inlined is a heap box: garbage per frame) */
export class Throttle {
  constructor() { this.vT = THROTTLE.def; this.r = 0; this.max = THROTTLE.max; this.steps = 0; }
  step(dt, faster, slower, carrying = false) {
    const T = THROTTLE, want = (faster > 0.05 ? faster : 0) - (slower > 0.05 ? slower : 0);
    this.r += (want * T.rate - this.r) * (1 - Math.exp(-dt / T.ease));
    if (Math.abs(this.r) < 1e-4 && !want) this.r = 0;
    // (the top eased too: a catch lowers it, the target follows down at the ramp's rate, no step)
    const top = carrying ? T.carryMax : T.max;
    this.max += clamp(top - this.max, -T.rate * dt, T.rate * dt);
    // (the target moves only the way the key asks: a release eases the rate to 0, never back)
    const v0 = this.vT;
    let v = v0 + this.r * dt;
    if (want > 0 && v < v0) v = v0; else if (want < 0 && v > v0) v = v0;
    v = clamp(v, T.min, this.max);
    if (v === T.min || v === this.max) { if ((this.r < 0 && v === T.min) || (this.r > 0 && v === this.max)) this.r = 0; }
    this.vT = v;
  }
  /** at the bottom of the range with the key still held: the full flare (0..1) */
  atMin() { return this.vT <= THROTTLE.min + 1e-3; }
  reset(v = THROTTLE.def) { this.vT = v; this.r = 0; }
}
