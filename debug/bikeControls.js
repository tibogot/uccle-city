// THE CONTROLS MENU (claude/bikegrind, owner 2026-11-28: "the controls card bloats the screen and is hard to read ...
// make this panel a nice UI/UX so it's easy to read for any user"). Closed: a small "? Controls" pill bottom-left (never
// over the speed strip). Open: a glass panel - groups in the order a new player needs them (Ride, Jumps, Tricks &
// grinds; Drift & backward, Camera & lab folded), each row a keycap cluster + a plain label + a muted detail, a
// Keyboard / Gamepad toggle, a "new" dot on this round's lines until the menu has been opened once, and REMAP: click a
// row's keys, press a key (Esc cancels; a key already used warns, press it again to swap), saved in localStorage
// (wrapped), "Reset keys". Generated from viewer/bike/bikeInput.js KEYS / PAD / CONTROLS: it cannot drift from the
// real bindings (spotTest checks the table). The panelUI.js look (its theme tokens, :root[data-ui-theme]); never lil-gui.
// Toggle: ? or H, a click on the pill, Esc closes. Open / closed remembered (localStorage, wrapped).
import { KEYS, PAD, CONTROLS, remapKey, resetKeys, saveKeys, loadKeys } from "../viewer/bike/bikeInput.js";

