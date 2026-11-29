// gate row `readywait` (rule ready-wait-adaptive, docs/TOUR.md "Build wait"): the quick boot's build wait
// (viewer/readyWait.js) tells "slow but progressing" from "stuck". Made-up build states, one a frame (16 ms):
//   - slow: the far-300m case of 2026-11-28 (tiles landing until 110 s, compiles until 117 s) -> keeps waiting, built
//   - stuck: one tile never lands, nothing else moves after 30 s -> "stuck" at the 90 s base limit, as before
//   - stuck late: progress until 100 s, then a compile job that never finishes -> "stuck" 20 s later (120 s)
//   - overload: still progressing (a job done every 5 s) -> "cap" at 240 s, not "stuck"
//   - churn: a count going up and down for ever does not hold the wait past the cap
// and the wiring: viewer/quick.js uses it, debug/tour.js waits longer than its cap, compare.mjs says why.
//   node tools/tour/readyWaitCheck.mjs
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { readyWait, READY_DEFAULTS } = await import(pathToFileURL(join(ROOT, "viewer/readyWait.js")).href);
const fails = [];

/** run a scenario: state(t) -> { tiles, want, fading, jobs, pipes, missing }; done(st) = built */
function sim(state, opt = {}) {
  const w = readyWait(opt);
  for (let t = 0; t < 600000; t += 16) {
    const st = state(t);
    if (st.tiles === st.want && !st.fading && !st.jobs && !st.pipes && !st.missing.length) return { end: "built", t };
    const v = w.step(t, st);
    if (v !== "wait") return { end: v, t };
  }
  return { end: "never", t: 600000 };
}
const S = (tiles, jobs, extra = {}) => ({ tiles, want: 12, fading: 0, jobs, pipes: 0, missing: [], ...extra });
const cases = [
  ["slow (far-300m under load)", (t) => S(Math.min(12, Math.floor(t / 9000) + 1), t < 117000 ? Math.max(1, Math.round((117000 - t) / 400)) : 0), "built", [116000, 118500]],
  ["stuck tile from the start", (t) => S(t < 30000 ? Math.floor(t / 3000) : 11, 0), "stuck", [90000, 90100]],
  ["stuck job after 100 s", (t) => S(t < 100000 ? Math.min(12, Math.floor(t / 8000)) : 12, t < 100000 ? 40 - Math.floor(t / 2600) : 1), "stuck", [119900, 120100]],
  ["overload: a job every 5 s", (t) => S(12, 200 - Math.floor(t / 5000)), "cap", [240000, 240100]],
  ["churn: jobs up and down", (t) => S(12, 5 + (Math.floor(t / 1000) % 2)), "cap", [240000, 240100]],
  ["built in time", (t) => S(Math.min(12, Math.floor(t / 4000)), t < 60000 ? 9 : 0), "built", [59000, 61000]],
];
for (const [name, fn, want, [lo, hi]] of cases) {
  const r = sim(fn);
  const ok = r.end === want && r.t >= lo && r.t <= hi;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${r.end} at ${(r.t / 1000).toFixed(1)} s (want ${want} in ${lo / 1000}-${hi / 1000} s)`);
  if (!ok) fails.push(name);
}
// a ready=<ms> asked for still bounds a stuck build
{ const r = sim((t) => S(3, 0), { baseMs: 30000 }); if (r.end !== "stuck" || r.t > 30100) fails.push(`ready=30000: ${r.end} at ${r.t}`); }
// the wiring
const rd = (f) => readFileSync(join(ROOT, f), "utf8");
const q = rd("viewer/quick.js"), tj = rd("debug/tour.js"), cm = rd("tools/tour/compare.mjs");
if (!/\{ readyWait \} = await import\("\.\/readyWait\.js"\)/.test(q) || !/wait\.step\(/.test(q)) fails.push("viewer/quick.js does not use readyWait (a dynamic import: its static imports stay the places table only)");
if (/while \(performance\.now\(\) - t0 < maxMs\)/.test(q)) fails.push("viewer/quick.js keeps a fixed time limit");
for (const f of ["tools/tour/views.json", "tools/tour/views_xmas.json", "tools/tour/views_sunstep.json", "tools/tour/views_underpass.json"]) {
  const lim = JSON.parse(rd(f)).readyLimitMs;
  if (!(lim > READY_DEFAULTS.capMs + 60000)) fails.push(`${f}: readyLimitMs ${lim} not over the quick cap ${READY_DEFAULTS.capMs} + 60 s (the cover)`);
}
if (!/readyLimitMs \?\? (\d+)/.test(tj) || +tj.match(/readyLimitMs \?\? (\d+)/)[1] <= READY_DEFAULTS.capMs + 60000) fails.push("debug/tour.js default readyLimitMs not over the cap");
if (!/stuck\?\.why === "cap"/.test(cm) || !/STUCK: no progress/.test(cm)) fails.push("compare.mjs does not tell stuck from cap");
for (const f of fails) console.log(`FAIL ${f}`);
console.log(fails.length ? "READY WAIT: FAIL" : "READY WAIT: PASS");
process.exitCode = fails.length ? 1 : 0;
