// THE AIR TRICKS (claude/biketricks, owner 2026-12-02: "finish the bike lab before the bike goes into the city": BMX
// tricks + timed lines). Pure JS, no three.js (node-testable); bikePhysics.js calls trickStep() once per fixed step in
// the place of the old placeholder (F held = a tabletop), trickLand() from its landing judge, trickReset() on a crash.
// The tricks are the RIDER'S: the physics body flies the same ballistic arc; what a trick changes is the pose (the
// frame round the steering axis, the bars, the hands, the feet: viewer/kid/trickPose.js + riderIK.js draw it) and
// the landing: a trick still unfinished at touch-down is judged by bikePhysics' "trick not finished" band (s.trick:
// clean < trickSketchy 0.12 < sketchy < trickBail 0.35 < bail), and off a LOW drop (< TRICKS.softH, the grinds' soft
// fall height) never worse than sketchy: no crash off a small hop or a low edge (rule bike-tricks-air).
//   TAILWHIP (KEYS.trick, F / pad X; a tap): the feet leave the pedals, the frame swings 360 round the steering axis
//            under the kid while the hands hold the bars still, the feet catch the pedals again
//   BARSPIN  (KEYS.barspin, J / d-pad left; a tap): the hands let go, the bars turn 360 round the steerer, the hands
//            catch the grips again (the feet stay on the pedals)
//   NO-HANDER (KEYS.nohand, U / d-pad up; HELD): both hands off, the arms out; let go of the key = the hands back on
//   TABLETOP (KEYS.table, L / d-pad down; HELD): the bike pulled up flat beside him (hands and feet stay on)
//   the 180 (BIKE_GRIND spin180, T) counts in a combo too.
// ONLY IN THE AIR: a press on the ground waits `buffer` s for the hop (as the 180), then is dropped; a held key on
// the ground does nothing. One trick at a time; a press while one runs waits for it (the buffer); several in one
// air = a COMBO (points x the number of tricks). Every pose weight ends at EXACTLY 0 (the frame / bars at their rest
// angle, the hands on the grips, the feet on the pedals): a trick that touches down unfinished finishes on the ground
// at catchFast x its speed (the sketchy catch); a crash resets them at once.
// ?tricks=old (viewer/features.js): TRICKS.on = 0, the placeholder (F held = the bike laid flat, s.trick).

export const TRICKS = {
  on: 1,
  whipTime: 0.7,       // s: the tailwhip, the feet off to the feet back on (the frame turns over 10-82 % of it)
  barTime: 0.44,       // s: the barspin, the hands off to the hands back on (the bars turn over 12-80 %)
  handsTime: 0.14,     // s: a no-hander's hands off / back on
  tableTime: 0.2,      // s: a tabletop's bike laid flat / back
  holdMin: 0.2,        // s a held trick must be held fully out to count
  buffer: 0.22,        // s: a trick asked on the ground waits this long for the hop
  minAir: 0.03,        // s off the ground before a trick starts (a wheel rolling off a kerb is not air)
  catchFast: 4,        // x: a trick still running at touch-down finishes this much faster (on the ground: the save)
  softH: 1.25,         // m: unfinished off a drop lower than this = sketchy at worst (BIKE_GRIND.softH's soft fall)
  whipDrop: 0.12,      // m: the frame lowered under the kid in a tailwhip (his arms stretch, his legs tuck over it)
  whipPitch: 0.29,     // rad: the bike pitched nose-down in a tailwhip (the bars pushed forward: the steering axis upright)
  holdPts: 300,        // points a second a held trick is held past holdMin
  tableRoll: 1.0,      // rad: a tabletop lays the bike over this far (bikeModel.js) ...
  tableYaw: 0.22,      // rad ... turned this much (the bars toward him); riderIK.js turns his feet with it
};
export const TRICKS_RANGES = {
  on: [0, 1, 1], whipTime: [0.3, 1.2, 0.01], barTime: [0.25, 0.9, 0.01], handsTime: [0.05, 0.4, 0.01], tableTime: [0.05, 0.5, 0.01], holdMin: [0, 1, 0.05],
  buffer: [0, 0.5, 0.01], minAir: [0, 0.2, 0.01], catchFast: [1, 8, 0.5], softH: [0, 3, 0.05], whipDrop: [0, 0.25, 0.01], whipPitch: [0, 0.6, 0.01], tableRoll: [0, 1.5, 0.01], tableYaw: [-0.6, 0.6, 0.01], holdPts: [0, 1000, 10],
};
// ?tricks=old: the placeholder tabletop (F held) as before claude/biketricks
if (typeof location !== "undefined" && /[?&]tricks=old(&|$)/.test(location.search)) TRICKS.on = 0;
const TR = TRICKS;

/** the tricks' ids (s.flow.k.one / .held / .list) */
export const TRICK = { whip: 0, bar: 1, nohand: 2, table: 3, spin: 4 };
export const TRICK_NAMES = ["tailwhip", "barspin", "no-hander", "tabletop", "180"];
/** base points (a held trick + holdPts a second past holdMin) */
export const TRICK_POINTS = [500, 300, 200, 250, 200];
/** a landing's band -> the points factor (clean / sketchy / bail) */
export const BAND_FACTOR = { clean: 1, sketchy: 0.5, bail: 0 };
export const BAND = { none: 0, clean: 1, sketchy: 2, bail: 3 };

