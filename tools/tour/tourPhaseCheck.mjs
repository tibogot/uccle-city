// Gate row `tourphase` (rule capture-taa-phase, claude/treeround): a tour / shot capture lands on ONE fixed phase of the
// TAA's jitter / dither cycle, whatever the boot and the settle lasted.
//   node tools/tour/tourPhaseCheck.mjs
// 1. debug/tourPhase.js over a fake city whose resolved picture depends on the phase of a 16-frame cycle (as the bare
//    winter crowns do): every start frame / settle length gives the SAME capture; the old capture (?crownpin=old) gives
//    several (self-test: the check sees the fault); the loop is resumed; a viewer without upscale() keeps the old path.
// 2. The real sources (CRLF normalised): viewer/upscale.js takes the jitter AND the dither phase from one TAA_CYCLE and
//    exposes cycle / phase(); viewer/main.js exposes viewer.upscale(); debug/tour.js and debug/quick.js capture through
//    capturePinned; tools/tour/serve.mjs serves tourPhase.js from the tour's repo (OVERLAY).
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
const fails = [];
const ok = (cond, what) => { if (!cond) fails.push(what); console.log(`${cond ? "ok  " : "FAIL"} ${what}`); };

const { capturePinned, pinPhase, PHASE } = await import(pathToFileURL(join(ROOT, "debug/tourPhase.js")).href);

/** a fake city: the upscaler's frame counter as viewer/upscale.js keeps it (begin() reads the phase, then ++); the
 *  canvas shows the phase of the LAST rendered frame (the bare crowns' sub-pixel twigs) */
function fakeCity(start, { upscale = true } = {}) {
  const U = { _frame: start, cycle: 16, phase: () => U._frame % 16 };
  const canvas = { shown: null };
  const render = () => { canvas.shown = `phase ${U._frame % 16}`; U._frame++; };
  const v = {
    paused: false, renderer: { domElement: canvas },
    pause(on) { this.paused = !!on; },
    step() { render(); },
    renderFrame() { render(); },
  };
  if (upscale) v.upscale = () => U;
  // the running loop: a frame per "rAF" while not paused
  v.loop = (n) => { for (let i = 0; i < n; i++) if (!v.paused) render(); };
  return v;
}
const grab = async (v, old) => { let got = null; const g = { drawImage: (c) => { got = c.shown; } }; const pin = await capturePinned(v, g, 1, 1, { old }); return { got, pin, paused: v.paused }; };

const pinned = new Set(), olds = new Set();
let resumed = true, minSteps = Infinity;
for (const start of [0, 1, 5, 15, 16, 17, 33, 250, 1001]) for (const settle of [0, 3, 60, 61, 77]) {
  const a = fakeCity(start); a.loop(settle);
  const r = await grab(a, false); pinned.add(r.got); resumed &&= !r.paused; minSteps = Math.min(minSteps, r.pin.steps ?? 0);
  const b = fakeCity(start); b.loop(settle);
  olds.add((await grab(b, true)).got);
}
ok(pinned.size === 1 && pinned.has(`phase ${PHASE}`), `pinned capture: one picture over 45 boots / settles (${[...pinned].join(", ")})`);
ok(olds.size > 1, `self-test: the old capture (crownpin=old) lands on ${olds.size} phases (the fault the row guards)`);
ok(resumed, "the city loop is resumed after a pinned capture");
ok(minSteps >= 32, `at least two cycles stepped before the capture (min ${minSteps})`);
const none = fakeCity(7, { upscale: false }); none.loop(3);
const rn = await grab(none, false);
ok(rn.pin.pinned === false && /older checkout/.test(rn.pin.why) && rn.got != null, `a viewer without upscale(): the old capture, said (${rn.pin.why})`);
const stuck = fakeCity(3); stuck.step = () => {};          // a step that renders nothing: give up, resume, say so
const rs = await pinPhase(stuck);
ok(rs.pinned === false && !stuck.paused, `a step that does not render: not pinned, loop resumed (${rs.why})`);

// ---- the real sources
const up = read("viewer/upscale.js");
ok(/export const TAA_CYCLE = 16;/.test(up), "upscale.js: one TAA_CYCLE");
ok(/const JITTER = Array\.from\(\{ length: TAA_CYCLE \}/.test(up), "upscale.js: the jitter table is TAA_CYCLE long");
ok(/const f = U\._frame % TAA_CYCLE;\s*\n\s*ditherFrame\.value\.set/.test(up), "upscale.js: the dither phase steps on the same cycle");
ok(/JITTER\[U\._frame % JITTER\.length\]/.test(up) && /U\._frame\+\+;/.test(up), "upscale.js: begin() reads the phase, then counts the frame");
ok(/cycle: TAA_CYCLE, phase: \(\) => U\._frame % TAA_CYCLE/.test(up), "upscale.js: the upscaler exposes cycle / phase()");
ok(!/% 16\b/.test(up.replace(/\/\/.*$/gm, "")), "upscale.js: no other hard-coded 16-frame cycle");
const main = read("viewer/main.js");
ok(/upscale: \(\) => pipe\?\.upscale \?\? null/.test(main), "main.js: window.viewer.upscale()");
ok(/step: \(dt\) => \{ renderer\._nodes\?\.nodeFrame\?\.update\(\);[^}]*stepLoop\(dt\); \}/.test(main), "main.js: viewer.step runs three's frame update + one loop frame");
const tour = read("debug/tour.js");
ok(/import \{ capturePinned \} from "\.\/tourPhase\.js";/.test(tour) && /await capturePinned\(v, g, W, H, \{ old: P\.get\("crownpin"\) === "old" \}\)/.test(tour), "debug/tour.js: capture() through capturePinned (?crownpin=old = before)");
ok(!/v\.renderFrame\(\);\s*\n\s*g\.drawImage/.test(tour), "debug/tour.js: no bare renderFrame + drawImage capture left");
const quick = read("debug/quick.js");
ok(/capturePinned\(window\.viewer/.test(quick), "debug/quick.js: shot() data through capturePinned");
ok(/"\/debug\/tourPhase\.js"/.test(read("tools/tour/serve.mjs")), "serve.mjs: tourPhase.js in the OVERLAY (served from the tour's repo)");

console.log(fails.length ? `TOUR PHASE: FAIL (${fails.length})` : "TOUR PHASE: PASS");
process.exitCode = fails.length ? 1 : 0;
