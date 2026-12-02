// THE LAB'S CHALLENGES on screen (claude/biketricks; the logic: viewer/bike/bikeChallenge.js, pure):
//   - in the world: each line's START gate (two posts + a painted banner), its checkpoint gates, a flag over each
//     "do this here" step (the bench, the kerb, the rail, the table), the FINISH gate (a chequered banner). Built once
//     at load and always there (an invitation: ride through a start gate and the line is on); the next step glows (its
//     material's emissive colour, a uniform: no shader rebuilt), the rest dim. Procedural boxes / cylinders (boxy
//     items stay JS), no lights added (fixed light count)
//   - the HUD (top centre): the run's name, the timer (a line) or the time left (trick attack), the next step (2 / 4),
//     the best; a split flash at each step, "NEW BEST" at the end. Keys from the controls menu's lookup (R restart,
//     M the menu: rule hud-keys-from-menu)
//   - the MENU (M, or the "Challenges" pill bottom left): the three challenges with their best, Go, Quit
// Best times / scores in localStorage (bikeChallenge.js BEST_STORE, wrapped).
import * as THREE from "three/webgpu";
import { CHALLENGES, CHALLENGE, createRun, restartRun, stepRun, loadBest, saveBest, fmtTime } from "../viewer/bike/bikeChallenge.js";
import { capOf, onKeyCaps, trickHelpText } from "./bikeControls.js";

const CSS = `
#chud { position: fixed; left: 50%; top: 58px; transform: translateX(-50%); display: none; gap: 14px; align-items: center; padding: 7px 14px; border-radius: 12px;
  background: rgba(18, 22, 28, .8); color: #f2f4f7; font: 600 13px/1.25 system-ui, sans-serif; box-shadow: 0 10px 30px rgba(0,0,0,.35); pointer-events: none; white-space: nowrap; }
#chud.on { display: flex; }
#chud .cn { font: 800 13px/1 system-ui, sans-serif; color: #f2c12e; letter-spacing: .08em; text-transform: uppercase; }
#chud .ct { font: 800 26px/1 ui-monospace, Consolas, monospace; color: #fff; min-width: 104px; text-align: center; }
#chud .ct.ready { color: #8fd694; font-size: 15px; font-family: system-ui, sans-serif; }
#chud .cs { display: grid; gap: 2px; } #chud .k { color: #b4bec9; font-weight: 600; } #chud .nx { color: #fff; }
#chud kbd { font: 700 12px ui-monospace, Consolas, monospace; color: #fff; padding: 0 5px; border: 1px solid #667; border-radius: 4px; background: #2e3641; }
#cflash { position: fixed; left: 50%; bottom: 132px; transform: translateX(-50%); font: 900 20px/1.2 system-ui, sans-serif; color: #8fd694; letter-spacing: .05em;
  text-shadow: 0 2px 8px rgba(0,0,0,.6); pointer-events: none; opacity: 0; transition: opacity .2s; }
.chpill { position: fixed; left: 150px; bottom: 14px; z-index: 5; display: flex; align-items: center; gap: 8px; padding: 8px 14px 8px 8px; border-radius: 999px;
  background: rgba(18, 22, 28, .78); color: #f2f4f7; border: 1px solid rgba(255,255,255,.12); box-shadow: 0 18px 48px rgba(0,0,0,.45);
  backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); font: 600 15px/1 system-ui, -apple-system, "Segoe UI", sans-serif; cursor: pointer; }
.chpill .q { display: grid; place-items: center; min-width: 24px; height: 24px; padding: 0 4px; box-sizing: border-box; border-radius: 12px; background: #8fd694; color: #14181e; font: 800 12px/1 ui-monospace, Consolas, monospace; }
.chpill:focus-visible, .chm button:focus-visible { outline: 2px solid #f2c12e; outline-offset: 2px; }
.chm { position: fixed; left: 150px; bottom: 64px; z-index: 30; width: min(420px, calc(100vw - 32px)); padding: 6px 6px 10px; border-radius: 16px; background: rgba(18, 22, 28, .86);
  color: #f2f4f7; border: 1px solid rgba(255,255,255,.12); box-shadow: 0 18px 48px rgba(0,0,0,.45); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
  font: 15px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; display: none; }
.chm.open { display: block; }
.chm h2 { margin: 8px 12px 6px; font-size: 18px; } .chm .row { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; align-items: center; padding: 8px 12px; border-radius: 10px; }
.chm .row:hover { background: rgba(255,255,255,.06); } .chm .nm { font-weight: 700; } .chm .bl { color: #b4bec9; font-size: 13.5px; } .chm .bs { color: #f2c12e; font-size: 13px; font-weight: 600; }
.chm button { border: 1px solid rgba(255,255,255,.14); background: #2e3641; color: #fff; font: 700 14px system-ui, sans-serif; padding: 8px 14px; border-radius: 9px; cursor: pointer; }
.chm button.go { background: #3a7d44; } .chm .foot { display: flex; gap: 8px; align-items: center; padding: 6px 12px 0; color: #b4bec9; font-size: 13px; }
.chm .foot .sp { flex: 1; }
`;
const COL = { start: 0x2f9e44, check: 0xf2c12e, finish: 0xf4f4f4, flag: 0xd23a3a };