const TAU = Math.PI * 2;
const DT = 1 / 120;          // (= bikePhysics DT: the fixed step; a constant here, not an argument - a double argument is boxed)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** the trick state (s.flow.k: in flow, not on the bike's own object - V8's 128 fast properties; doubles initialised
 *  as doubles, then zeroed: the zero-garbage step) */
export function createTrickState() {
  const k = {
    one: -1, oneT: 0.5, oneDur: 0.5, dir: 1, held: -1, heldT: 0.5, bufKind: -1, bufT: 0.5, prevWhip: false, prevBar: false,
    // the pose (read by viewer/kid/trickPose.js + riderIK.js): rad / weights 0..1
    frame: 0.5, bars: 0.5, hands: 0.5, feet: 0.5, table: 0.5, lift: 0.5, armsOut: 0.5,
    // this air's tricks, the last landing's result, the session's score, the event counters (sound / HUD hooks)
    list: new Uint8Array(8), pts: new Float64Array(8), n: 0, spinSeen: 0,
    lastList: new Uint8Array(8), lastN: 0, lastPts: 0.5, lastBase: 0.5, lastMult: 1, lastBand: 0, lastFail: -1, lands: 0,
    score: 0.5, best: 0.5, starts: 0, catches: 0, done: 0, doneKind: -1, doneT: -9.5, unfinished: 0.5,
  };
  trickReset(k); k.score = 0; k.best = 0; k.lastPts = 0; k.lastBase = 0; k.doneT = -9; k.heldT = 0; k.bufT = 0; k.oneT = 0; k.oneDur = 0.5;
  return k;
}

/** every pose weight back to rest at once, nothing running (a crash, a reset, a get-up) */
export function trickReset(k) {
  k.one = -1; k.held = -1; k.bufKind = -1; k.n = 0; k.spinSeen = 0;
  k.frame = 0; k.bars = 0; k.hands = 0; k.feet = 0; k.table = 0; k.lift = 0; k.armsOut = 0; k.unfinished = 0;
}

/** a trick is on (the pose off its rest, or one running): no grind / wallride lock-on while it is */
export const trickBusy = (k) => k.one >= 0 || k.held >= 0 || k.hands > 0 || k.feet > 0 || k.table > 0 || k.frame !== 0 || k.bars !== 0;

function push(k, kind, pts, t) {
  if (k.n < k.list.length) { k.list[k.n] = kind; k.pts[k.n] = pts; k.n++; }
  k.done++; k.doneKind = kind; k.doneT = t;
}

/**
 * ONE fixed step (bikePhysics stepBike, after the 180's ask). s: the bike state (s.flow.k, s.flow.g, s.sinceContact,
 * s.t, s.trick), input: { trick (tailwhip key held), barspin (held), nohand (held), table (held), steer }, grounded:
 * a wheel on the ground at the step's start (one step = DT). Sets s.trick = the unfinished amount (the landing's
 * "trick not finished" band). No allocation.
 */
