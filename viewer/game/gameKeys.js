// THE GAME KEY REGISTRY (claude/gamekeys, rule game-keys-whitelist; ?gamekeys=old = before).
// Owner 2026-12-02: "playing the falcon, by mistake i touch a key and it changed to the villo mode ... something like this
// happen in the car police mode too, a key that change the car or something, thats confusing".
//
// Root cause: the city's dev shortcuts that switch mode / vehicle (B the motorbike in main.js, K the scooter + V a Villo +
// E take a docked Villo in moto/cityRide.js) were plain window listeners with no idea of a game: live in every game. The
// falcon's own camera key is V (falconInput.js), so "change the camera" also ran cityRide's V: the falcon game became a
// Villo ride. The police game held B / K / V by hand (policeGame.js HELD_KEYS, only while a patrol car existed) but every
// other key reached the city too: R reset the car to its start pose (the yard) as a fresh car, G the collider debug, ` the
// dev panel, ? the dev panel's key help (and on an AZERTY "?" is Shift + the key whose code is KeyM: the full map opened).
//
// Now ONE table decides, per state:
//   state      "free" (free roam: every dev key, as before) or the running game's id (the kit sets it on start / quit; a
//              ?game= boot is that game from the first frame, before the kit starts it)
//   GAME_KEYS  per game: the groups of rows { k: shown codes, alt: more codes, label, hud: the HUD line's short label,
//              modes: a regexp of the game modes the row is for }. The codes of a state's rows (+ the modifiers) are ALL
//              it lets through; any other key never reaches the city in that state (one capture listener, registered
//              before every other key listener: installKeyGuard). "?" opens the game's own controls card.
//   DEV_KEYS   the free-roam mode / vehicle switches: registered here (bindDev) and dispatched ONLY in "free"
//   menus      the HUD's key line (keyLine) and the controls card (keyMenu) are generated from the same rows, in the
//              player's layout (navigator.keyboard's map: Z Q S D on an AZERTY for KeyW KeyA KeyS KeyD), so they cannot
//              drift from what the guard lets through (tools/audit/gameKeysAudit.mjs checks every key, QWERTY + AZERTY)
// Codes are PHYSICAL (KeyboardEvent.code): the AZERTY Z key is KeyW, so ZQSD drives without any remap.

export const GAMEKEYS_OLD = typeof location !== "undefined" && /[?&]gamekeys=old(&|$)/.test(location.search);

const MOVE = ["KeyW", "KeyA", "KeyS", "KeyD"], ARROWS = ["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"];
/** modifiers pass in every state (they do nothing alone; a browser shortcut with them is the browser's) */
export const ALWAYS = new Set(["ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight", "CapsLock"]);
/** "?" is a printed key, not a code: Shift + Slash on a QWERTY, Shift + KeyM on an AZERTY (the guard reads e.key) */
export const HELP = "?";

const GAME_ROWS = [
  { k: ["Escape"], label: "pause: resume, controls, settings, quit", hud: "pause" },
  { k: ["KeyP"], label: "the games menu" },
  { k: ["KeyM"], label: "the map", hud: "map" },
  { k: ["KeyH"], label: "photo mode (hide the HUD)" },
  { k: [HELP], label: "these controls", hud: "controls" },
];
// (claude/falconB1) the falcon's controls, rethought (owner 2026-12-02: "i cant really see how to dive very fast and straight
// ... slowing down and increase his speed in a better and more friendly way, also always be careful with the shortcuts
// that they are all easy to access"): every key under the left hand round W A S D (Space, Shift, Q, E, F, G, C, V; H the
// controls), the gamepad's beside them (pad: what the controls card prints). ?falcondive=old / ?falconthrottle=old /
// ?falconcatch=old keep the rows before for what they switch back.
const FQ = typeof location !== "undefined" ? location.search : "";
const F_DIVE_OLD = /[?&]falcondive=old(&|$)/.test(FQ), F_THR_OLD = /[?&]falconthrottle=old(&|$)/.test(FQ), F_CATCH_OLD = /[?&]falconcatch=old(&|$)/.test(FQ);
// (claude/falconB3) eat / feed (E on a perch with food), the litter (F grabs it, G over a bin), the clean-up run's mode:
// no new key, the same E / F / G under the left hand; ?falconeat=old / ?falconcleanup=0 keep the rows before
const F_EAT_OLD = /[?&]falconeat=old(&|$)/.test(FQ), F_CLEAN_OFF = /[?&]falconcleanup=0(&|$)/.test(FQ);
const F_HUNT_MODES = F_CLEAN_OFF ? /^(missions|free)$/ : /^(missions|free|cleanup)$/;
/** the falcon's H: its controls card (as "?"); photo mode moves to its pause menu (H leaves it) */
const FALCON_HELP = ["KeyH"];
const CALLS = [
  { k: ["KeyY"], label: "take a radio call", hud: "calls", join: ["KeyX"] },
  { k: ["KeyX"], label: "let a call go" },
];

