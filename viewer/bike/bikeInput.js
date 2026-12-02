// Keyboard + gamepad for the kid's BMX (bikePhysics input). Keys never need another key held (rule 14), and the lab
// shows them on screen. The ARROWS do exactly what W / A / S / D do (both sets always work; the owner rides with the
// arrows); the rider's lean is on Z / X (I / K too). KEYS below is the one table (the lab's card and the tests read it).
//   W / Up        pedal           Shift   stand up and sprint
//   S / Down      rear brake (ramps in: a tap brakes, held = a skid)        Q   front brake
//   S at a stop   held = walk back (claude/bikeback: the feet on the ground, A / D steer the reversing way; let go or
//                 W = stop / pedal on). No new key: below 0.3 m/s for 0.25 s S stops being a brake (bikePhysics backMode)
//   A D / Left Right   steer (ramped: a tap is a small lean, held = full)
//   Space         hold = crouch / preload / absorb, release = hop (a tap on a back slope = a pump; round 3, feel new: a charged release pops there too)
//   C             pump (extend the legs)        F   the tailwhip (claude/biketricks; ?tricks=old: a trick held in the air)
//   Z / X         lean forward / back (I / K too): manual, nose dive, air pitch
//   (one-shot, the lab: R reset, G get up, V camera, P pause, 1-9 spots, 0 / N / B the park's spots, ? the card, E get on / off: claude/kid)
// Gamepad (standard mapping): left stick steer + lean, RT pedal, LT rear brake (held at a stop: walk back), LB front brake, A hop, B pump, X tailwhip, D-pad left / up / down barspin / no-hander / tabletop,
// RB sprint; Y = camera, Back = reset (onKey).
// FEEL ROUND 1: no frame-latched input. Key events are queued with their timestamps; the frame driver
// (bikePhysics advanceBike) asks sample(t, DT) once per fixed 120 Hz step, so each step sees exactly the keys down
// at ITS time (a release lands in the step it happened in, at 30 fps too) and the keyboard ramps advance per step.
// A key pressed and released between two steps still counts for one step (a fast tap is never lost).
//   T             the 180 (claude/bikegrind): in the air (or a moment before the hop) the bike turns round, lands
//                 facing back (fakie) and he turns it round again; a DOUBLE TAP of A / D (or Left / Right) does the same
//                 toward that side. On a grind Z / X pick the grind (feeble / smith), A / D keep the balance
//   THE AIR TRICKS (claude/biketricks, viewer/bike/bikeTricks.js, rule bike-tricks-air): ONLY in the air (a tap on the
//   ground waits a moment for the hop, as the 180):
//   F             tailwhip (a tap: the frame swings round under him)     J   barspin (a tap: the bars turn 360)
//   U             no-hander (held: both hands off, arms out)             L   tabletop (held: the bike laid flat)
//   (the lab: M the challenges - timed lines, trick attack; R restarts a run; Enter held / released builds a ramp,
//   Backspace removes the nearest: claude/bikeprops)
// Every key has ONE job in each riding state (ACTION_STATES; keyClashes() is the audit, tools/bike/trickTest.mjs).
export const KEYS = {
  pedal: ["KeyW", "ArrowUp"], brakeR: ["KeyS", "ArrowDown"], left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"],
  brakeF: ["KeyQ"], sprint: ["ShiftLeft", "ShiftRight"], hop: ["Space"], pump: ["KeyC"], trick: ["KeyF"],
  leanFwd: ["KeyZ", "KeyI"], leanBack: ["KeyX", "KeyK"], spin: ["KeyT"],
  // (claude/biketricks) trick = the tailwhip now (its key and the owner's saved remap kept); the three others
  barspin: ["KeyJ"], nohand: ["KeyU"], table: ["KeyL"],
};
/** the defaults (a remap edits KEYS in place: resetKeys() puts these back) */
export const KEYS_DEFAULT = Object.fromEntries(Object.entries(KEYS).map(([k, v]) => [k, [...v]]));
/** the gamepad (standard mapping) per action: [button / axis label] - the menu shows it, readPad uses the same numbers */
export const PAD = {
  pedal: "RT", brakeR: "LT", left: "left stick", right: "left stick", brakeF: "LB", sprint: "RB", hop: "A", pump: "B", trick: "X",
  leanFwd: "left stick up", leanBack: "left stick down", spin: "L3 (stick click)",
  barspin: "D-pad left", nohand: "D-pad up", table: "D-pad down",
};
/** the gamepad buttons (standard mapping) the tricks read (readPad): X = trick (the tailwhip), the D-pad the others */
export const PAD_BUTTONS = { trick: 2, barspin: 14, nohand: 12, table: 13 };
/** THE RIDING STATES each action is live in (claude/biketricks, the controls audit: "no key used twice in the same
 *  state"; keyClashes() below). ground = rolling / stopped on the bike, air = flying, grind = on an edge. The lab's
 *  one-shot keys (ONE_SHOT) are live in every state. A trick key pressed on the ground only waits for the hop */