/** a canvas banner texture: text on a band (the start: green stripes; the finish: a chequer) */
function bannerTexture(text, kind) {
  const c = document.createElement("canvas"); c.width = 512; c.height = 96;
  const g = c.getContext("2d");
  if (kind === "finish") { for (let i = 0; i < 32; i++) for (let j = 0; j < 6; j++) { g.fillStyle = (i + j) % 2 ? "#111" : "#f4f4f4"; g.fillRect(i * 16, j * 16, 16, 16); } g.fillStyle = "rgba(17,17,17,.82)"; g.fillRect(96, 18, 320, 60); }
  else { g.fillStyle = kind === "start" ? "#1f6f32" : "#2a2a2a"; g.fillRect(0, 0, 512, 96); g.fillStyle = "#f2c12e"; for (let i = -2; i < 18; i++) { g.beginPath(); g.moveTo(i * 32, 96); g.lineTo(i * 32 + 16, 96); g.lineTo(i * 32 + 40, 0); g.lineTo(i * 32 + 24, 0); g.fill(); } g.fillStyle = kind === "start" ? "#1f6f32" : "#2a2a2a"; g.fillRect(40, 14, 432, 68); }
  g.fillStyle = "#fff"; g.font = "900 44px system-ui, 'Arial Black', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 256, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/**
 * mount: { scene, height(x, z), placeAt([x, z, h, v]), getState(), grindWhat(s), banner(text), isMenuKey? }.
 * Returns { update(dt), restart(), active, menu: { setOpen, isOpen }, onKey(code) -> true if it took the key }.
 */
export function mountChallenges({ scene, height, placeAt, getState, grindWhat, banner }) {
  if (!document.getElementById("chud-css")) { const st = document.createElement("style"); st.id = "chud-css"; st.textContent = CSS; document.head.append(st); }
  // ---- the world: gates + flags (built once)
  const group = new THREE.Group(); group.name = "challenges"; scene.add(group);
  const postGeo = new THREE.CylinderGeometry(0.055, 0.065, 2.5, 12), capGeo = new THREE.SphereGeometry(0.09, 12, 8), poleGeo = new THREE.CylinderGeometry(0.02, 0.025, 1.7, 8);
  const flagGeo = (() => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.34, 0, 0.5, -0.17, 0], 3)); g.computeVertexNormals(); return g; })();
  const marks = [];         // { ch, idx (-1 start, steps index), mats: [material], kind }
  const mat = (color, emissive = 0x000000) => new THREE.MeshStandardNodeMaterial({ color, roughness: 0.55, metalness: 0.1, emissive });
  for (const ch of CHALLENGES) {
    if (ch.kind !== "line") continue;
    const gate = (g, kind, idx, text) => {
      const [x, z, h, w] = g, fx = Math.sin(h), fz = Math.cos(h), lx = fz, lz = -fx, y0 = Math.max(height(x + lx * w / 2, z + lz * w / 2), height(x - lx * w / 2, z - lz * w / 2));
      const m = mat(COL[kind]), mats = [m];
      for (const sd of [1, -1]) {
        const px = x + lx * sd * w / 2, pz = z + lz * sd * w / 2, gy = height(px, pz);
        const p = new THREE.Mesh(postGeo, m); p.position.set(px, gy + 1.25 - 0.05, pz); p.castShadow = true; group.add(p);
        const c = new THREE.Mesh(capGeo, m); c.position.set(px, gy + 2.5, pz); group.add(c);
      }
      if (text) {
        const tex = bannerTexture(text, kind), bm = new THREE.MeshStandardNodeMaterial({ map: tex, roughness: 0.8, emissive: 0x000000, emissiveMap: tex });
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.42, 0.03), bm); b.position.set(x, y0 + 2.2, z); b.rotation.y = h; b.castShadow = true; group.add(b); mats.push(bm);
      } else {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.03), m); b.position.set(x, y0 + 2.35, z); b.rotation.y = h; group.add(b);
      }
      marks.push({ ch, idx, mats, kind });
    };
    gate(ch.start, "start", -1, ch.name.replace(/^The /, "").toUpperCase());
    ch.steps.forEach((st, i) => {
      if (st.gate) gate(st.gate, i === ch.steps.length - 1 ? "finish" : "check", i, i === ch.steps.length - 1 ? "FINISH" : "");
      else if (st.at) {
        const [x, y, z] = st.at, m = mat(COL.flag), pm = mat(0xdddddd);
        const pole = new THREE.Mesh(poleGeo, pm); pole.position.set(x, y + 0.85, z); pole.castShadow = true; group.add(pole);
        const f = new THREE.Mesh(flagGeo, m); f.position.set(x, y + 1.7, z); group.add(f); f.userData.spin = true;
        marks.push({ ch, idx: i, mats: [m], kind: "flag", flag: f, y: y + 1.7 });
      }
    });
  }
  // ---- the HUD + the menu
  const hud = document.createElement("div"); hud.id = "chud"; hud.setAttribute("aria-live", "polite");
  const flash = document.createElement("div"); flash.id = "cflash";
  const pill = document.createElement("button"); pill.className = "chpill"; pill.type = "button"; pill.setAttribute("aria-haspopup", "dialog");
  const menu = document.createElement("section"); menu.className = "chm"; menu.setAttribute("role", "dialog"); menu.setAttribute("aria-label", "challenges");
  document.body.append(hud, flash, pill, menu);
  const S = { run: null, open: false, flashT: 0, text: "", best: loadBest(), t: 0 };
  const key = (code) => `<kbd>${capOf(code)}</kbd>`;
  function renderMenu() {
    S.best = loadBest();
    const bestOf = (ch) => { const b = S.best[ch.id]; return b === undefined ? "no best yet" : ch.kind === "attack" ? `best ${b.toLocaleString("en-US")} pts` : `best ${fmtTime(b)}`; };
    menu.innerHTML = `<h2>Challenges</h2>${CHALLENGES.map((ch) => `<div class="row"><div><div class="nm">${ch.name}</div><div class="bl">${ch.blurb}</div><div class="bs">${bestOf(ch)}</div></div><button type="button" class="go" data-go="${ch.id}">Go</button></div>`).join("")}
      <div class="foot"><span class="sp">${key("KeyR")} restarts a run · ${key("KeyM")} this menu</span>${S.run ? `<button type="button" data-quit="1">Quit run</button>` : ""}</div>`;
    pill.innerHTML = `<span class="q">${capOf("KeyM")}</span>Challenges`;
    menu.classList.toggle("open", S.open); pill.setAttribute("aria-expanded", String(S.open));
  }
  function setOpen(on) { S.open = !!on; renderMenu(); if (S.open) menu.querySelector("button")?.focus(); else if (menu.contains(document.activeElement)) pill.focus(); }
  pill.addEventListener("click", () => setOpen(!S.open));
  pill.addEventListener("keydown", (e) => { if (e.code === "Space" || e.code.startsWith("Arrow")) { e.preventDefault(); pill.blur(); } });
  menu.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.go) { start(CHALLENGE[b.dataset.go]); setOpen(false); b.blur(); }
    else if (b.dataset.quit) { quit(); setOpen(false); }
  });
  onKeyCaps(() => { renderMenu(); S.text = ""; });
  function start(ch) {
    S.run = createRun(ch); placeAt(ch.spot); S.text = "";
    banner(ch.kind === "attack" ? `${ch.name}: ${ch.time} s - go!` : `${ch.name}: ride through the start gate`);
  }
  function quit() { S.run = null; hud.classList.remove("on"); S.text = ""; renderMenu(); }
  function restart() { if (!S.run) return false; restartRun(S.run); placeAt(S.run.ch.spot); S.text = ""; banner(`${S.run.ch.name}: again!`); return true; }
  function flashIt(t, col = "#8fd694") { flash.textContent = t; flash.style.color = col; flash.style.opacity = 1; S.flashT = 1.4; }
  function writeHud() {
    const r = S.run, ch = r.ch;
    let html;
    if (ch.kind === "attack") {
      const left = Math.max(0, ch.time - r.t), b = S.best[ch.id];
      html = `<span class="cn">${ch.name}</span><span class="ct">${left.toFixed(1)}</span><span class="cs"><span><b>${r.score.toLocaleString("en-US")}</b> pts${b ? ` <span class="k">best ${b.toLocaleString("en-US")}</span>` : ""}</span><span class="k">${r.state === "done" ? `time! ${key("KeyR")} again` : trickHelpText()}</span></span>`;
    } else {
      const b = S.best[ch.id], st = ch.steps[Math.min(r.step, ch.steps.length - 1)];
      const timer = r.state === "ready" ? `<span class="ct ready">to the start gate</span>` : `<span class="ct">${fmtTime(r.t)}</span>`;
      const next = r.state === "done" ? `done! ${key("KeyR")} again` : r.state === "ready" ? ch.blurb : `<span class="nx">${r.step + 1} / ${ch.steps.length}: ${st.label}</span>`;
      html = `<span class="cn">${ch.name}</span>${timer}<span class="cs"><span>${next}</span><span class="k">${b !== undefined ? `best ${fmtTime(b)}` : "no best yet"} · ${key("KeyR")} restart</span></span>`;
    }
    if (html !== S.text) { S.text = html; hud.innerHTML = html; }
  }
  const glow = new THREE.Color(), dim = new THREE.Color(0x000000);
  function marksStep(t) {
    const r = S.run;
    for (const m of marks) {
      const live = r && r.ch === m.ch && r.state !== "done";
      const next = live && ((r.state === "ready" && m.idx === -1) || (r.state === "running" && m.idx === r.step));
      const e = next ? glow.setHex(m.kind === "flag" ? 0xff4422 : m.kind === "start" ? 0x2fbf55 : 0xf2c12e).multiplyScalar(0.55 + 0.35 * Math.sin(t * 6)) : dim;
      for (const mm of m.mats) if (!mm.emissive.equals(e)) mm.emissive.copy(e);
      if (m.flag) m.flag.rotation.y = t * 1.6 + m.idx;
    }
  }
  renderMenu();
  return {
    S, menu: { setOpen, get isOpen() { return S.open; }, el: menu, pill }, group, restart, start, quit,
    get active() { return !!S.run; },
    /** a lab one-shot key: M the menu; Esc closes it. True if taken */
    onKey(code) {
      if (code === "KeyM") { setOpen(!S.open); return true; }
      if (code === "Escape" && S.open) { setOpen(false); return true; }
      return false;
    },
    update(dt) {
      S.t += dt; marksStep(S.t);
      if (S.flashT > 0 && (S.flashT -= dt) <= 0) flash.style.opacity = 0;
      const s = getState(), r0 = S.run;
      if (!r0) {
        // free ride: through a line's start gate = that line is on
        S.free ||= CHALLENGES.filter((c) => c.kind === "line").map((c) => ({ c, run: createRun(c) }));
        for (const f of S.free) { const ev = stepRun(f.run, s, dt, { grindWhat: grindWhat(s) }); if (ev.includes("start")) { S.run = f.run; f.run = createRun(f.c); banner(`${S.run.ch.name}: go!`); renderMenu(); break; } }
        if (!S.run) return;
      }
      const r = S.run;
      hud.classList.add("on");
      if (s.crashed && r.state === "running" && r.ch.kind === "line") { /* a crash: the clock runs on (R restarts) */ }
      const ev = stepRun(r, s, dt, { grindWhat: grindWhat(s) });
      for (const e of ev) {
        if (e === "start") flashIt("GO!");
        else if (e === "check") flashIt(`${fmtTime(r.t)}  ✓ ${r.ch.steps[r.step - 1].label}`);
        else if (e === "finish" || e === "timeup") {
          const best = saveBest(r); S.best = loadBest();
          flashIt(e === "finish" ? `FINISH ${fmtTime(r.t)}${best ? "  NEW BEST!" : ""}` : `TIME! ${r.score.toLocaleString("en-US")} pts${best ? "  NEW BEST!" : ""}`, best ? "#f2c12e" : "#8fd694");
          renderMenu();
        }
      }
      writeHud();
    },
  };
}
