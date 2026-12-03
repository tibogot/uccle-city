// node tools/audit/gameKeysAudit.mjs [--quiet] [--old]: the game key registry (claude/gamekeys, rule game-keys-whitelist,
// viewer/game/gameKeys.js). Owner 2026-12-02: a stray key turned the falcon game into a Villo ride (and something like it in
// the police game). Checks (exit 1 on a failure; --old = ?gamekeys=old, must fail):
//   simulation  for every game state (free roam, police, falcon free + a ring course, the kit demo) x a QWERTY and an AZERTY
//               layout, every key of the keyboard (plain + Shift) through the real guard + the real dev-key dispatcher (and
//               the real drive keys, viewer/drive/input.js) on a stand-in window (capture / bubble order as the browser):
//               in a game no dev switch fires (B moto, K scooter, V Villo, E take a Villo), only the state's keys reach the
//               city, all of them do (ZQSD on an AZERTY = KeyW KeyA KeyS KeyD), "?" opens the game's controls card (never
//               the dev help / the map: AZERTY "?" is Shift + KeyM); free roam keeps every dev key
//   menu        the controls card (keyMenu) lists exactly the keys the state lets through; the HUD line (keyLine) prints the
//               player's layout (Z Q S D on an AZERTY); the kit shows them (kit.js: keyLine / controls / setGameState)
//   sources     every keydown listener in viewer/ (the bike lab apart) is known here: a new one fails until it is classified
//               (a mode / vehicle switch goes through gameKeys.js bindDev); main.js and moto/cityRide.js test no switch
//               key themselves (B / K / V)
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const QUIET = process.argv.includes("--quiet"), OLD = process.argv.includes("--old");
const ROOT = new URL("../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
let fails = 0;
const out = [];
const check = (name, ok, msg) => { out.push(`| ${name} | ${ok ? "pass" : "**FAIL**"} | ${msg} |`); if (!ok) { fails++; console.log(`  FAIL ${name}: ${msg}`); } };

// ---------------------------------------------------------------- a stand-in window: capture listeners, then bubble, in order
const L = { cap: [], bub: [] };
const win = {
  addEventListener(type, fn, opt) { if (type !== "keydown") return; ((opt === true || opt?.capture) ? L.cap : L.bub).push(fn); },
  removeEventListener() {},
};
globalThis.addEventListener = win.addEventListener;          // (the modules' own listeners: DriveKeys)
function dispatch(code, key, shift = false) {
  const e = { type: "keydown", code, key, shiftKey: shift, ctrlKey: false, metaKey: false, altKey: false, repeat: false, target: null, timeStamp: 0,
    stopped: false, stopImmediatePropagation() { this.stopped = true; }, stopPropagation() { this.stopped = true; }, preventDefault() {} };
  for (const f of L.cap) { f(e); if (e.stopped) return e; }
  for (const f of L.bub) { f(e); if (e.stopped) return e; }
  return e;
}

const GK = await import("../../viewer/game/gameKeys.js");
const { DriveKeys } = await import("../../viewer/drive/input.js");
GK.installKeyGuard(win, { old: OLD });
const fired = [];
for (const d of GK.DEV_KEYS) GK.bindDev(d.act, () => fired.push(d.act));
let helps = 0;
GK.setHelp(() => helps++);
// the city past the guard: every key that reaches it (a bubble listener, as the modes' own)
const reached = new Set();
win.addEventListener("keydown", (e) => reached.add(e.code));
// the real drive keys (R reset / C camera / E use / Esc exit through onKey; held keys in .down)
const driveKeys = [];
const dk = new DriveKeys({ active: () => true, onKey: (k) => driveKeys.push(k) });

// ---------------------------------------------------------------- the keyboards (codes are physical; key = what it prints)
const ROWS = [
  ["Backquote", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal", "Backspace"],
  ["Tab", "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "Backslash"],
  ["CapsLock", "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote", "Enter"],
  ["ShiftLeft", "IntlBackslash", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash", "ShiftRight"],
  ["ControlLeft", "MetaLeft", "AltLeft", "Space", "AltRight", "ControlRight", "ArrowLeft", "ArrowUp", "ArrowDown", "ArrowRight", "Escape", "Delete", "Home", "End", "PageUp", "PageDown", "Insert",
    "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "Numpad0", "Numpad1", "Numpad2", "NumpadEnter", "NumpadAdd"],
];
const CODES = ROWS.flat();
const ch = (c) => c.replace(/^Key/, "").toLowerCase();
const QWERTY = { plain: (c) => ({ Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", Space: " " }[c] ?? (c.startsWith("Key") ? ch(c) : c.startsWith("Digit") ? c.slice(5) : c)),
  shift: (c) => ({ Slash: "?", Digit1: "!", Comma: "<", Period: ">", Semicolon: ":", Quote: '"', Backquote: "~" }[c] ?? (c.startsWith("Key") ? ch(c).toUpperCase() : QWERTY.plain(c))) };
const AZ_SWAP = { KeyQ: "a", KeyA: "q", KeyW: "z", KeyZ: "w", Semicolon: "m", KeyM: "," };
const AZERTY = { plain: (c) => AZ_SWAP[c] ?? ({ Digit1: "&", Digit2: "é", Digit3: '"', Digit4: "'", Digit5: "(", Digit6: "-", Digit7: "è", Digit8: "_", Digit9: "ç", Digit0: "à", Comma: ";", Period: ":", Slash: "!", Backquote: "²" }[c] ?? QWERTY.plain(c)),
  shift: (c) => ({ KeyM: "?", Comma: ".", Period: "/", Slash: "§", Digit1: "1" }[c] ?? (AZ_SWAP[c] && /^[a-z]$/.test(AZ_SWAP[c]) ? AZ_SWAP[c].toUpperCase() : c.startsWith("Key") ? ch(c).toUpperCase() : AZERTY.plain(c))) };
const LAYOUTS = { qwerty: QWERTY, azerty: AZERTY };

// ---------------------------------------------------------------- the states
const STATES = [["free", null], ["police", "missions"], ["falcon", "free"], ["falcon", "cleanup"], ["falcon", "rings-spires"], ["demo", "missions"]];   // (claude/falconB3: the clean-up run)
const allPass = [];
for (const [state, mode] of STATES) {
  GK.setGameState(state === "free" ? null : state, mode);
  const allow = GK.allowedCodes(state, mode);
  for (const [ln, Lay] of Object.entries(LAYOUTS)) {
    fired.length = 0; reached.clear(); driveKeys.length = 0; dk.down.clear(); helps = 0;
    let helpHits = 0, ownHelp = 0;
    const hc = state === "free" ? [] : GK.helpCodes(state);   // (claude/falconB1: a game's own help codes, the falcon's H)
    for (const code of CODES) for (const shift of [false, true]) {
      const key = shift ? Lay.shift(code) : Lay.plain(code);
      const before = helps;
      dispatch(code, key, shift);
      if (key === "?" && helps > before) helpHits++;
      else if (hc.includes(code) && helps > before) ownHelp++;
    }
    const devFired = [...new Set(fired)];
    if (state === "free") {
      const want = GK.DEV_KEYS.map((d) => d.act);
      check(`free roam ${ln}: the dev keys stay`, want.every((a) => devFired.includes(a)) && reached.size === CODES.length, `dev switches fired: ${devFired.join(", ")}; ${reached.size}/${CODES.length} keys reach the city`);
      continue;
    }
    const leaked = [...reached].filter((c) => !allow.has(c));
    const missing = [...allow].filter((c) => CODES.includes(c) && !reached.has(c));
    const label = `${state}${mode ? ` (${mode})` : ""} ${ln}`;
    check(`${label}: no mode / vehicle switch from any key`, devFired.length === 0, devFired.length ? `FIRED: ${devFired.join(", ")} (e.g. ${GK.DEV_KEYS.filter((d) => devFired.includes(d.act)).map((d) => `${d.code} -> ${d.act}`).join(", ")})` : `0 dev switches over ${CODES.length * 2} key presses`);
    check(`${label}: only the game's keys reach the city, all of them`, leaked.length === 0 && missing.length === 0, `${reached.size} reach (${[...reached].filter((c) => !GK.ALWAYS.has(c)).join(" ")}); leaked ${leaked.join(" ") || "none"}; missing ${missing.join(" ") || "none"}`);
    check(`${label}: "?" = the game's controls card`, OLD || helpHits === 1, `help opened ${helpHits} time(s) (${ln === "azerty" ? "Shift + KeyM" : "Shift + Slash"})`);
    if (hc.length) check(`${label}: its own help key${hc.length > 1 ? "s" : ""} (${hc.join(" ")}) open the card too, never reach the city`, OLD || (ownHelp === hc.length * 2 && hc.every((c) => !reached.has(c))), `opened ${ownHelp} time(s) over ${hc.length * 2} presses; reached the city: ${hc.filter((c) => reached.has(c)).join(" ") || "none"}`);
    allPass.push(label);
  }
}
// the drive keys in the police game: AZERTY Z (KeyW) drives, R (reset) / G (collider debug) never reach the car
{
  GK.setGameState("police", "missions");
  driveKeys.length = 0; dk.down.clear();
  dispatch("KeyW", "z"); dispatch("KeyR", "r"); dispatch("KeyG", "g"); dispatch("KeyC", "c");
  check("police: the car's keys (AZERTY Z drives; R reset / G debug held)", dk.down.has("KeyW") && !driveKeys.includes("KeyR") && !driveKeys.includes("KeyG") && driveKeys.includes("KeyC"),
    `held ${[...dk.down].join(" ")}; one-shots reaching the car: ${driveKeys.join(" ")}`);
  GK.setGameState(null);
}

// ---------------------------------------------------------------- the menu = the registry
for (const [state, mode] of STATES.filter(([s]) => s !== "free")) {
  const hc = GK.helpCodes(state);       // (the card prints the help keys; the guard takes them, they never reach the city)
  const menu = GK.keyMenu(state, mode), codes = new Set(menu.flatMap((g) => g.rows.flatMap((r) => r.codes)).filter((c) => c !== GK.HELP && !hc.includes(c)));
  const allow = [...GK.allowedCodes(state, mode)].filter((c) => !GK.ALWAYS.has(c));
  const extra = [...codes].filter((c) => !GK.ALWAYS.has(c) && !allow.includes(c)), miss = allow.filter((c) => !codes.has(c));
  check(`${state}${mode ? ` (${mode})` : ""}: the controls card = the keys it lets through`, extra.length === 0 && miss.length === 0 && menu.some((g) => g.rows.some((r) => r.codes.includes(GK.HELP))),
    `${codes.size} codes in ${menu.length} groups; card only: ${extra.join(" ") || "none"}; not on the card: ${miss.join(" ") || "none"}`);
}
{
  GK.setLayoutMap(new Map([["KeyW", "z"], ["KeyA", "q"], ["KeyS", "s"], ["KeyD", "d"], ["KeyQ", "a"], ["KeyM", ","], ["KeyL", "l"]]));
  const line = GK.keyLine("police", "missions"), card = GK.keyMenu("police", "missions");
  const drive = card[0].rows[0].keys.join(" ");
  check("AZERTY: the HUD line and the card print Z Q S D", line.includes("<kbd>Z</kbd> <kbd>Q</kbd> <kbd>S</kbd> <kbd>D</kbd>") && drive === "Z Q S D", `HUD: ${line.replace(/<\/?kbd>/g, "")}; card: ${drive}`);
  GK.setLayoutMap(null);
}
{
  const kit = readFileSync(join(ROOT, "viewer/game/kit.js"), "utf8");
  check("the kit shows the registry (HUD line, controls card, state)", /keyLine\(id, mode\)/.test(kit) && /controlsMenu\(/.test(kit) && /setGameState\(id, mode\)/.test(kit) && /setGameState\(null\)/.test(kit) && /GAMEKEYS_OLD \? def\.keys/.test(kit),
    "kit.js: hud.keys(keyLine(id, mode)) (def.keys only with ?gamekeys=old), controls(), setGameState on start / quit");
}

// ---------------------------------------------------------------- the sources
const KNOWN = {
  "viewer/character/input.js": "third person's held keys + C crouch; Esc exit via cityHook onKey (a game: the kit pauses on Esc first)",
  "viewer/devPanel.js": "H photo, ` panel, / search, ? dev help (a game: the guard takes ?, ` / / are not a game's keys)",
  "viewer/drive/input.js": "the car's held keys + R / C / G / Q / E / Esc one-shots (a game: R, G, Q never pass)",
  "viewer/enterPrompt.js": "E / Enter walk in (blocked in a game: main.js blocked())",
  "viewer/falconFlight/cityFlyer.js": "G debug, Esc exit (a game: G never passes, the kit pauses on Esc)",
  "viewer/falconFlight/falconAudio.js": "the first key unlocks the falcon's audio",
  "viewer/falconFlight/falconInput.js": "the falcon's keys (V camera, R reset: R only in a ring course)",
  "viewer/flight.js": "the old flight's held keys, Esc exit",
  "viewer/game/gameKeys.js": "THE registry: the guard + the dev switches (B K V E)",
  "viewer/game/kit.js": "the kit: P / Esc / Y / X / E / ` (menus, calls, prompts)",
  "viewer/main.js": "the walker's held keys + Esc exit (the dev switch B is bindDev)",
  "viewer/map/fullMap.js": "M the full map, its search field",
  "viewer/moto/motoAudio.js": "the first key unlocks the engine audio",
  "viewer/orbitHelp.js": "Esc closes the orbit help card",
  "viewer/police/policeGame.js": "L lights, J siren, E get in / out (and the old B / K / V hold)",
};
const files = [];
const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) { if (n !== "bike" && n !== "node_modules") walk(p); } else if (p.endsWith(".js") && !p.endsWith(".bundle.js")) files.push(p); } };
walk(join(ROOT, "viewer"));
const withKeys = files.filter((p) => /addEventListener\(\s*["']keydown["']/.test(readFileSync(p, "utf8"))).map((p) => relative(ROOT, p).replace(/\\/g, "/")).sort();
const unknown = withKeys.filter((f) => !KNOWN[f]), gone = Object.keys(KNOWN).filter((f) => !withKeys.includes(f));
check("every keydown listener in viewer/ is classified", unknown.length === 0, `${withKeys.length} files; new: ${unknown.join(", ") || "none"} (a mode / vehicle switch goes through gameKeys.js bindDev, then list it here)${gone.length ? `; gone: ${gone.join(", ")}` : ""}`);
{
  const src = ["viewer/main.js", "viewer/moto/cityRide.js"].map((f) => [f, readFileSync(join(ROOT, f), "utf8")]);
  const bad = src.filter(([, s]) => /code\s*[!=]==?\s*["']Key[BKV]["']/.test(s)).map(([f]) => f);
  check("no switch key tested outside the registry", bad.length === 0 && src.every(([, s]) => /bindDev\(/.test(s)), bad.length ? `tests B / K / V itself: ${bad.join(", ")}` : "main.js / cityRide.js bind B / K / V / E through gameKeys.js bindDev");
}
// the old version must fail this audit (the row proves it catches the defect)
if (!OLD) {
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--old", "--quiet"], { encoding: "utf8" });
  const line = (r.stdout || "").trim().split("\n").pop();
  check("the old version fails it (?gamekeys=old: the dev keys live in every game)", r.status === 1, line || `exit ${r.status}`);
}

if (!QUIET || fails) { console.log("| check | result | detail |\n|---|---|---|"); for (const l of out) console.log(l); }
console.log(`gameKeysAudit${OLD ? " (--old: ?gamekeys=old)" : ""}: ${out.length - fails}/${out.length} pass`);
process.exit(fails ? 1 : 0);