export const STATES = ["ground", "air", "grind"];
export const ACTION_STATES = {
  pedal: ["ground", "air"], brakeR: ["ground", "air"], left: ["ground", "air", "grind"], right: ["ground", "air", "grind"], brakeF: ["ground", "air"],
  sprint: ["ground"], hop: ["ground", "grind"], pump: ["ground"], leanFwd: ["ground", "air", "grind"], leanBack: ["ground", "air", "grind"], spin: ["ground", "air"],
  trick: ["air"], barspin: ["air"], nohand: ["air"], table: ["air"],
};
/** THE CONTROLS MENU's table (claude/bikegrind; debug/bikeControls.js draws it, tools/bike/spotTest.mjs checks it against
 *  KEYS / PAD / ONE_SHOT): groups in the order a new player needs them; a row = the action(s) whose LIVE keys it shows
 *  (`keys`: KEYS actions, remappable; `lab`: one-shot codes, fixed), a plain label (<= 6 words), a muted detail, `isNew`
 *  for this round's lines, `combo` for a row that is two actions together (drift: brake + steer) */
export const CONTROLS = [
  { group: "Ride", rows: [
    { keys: ["pedal"], label: "Pedal", detail: "hold to ride" },
    { keys: ["left", "right"], label: "Steer (lean into turns)", detail: "a tap = a small lean, hold = full" },
    { keys: ["sprint"], label: "Sprint (stand up)" },
    { keys: ["brakeR"], label: "Rear brake", detail: "a tap brakes; held at speed = a skid" },
    { keys: ["brakeF"], label: "Front brake" },
  ] },
  { group: "Jumps", rows: [
    { keys: ["hop"], label: "Hop: hold to charge, release", detail: "a longer crouch = a higher hop" },
    { keys: ["pump"], label: "Pump on the back of bumps", detail: "press going down a roller: free speed" },
    { keys: ["leanFwd", "leanBack"], label: "Lean forward / back", detail: "back = manual (wheelie)" },
  ] },
  { group: "Air tricks", rows: [
    { keys: ["trick"], label: "Tailwhip (tap in the air)", detail: "the frame spins round under you: needs a big air", isNew: true },
    { keys: ["barspin"], label: "Barspin (tap in the air)", detail: "spin the bars 360 and catch them", isNew: true },
    { keys: ["nohand"], label: "No-hander (hold in the air)", detail: "arms out; let go before you land!", isNew: true },
    { keys: ["table"], label: "Tabletop (hold in the air)", detail: "the bike flat beside you; let go before you land!", isNew: true },
    { keys: ["spin"], label: "180 in the air", detail: "or double-tap {left} / {right}; lands fakie (rolling backward)" },
  ] },
  { group: "Grinds", rows: [
    { keys: ["hop"], label: "Grind: hop onto an edge", detail: "land along a rail, ledge, bench, kerb; again = pop off" },
    { keys: ["left", "right"], label: "Grind: keep your balance", detail: "the needle tips one way: press the other" },
    { keys: ["leanFwd"], label: "Feeble grind (hold)", detail: "back peg on the edge, front wheel over it" },
    { keys: ["leanBack"], label: "Smith grind (hold)", detail: "back peg on the edge, front wheel below" },
  ] },
  { group: "Drift & backward", advanced: true, rows: [
    { keys: ["brakeR", "left"], combo: true, label: "Skid drift: brake + steer", detail: "the steer sets the slide; let go clean = a speed boost" },
    { keys: ["brakeR"], label: "Hold at a stop: walk back", detail: "feet down; steer it; let go or pedal to stop" },
    { keys: ["left", "right"], label: "Rolling back (fakie): steer", detail: "fakie = rolling backward, e.g. stopped on a ramp" },
  ] },
  { group: "Props & ramps", rows: [
    { lab: ["Enter"], label: "Build a ramp: hold, then release", detail: "a plank on breeze blocks in front of you; hold longer = higher (3 heights)", isNew: true },
    { lab: ["Backspace"], label: "Remove the nearest built ramp", detail: "at most 6 stand (the oldest goes); ride into one's side to knock it over", isNew: true },
  ] },
  { group: "Camera & lab", advanced: true, rows: [
    { lab: ["KeyE"], label: "Get on / off the bike" },
    { lab: ["KeyM"], label: "Challenges: timed lines", detail: "street line, dirt line, trick attack; {KeyR} restarts a run", isNew: true },
    { lab: ["KeyR"], label: "Reset at the spot", detail: "the knocked props go back too" },
    { lab: ["KeyG"], label: "Get up after a crash" },
    { lab: ["KeyV"], label: "Camera view" },
    { lab: ["KeyO"], label: "Orbit camera (Esc: back)" },
    { lab: ["KeyP"], label: "Pause" },
    { lab: ["Digit1", "Digit0"], range: true, label: "Jump to a spot", detail: "N / B: the next / previous spot" },
    { lab: ["KeyH", "Slash"], label: "This menu", detail: "Esc closes it" },
  ] },
];
/** every action the menu shows (keys rows) and every one-shot code it names */
export function controlsActions() { const a = new Set(), l = new Set(); for (const g of CONTROLS) for (const r of g.rows) { for (const k of r.keys || []) a.add(k); for (const c of r.lab || []) l.add(c); } return { actions: a, lab: l }; }
/** THE CONTROLS AUDIT (claude/biketricks): every code with two jobs in one riding state -> ["KeyF: trick + x (air)",
 *  ...]; [] = none. keys: the live KEYS (a remap included); the lab's one-shot keys count in every state */
