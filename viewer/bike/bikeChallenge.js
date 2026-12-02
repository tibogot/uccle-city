// THE LAB'S CHALLENGES (claude/biketricks, owner 2026-12-02: "timed lines and small challenges in the lab ... start gates,
// checkpoints, a timer, best times in localStorage, R to restart. Keep it light and fun, in the 90s kid spirit").
// Pure JS (no three, no DOM): the definitions, a run's state machine, the best-times store (an injected storage).
// debug/bikeChallenges.js draws them (the gates, the HUD, the menu) and calls stepRun() once a frame.
//   THE STREET LINE  the corner (viewer/bike/bikeCorner.js): through the start gate, grind a bench, hop the kerb run,
//                    the kinked rail down the stair set, through the finish gate. Timed; best time kept.
//   THE DIRT LINE    the jumps: through the start gate, the whoops, round the berm, air over the table, the finish.
//   TRICK ATTACK     60 s on the plaza: every landed trick's points (viewer/bike/bikeTricks.js), best score kept.
// A step is one of: { gate: [x, z, heading, width] } ridden through FORWARD (the heading's side to the other),
// { grind: { type?, what?, x0? } } a grind on such an edge (EDGE type / its line's name), { cross: [[x0, z0], [x1, z1]],
// air: s } the line crossed in the air (or within `air` s of leaving the ground: a hop over a kerb).
// The timer starts at the start gate (a line) or at once (trick attack); R (the lab) = restartRun: back to the spot,
// the timer 0, no step done.

export const CHALLENGES = [
  {
    id: "street", name: "The street line", kind: "line", par: 30,
    blurb: "grind a bench, hop the kerb, ride the kinked rail",
    spot: [10.2, -17.25, Math.PI / 2, 3.2],
    start: [12.0, -16.9, Math.PI / 2, 3.6],
    steps: [
      { label: "grind a bench", grind: { type: 2, x0: 12 }, at: [17.4, 0.9, -16.9] },
      { label: "hop the kerb", cross: [[13.5, -21.5], [20.5, -21.5]], air: 0.45, at: [17.0, 0.7, -21.5] },
      { label: "the kinked rail", grind: { what: "kinked rail" }, at: [24.25, 1.4, -23.8] },
      { label: "finish", gate: [24.35, -19.6, 0, 2.4] },
    ],
  },
  {
    id: "dirt", name: "The dirt line", kind: "line", par: 25,
    blurb: "the whoops, the berm, air the table",
    spot: [-24, 5.6, 0, 4.0],
    start: [-24, 8.6, 0, 3.6],
    steps: [
      { label: "through the whoops", gate: [-24, 24.5, 0, 3.6] },
      { label: "round the berm", gate: [-20, 31.4, Math.PI / 2, 3.4] },
      { label: "air the table", cross: [[-17.8, 22.6], [-14.2, 22.6]], air: 0, at: [-16, 1.6, 22.6] },
      { label: "finish", gate: [-16, 15.5, Math.PI, 3.6] },
    ],
  },
  {
    id: "attack", name: "Trick attack", kind: "attack", time: 60,
    blurb: "60 s: land as many tricks as you can",
    spot: [0, -16, 0, 0],
  },
];
export const CHALLENGE = Object.fromEntries(CHALLENGES.map((c) => [c.id, c]));

/** a run of challenge ch: state "ready" (placed, the timer waits for the start gate) | "running" | "done" */
export function createRun(ch) {
  return { ch, state: ch.kind === "attack" ? "running" : "ready", t: 0, step: 0, score: 0, score0: null, px: NaN, pz: NaN, airT: -9, now: 0,
    result: null, events: [], splits: [] };
}
/** R: the same challenge from its spot, the timer at 0 */
export function restartRun(run) { const r = createRun(run.ch); Object.assign(run, r); return run; }