/** per game: groups [title, rows]. A row's codes are what the game's state lets through. */
export const GAME_KEYS = {
  police: { title: "Police", groups: [
    ["Drive", [
      { k: MOVE, alt: ARROWS, label: "throttle, brake / reverse, steer", hud: "drive" },
      { k: ["Space"], label: "handbrake" },
      { k: ["KeyC"], label: "camera" },
    ]],
    ["Police", [
      { k: ["KeyL"], label: "blue lights", hud: "blue lights" },
      { k: ["KeyJ"], label: "siren", hud: "siren" },
      ...CALLS,
      { k: ["KeyE"], label: "act · stopped: get out · on foot: get into a patrol car", hud: "act" },
    ]],
    ["On foot (the yard)", [
      { k: MOVE, alt: ARROWS, label: "walk · Shift: run · Space: jump · C: crouch" },
    ]],
    ["Game", GAME_ROWS],
  ], menu: [{ id: "reset", label: "Reset the car" }] },
  falcon: { title: "Falcon", help: FALCON_HELP, groups: [
    ["Fly", [
      { k: ["KeyA", "KeyD"], alt: ["ArrowLeft", "ArrowRight"], pad: "left stick", label: "steer (or click: the mouse aims)", hud: "steer" },
      { k: ["KeyW", "KeyS"], alt: ["ArrowUp", "ArrowDown"], pad: "left stick", label: "nose down / up" },
      F_THR_OLD ? { k: ["Space"], pad: "RT", label: "climb (flap) · a tap: sprint", hud: "climb" }
        : { k: ["Space"], pad: "RT / RB", label: "faster: flap harder, the target speed up (hold) · with nose up: a climb · on a perch: take off", hud: "faster" },
      F_THR_OLD ? { k: ["KeyQ"], pad: "B", label: "brake (flare)" }
        : { k: ["KeyQ"], pad: "LB / B", label: "slower: glide, then brake with the wings and tail (hold)", hud: "slower" },
      F_DIVE_OLD ? { k: ["ShiftLeft"], pad: "LT", label: "stoop (fold the wings)", hud: "stoop" }
        : { k: ["ShiftLeft"], pad: "LT", label: "STOOP: tuck and dive fast, straight where you look (nose down: steeper, nose up: shallower) · let go: pull out", hud: "stoop" },
      { k: ["KeyC"], pad: "LT half", label: "half fold: a fast glide" },
    ]],
    ["Hunt", [
      F_CATCH_OLD ? { k: ["KeyF"], pad: "X", label: "talons · hold on a pigeon in view: dive onto it", hud: "dive" }
        : { k: ["KeyF"], pad: "X", label: F_CLEAN_OFF ? "hold: chase the marked pigeon · close and ahead: the STRIKE" : "hold: chase the marked pigeon · close and ahead: the STRIKE · litter marked below: swoop and GRAB it · standing beside it: pick it up with the beak", hud: "chase" },
      ...(F_CATCH_OLD ? [] : [{ k: ["KeyG"], pad: "D-pad down", label: F_CLEAN_OFF ? "drop the prey (one at a time)" : "drop what you hold (one at a time) · litter over a bin: it goes in", hud: "drop", modes: F_HUNT_MODES }]),
      F_EAT_OLD ? { k: ["KeyE"], pad: "A", label: "land on the perch in reach / take off (the eyrie's ledge with prey: deliver it)", hud: "land" }
        : { k: ["KeyE"], pad: "A", label: "land on the perch in reach / take off · perched with prey: EAT it (mantle and pluck: energy back) · the eyrie's ledge with food: FEED the eyases", hud: "land / eat" },
      { k: ["KeyV"], pad: "Y", label: "camera (chase / head)", hud: "camera" },
      { k: ["KeyR"], label: "start the course again", hud: "again", modes: /^rings-/ },
    ]],
    ["Game", GAME_ROWS.map((r) => (r.k[0] === "KeyH" ? { k: ["KeyH", HELP], label: "these controls (photo mode: the pause menu)", hud: "controls" } : r.k[0] === HELP ? null : r)).filter(Boolean)],
  ], menu: [{ id: "reset", label: "Back to Saint-Job", modes: F_HUNT_MODES }, { id: "photo", label: "Photo mode (H: back)" }] },
  demo: { title: "Kit demo", groups: [
    ["Drive", [
      { k: MOVE, alt: ARROWS, label: "throttle, brake / reverse, steer", hud: "drive" },
      { k: ["Space"], label: "handbrake" },
      { k: ["KeyC"], label: "camera" },
      { k: ["KeyE"], label: "act (a prompt on screen)" },
    ]],
    ["Calls", CALLS],
    ["Game", [...GAME_ROWS, { k: ["Backquote"], label: "the dev tools (this demo only)" }]],
  ] },
};
/** a game with no table of its own (a new one): the common rows + moving only, until it lists its keys here */
const FALLBACK = { title: "Game", groups: [["Move", [{ k: MOVE, alt: ARROWS, label: "move", hud: "move" }, { k: ["Space"], label: "action" }]], ["Game", GAME_ROWS]] };

