// TILE TIMELINE (claude/tilespeed, docs/perf/TILESPEED_2026-11-29.md): what one tile load waits on, step by step, from
// the worker request to the tile in the scene. Always on (a few records per tile, no per-frame work); ?tiletrace=0 off.
// Read it in the page's console:  __tileTimeline()          one row per full tile load (ms from its request)
//                                 __tileTimeline({ raw: 1 }) the records
// Per tile:
//   req     the worker request posted (which worker, how many requests that worker already held, its queue)
//   wIn     the worker's handler started (wIn - req = the message waiting behind the worker's own work)
//   wOut    the worker posted the answer (hit: from the tile cache; build: built) - the worker's own time
//   recv    the answer handled on the main thread (recv - wOut = the transfer + the main thread's own queue)
//   load    loadTile started / took the data (a prefetched build may land before anyone asks for it)
//   waits   inside loadTile: each other file it waited for (gardens, plants, street life...) and how long
//   busy    its main-thread steps; end = the tile handed to the world
// plus the overlapping CPU users (the lazy collision world's per-tile builds, the hold's in-flight loads) per moment.
const OFF = /[?&]tiletrace=0(&|$)/.test(location.search);
const now = () => performance.now();
const T = (globalThis.__tileTrace ||= { reqs: [], loads: [], cols: [], marks: [], cacheFix: [] });

/** a worker request: returns its record (filled by traceAnswer) */
export function traceReq(name, lite, w, why) {
  if (OFF) return null;
  const rec = { name, lite: !!lite, w: w?.tag ?? "main-thread", why, held: w ? Math.max(0, (w.busy || 1) - 1) : 0, req: now() };
  T.reqs.push(rec);
  return rec;
}
/** the worker's answer: its own timestamps (epoch ms) back on this page's clock */
export function traceAnswer(rec, tt) {
  if (!rec) return;
  rec.recv = now();
  if (tt) { const o = performance.timeOrigin; rec.wIn = tt.in - o; rec.wOut = tt.out - o; rec.hit = tt.hit; rec.wHeld = tt.held; rec.cacheMs = tt.cacheMs; rec.buildMs = tt.buildMs; if (tt.miss) rec.miss = tt.miss;
    // (claude/spawn2, rule tile-cache-pair) the half cache entries (meta without its tile, tile without its meta, a stale
    // pair, unreadable) the worker found and removed: { what: read / bump / sweep, name, why, at }
    if (tt.cacheFix) for (const f of tt.cacheFix) (T.cacheFix ||= []).push({ ...f, w: rec.w }); }
}
/** one loadTile: steps / waits recorded on it */
export function traceLoad(name, why) {
  if (OFF) return { step() {}, wait() {}, got() {}, done() {}, on: false };
  const rec = { name, why, t0: now(), steps: [], waits: [], got: {} };
  T.loads.push(rec);
  return {
    on: true, rec,
    /** a main-thread step that just ended (ms), at its label */
    step(label, ms) { rec.steps.push([label, Math.round(ms * 10) / 10, Math.round(now() - rec.t0)]); },
    /** a wait for one of its files (ms) */
    wait(label, ms) { if (ms > 0.5) rec.waits.push([label, Math.round(ms), Math.round(now() - rec.t0)]); },
    /** when one of its parallel fetches resolved (ms after the load started) */
    got(label, p) { p?.then?.(() => { rec.got[label] = Math.round(now() - rec.t0); }, () => { rec.got[label] = -1; }); return p; },
    done(extra) { rec.end = now(); Object.assign(rec, extra); },
  };
}
/** (claude/spawn2) one far tile load (main.js loadLiteTile): when each of its steps ended, ms after its start
 *  (__tileTrace.lite: { name, t0, marks: [[label, ms]] }) */
export function traceLite(name) {
  if (OFF) return { mark() {} };
  const rec = { name, t0: now(), marks: [] };
  (T.lite ||= []).push(rec);
  return { mark(label) { rec.marks.push([label, Math.round(now() - rec.t0)]); } };
}
/** the lazy collision world's tile build (character/cityHook.js): its wall span, for the overlap columns */
export function traceCol(name, t0, t1, parts) { if (!OFF) T.cols.push({ name, t0, t1, ...parts }); }
/** a named moment (hold start / end, teleport, cover lift) */
export function traceMark(label) { if (!OFF) T.marks.push([label, Math.round(now())]); }

const r = (v) => (v == null ? null : Math.round(v));
/** the report: one row per full tile load (or every record with { raw: true }) */
export function tileTimeline({ raw = false, lite = false } = {}) {
  if (raw) return T;
  const rows = [];
  for (const L of T.loads) {
    // its worker request: the last one for this tile posted before the load took the data
    const q = T.reqs.filter((x) => x.name === L.name && x.lite === lite && x.req <= (L.got.data != null ? L.t0 + L.got.data : Infinity)).pop();
    const tData = L.got.data != null ? L.t0 + L.got.data : null;
    const at = q?.req ?? L.t0;
    const overlap = (a, b) => T.cols.filter((c) => c.t1 > a && c.t0 < b).map((c) => c.name);
    const inflight = (t) => T.reqs.filter((x) => x.req <= t && (x.recv ?? Infinity) > t).length;
    const busy = L.steps.reduce((s, x) => s + x[1], 0);
    const waits = L.waits.reduce((s, x) => s + x[1], 0);
    rows.push({
      tile: L.name, why: L.why, worker: q?.w ?? "?", held: q?.held ?? null, hit: q?.hit ?? null,
      // ms from the request (or the load's start when it had no request of its own)
      queue: q && q.wIn != null ? r(q.wIn - q.req) : null,
      worker_ms: q && q.wOut != null ? r(q.wOut - q.wIn) : null,
      to_main: q && q.recv != null && q.wOut != null ? r(q.recv - q.wOut) : null,
      parked: q && q.recv != null && L.t0 > q.recv ? r(L.t0 - q.recv) : 0,      // a prefetched answer nobody had asked for yet
      data_at: tData != null ? r(tData - at) : null,
      waits: r(waits), waitTop: L.waits.slice().sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => `${x[0]} ${x[1]}`).join(", "),
      busy: r(busy), steps: L.steps.length,
      end_at: L.end != null ? r(L.end - at) : null,
      inflight_at_req: inflight(at), col_builds: overlap(at, L.end ?? now()).join(" "),
    });
  }
  return rows;
}
if (!OFF) globalThis.__tileTimeline = tileTimeline;