export function trickStep(s, input, grounded) {
  const k = s.flow.k, dt = DT;
  const air = !grounded && !s.crashed;
  // the asks: a PRESS of a one-shot key (the keys are held bools; a tap lasts at least one step: bikeInput.js sample)
  const wNow = !!input.trick, bNow = !!input.barspin;
  if (wNow && !k.prevWhip) { k.bufKind = TRICK.whip; k.bufT = TR.buffer; k.dir = (input.steer || 0) < -0.2 ? -1 : 1; }
  if (bNow && !k.prevBar) { k.bufKind = TRICK.bar; k.bufT = TR.buffer; k.dir = (input.steer || 0) < -0.2 ? -1 : 1; }
  k.prevWhip = wNow; k.prevBar = bNow;
  const canStart = air && s.sinceContact >= TR.minAir;
  const free = k.one < 0 && k.held < 0 && k.hands <= 0 && k.table <= 0 && k.feet <= 0;
  if (k.bufKind >= 0) {
    k.bufT -= dt;
    if (canStart && free) {
      k.one = k.bufKind; k.oneT = 0; k.oneDur = k.one === TRICK.whip ? TR.whipTime : TR.barTime; k.bufKind = -1; k.starts++;
    } else if (k.bufT <= 0) k.bufKind = -1;
  }
  // the held tricks: start only in the air, with nothing else on
  if (k.held < 0 && canStart && free && k.one < 0) {
    if (input.nohand) { k.held = TRICK.nohand; k.heldT = 0; k.starts++; }
    else if (input.table) { k.held = TRICK.table; k.heldT = 0; k.starts++; }
  }
  if (k.held >= 0) {
    const want = air && (k.held === TRICK.nohand ? !!input.nohand : !!input.table);
    const rate = dt / (k.held === TRICK.nohand ? TR.handsTime : TR.tableTime) * (air ? 1 : TR.catchFast);
    let w = k.held === TRICK.nohand ? k.hands : k.table;
    w = clamp(w + (want ? rate : -rate), 0, 1);
    if (want && w >= 1) k.heldT += dt;
    if (k.held === TRICK.nohand) { k.hands = w; k.armsOut = w; } else k.table = w;
    if (!want && w <= 0) {
      // the catch: the hands on the grips again / the bike back under him; counted if it was held out (in the air)
      if (air && k.heldT >= TR.holdMin) push(k, k.held, TRICK_POINTS[k.held] + Math.round((k.heldT - TR.holdMin) * TR.holdPts / 10) * 10, s.t);
      k.held = -1; k.heldT = 0; k.catches++; k.armsOut = 0;
    }
  }
  // the one-shot tricks: the frame / the bars round once, eased in and out
  if (k.one >= 0) {
    k.oneT += dt * (air ? 1 : TR.catchFast);
    const u = Math.min(1, k.oneT / k.oneDur);
    if (k.one === TRICK.whip) {
      k.frame = u >= 0.82 ? 0 : TAU * smooth(0.1, 0.82, u) * k.dir;
      k.feet = smooth(0, 0.12, u) * (1 - smooth(0.84, 1, u)); k.lift = k.feet;
    } else {
      k.bars = u >= 0.8 ? 0 : TAU * smooth(0.12, 0.8, u) * k.dir;
      k.hands = smooth(0, 0.12, u) * (1 - smooth(0.82, 1, u));
    }
    if (u >= 1) {
      k.frame = 0; k.bars = 0; k.feet = 0; k.lift = 0; k.hands = 0;
      if (air) push(k, k.one, TRICK_POINTS[k.one], s.t);
      k.one = -1; k.catches++;
    }
  }
  // the 180 counts once per air (its turn is the physics' own: BIKE_GRIND spin180)
  if (air && !k.spinSeen && s.flow.g.spinT >= 0) k.spinSeen = 1;
  // the unfinished amount (bikePhysics landing(): "trick not finished"): a one-shot's part left to turn, a held trick's
  // weight still out (0 = on the pedals and the grips, at rest)
  let un = 0;
  if (k.one >= 0) un = 1 - Math.min(1, k.oneT / k.oneDur);
  if (k.held >= 0) un = Math.max(un, k.held === TRICK.nohand ? k.hands : k.table);
  k.unfinished = un;
  s.trick = air ? un : 0;
}

/** on the grind / the wall (their steps skip trickStep): a key pressed there is not kept for later */
export function trickIdle(s) { const k = s.flow.k; k.bufKind = -1; k.prevWhip = false; k.prevBar = false; s.trick = 0; }

/**
 * The landing (bikePhysics landing(), after its bands): band = "clean" | "sketchy" | "bail", B the bike's constants. Scores
 * this air's tricks (base sum x the number of tricks x the band's factor), keeps the last result for the HUD
 * (k.lastList / lastN / lastPts / lastBand / lastFail; k.lands counts the scored landings).
 */
export function trickLand(s, band, B) {
  const k = s.flow.k, sketchyAt = B ? B.trickSketchy : 0.12;
  if (k.spinSeen) { push(k, TRICK.spin, TRICK_POINTS[TRICK.spin], s.t); k.spinSeen = 0; }
  // a trick still on at touch-down: within the clean band (its last bit: the catch) it counts; past it, it failed
  // (it finishes on the ground: trickStep, catchFast)
  let fail = -1;
  if (k.one >= 0) { if (k.unfinished < sketchyAt) push(k, k.one, TRICK_POINTS[k.one], s.t); else fail = k.one; }
  if (k.held >= 0) {
    if (k.unfinished >= sketchyAt) fail = k.held;
    else if (k.heldT >= TR.holdMin) push(k, k.held, TRICK_POINTS[k.held] + Math.round((k.heldT - TR.holdMin) * TR.holdPts / 10) * 10, s.t);
    k.heldT = 0;
  }
  const any = k.n > 0 || fail >= 0;
  if (!any) return false;
  let base = 0;
  for (let i = 0; i < k.n; i++) { k.lastList[i] = k.list[i]; base += k.pts[i]; }
  k.lastN = k.n; k.lastBase = base; k.lastMult = Math.max(1, k.n);
  k.lastBand = band === "bail" ? BAND.bail : band === "sketchy" ? BAND.sketchy : BAND.clean;
  k.lastFail = fail;
  const f = band === "bail" ? 0 : band === "sketchy" ? 0.5 : 1;
  k.lastPts = Math.round(base * k.lastMult * f / 10) * 10;
  k.score += k.lastPts; if (k.lastPts > k.best) k.best = k.lastPts;
  k.n = 0; k.lands++;
  return true;
}

/** the HUD's words for a list of trick ids: "barspin + no-hander" */
export function comboName(list, n) {
  let out = "";
  for (let i = 0; i < n; i++) out += (i ? " + " : "") + TRICK_NAMES[list[i]];
  return out;
}