const OPEN_KEY = "bikeMenu.open.v1", SEEN_KEY = "bikeMenu.seen.v2", FOLD_KEY = "bikeMenu.fold.v1";
const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked: defaults */ } } };
const CSS = `
.bkm, .bkpill { --g-bg: rgba(18, 22, 28, .78); --g-fg: #f2f4f7; --g-muted: #b4bec9; --g-line: rgba(255,255,255,.12); --g-accent: #f2c12e;
  --g-cap: #2e3641; --g-capfg: #ffffff; --g-capline: #56616f; --g-capshadow: 0 2px 0 #11151a; --g-hover: rgba(255,255,255,.07); --g-new: #ff7a59; --g-warn: #ffb35c;
  --g-shadow: 0 18px 48px rgba(0,0,0,.45); }
:root[data-ui-theme=light] .bkm, :root[data-ui-theme=light] .bkpill { --g-bg: rgba(248, 248, 250, .86); --g-fg: #14181e; --g-muted: #4a5563; --g-line: rgba(0,0,0,.1);
  --g-accent: #6b4500; --g-cap: #ffffff; --g-capfg: #14181e; --g-capline: #b9c0c9; --g-capshadow: 0 2px 0 #c3c9d1; --g-hover: rgba(0,0,0,.05); --g-new: #c2410c; --g-warn: #9a5200;
  --g-shadow: 0 18px 44px rgba(0,0,0,.18); }
@media (prefers-color-scheme: light) { :root:not([data-ui-theme=dark]) .bkm, :root:not([data-ui-theme=dark]) .bkpill { --g-bg: rgba(248, 248, 250, .86); --g-fg: #14181e;
  --g-muted: #4a5563; --g-line: rgba(0,0,0,.1); --g-accent: #6b4500; --g-cap: #ffffff; --g-capfg: #14181e; --g-capline: #b9c0c9; --g-capshadow: 0 2px 0 #c3c9d1;
  --g-hover: rgba(0,0,0,.05); --g-new: #c2410c; --g-warn: #9a5200; --g-shadow: 0 18px 44px rgba(0,0,0,.18); } }
.bkpill { position: fixed; left: 14px; bottom: 14px; z-index: 5; display: flex; align-items: center; gap: 8px; padding: 8px 14px 8px 8px; border-radius: 999px;
  background: var(--g-bg); color: var(--g-fg); border: 1px solid var(--g-line); box-shadow: var(--g-shadow); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
  font: 600 15px/1 system-ui, -apple-system, "Segoe UI", sans-serif; cursor: pointer; }
.bkpill:hover { filter: brightness(1.08); }
.bkpill:focus-visible, .bkm button:focus-visible, .bkm summary:focus-visible { outline: 2px solid var(--g-accent); outline-offset: 2px; }
.bkpill .q { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--g-accent); color: #14181e; font-weight: 800; }
.bkpill .dot, .bkm .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--g-new); display: inline-block; }
.bkm { position: fixed; left: 14px; bottom: 64px; z-index: 30; width: min(860px, calc(100vw - 380px)); min-width: 460px; max-height: calc(100vh - 84px); display: flex; flex-direction: column;
  background: var(--g-bg); color: var(--g-fg); border: 1px solid var(--g-line); border-radius: 16px; box-shadow: var(--g-shadow);
  backdrop-filter: blur(16px) saturate(1.2); -webkit-backdrop-filter: blur(16px) saturate(1.2); font: 15px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
  opacity: 0; transform: translateY(8px) scale(.985); transform-origin: bottom left; pointer-events: none; transition: opacity .15s ease, transform .15s ease; }
.bkm.open { opacity: 1; transform: none; pointer-events: auto; }
@media (prefers-reduced-motion: reduce) { .bkm { transition: none; } }
.bkm header { display: flex; align-items: center; gap: 10px; padding: 14px 14px 10px 18px; }
.bkm header h2 { margin: 0; flex: 1; font-size: 18px; font-weight: 700; letter-spacing: .01em; }
.bkm .seg { display: flex; background: var(--g-hover); border-radius: 9px; padding: 3px; }
.bkm .seg button { border: 0; background: transparent; color: var(--g-muted); font: 600 13px/1 system-ui, sans-serif; padding: 7px 10px; border-radius: 7px; cursor: pointer; }
.bkm .seg button[aria-pressed=true] { background: var(--g-cap); color: var(--g-fg); box-shadow: var(--g-capshadow); }
.bkm .x { border: 0; background: transparent; color: var(--g-muted); width: 32px; height: 32px; border-radius: 8px; font: 22px/1 system-ui, sans-serif; cursor: pointer; }
.bkm .x:hover { background: var(--g-hover); color: var(--g-fg); }
.bkm .body { overflow-y: auto; padding: 0 8px 6px; scrollbar-width: thin; columns: 2 380px; column-gap: 10px; }
.bkm details { break-inside: avoid; }
.bkm details { border-top: 1px solid var(--g-line); }
.bkm summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 8px; padding: 10px 10px 6px; color: var(--g-accent);
  font: 700 12.5px/1.2 system-ui, sans-serif; letter-spacing: .08em; text-transform: uppercase; border-radius: 8px; }
.bkm summary::-webkit-details-marker { display: none; }
.bkm summary .chev { margin-left: auto; color: var(--g-muted); transition: transform .15s; }
.bkm details[open] summary .chev { transform: rotate(90deg); }
.bkm .row { display: grid; grid-template-columns: 136px 1fr; gap: 10px; align-items: center; padding: 5px 8px; border-radius: 10px; }
.bkm .row:hover { background: var(--g-hover); }
.bkm .keys { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; justify-content: flex-start; border: 0; background: transparent; padding: 2px; border-radius: 8px; cursor: pointer; color: var(--g-muted); font: 13px system-ui, sans-serif; text-align: left; }
.bkm .keys[disabled] { cursor: default; }
.bkm .keys.listen { outline: 2px dashed var(--g-accent); outline-offset: 2px; }
.bkm kbd { display: inline-grid; place-items: center; min-width: 26px; height: 26px; padding: 0 6px; box-sizing: border-box; border-radius: 7px;
  background: var(--g-cap); color: var(--g-capfg); border: 1px solid var(--g-capline); box-shadow: var(--g-capshadow); font: 700 13px/1 ui-monospace, Consolas, monospace; }
.bkm .plus { color: var(--g-muted); font-weight: 700; }
.bkm .lbl { font-weight: 600; display: flex; align-items: center; gap: 7px; }
.bkm .det { color: var(--g-muted); font-size: 13.5px; line-height: 1.35; margin-top: 1px; }
.bkm footer { display: flex; align-items: center; gap: 10px; padding: 10px 16px 14px; border-top: 1px solid var(--g-line); color: var(--g-muted); font-size: 13px; }
.bkm footer .msg { flex: 1; }
.bkm footer .msg.warn { color: var(--g-warn); font-weight: 600; }
.bkm footer button { border: 1px solid var(--g-line); background: var(--g-hover); color: var(--g-fg); font: 600 13px system-ui, sans-serif; padding: 7px 12px; border-radius: 8px; cursor: pointer; }
`;
const ARROWS = { ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" };
const NAMES = { Space: "Space", ShiftLeft: "Shift", ShiftRight: "Shift", Slash: "?", Escape: "Esc", Enter: "Enter", Backspace: "Backspace" };
/** a key code as the player's keyboard prints it (navigator.keyboard's layout map: Z on an AZERTY for KeyW) */
let LAYOUT = null;
export const capOf = (code) => ARROWS[code] || NAMES[code] || (LAYOUT?.get(code) || code.replace(/^Key|^Digit/, "")).toUpperCase();
// (claude/kidposture, owner 2026-11-28: the grind HUD's hint read "Z feeble · X smith" on an AZERTY while this menu read
// W: the hint was a QWERTY string in bikeSpot.js, replaced only once, at the first grind, from its own copy of the
// lookup. Rule hud-keys-from-menu: every on-screen key hint is built HERE, from the live KEYS (remaps) + the layout map,
// and re-built when either changes. tools/bike/spotGrind.mjs checks it with an AZERTY map)
const KEY_LISTENERS = new Set();
/** cb() whenever the keys' caps may have changed (the layout map arrived, a remap, a reset); returns an unsubscribe */
export function onKeyCaps(cb) { KEY_LISTENERS.add(cb); return () => KEY_LISTENERS.delete(cb); }
const keyCapsChanged = () => { for (const cb of KEY_LISTENERS) { try { cb(); } catch (e) { console.warn("[controls] key caps listener:", e); } } };
/** (tests / a layout from elsewhere) set the layout map: a Map code -> printed key */
export function setLayoutMap(m) { LAYOUT = m; keyCapsChanged(); }
/** the grind HUD's hint, in the player's layout and keys (the menu's own lookup) */
export const grindHelpText = () => {
  const c = (a) => capOf(KEYS[a][0]);
  return `${c("left")} / ${c("right")}: keep the balance · hold ${c("leanFwd")} feeble · ${c("leanBack")} smith · ${c("hop")}: pop`;
};

/** (claude/biketricks) the air tricks' hint (the trick HUD's tip, the challenges card), the same lookup */
export const trickHelpText = () => {
  const c = (a) => capOf(KEYS[a][0]);
  return `in the air: ${c("trick")} tailwhip · ${c("barspin")} barspin · hold ${c("nohand")} no-hander · hold ${c("table")} tabletop · ${c("spin")} 180`;
};

/** mount the menu: { setOpen, isOpen, el, pill, render }. opts.onOpen(open) */
export function mountControls({ onOpen = null } = {}) {
  loadKeys();
  if (!document.getElementById("bkm-css")) { const st = document.createElement("style"); st.id = "bkm-css"; st.textContent = CSS; document.head.append(st); }
  navigator.keyboard?.getLayoutMap?.().then((m) => { LAYOUT = m; render(); keyCapsChanged(); }).catch(() => {});
  const pill = document.createElement("button");
  pill.className = "bkpill"; pill.type = "button"; pill.setAttribute("aria-haspopup", "dialog"); pill.setAttribute("aria-controls", "bkm");
  const m = document.createElement("section");
  m.className = "bkm"; m.id = "bkm"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "false"); m.setAttribute("aria-labelledby", "bkm-title"); m.setAttribute("aria-hidden", "true");
  document.body.append(pill, m);
  const S = { open: ls.get(OPEN_KEY) === "1", pad: false, seen: ls.get(SEEN_KEY) === "1", listen: null, pending: null, msg: "", warn: false, fold: (() => { try { return JSON.parse(ls.get(FOLD_KEY) || "{}"); } catch { return {}; } })() };
  function rowKeys(r) {
    if (S.pad && r.keys) { const labels = [...new Set(r.keys.map((k) => PAD[k]))]; return labels.map((l) => `<kbd>${l}</kbd>`).join(`<span class="plus">${r.combo ? "+" : "/"}</span>`); }
    if (r.lab) return r.range ? `<kbd>${capOf(r.lab[0])}</kbd><span class="plus">–</span><kbd>${capOf(r.lab[1])}</kbd>` : r.lab.map((c) => `<kbd>${capOf(c)}</kbd>`).join(`<span class="plus">/</span>`);
    // the keyboard: each action's keys; the arrows next to WASD as one cluster (A D <- ->)
    const prim = r.keys.map((k) => KEYS[k][0]), alt = r.keys.map((k) => KEYS[k][1]).filter(Boolean);
    const sep = `<span class="plus">${r.combo ? "+" : ""}</span>`;
    let h = prim.map((c) => `<kbd>${capOf(c)}</kbd>`).join(r.combo ? sep : "");
    if (alt.length && !r.combo && !(alt.length === 1 && alt[0].startsWith("Shift"))) h += `<span class="plus">/</span>` + alt.map((c) => `<kbd>${capOf(c)}</kbd>`).join("");
    return h;
  }
  function render() {
    const newDot = (r) => (r.isNew && !S.seen ? `<span class="dot" title="new" aria-label="new"></span>` : "");
    m.innerHTML = `<header><h2 id="bkm-title">Controls</h2>
      <div class="seg" role="group" aria-label="input device"><button type="button" data-dev="kb" aria-pressed="${!S.pad}">Keyboard</button><button type="button" data-dev="pad" aria-pressed="${S.pad}">Gamepad</button></div>
      <button type="button" class="x" aria-label="close the controls menu" title="close (Esc)">×</button></header>
      <div class="body">${CONTROLS.map((g, gi) => `<details ${(S.fold[g.group] ?? !g.advanced) ? "open" : ""} data-g="${g.group}"><summary>${g.group}${g.rows.some((r) => r.isNew) && !S.seen ? ` <span class="dot" aria-label="new"></span>` : ""}<span class="chev">›</span></summary>
        ${g.rows.map((r, ri) => `<div class="row"><button type="button" class="keys${S.listen === `${gi}.${ri}` ? " listen" : ""}" data-r="${gi}.${ri}" ${r.keys && !r.combo && !S.pad ? `aria-label="change the key for: ${r.label}" title="click, then press a key"` : "disabled"}>${S.listen === `${gi}.${ri}` ? "press a key…" : rowKeys(r)}</button>
          <div><div class="lbl">${r.label} ${newDot(r)}</div>${r.detail ? `<div class="det">${r.detail.replace(/\{(\w+)\}/g, (_, k) => (KEYS[k] ? capOf(KEYS[k][0]) : /^(Key|Digit)/.test(k) ? capOf(k) : k))}</div>` : ""}</div></div>`).join("")}</details>`).join("")}</div>
      <footer><span class="msg${S.warn ? " warn" : ""}" role="status" aria-live="polite">${S.msg || (S.pad ? "Standard gamepad mapping." : "Click a key to change it.")}</span><button type="button" class="reset">Reset keys</button></footer>`;
    pill.innerHTML = `<span class="q">?</span>Controls${!S.seen ? ` <span class="dot" aria-label="new controls"></span>` : ""}`;
    pill.setAttribute("aria-expanded", String(S.open));
    m.classList.toggle("open", S.open); m.setAttribute("aria-hidden", String(!S.open));
    m.querySelectorAll("button, summary").forEach((b) => { b.tabIndex = S.open ? 0 : -1; });
  }
  function setOpen(on, focus = true) {
    S.open = !!on; ls.set(OPEN_KEY, S.open ? "1" : "0");
    if (S.open && !S.seen) { /* the new dots show this first time, then go */ setTimeout(() => { S.seen = true; ls.set(SEEN_KEY, "1"); }, 0); }
    S.listen = null; S.pending = null; render();
    if (S.open && focus) m.querySelector(".x")?.focus();
    else if (!S.open && m.contains(document.activeElement)) pill.focus();
    onOpen?.(S.open);
  }
  pill.addEventListener("click", () => setOpen(!S.open));
  m.addEventListener("click", (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.classList.contains("x")) return setOpen(false);
    if (t.dataset.dev) { S.pad = t.dataset.dev === "pad"; S.listen = null; render(); m.querySelector(`[data-dev=${t.dataset.dev}]`)?.focus(); return; }
    if (t.classList.contains("reset")) { resetKeys(); saveKeys(); S.msg = "Keys reset to the defaults."; S.warn = false; render(); keyCapsChanged(); return; }
    if (t.dataset.r && !t.disabled) { S.listen = t.dataset.r; S.pending = null; S.msg = "Press a key for it (Esc: cancel)."; S.warn = false; render(); m.querySelector(`[data-r="${t.dataset.r}"]`)?.focus(); }
  });
  m.addEventListener("toggle", (e) => { const d = e.target; if (d.tagName === "DETAILS") { S.fold[d.dataset.g] = d.open; ls.set(FOLD_KEY, JSON.stringify(S.fold)); } }, true);
  // the keys: ? / H toggle, Esc closes (or cancels a remap); Tab stays inside (the focus trap); the remap's capture
  addEventListener("keydown", (e) => {
    if (e.target?.closest?.("input,select,textarea")) return;
    if (S.listen) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.code === "Escape") { S.listen = null; S.msg = "Cancelled."; S.warn = false; render(); return; }
      const [gi, ri] = S.listen.split(".").map(Number), r = CONTROLS[gi].rows[ri], act = r.keys[0];
      const res = remapKey(act, e.code, { swap: S.pending === e.code });
      if (!res.ok) { S.pending = e.code; S.warn = true; S.msg = res.owner === "lab" ? `${capOf(e.code)} is a lab key: pick another.` : `${capOf(e.code)} is used by "${res.owner}": press it again to swap.`; render(); m.querySelector(`[data-r="${S.listen}"]`)?.focus(); return; }
      saveKeys(); S.msg = `${r.label}: ${capOf(e.code)}${res.owner ? ` (swapped with "${res.owner}")` : ""}.`; S.warn = false; S.listen = null; S.pending = null; render(); keyCapsChanged(); m.querySelector(`[data-r="${gi}.${ri}"]`)?.focus();
      return;
    }
    if (e.repeat) return;
    if (e.code === "KeyH" || e.key === "?" || e.code === "Slash") { e.preventDefault(); setOpen(!S.open); return; }
    if (e.code === "Escape" && S.open) { e.preventDefault(); setOpen(false); return; }
    if (e.code === "Tab" && S.open && m.contains(document.activeElement)) {
      const f = [...m.querySelectorAll("button:not([disabled]), summary")].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  }, true);
  render();
  return { setOpen, get isOpen() { return S.open; }, get listening() { return !!S.listen; }, el: m, pill, render, S };
}