/** the free-roam switches (dispatched only in "free"): the dev panel's key help lists them */
export const DEV_KEYS = [
  { code: "KeyB", act: "mode.moto", label: "ride the motorbike (from any mode)" },
  { code: "KeyK", act: "mode.scooter", label: "ride the scooter (from any mode)" },
  { code: "KeyV", act: "mode.villo", label: "a Villo bike from the nearest station" },
  { code: "KeyE", act: "villo.use", label: "on foot: take a docked Villo" },
];
const devFns = new Map();
/** the city binds a dev switch's action: fn(e) runs on its key in free roam only */
export function bindDev(act, fn) { devFns.set(act, fn); }

// ------------------------------------------------------------------ the state
let game = null, mode = null, boot = null;
/** the kit: a game started (id, its mode) / quit (null) */
export function setGameState(id, m = null) { game = id; mode = m; boot = null; }
/** a ?game= boot: the game's keys from the first frame (until the kit starts it or gives up: clearBoot) */
export function setBootGame(id) { boot = id && id !== "0" && id !== "1" ? id : null; }
export function clearBoot() { boot = null; }
/** "free" | a game id */
export function keyState() { return game ?? boot ?? "free"; }
export const tableOf = (s) => (s === "free" ? null : GAME_KEYS[s] || FALLBACK);
const rowOn = (r, m) => !r.modes || (m != null && r.modes.test(m));

/** the codes a state lets through (null: everything, free roam). m: the game's mode (rows limited to some modes) */
export function allowedCodes(s = keyState(), m = mode) {
  const T = tableOf(s);
  if (!T) return null;
  const out = new Set(ALWAYS);
  for (const [, rows] of T.groups) for (const r of rows) if (rowOn(r, m)) for (const c of [...r.k, ...(r.alt || [])]) if (c !== HELP && !T.help?.includes(c)) out.add(c);
  if (out.has("ShiftLeft")) out.add("ShiftRight");
  return out;
}

