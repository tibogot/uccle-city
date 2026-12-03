// THE VISIBLE CATCH AND ONE PREY AT A TIME (claude/falconB1, rule falcon-strike-visible; ?falconcatch=old = the catch of
// falcon fun round 3 / 4). Owner 2026-12-02: "for the catch pigeon game i feel it still confusing, i mean we dont really
// see him going close to the pigeon and catch it, its making an animation like we cant even really see well the pigeon,
// we hold F and boom the pigeon appears in the falcon hands, that feel very weird" and "i guess it will look strange if
// we can catch many pigeons at once".
// Root causes (falconGame.js strikeFun / funCatch, falconBird.js carry, hunt.js caught):
//   the grab was automatic within 5.5 m (FUN.reach): the pigeon was taken while it was still 2-5 m away, small, often
//   behind the falcon's own wings from the chase camera; the slow motion and the strike camera came only AFTER that grab,
//   so the approach was never shown; and the held bird started at most GRIP.from (0.6 x the scale) from the talons: a
//   pigeon taken 5 m off appeared in the feet (a teleport). After a catch the hunt went on (falcon fun round 2: "hunting
//   goes on with prey in the talons"): a second catch swapped the held bird, many pigeons in a row.
// Now:
//   STRIKE    the chase (F held: the auto-dive) or the player's own flight brings the falcon into the STRIKE WINDOW (the
//             marked bird within STRIKE.range m, ahead, closing, under STRIKE.tti s to go, a clear line); F held / pressed
//             there starts THE STRIKE: a short scripted closing (a Hermite path from the falcon's own position and
//             velocity onto the bird's lead point, re-aimed every frame as the bird moves: continuous) in slow motion
//             (the time scale picked so the strike lasts ~STRIKE.real s on screen), the strike camera over the shoulder
//             framing BOTH birds (falconCamera.js strikeFrame), the talons forward (v2's Talons clip), the pigeon's flinch
//             (its dodge warning: big wingbeats). At the end the talons meet the bird: the GRAB, the bird is held from
//             where it is (within STRIKE.grip m of the talons: no jump), the toes close round it. A bird that dodges
//             (a racer with its dodge, a bad angle) jinks at STRIKE.jink of the strike: the talons close on air, it flees
//             ("DODGED!"). Flying through the window without F: no grab (the pigeon jinks or the pass is a miss).
//   ONE PREY  while a bird is held nothing is locked or caught (the marker and the arrow point to the eyrie); G (gamepad
//             D-pad down, touch DROP) drops it (it falls from the talons: PreyFall), E on the eyrie's ledge delivers it.
//             PreyHold is the state (B3's hook: on("catch" | "drop" | "deliver" | ...), release(how) for eat / feed).
// Pure JS (no three), no allocation per frame. Tested headless: tools/falconStrikeTest.mjs (gate row falconstrike).

const Q = typeof location !== "undefined" ? location.search : "";
export const CATCH_OLD = /[?&]falconcatch=old(&|$)/.test(Q);