/** did the segment (ax, az) -> (bx, bz) cross the gate [x, z, heading, width] forward? */
export function crossedGate(g, ax, az, bx, bz) {
  const [x, z, h, w] = g, fx = Math.sin(h), fz = Math.cos(h);
  const da = (ax - x) * fx + (az - z) * fz, db = (bx - x) * fx + (bz - z) * fz;
  if (!(da < 0 && db >= 0)) return false;
  const t = da / (da - db), cx = ax + (bx - ax) * t, cz = az + (bz - az) * t;
  return Math.abs((cx - x) * fz - (cz - z) * fx) <= w / 2;
}
/** did (ax, az) -> (bx, bz) cross the segment p0 -> p1 (either way)? */
export function crossedLine([p0, p1], ax, az, bx, bz) {
  const d = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const d1 = d(p0[0], p0[1], p1[0], p1[1], ax, az), d2 = d(p0[0], p0[1], p1[0], p1[1], bx, bz);
  const d3 = d(ax, az, bx, bz, p0[0], p0[1]), d4 = d(ax, az, bx, bz, p1[0], p1[1]);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/**
 * One frame of a run. s: the bike state (x, z, air, crashed, grindSeg, grindType, t, flow.k.score), dt: s of game time,
 * info: { grindWhat } (the grind's edge line's name, the lab's lookup). Returns run.events (this frame's: "start",
 * "check", "finish", "timeup", "best"), the store's best updated by the caller (finishRun's result).
 */
export function stepRun(run, s, dt, info = {}) {
  const ev = run.events; ev.length = 0;
  const ch = run.ch, x = s.x, z = s.z;
  if (s.air || s.grindSeg >= 0) run.airT = s.t;
  const px = Number.isFinite(run.px) ? run.px : x, pz = Number.isFinite(run.pz) ? run.pz : z;
  run.px = x; run.pz = z;
  if (run.state === "done") return ev;
  if (ch.kind === "attack") {
    if (run.score0 === null) run.score0 = s.flow.k.score;
    run.score = s.flow.k.score - run.score0;
    run.t += dt;
    if (run.t >= ch.time) { run.t = ch.time; run.state = "done"; run.result = { score: run.score }; ev.push("timeup"); }
    return ev;
  }
  if (run.state === "ready") {
    if (crossedGate(ch.start, px, pz, x, z)) { run.state = "running"; run.t = 0; ev.push("start"); }
    return ev;
  }
  run.t += dt;
  const st = ch.steps[run.step];
  let ok = false;
  if (st.gate) ok = crossedGate(st.gate, px, pz, x, z);
  else if (st.grind) {
    const g = st.grind;
    ok = s.grindSeg >= 0 && !s.crashed && (g.type === undefined || s.grindType === g.type) && (g.what === undefined || info.grindWhat === g.what) && (g.x0 === undefined || x >= g.x0);
  } else if (st.cross) ok = crossedLine(st.cross, px, pz, x, z) && (s.air || s.grindSeg >= 0 || (st.air > 0 && s.t - run.airT <= st.air));
  if (ok) {
    run.splits.push(run.t); run.step++;
    if (run.step >= ch.steps.length) { run.state = "done"; run.result = { time: run.t }; ev.push("finish"); }
    else ev.push("check");
  }
  return ev;
}

/** the best results (localStorage, wrapped: a private window / blocked storage = none kept) */
export const BEST_STORE = "bikeChallenges.v1";
export function loadBest(store = globalThis.localStorage) { try { return JSON.parse(store?.getItem(BEST_STORE) || "{}") || {}; } catch { return {}; } }
/** keep a run's result if it beats the best (a line: lower time; trick attack: higher score); returns true if it did */
export function saveBest(run, store = globalThis.localStorage) {
  if (!run.result) return false;
  const best = loadBest(store), id = run.ch.id, b = best[id];
  const better = run.ch.kind === "attack" ? !(b >= run.result.score) && run.result.score > 0 : !(b <= run.result.time);
  if (!better) return false;
  best[id] = run.ch.kind === "attack" ? run.result.score : Math.round(run.result.time * 100) / 100;
  try { store?.setItem(BEST_STORE, JSON.stringify(best)); } catch { /* storage blocked */ }
  return true;
}
/** m:ss.cc */
export function fmtTime(t) { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? "0" : ""}${s.toFixed(2)}`; }
