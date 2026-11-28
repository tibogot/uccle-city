// The quick boot's build wait (viewer/quick.js quickReady, docs/QUICKTEST.md "Ready signal"; rule ready-wait-adaptive).
// No imports, no DOM: tools/tour/readyWaitCheck.mjs drives it with made-up build states in node.
//
// WHY: one fixed limit (90 s after the cover) cannot tell a slow machine from a stuck tile. On 2026-11-28 the tour's
// far-300m view came back "not fully built" twice while a merge gate ran in parallel: its quick boot took 117 s (66 s
// on a quiet machine) and hit the limit with every tile still landing, no stuck one.
// NOW: the base limit stays (`ready=`, default 90000 ms). Past it the wait goes on ONLY while the build is still
// progressing (some part of it moved forward within the last `stallMs`), up to a hard cap (`readycap=`, default
// 240000 ms). A build that made no progress for `stallMs` past the base limit is "stuck" and fails at once (a real
// stuck tile fails at the same time as before); one still progressing at the cap fails as "cap" (overloaded machine).
//
// Progress = one of, against the previous state: more wanted tiles in, fewer fading, fewer compile jobs, fewer async
// pipelines, fewer missing landmarks / bridges (new work coming in, a count going UP, is not progress). A state that
// does not move for `stallMs` is stuck; something that keeps going round (a count up and down for ever) cannot hold
// the wait past the cap, and is then told apart as "cap", not "stuck".

export const READY_DEFAULTS = { baseMs: 90000, capMs: 240000, stallMs: 20000 };

/** a wait over build states { tiles, want, fading, jobs, pipes, missing } fed once a frame */
export function readyWait(opt = {}) {
  const o = { ...READY_DEFAULTS, ...Object.fromEntries(Object.entries(opt).filter(([, v]) => Number.isFinite(v) && v > 0)) };
  o.capMs = Math.max(o.capMs, o.baseMs);
  let prev = null, lastProgress = 0, steps = 0;
  return {
    opt: o,
    /** feed one state at `t` ms since the wait began; returns "wait" | "stuck" | "cap" (the last two: give up) */
    step(t, st) {
      const cur = { tiles: +st.tiles || 0, fading: +st.fading || 0, jobs: +st.jobs || 0, pipes: +st.pipes || 0,
        missing: Array.isArray(st.missing) ? st.missing.length : +st.missing || 0 };
      const p = !!prev && (cur.tiles > prev.tiles || ["fading", "jobs", "pipes", "missing"].some((k) => cur[k] < prev[k]));
      prev = cur;
      if (p || steps === 0) lastProgress = t;
      steps++;
      if (t < o.baseMs) return "wait";
      if (t - lastProgress >= o.stallMs) return "stuck";
      if (t >= o.capMs) return "cap";
      return "wait";
    },
    /** ms since the last progress, at `t` */
    idle: (t) => t - lastProgress,
    get lastProgress() { return lastProgress; },
  };
}