export const STRIKE = {
  range: 18,             // m: the strike window (the marked bird within this)
  tti: 1.1,              // s of game time to contact, at most (or the bird within `close` m)
  minClosing: 2,         // m/s (or the bird within `close` m)
  close: 9,              // m: this near, a bird ahead is in the window whatever the closing (a lunge)
  cone: 1.3,             // rad: the bird within this of the falcon's path (the strike's path curves onto it)
  real: 0.9,             // s on screen: the strike's length (the slow motion's scale follows from it)
  kMin: 0.3, kMax: 0.8,  // the slow motion's scale range (a short strike slowed more: 0.5-1 s on screen)
  Tmin: 0.22, Tmax: 0.75, // s of game time: the strike's length
  in: 0.12,              // s real: the slow motion and the strike camera ease in
  hold: 0.2,             // s real after the contact the strike camera and the slow motion hold
  out: 0.4,              // s real: then eased back out
  feet: 0.3,             // m: the falcon's body centre over its talons (the strike aims the TALONS at the bird)
  jink: 0.72,            // share of the strike at which a dodging bird jinks (the talons close on air)
  grip: 0.9,             // m: the talons within this of the bird at the end = the grab
  floor: 0.5,            // m: the path never lower than the solid + this (the talons over a roof / the setts)
  missAngle: 1.2,        // rad: an approach wider than this misses (the bird out-turns the falcon)
  racerClosing: 14,      // m/s: a racer with its dodge ready dodges a closing slower than this
  carryMass: 0.15,       // kg in the talons (a bit heavier: the throttle's top falls too, falconStoop.js carryMax)
  lunge: 15,             // m: the chase (F held) holding the gap this close (a bird climbing away): the strike lunges from here
  giveUpGain: 2.5,       // m: the chase must gain this much in FUN.giveUp s, or that bird is let go (the arrow: another one)
  chaseOver: 6,          // m/s: the chase (F held) flies this much faster than the bird it chases (the gap closes)
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
// (Math.hypot is a varargs builtin: garbage per call where it is not inlined; these run per frame)
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** a point of its own shape (an {x, y, z} literal shares its hidden class with every other one in the page: one that
 *  ever held a non-number turns them all to boxed fields, a heap number per write) */
class P3 { constructor() { this.x = 0.5; this.y = 0.5; this.z = 0.5; this.x = 0; this.y = 0; this.z = 0; } }   // (doubles first: double fields)

/** the strike: one reused object. begin() at the window, step() per game frame (before the flight step: the falcon's
 *  pos / vel are the path's), done when t >= T */
export class StrikeRun {
  constructor() {
    this.on = false; this.t = 0; this.T = 0.5; this.k = 1; this.i = -1; this.miss = false; this.jinked = false;
    this.p0 = new P3(); this.v0 = new P3(); this.q = new P3(); this.v1 = new P3();
    this.pos = new P3(); this.vel = new P3();
    this.d0 = 0; this.V0 = 0; this.realT = 0; this.after = -1; this.result = ""; this.n = 0; this.grabD = Infinity;
    this.ts = 1; this.cw = 0;           // the time scale and the strike camera's weight now (tick(): fields, no boxed returns)
    this.minEy = -0.2;                  // (falconB3) the end tangent's lowest slope near a solid (an item swoop: level, 0.05)
  }
  /** fp / fv the falcon's position / velocity, pp / pv the bird's, miss: it will dodge */
  begin(i, fp, fv, pp, pv, closing, miss) {
    const d = len3(pp.x - fp.x, pp.y - fp.y, pp.z - fp.z);
    this.on = true; this.t = 0; this.i = i; this.miss = !!miss; this.jinked = false; this.result = ""; this.n++;
    // (the time: the gap at the closing speed, or at the falcon's own speed when it comes from the side: a lunge)
    this.T = clamp(d / Math.max(closing, len3(fv.x, fv.y, fv.z) * 0.85, 8), STRIKE.Tmin, STRIKE.Tmax);
    this.k = clamp(this.T / STRIKE.real, STRIKE.kMin, STRIKE.kMax);
    this.p0.x = fp.x; this.p0.y = fp.y; this.p0.z = fp.z; this.v0.x = fv.x; this.v0.y = fv.y; this.v0.z = fv.z;
    this.pos.x = fp.x; this.pos.y = fp.y; this.pos.z = fp.z; this.vel.x = fv.x; this.vel.y = fv.y; this.vel.z = fv.z;
    this.d0 = d; this.V0 = len3(fv.x, fv.y, fv.z); this.realT = 0; this.after = -1; this.grabD = Infinity;
    this.aim(pp, pv, -Infinity);
  }
  /** the point the talons go for: the bird's lead point (its velocity x the time left), the body STRIKE.feet over it;
   *  frozen once a dodging bird has jinked (the talons close where it was going to be) */
  aim(pp, pv, floorY) {
    if (this.jinked) return;
    const left = Math.max(0, this.T - this.t), q = this.q;
    q.x = pp.x + pv.x * left; q.y = pp.y + pv.y * left + STRIKE.feet; q.z = pp.z + pv.z * left;
    if (q.y < floorY + STRIKE.floor + STRIKE.feet) q.y = floorY + STRIKE.floor + STRIKE.feet;
  }
  /** dt game seconds; pp / pv the bird now; floorY the solid under the aim point. The falcon's pos / vel at t */
  step(dt, pp, pv, floorY) {
    this.t = Math.min(this.T, this.t + dt);
    const s = this.t / this.T;
    if (this.miss && !this.jinked && s >= STRIKE.jink) this.jinked = true;
    this.aim(pp, pv, floorY);
    // the end tangent: along the closing line at the strike's speed, levelled near the solid (a swoop through it)
    const P0 = this.p0, V0 = this.v0, P1 = this.q, V1 = this.v1, T = this.T;
    let ex = P1.x - P0.x, ey = P1.y - P0.y, ez = P1.z - P0.z;
    const el = len3(ex, ey, ez) || 1;
    ex /= el; ey /= el; ez /= el;
    if (P1.y - floorY < 3 + STRIKE.feet && ey < this.minEy) { ey = this.minEy; const h = Math.sqrt(ex * ex + ez * ez) || 1, k = Math.sqrt(1 - ey * ey) / h; ex *= k; ez *= k; }
    const Ve = Math.max(this.V0, this.d0 / T * 0.85);
    V1.x = ex * Ve; V1.y = ey * Ve; V1.z = ez * Ve;
    const s2 = s * s, s3 = s2 * s;
    const h0 = 2 * s3 - 3 * s2 + 1, h1 = s3 - 2 * s2 + s, h2 = -2 * s3 + 3 * s2, h3 = s3 - s2;
    const d0 = 6 * s2 - 6 * s, d1 = 3 * s2 - 4 * s + 1, d2 = -6 * s2 + 6 * s, d3 = 3 * s2 - 2 * s;
    this.pos.x = h0 * P0.x + h1 * T * V0.x + h2 * P1.x + h3 * T * V1.x;
    this.pos.y = h0 * P0.y + h1 * T * V0.y + h2 * P1.y + h3 * T * V1.y;
    this.pos.z = h0 * P0.z + h1 * T * V0.z + h2 * P1.z + h3 * T * V1.z;
    this.vel.x = (d0 * P0.x + d2 * P1.x) / T + d1 * V0.x + d3 * V1.x;
    this.vel.y = (d0 * P0.y + d2 * P1.y) / T + d1 * V0.y + d3 * V1.y;
    this.vel.z = (d0 * P0.z + d2 * P1.z) / T + d1 * V0.z + d3 * V1.z;
    return s >= 1;
  }
  /** the time scale now (real seconds since the start / the contact): eased in to k, held, eased back to 1 */
  scale() {
    if (this.on) return 1 + (this.k - 1) * smooth(this.realT, 0, STRIKE.in);
    if (this.after >= 0) return this.k + (1 - this.k) * smooth(this.after, STRIKE.hold, STRIKE.hold + STRIKE.out);
    return 1;
  }
  /** the strike camera's weight now */
  camW() {
    if (this.on) return smooth(this.realT, 0, STRIKE.in);
    if (this.after >= 0) return 1 - smooth(this.after, STRIKE.hold, STRIKE.hold + STRIKE.out);
    return 0;
  }
  /** the strike is over (grab / miss / aborted): the slow motion and the camera ease out in real time */
  end(result) { this.on = false; this.result = result; this.after = 0; }
  /** real dt: the clocks; false once everything is back to normal */
  tick(dtReal) {
    if (this.on) this.realT += dtReal;
    else if (this.after >= 0) { this.after += dtReal; if (this.after > STRIKE.hold + STRIKE.out) this.after = -1; }
    this.ts = this.scale(); this.cw = this.camW();
    return this.on || this.after >= 0;
  }
}

/** whether bird i would dodge the strike: a racer with its dodge ready against a slow closing, or a wide approach */
export function strikeMiss(kind, dodgeReady, closing, angle) {
  if (angle > STRIKE.missAngle) return true;
  return kind === "racer" && dodgeReady && closing < STRIKE.racerClosing;
}

/** THE HELD PREY (one at a time): the state and its events, B3's hook (eat, feed, carry). One object per game.
 *  on(ev, fn): "catch" { kind, slot, look, t } | "drop" | "deliver" | any how release() is given; returns off() */
export class PreyHold {
  constructor() {
    this.held = false; this.kind = ""; this.slot = ""; this.look = null; this.t0 = 0; this.catches = 0; this.drops = 0; this.delivers = 0; this.food = false; this.beak = false;
    this.fns = new Map(); this.last = { how: "", kind: "", t: 0 };
  }
  on(ev, fn) { let L = this.fns.get(ev); if (!L) this.fns.set(ev, (L = [])); L.push(fn); return () => { const k = L.indexOf(fn); if (k >= 0) L.splice(k, 1); }; }
  emit(ev, a) { const L = this.fns.get(ev); if (L) for (let k = 0; k < L.length; k++) { try { L[k](a, this); } catch (e) { console.warn(`[falcon] held prey ${ev}:`, e); } } }
  take(kind, slot, look, t) {
    this.held = true; this.kind = kind || ""; this.slot = slot || ""; this.look = look || null; this.t0 = t; this.catches++;
    // (falconB3) what is held: food (a bird; an item with look.food) or not (litter: look.litter), in the beak or the talons
    this.food = !(look && look.litter) || !!(look && look.food); this.beak = !!(look && look.beak);
    this.emit("catch", this);
  }
  /** how: "drop" | "deliver" | B3's own ("eat", "feed" ...); false when nothing is held */
  release(how, t) {
    if (!this.held) return false;
    this.held = false; this.last.how = how; this.last.kind = this.kind; this.last.t = t;
    if (how === "drop") this.drops++; else if (how === "deliver") this.delivers++;
    this.emit(how, this);
    return true;
  }
}

/** a dropped bird falling from the talons (limp, tumbling), then lying where it fell. One reused object. */
export class PreyFall {
  constructor() { this.on = false; this.rest = false; this.x = 0; this.y = 0; this.z = 0; this.vx = 0; this.vy = 0; this.vz = 0; this.spin = 0; this.a = 0; this.t = 0; }
  begin(x, y, z, vx, vy, vz) { this.on = true; this.rest = false; this.x = x; this.y = y; this.z = z; this.vx = vx; this.vy = vy; this.vz = vz; this.spin = 5 + Math.abs(vx + vz) * 0.1; this.a = 0; this.t = 0; }
  /** floorY: the solid under it */
  step(dt, floorY) {
    if (!this.on || this.rest) return;
    this.t += dt;
    const k = Math.exp(-0.35 * dt);                    // a limp bird's drag: it slows and falls (terminal ~25 m/s)
    this.vx *= k; this.vz *= k; this.vy = this.vy * Math.exp(-0.25 * dt) - 9.81 * dt;
    this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt; this.a += this.spin * dt;
    if (this.y <= floorY) { this.y = floorY; this.rest = true; this.vx = this.vy = this.vz = 0; }
  }
}
