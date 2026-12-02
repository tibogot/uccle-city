// THE TRICK HUD (claude/biketricks, viewer/bike/bikeTricks.js): the lab's read-out of the air tricks.
//   - the SCORE pill (top left, under the title): the session's points + the best landing
//   - the TRICK POPUP (centre, under the grind HUD): each trick's name as it is done in the air ("TAILWHIP +500"), the
//     combo so far ("BARSPIN + NO-HANDER"), then the LANDING: "CLEAN +1,600 x2" / "SKETCHY +400" / "BAILED", or the
//     trick that was not caught ("tailwhip not finished")
//   - the TIP (above the speed strip): the trick keys, from the controls menu's own lookup (rule hud-keys-from-menu:
//     the player's layout + remaps, re-built on every change), shown for the first airs until a trick lands
// Own UI (no lil-gui); the glass look of debug/bikeControls.js. No allocation per frame unless something changed.
import { TRICK_NAMES, BAND, comboName } from "../viewer/bike/bikeTricks.js";
import { trickHelpText, onKeyCaps } from "./bikeControls.js";

const CSS = `
#trickscore { position: fixed; left: 10px; top: 46px; display: flex; gap: 10px; align-items: baseline; padding: 6px 12px; border-radius: 10px;
  background: rgba(18, 22, 28, .74); color: #f2f4f7; font: 600 13px/1.2 system-ui, sans-serif; pointer-events: none; }
#trickscore b { font: 800 18px/1 system-ui, sans-serif; color: #f2c12e; letter-spacing: .02em; }
#trickscore .k { color: #b4bec9; font-weight: 600; }
#trickpop { position: fixed; left: 50%; top: 29%; transform: translateX(-50%) scale(.96); display: grid; justify-items: center; gap: 2px;
  pointer-events: none; opacity: 0; transition: opacity .12s, transform .12s; text-align: center; }
#trickpop.on { opacity: 1; transform: translateX(-50%) scale(1); }
#trickpop .tn { font: 900 34px/1 system-ui, "Arial Black", sans-serif; color: #fff; letter-spacing: .04em; text-transform: uppercase;
  text-shadow: 0 3px 0 #d23a3a, 0 6px 14px rgba(0,0,0,.55); }
#trickpop .tc { font: 700 15px/1.2 system-ui, sans-serif; color: #f2f4f7; text-shadow: 0 2px 6px rgba(0,0,0,.7); }
#trickpop .tl { font: 900 22px/1.1 system-ui, sans-serif; letter-spacing: .06em; text-shadow: 0 2px 8px rgba(0,0,0,.6); }
#trickpop .tl.clean { color: #8fd694; } #trickpop .tl.sketchy { color: #f2c12e; } #trickpop .tl.bail { color: #ff6b4a; }
#tricktip { position: fixed; left: 50%; bottom: 96px; transform: translateX(-50%); padding: 4px 12px; border-radius: 12px; background: rgba(20, 24, 30, .74);
  color: #f2f4f7; font: 600 13px/1.4 system-ui, sans-serif; pointer-events: none; opacity: 0; transition: opacity .25s; white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { #trickpop { transition: none; } }
`;
const fmt = (n) => Math.round(n).toLocaleString("en-US");

/** mount the trick HUD: { update(s, dt), S } */
export function mountTrickHud() {
  if (!document.getElementById("trickhud-css")) { const st = document.createElement("style"); st.id = "trickhud-css"; st.textContent = CSS; document.head.append(st); }
  const score = document.createElement("div"); score.id = "trickscore"; score.setAttribute("aria-live", "off");
  const pop = document.createElement("div"); pop.id = "trickpop"; pop.setAttribute("aria-live", "polite");
  pop.innerHTML = `<div class="tn"></div><div class="tc"></div><div class="tl"></div>`;
  const tip = document.createElement("div"); tip.id = "tricktip";
  document.body.append(score, pop, tip);
  const tn = pop.querySelector(".tn"), tc = pop.querySelector(".tc"), tl = pop.querySelector(".tl");
  const S = { done: 0, lands: 0, t: 0, score: -1, best: -1, airs: 0, wasAir: false, tipT: 0, landedOne: false, ref: null, text: "" };
  const setTip = () => { tip.textContent = trickHelpText(); };
  setTip(); onKeyCaps(setTip);
  const show = (name, combo, land, cls) => { tn.textContent = name; tc.textContent = combo; tl.textContent = land; tl.className = `tl ${cls || ""}`; pop.classList.add("on"); S.t = land ? 1.8 : 1.2; };
  return {
    S, el: { score, pop, tip },
    update(s, dt) {
      const k = s.flow?.k; if (!k) return;
      if (S.ref !== s) { S.ref = s; S.done = k.done; S.lands = k.lands; }          // (a new state: a reset / a spot)
      if (k.done !== S.done) {
        S.done = k.done;
        if (k.n > 0) show(`${TRICK_NAMES[k.doneKind]}`, k.n > 1 ? `${comboName(k.list, k.n)}  x${k.n}` : `+${fmt(k.pts[k.n - 1])}`, "", "");
      }
      if (k.lands !== S.lands) {
        S.lands = k.lands;
        const band = k.lastBand === BAND.bail ? "bail" : k.lastBand === BAND.sketchy ? "sketchy" : "clean";
        const name = k.lastN ? comboName(k.lastList, k.lastN) : TRICK_NAMES[k.lastFail] || "";
        const fail = k.lastFail >= 0 ? `${TRICK_NAMES[k.lastFail]} not finished` : "";
        const land = band === "bail" ? "BAILED" : `${band === "clean" ? "CLEAN" : "SKETCHY"}${k.lastPts > 0 ? `  +${fmt(k.lastPts)}` : ""}`;
        show(k.lastN > 1 ? `${k.lastN}x combo` : name || "landed", k.lastN > 1 ? name : fail, fail && k.lastN ? `${land} · ${fail}` : land, band);
        if (k.lastPts > 0) S.landedOne = true;
      }
      if (S.t > 0 && (S.t -= dt) <= 0) pop.classList.remove("on");
      // the score pill (only rewritten when it changes)
      if (k.score !== S.score || k.best !== S.best) { S.score = k.score; S.best = k.best; score.innerHTML = `<span class="k">score</span><b>${fmt(k.score)}</b><span class="k">best landing ${fmt(k.best)}</span>`; }
      // the tip: the first few airs of a visit, until a trick lands
      if (s.air && !S.wasAir) { S.airs++; if (!S.landedOne && S.airs <= 6 && s.airT === s.airT) S.tipT = 2.2; }
      S.wasAir = !!s.air;
      if (S.tipT > 0) { S.tipT -= dt; tip.style.opacity = S.tipT > 0 ? 1 : 0; }
    },
  };
}