export function keyClashes(keys = KEYS, oneShot = ONE_SHOT) {
  const out = [];
  for (const st of STATES) {
    const owner = new Map();
    for (const c of oneShot) owner.set(c, "lab");
    for (const [a, codes] of Object.entries(keys)) {
      if (!(ACTION_STATES[a] || STATES).includes(st)) continue;
      for (const c of codes) { if (owner.has(c) && owner.get(c) !== a) out.push(`${c}: ${owner.get(c)} + ${a} (${st})`); owner.set(c, a); }
    }
  }
  return out;
}
/** REMAP (the menu's "change key"): the action's FIRST key becomes `code` (its second - the arrow / I / K - stays). A
 *  code already used by another riding action or a one-shot key = a conflict: returns its owner, assigns nothing unless
 *  swap (then the other action takes this one's old key) */
export function remapKey(action, code, { swap = false } = {}) {
  const owner = Object.keys(KEYS).find((k) => k !== action && KEYS[k].includes(code)) || (ONE_SHOT.includes(code) ? "lab" : null);
  if (owner && (!swap || owner === "lab")) return { ok: false, owner };
  const old = KEYS[action][0];
  if (owner) KEYS[owner] = KEYS[owner].map((c) => (c === code ? old : c));
  KEYS[action] = [code, ...KEYS[action].slice(1).filter((c) => c !== code)];
  return { ok: true, owner };
}
export function resetKeys() { for (const k of Object.keys(KEYS_DEFAULT)) KEYS[k] = [...KEYS_DEFAULT[k]]; }
/** save / load the remap (localStorage, wrapped: a private window or blocked storage leaves the defaults) */
export const KEYS_STORE = "bikeKeys.v1";
export function saveKeys(store = globalThis.localStorage) { try { store?.setItem(KEYS_STORE, JSON.stringify(KEYS)); return true; } catch { return false; } }
export function loadKeys(store = globalThis.localStorage) {
  try {
    const j = JSON.parse(store?.getItem(KEYS_STORE) || "null");
    if (!j) return false;
    for (const k of Object.keys(KEYS_DEFAULT)) if (Array.isArray(j[k]) && j[k].length && j[k].every((c) => typeof c === "string")) KEYS[k] = [...j[k]];
    return true;
  } catch { return false; }
}
/** the double tap of a steer key that asks the 180 (s); BIKE_GRIND.tapWindow sets it in the lab */
export const TAP = { window: 0.28 };
/** the lab's one-shot keys (onKey) */
// (the BMX park, 2026-11-25: 0 = the park, N / B = the next / previous park spot)
// (claude/bikegrind, the controls audit: F1 left - Chrome opens its help page on it; H opens the controls menu)
// (claude/biketricks: M = the challenges menu)
// (claude/bikeprops: Enter = build a ramp (hold: higher), Backspace = remove the nearest; the only keys left free of every
// riding / lab job on QWERTY and AZERTY alike, printed the same on both, no browser action)
export const ONE_SHOT = ["KeyR", "KeyG", "KeyV", "KeyP", "Slash", "KeyH", ...Array.from({ length: 9 }, (_, i) => `Digit${i + 1}`), "KeyE", "Digit0", "KeyN", "KeyB", "KeyO", "Escape", "KeyM", "Enter", "Backspace"];
export class BikeKeys {
  constructor({ active = () => true, onKey = null } = {}) {
    this.down = new Set(); this.onKey = onKey;
    this.queue = []; this.fresh = new Set(); this.lateUp = new Set();
    this.input = { pedal: 0, sprint: false, brakeF: 0, brakeR: 0, steer: 0, lean: 0, hop: false, pump: 0, trick: false, spin: 0, barspin: false, nohand: false, table: false };
    this.tapT = { left: -1e9, right: -1e9 }; this.spinQ = 0;
    this.steerK = 0; this.rearK = 0; this.pad = false; this.prevBtn = [];
    addEventListener("keydown", (e) => {
      if (!active() || e.target?.closest?.("input,select,textarea")) return;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyF"].includes(e.code) || e.code === "Slash") e.preventDefault();
      if (!e.repeat && this.onKey) this.onKey(e.code);
      if (!e.repeat) this.press(e.code, e.timeStamp);
    });
    addEventListener("keyup", (e) => this.release(e.code, e.timeStamp));
    addEventListener("blur", () => { this.queue.length = 0; this.down.clear(); this.fresh.clear(); this.lateUp.clear(); });
  }
  /** queue a key event at time t (ms, the performance.now() clock: an event's timeStamp) */
  press(code, t = performance.now()) { this.queue.push({ t, code, on: true }); }
  release(code, t = performance.now()) { this.queue.push({ t, code, on: false }); }
  /** apply the queued events up to time t (ms) to the keys held */
  apply(t) {
    const q = this.queue;
    let k = 0;
    for (; k < q.length && q[k].t <= t; k++) {
      const e = q[k];
      if (e.on) {
        if (!this.down.has(e.code)) this.tapCheck(e.code, e.t);
        this.down.add(e.code); this.fresh.add(e.code);
      }
      else if (this.fresh.has(e.code)) this.lateUp.add(e.code);     // pressed since the last step: held for one step
      else this.down.delete(e.code);
    }
    if (k) q.splice(0, k);
  }
  /** (claude/bikegrind) the 180's asks: T, or a second press of the same steer side within TAP.window */
  tapCheck(code, t) {
    if (KEYS.spin.includes(code)) { this.spinQ = this.steerK < -0.2 ? -1 : 1; return; }
    for (const [side, dir] of [["left", 1], ["right", -1]]) {
      if (!KEYS[side].includes(code)) continue;
      if (t - this.tapT[side] <= TAP.window * 1000) { this.spinQ = dir; this.tapT[side] = -1e9; }
      else this.tapT[side] = t;
    }
  }
  /** ONE fixed step's input: the events up to t (ms) applied, the ramps advanced by dt (s) */
  sample(t, dt) {
    this.apply(t);
    const i = this.compute(dt);
    for (const c of this.lateUp) this.down.delete(c);
    this.lateUp.clear(); this.fresh.clear();
    return i;
  }
  /** every queued event applied, then the input (the old per-frame read; tools and tests) */
  read(dt) { return this.sample(Infinity, dt); }
  /** the input from the keys held now (dt: seconds, for the keyboard ramps) */
  compute(dt) {
    const k = this.down, i = this.input;
    const on = (name) => KEYS[name].some((c) => k.has(c));
    const steerT = (on("left") ? 1 : 0) - (on("right") ? 1 : 0);
    // (keyboard ramps: a key is 0 / 1, the bike wants a lean; in 0.3 s to full, back to centre faster)
    const rate = steerT === 0 || Math.sign(steerT) !== Math.sign(this.steerK) ? 7 : 3.4;
    this.steerK += Math.max(-rate * dt, Math.min(rate * dt, steerT - this.steerK));
    const rearT = on("brakeR") ? 1 : 0;
    this.rearK = rearT ? Math.min(1, Math.max(0.55, this.rearK + dt * 1.6)) : 0;
    i.pedal = on("pedal") ? 1 : 0;
    i.sprint = on("sprint");
    i.brakeR = this.rearK; i.brakeF = on("brakeF") ? 1 : 0;
    i.steer = this.steerK;
    i.lean = (on("leanBack") ? 1 : 0) - (on("leanFwd") ? 1 : 0);
    i.hop = on("hop"); i.pump = on("pump") ? 1 : 0; i.trick = on("trick");
    i.barspin = on("barspin"); i.nohand = on("nohand"); i.table = on("table");
    i.spin = this.spinQ; this.spinQ = 0;           // (one step: a pulse)
    this.pad = this.readPad(i);
    return i;
  }
  readPad(i) {
    const list = navigator.getGamepads?.();
    if (!list) return false;
    for (const p of list) {
      if (!p || !p.connected) continue;
      const dz = (v, d = 0.12) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));
      const ax = dz(p.axes[0] || 0), ay = dz(p.axes[1] || 0, 0.2);
      const b = (n) => p.buttons[n]?.value || (p.buttons[n]?.pressed ? 1 : 0);
      const any = ax || ay || [0, 1, 2, 4, 5, 6, 7, 12, 13, 14].some((n) => b(n) > 0.05);
      // one-shot buttons: Y camera, Back reset
      for (const [n, code] of [[3, "PadY"], [8, "PadBack"]]) { const on = b(n) > 0.5; if (on && !this.prevBtn[n]) this.onKey?.(code); this.prevBtn[n] = on; }
      // (claude/bikegrind) L3 = the 180 (toward the stick's side)
      { const on = b(10) > 0.5; if (on && !this.prevBtn[10]) i.spin = ax > 0.2 ? -1 : 1; this.prevBtn[10] = on; }
      if (!any) return false;
      i.steer = -Math.sign(ax) * (0.35 * Math.abs(ax) + 0.65 * ax * ax);
      i.lean = ay;                       // stick down = lean back (manual), up = forward
      i.pedal = Math.max(i.pedal, b(7)); i.brakeR = Math.max(i.brakeR, b(6)); i.brakeF = Math.max(i.brakeF, b(4));
      i.hop = i.hop || b(0) > 0.5; i.pump = Math.max(i.pump, b(1)); i.trick = i.trick || b(PAD_BUTTONS.trick) > 0.5; i.sprint = i.sprint || b(5) > 0.5;
      i.barspin = i.barspin || b(PAD_BUTTONS.barspin) > 0.5; i.nohand = i.nohand || b(PAD_BUTTONS.nohand) > 0.5; i.table = i.table || b(PAD_BUTTONS.table) > 0.5;
      return true;
    }
    return false;
  }
}