// ------------------------------------------------------------------ key caps (the player's layout)
const ARROW_CAP = { ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" };
const NAME_CAP = { Space: "Space", ShiftLeft: "Shift", ShiftRight: "Shift", Escape: "Esc", Enter: "Enter", Backquote: "`", [HELP]: "?" };
let LAYOUT = null;
const capListeners = new Set();
/** a code as the player's keyboard prints it (an AZERTY: KeyW -> Z, KeyA -> Q, KeyQ -> A, KeyM -> ,) */
export const capOf = (code) => ARROW_CAP[code] || NAME_CAP[code] || (LAYOUT?.get(code) || code.replace(/^Key|^Digit/, "")).toUpperCase();
/** (tests / the browser's map) the layout: Map code -> printed key */
export function setLayoutMap(m) { LAYOUT = m; for (const f of capListeners) { try { f(); } catch (e) { console.warn("[gamekeys] caps listener:", e); } } }
export function onKeyCaps(f) { capListeners.add(f); return () => capListeners.delete(f); }
if (typeof navigator !== "undefined") navigator.keyboard?.getLayoutMap?.().then((m) => setLayoutMap(m)).catch(() => {});

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** the controls card: [{ title, rows: [{ keys: [cap], alt: [cap], codes, label }] }] */
export function keyMenu(s = keyState(), m = mode) {
  const T = tableOf(s);
  if (!T) return [];
  return T.groups.map(([title, rows]) => ({ title, rows: rows.filter((r) => rowOn(r, m)).map((r) => ({ codes: [...r.k, ...(r.alt || [])], keys: r.k.map(capOf), alt: (r.alt || []).map(capOf), pad: r.pad || "", label: r.label })) }))
    .filter((g) => g.rows.length);
}
/** the HUD's one line (innerHTML): the rows with a `hud` label */
export function keyLine(s = keyState(), m = mode) {
  const T = tableOf(s);
  if (!T) return "";
  const parts = [];
  for (const [, rows] of T.groups) for (const r of rows) if (r.hud && rowOn(r, m)) {
    const keys = [...r.k, ...(r.join || [])].map(capOf);
    parts.push(`${keys.map((c) => `<kbd>${esc(c)}</kbd>`).join(r.join ? "/" : " ")} ${esc(r.hud)}`);
  }
  return parts.join(" · ");
}
/** (claude/falconB1) the codes that open a game's controls card besides "?" (the falcon: H) */
export function helpCodes(s = keyState()) { return tableOf(s)?.help || []; }
/** the game's pause-menu entries (reset ...) for the mode */
export function menuEntries(s = keyState(), m = mode) { return (tableOf(s)?.menu || []).filter((e) => rowOn(e, m)); }

// ------------------------------------------------------------------ the guard + the dev dispatcher
const typing = (e) => { const t = e.target; return !!(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) && t.type !== "range" && t.type !== "checkbox"; };
export const stats = { blocked: 0, last: null, help: 0, dev: 0 };
let onHelp = null;
/** the kit: what "?" does in a game (its controls card) */
export function setHelp(fn) { onHelp = fn; }
let installed = false;
/** main.js, first thing (before any other key listener): the capture guard (not with ?gamekeys=old) + the dev dispatcher.
 *  win: the event target (window; the audit passes its own) */
export function installKeyGuard(win = globalThis, { old = GAMEKEYS_OLD } = {}) {
  if (installed && win === globalThis) return;
  if (win === globalThis) installed = true;
  if (!old) {
    win.addEventListener("keydown", (e) => {
      const s = keyState();
      if (s === "free" || typing(e)) return;
      // (claude/falconB1) a game's own help codes (the falcon: H) open its card too; in photo mode H still leaves it
      const hc = tableOf(s)?.help;
      if (hc && hc.includes(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.code === "KeyH" && globalThis.document?.body?.classList?.contains("photo"))) {
        e.stopImmediatePropagation(); e.preventDefault?.();
        if (!e.repeat) { stats.help++; onHelp?.(); }
        return;
      }
      if (hc && e.code === "KeyH" && globalThis.document?.body?.classList?.contains("photo")) return;
      if (e.key === HELP && !e.ctrlKey && !e.metaKey && !e.altKey) {          // the game's controls card, never the dev help / the map
        e.stopImmediatePropagation(); e.preventDefault?.();
        if (!e.repeat) { stats.help++; onHelp?.(); }
        return;
      }
      const ok = allowedCodes(s);
      if (ok.has(e.code)) return;
      e.stopImmediatePropagation();                                          // (no preventDefault: a browser key stays the browser's)
      stats.blocked++; stats.last = e.code;
    }, true);
  }
  win.addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    if (!old && keyState() !== "free") return;
    for (const d of DEV_KEYS) if (d.code === e.code) { const f = devFns.get(d.act); if (f) { stats.dev++; f(e); } }
  });
}
if (typeof window !== "undefined") window.__gameKeys = { keyState, allowedCodes, keyMenu, keyLine, stats, capOf, DEV_KEYS, GAME_KEYS };
