// PERF9 GATE (claude/perf9, rules falcon-lookups-once + map-points-reused): the per-frame lookups / small arrays the
// perf audit (docs/perf/AUDIT_2026-12-04.md rows 6, 7, 10) found, new vs ?perf9=old, on the REAL modules in node:
//   node --expose-gc --preserve-symlinks --import ./tools/road_audit/register.mjs --import ./tools/characters/threeHook.mjs tools/audit/perf9Check.mjs [--quiet] [--self-test] [--time]
// Each module is imported twice (location ?perf9=old, then plain: two module instances, each with its own switch).
//   1. the falcon world (viewer/falconFlight/cityStream.js CityFalconWorld) over a synthetic city (16 tiles of 200 m: an
//      analytic DTM, 1 m drawn roof grids with pitched and flat roofs, one tile on the old flat 2 m roof grid with the
//      church over it, one masked landmark proxy, one proxy with an arch): column() (plain + outer), floor() at 60000
//      points (in the tiles, off them, at the tile seams, at many heights): every field the same bit for bit; the
//      tile found once a column / a floor (tileAt counted: 1 vs 3 / 2);
//   2. the boom camera's cast (viewer/falconFlight/falconCamera.js) through that world, 4000 casts in every direction
//      from 0.4-60 m over the ground: the same [hard, soft]; the columns asked counted (fewer);
//   3. the pigeons (viewer/falconFlight/pigeons.js) over that world, 2 flocks' worth (200 birds), 1500 frames with a
//      falcon diving through them (take-offs, flights, flee, landing), a seeded Math.random reset per run: positions,
//      velocities, states, timers and the three drawn instance buffers the same bit for bit EVERY frame; world.floor
//      counted (<= 14 + 2 per flying bird vs 3 per flying bird); the JS allocated per frame (v8 total_allocated_bytes,
//      after a warm-up) lower;
//   4. the minimap's draw (viewer/map/minimap.js) with the GPS route + markers overlay (viewer/game/mapMarkers.js
//      drawMini, drawFull) on a recording 2D context: every canvas call and value the same, in the same order, over 200
//      redraws of a moving / turning view; JS allocated per redraw lower.
// --self-test: the mechanism checks (counts + allocations) run on the OLD path for both sides and must FAIL.
// --time: per-frame ms new vs old (alternated, median of 7; indicative only, never a verdict: the laptop is shared).
import v8 from "node:v8";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const argv = process.argv.slice(2);
const QUIET = argv.includes("--quiet"), SELF = argv.includes("--self-test"), TIME = argv.includes("--time");
// (a child: the allocations / times of ONE variant in a fresh process: one world, one module set, as in the game)
const CHILD = argv.includes("--alloc") ? argv[argv.indexOf("--alloc") + 1] : null;
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else if (!QUIET) console.log("ok  ", m); return c; };
const imp = (p, q) => import(pathToFileURL(join(ROOT, p)).href + q);
globalThis.self ??= globalThis;
const el = () => ({ style: { setProperty() {} }, append() {}, appendChild() {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {} });
if (!globalThis.document?.body) globalThis.document = { ...(globalThis.document || {}), createElement: el, body: el(), head: el(), addEventListener() {} };

// the two module sets: OLD (?perf9=old) and NEW; under --self-test both are the old path
async function load(old, tag) {
  globalThis.location = { search: old ? "?perf9=old" : "" };
  const q = "?" + tag;
  const m = {
    cs: await imp("viewer/falconFlight/cityStream.js", q),
    cam: await imp("viewer/falconFlight/falconCamera.js", q),
    pg: await imp("viewer/falconFlight/pigeons.js", q),
    mini: await imp("viewer/map/minimap.js", q),
    mk: await imp("viewer/game/mapMarkers.js", q),
  };
  globalThis.location = { search: "" };
  return m;
}
const OLD = CHILD ? null : await load(true, "old"), NEW = CHILD ? null : await load(SELF, SELF ? "old2" : "new");
if (!CHILD) ok(OLD.cs.P9 === false && OLD.cam.CAST_P9 === false && OLD.pg.P9 === false && OLD.mini.MAP_P9 === false, "?perf9=old gives the old paths (cityStream, falconCamera, pigeons, minimap)");
if (!CHILD && !SELF) ok(NEW.cs.P9 && NEW.cam.CAST_P9 && NEW.pg.P9 && NEW.mini.MAP_P9, "the default gives the new paths");

// ---------------------------------------------------------------------------------------------- the synthetic city
let seed = 1;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const TS = 200, NT = 4, X0 = 600, Z0 = 200;          // 4 x 4 tiles of 200 m from (600, 200): the Place (1153, 540) inside
function makeCity() {
  seed = 12345;
  const tiles = [];
  for (let a = 0; a < NT; a++) for (let b = 0; b < NT; b++) {
    const x0 = X0 + a * TS, z0 = Z0 + b * TS, bounds = { x0, z0, x1: x0 + TS, z1: z0 + TS };
    const hm = { ground: (x, z) => 60 + 8 * Math.sin(x * 0.011) + 5 * Math.cos(z * 0.017) + 0.3 * Math.sin((x + z) * 0.31) };
    const t = { name: `T${a}${b}`, bounds, hm };
    if (a === 1 && b === 2) {
      // the old flat 2 m roof grid (no drawn surface): the church and the masked proxy's envelope checks run
      const nx = 100, nz = 100, data = new Float32Array(nx * nz);
      for (let k = 0; k < 40; k++) { const i0 = (rnd() * 90) | 0, j0 = (rnd() * 90) | 0, w = 3 + ((rnd() * 6) | 0), h = 72 + rnd() * 25; for (let j = j0; j < j0 + w; j++) for (let i = i0; i < i0 + w; i++) data[j * nx + i] = h; }
      t.roofs = { x0, z0, step: 2, nx, nz, data };
    } else if (!(a === 3 && b === 3)) {
      // the drawn 1 m roof surface, 20 m past the tile (quantised: data / q m TAW): flat roofs and pitched ones
      const step = 1, nx = TS + 40, nz = TS + 40, q = 64, data = new Uint16Array(nx * nz);
      for (let k = 0; k < 70; k++) {
        const i0 = (rnd() * (nx - 30)) | 0, j0 = (rnd() * (nz - 30)) | 0, w = 6 + ((rnd() * 18) | 0), d = 6 + ((rnd() * 14) | 0), base = 68 + rnd() * 20, pitch = rnd() < 0.5 ? 0 : 0.3 + rnd() * 0.6;
        for (let j = j0; j < j0 + d; j++) for (let i = i0; i < i0 + w; i++) data[j * nx + i] = Math.round((base + pitch * Math.min(j - j0, j0 + d - 1 - j)) * q);
      }
      t.roofs = { surf: { x0: x0 - 20, z0: z0 - 20, step, nx, nz, q, data } };
    }                                                   // (T33: no roofs at all)
    tiles.push(t);
  }
  return { tiles, decks: [], deckY: () => null };
}
function proxy(x0, z0, nx, nz, step, top, opts = {}) {
  const data = new Float32Array(nx * nz).fill(-1e9);
  for (let j = 2; j < nz - 2; j++) for (let i = 2; i < nx - 2; i++) data[j * nx + i] = top + 3 * Math.sin(i * 0.3) * Math.cos(j * 0.2);
  const p = { x0, z0, step, nx, nz, data, bx0: x0, bz0: z0, bx1: x0 + nx * step, bz1: z0 + nz * step, hx: x0 + nx * step / 2, hz: z0 + nz * step / 2, ...opts };
  if (opts.arch) { p.low = new Float32Array(nx * nz).fill(-1e9); for (let j = 0; j < nz; j++) for (let i = (nx / 3) | 0; i < (2 * nx / 3) | 0; i++) p.low[j * nx + i] = top - 6; }
  if (opts.mask) { p.mask = true; p.cover = new Uint8Array(nx * nz); for (let k = 0; k < p.cover.length; k += 3) p.cover[k] = 1; }
  if (opts.land) { p.land = new Uint8Array(nx * nz); for (let k = 0; k < p.land.length; k += 2) p.land[k] = 1; }
  return p;
}
function makeWorld(M) {
  const w = new M.cs.CityFalconWorld({ city: makeCity(), manifest: { tiles: [] }, base: "", log: () => {} });
  // the church over the old-grid tile T12 (its envelope check), a masked proxy there, an arch proxy (a bridge) on T21
  w.church = { x: X0 + TS + 90, z: Z0 + 2 * TS + 100, y0: 70, c: Math.cos(0.4), s: Math.sin(0.4) };
  w.proxies.push(proxy(X0 + TS + 30, Z0 + 2 * TS + 40, 60, 50, 1, 95, { mask: true, land: true }));
  w.proxies.push(proxy(X0 + 2 * TS + 50, Z0 + TS + 60, 80, 24, 1, 82, { arch: true }));
  return w;
}
if (CHILD) {
  const M = await load(CHILD === "old", "c"), W = makeWorld(M);
  // one part a process: node 26's Maglev fell into a deopt loop in tileAt / _roofT (~490 bailouts, "insufficient type
  // feedback", old and new alike) once the pigeons had run beside the casts, ~17x the casts' garbage: a measuring
  // artefact to check in the browser (allocSample), not what we compare here
  const PART = argv[argv.indexOf("--alloc") + 2], r = {};
  if (PART === "pigeons") r.pigeons = allocPer(pigeonStepper(M, W), 900);
  if (PART === "cast") r.cast = allocPer(castStepper(M, W), 2000);
  if (PART === "map") r.map = allocPer(mapStepper(M), 2000);
  if (PART === "time") {
    const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
    const pg = pigeonStepper(M, W), ca = castStepper(M, W), mp = mapStepper(M);
    let s = 3;
    const frame = () => { pg(1); ca(1); for (let c = 0; c < 300; c++) { s = (s * 1664525 + 1013904223) >>> 0; W.column(700 + (s % 600), 300 + ((s >>> 10) % 600), 80, (c & 1) === 1); } };
    const tm = (f, n) => { for (let k = 0; k < 100; k++) f(); const t0 = performance.now(); for (let k = 0; k < n; k++) f(); return (performance.now() - t0) / n; };
    const T = [], P = [];
    for (let k = 0; k < 7; k++) { T.push(tm(frame, 200)); P.push(tm(() => mp(1), 200)); }
    r.frameMs = med(T); r.mapMs = med(P);
  }
  console.log("@@" + JSON.stringify(r));
  process.exit(0);
}
const WO = makeWorld(OLD), WN = makeWorld(NEW);
const bits = (x) => { const f = new Float64Array([x]); return new Uint32Array(f.buffer).join("."); };
const same = (a, b) => (typeof a === "number" && typeof b === "number" ? bits(a) === bits(b) : a && b && typeof a === "object" ? JSON.stringify(a) === JSON.stringify(b) : a === b);
// counting wrappers on the instances (tileAt is not one of the class methods column() bypasses)
function countTileAt(w) { const f = w.tileAt; w.nTile = 0; w.tileAt = function (x, z) { this.nTile++; return f.call(this, x, z); }; }
countTileAt(WO); countTileAt(WN);

// ---- 1. column / floor
{
  seed = 777;
  const F = ["floor", "ceil", "brush", "tree", "open", "noland", "furn"];
  let diff = 0, first = "", n = 0, colsO = 0, colsN = 0, flO = 0, flN = 0, kinds = new Set();
  for (let k = 0; k < 60000; k++) {
    // in the tiles (seams favoured), off the city, on the proxies / church
    const r = rnd();
    let x, z;
    if (r < 0.25) { x = X0 + Math.round(rnd() * NT) * TS + (rnd() - 0.5) * 30; z = Z0 + rnd() * NT * TS; }
    else if (r < 0.35) { x = X0 - 300 + rnd() * (NT * TS + 600); z = Z0 - 300 + rnd() * 250; }
    else if (r < 0.5) { const p = WO.proxies[k & 1]; x = p.bx0 - 5 + rnd() * (p.bx1 - p.bx0 + 10); z = p.bz0 - 5 + rnd() * (p.bz1 - p.bz0 + 10); }
    else if (r < 0.6) { x = WO.church.x + (rnd() - 0.5) * 90; z = WO.church.z + (rnd() - 0.5) * 90; }
    else { x = X0 + rnd() * NT * TS; z = Z0 + rnd() * NT * TS; }
    const y = 50 + rnd() * 70, outer = (k & 3) === 0;
    WO.nTile = 0; const a = WO.column(x, z, y, outer); colsO += WO.nTile;
    WN.nTile = 0; const b = WN.column(x, z, y, outer); colsN += WN.nTile;
    for (const f of F) if (!same(a[f], b[f])) { if (!diff++) first = `column(${x}, ${z}, ${y}) .${f}: ${a[f]} vs ${b[f]}`; }
    kinds.add(a.noland + ":" + (a.floor > 0 ? "f" : "-") + (a.open ? "o" : ""));
    WO.nTile = 0; const fa = WO.floor(x, z); flO += WO.nTile;
    WN.nTile = 0; const fb = WN.floor(x, z); flN += WN.nTile;
    if (!same(fa, fb) && !diff++) first = `floor(${x}, ${z}): ${fa} vs ${fb}`;
    n++;
  }
  ok(diff === 0, `column() (plain + outer) and floor() at ${n} points: every field the same bit for bit (${diff} differ${first ? ": " + first : ""}; cases ${[...kinds].join(" ")})`);
  const cN = colsN / n, cO = colsO / n, fN = flN / n, fO = flO / n;
  // (the masked proxy's envelope is memoised through envTop() once per world: + 1 / n)
  mech(cN < 1.01 && cO > 2.99, `column(): the tile found once (tileAt ${cN.toFixed(4)} a column vs ${cO.toFixed(4)} old)`);
  mech(fN < 1.01 && fO > 1.99, `floor(): the tile found once (tileAt ${fN.toFixed(2)} vs ${fO.toFixed(2)} old)`);
}
// the mechanism checks: they must FAIL under --self-test (both sides the old path)
var mechFails;
function mech(c, m) { mechFails = (mechFails || 0) + (c ? 0 : 1); if (SELF) { if (!QUIET) console.log(c ? "ok  " : "FAIL", "(self-test)", m); } else ok(c, m); }

// ---- 2. the boom camera's cast
{
  seed = 4242;
  const camO = Object.create(OLD.cam.FalconCamera.prototype), camN = Object.create(NEW.cam.FalconCamera.prototype);
  let nO = 0, nN = 0;
  const oO = { colY: (x, z, y) => { nO++; return WO.column(x, z, y, true); } }, oN = { colY: (x, z, y) => { nN++; return WN.column(x, z, y, true); } };
  const A = [0, 0], B = [0, 0];
  let diff = 0, first = "", hit = 0;
  for (let k = 0; k < 4000; k++) {
    const px = X0 + 20 + rnd() * (NT * TS - 40), pz = Z0 + 20 + rnd() * (NT * TS - 40);
    const py = WO.floor(px, pz) + 0.4 + rnd() * rnd() * 60;
    let dx = rnd() - 0.5, dy = (rnd() - 0.3) * 0.8, dz = rnd() - 0.5; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    const L = 2 + rnd() * 10;
    camO.cast(oO, px, py, pz, dx, dy, dz, L, A); camN.cast(oN, px, py, pz, dx, dy, dz, L, B);
    if (A[0] < L) hit++;
    if ((!same(A[0], B[0]) || !same(A[1], B[1])) && !diff++) first = `cast from (${px}, ${py}, ${pz}): ${A} vs ${B}`;
  }
  ok(diff === 0 && hit > 400, `the boom cast: 4000 casts the same [hard, soft] bit for bit (${diff} differ${first ? ": " + first : ""}; ${hit} blocked)`);
  mech(nN < nO * 0.95, `the boom cast asks fewer columns (${(nN / 4000).toFixed(1)} vs ${(nO / 4000).toFixed(1)} a cast)`);
}

// ---- 3. the pigeons
function pigeonRun(M, w, frames, onFrame) {
  // a seeded Math.random from the constructor on (the roost shuffle, the phases, the alarms)
  let s = 99; const R0 = Math.random; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  try {
    const home = { x: 1153.1, z: 540.1 }, roosts = [];
    for (let k = 0; k < 260; k++) {
      const a = k * 2.39996, r = 8 + (k % 37) * 2.2, x = home.x + Math.cos(a) * r, z = home.z + Math.sin(a) * r;
      const ground = k % 4 === 0;
      roosts.push({ x, z, y: ground ? w.floor(x, z) : w.floor(x, z) + 8 + (k % 5), yaw: a, kind: ground ? "ground" : "ridge" });
    }
    const P = new M.pg.Pigeons({ world: w, roosts, home, count: 200, scale: 1.4, jackdaws: 0.1, ground: 0.4 });
    const dt = 1 / 60;
    for (let f = 0; f < frames; f++) {
      const t = f * dt, ph = (f % 600) / 600;
      // the falcon: a dive through the Place every 10 s, then away (the flocks flush, flee, circle, come back)
      const fx = home.x + Math.cos(ph * 6.283) * (20 + 140 * ph), fz = home.z + Math.sin(ph * 6.283) * (20 + 140 * ph), fy = w.floor(fx, fz) + 4 + 60 * ph;
      P.update(dt, t, { x: fx, y: fy, z: fz, vx: -Math.sin(ph * 6.283) * 30, vy: -5, vz: Math.cos(ph * 6.283) * 30, speed: 32, stoop: ph < 0.2 }, f % 3 ? null : [{ x: home.x + 5, y: w.floor(home.x + 5, home.z) + 1, z: home.z, r: 4 }]);
      onFrame?.(P, f);
    }
    return P;
  } finally { Math.random = R0; }
}
const pHash = (P) => {
  const h = createHash("sha1");
  for (const a of [P.p, P.v, P.state, P.timer, P.alarm, P.yaw, P.bank, P.phase, P.fold, P.amp, P.liftV, P.roost, P.esc, P.tele, P.aPos.array, P.aDir.array, P.aAnim.array]) h.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  return h.digest("hex");
};
{
  const FR = 1500, hO = [], hN = [];
  let flyMax = 0, flyFrames = 0, floorsO = 0, floorsN = 0, flyingSum = 0;
  const cnt = (w, k) => { const f = w.floor; w[k] = 0; w.floor = function (x, z) { this[k]++; return f.call(this, x, z); }; return () => { w.floor = f; }; };
  let undo = cnt(WO, "nF");
  pigeonRun(OLD, WO, FR, (P, f) => { hO.push(pHash(P)); floorsO += WO.nF; WO.nF = 0; const fl = P.stats.flying; flyingSum += fl; if (fl > flyMax) flyMax = fl; if (fl > 0) flyFrames++; });
  undo();
  undo = cnt(WN, "nF");
  pigeonRun(NEW, WN, FR, (P, f) => { hN.push(pHash(P)); floorsN += WN.nF; WN.nF = 0; });
  undo();
  let firstBad = -1; for (let f = 0; f < FR; f++) if (hO[f] !== hN[f]) { firstBad = f; break; }
  ok(firstBad < 0 && flyFrames > FR * 0.5 && flyMax > 50, `pigeons: ${FR} frames, positions / velocities / states / timers / the 3 drawn instance buffers the same bit for bit every frame (first differing frame ${firstBad}; up to ${flyMax} flying, flying in ${flyFrames} frames)`);
  mech(floorsN < floorsO * 0.8, `pigeons: world.floor ${(floorsN / FR).toFixed(0)} a frame vs ${(floorsO / FR).toFixed(0)} old (${(flyingSum / FR).toFixed(0)} flying on average)`);
}

// ---- 4. the minimap + the route overlay on a recording context
function recCtx(log) {
  const grad = { addColorStop: (...a) => log && log.push("grad.stop", ...a) };
  return new Proxy({}, {
    get: (t, k) => (k === "createRadialGradient" ? (...a) => { log?.push(k, ...a); return grad; } : k in t ? t[k] : (t[k] = log ? (...a) => { log.push(k, ...a); } : () => {})),
    set: (t, k, v) => { log?.push("=" + String(k), typeof v === "object" ? "obj" : v); return true; },
  });
}
function mapSetup(M, log) {
  const mini = Object.create(M.mini.Minimap.prototype);
  Object.assign(mini, { ctx: recCtx(log), cache: null, labels: { list: [] }, sprites: new Map(), trams: { now: [], drawn: new Map(), cur: [] }, landmarks: [], overlay: null, cone: null, north: { n: 1 }, redraw() {} });
  seed = 31;
  for (let k = 0; k < 60; k++) { const key = "l" + k; mini.labels.list.push({ key, x: 900 + rnd() * 600, z: 300 + rnd() * 500, s0: 0.5 + rnd() }); if (k % 3) mini.sprites.set(key, { bitmap: { key }, w: 40 + k, h: 12 }); }
  for (let k = 0; k < 12; k++) mini.trams.now.push(900 + rnd() * 600, 300 + rnd() * 500), mini.trams.cur.push({ trip: "t" + k });
  for (let k = 0; k < 30; k++) mini.landmarks.push({ kind: ["hero", "enter", "station", "church", "park"][k % 5], x: 900 + rnd() * 600, z: 300 + rnd() * 500 });
  const mk = new M.mk.MapMarkers();
  const full = { overlay: null };
  mk.attach({ mini, full });
  const route = new Float32Array(2 * 420); for (let k = 0; k < 420; k++) { route[2 * k] = 1000 + k * 1.3 + 30 * Math.sin(k * 0.05); route[2 * k + 1] = 500 + 40 * Math.cos(k * 0.031) + k * 0.4; }
  mk.route = route;
  for (let k = 0; k < 8; k++) mk.list.push({ id: "m" + k, x: 1000 + rnd() * 500, z: 400 + rnd() * 400, color: "#ff0", kind: ["goal", "target", "poi", "flock"][k % 4] });
  return { mini, mk, full };
}
function mapFrame(S, f) {
  const p = { x: 1100 + f * 0.9, z: 520 + 20 * Math.sin(f * 0.02), bear: f * 0.013, heading: f * 0.011 + 0.3, fov: 1.2, mode: f & 1 ? "drive" : "walk" };
  S.mini.draw(p, 0.6 + 0.2 * Math.sin(f * 0.05), 110, 1.5);
  if (f % 4 === 0) S.full.overlay(S.mini.ctx, S.v ??= { toX: (x) => (x - 900) * 0.7 + 3, toY: (z) => (z - 300) * 0.7 - 1 }, 800, 600);
}
{
  const LO = [], LN = [];
  const SO = mapSetup(OLD, LO), SN = mapSetup(NEW, LN);
  let first = -1;
  for (let f = 0; f < 200; f++) {
    LO.length = 0; LN.length = 0;
    mapFrame(SO, f); mapFrame(SN, f);
    if (first < 0 && (LO.length !== LN.length || LO.some((v, i) => !same(v, LN[i])))) first = f;
  }
  const one = []; mapFrame(mapSetup(NEW, one), 7);
  ok(first < 0 && one.filter((v) => v === "lineTo").length > 400, `minimap + route + markers: 200 redraws, every canvas call and value the same in the same order (first differing redraw ${first}; ${one.length} entries a redraw)`);
}

// ---- allocations per frame (v8 total_allocated_bytes after a warm-up; one module set at a time)
// (one frame per call, as the game calls it: a stepper's own n-frame loop gets OSR-compiled with the casts inlined into it,
// a shape the game never runs, which measured 10x the garbage)
function allocPer(step, frames) {
  const run = (n) => { for (let f = 0; f < n; f++) step(1); };
  run(frames);                                           // warm-up (the JIT)
  let best = Infinity;
  for (let r = 0; r < 2; r++) {                           // the lower of two (a late compile counts its code too)
    globalThis.gc?.();
    const a = v8.getHeapStatistics().total_allocated_bytes;
    run(frames);
    best = Math.min(best, (v8.getHeapStatistics().total_allocated_bytes - a) / frames);
  }
  return best;
}
function pigeonStepper(M, w) {
  let P = null, f = 0;
  pigeonRun(M, w, 1, (p) => { P = p; });
  const home = P.home;
  return (n) => { for (let k = 0; k < n; k++, f++) { const ph = (f % 600) / 600, fx = home.x + Math.cos(ph * 6.283) * (20 + 140 * ph), fz = home.z + Math.sin(ph * 6.283) * (20 + 140 * ph); P.update(1 / 60, f / 60, { x: fx, y: w.floor(fx, fz) + 4 + 60 * ph, z: fz, vx: 0, vy: -5, vz: 30, speed: 32 }); } };
}
function castStepper(M, w) {
  const cam = Object.create(M.cam.FalconCamera.prototype), o = { colY: (x, z, y) => w.column(x, z, y, true) }, out = [0, 0];
  let s = 5;
  return (n) => { for (let k = 0; k < n; k++) for (let c = 0; c < 4; c++) { s = (s * 1664525 + 1013904223) >>> 0; const px = 700 + (s % 600), pz = 300 + ((s >>> 10) % 600); cam.cast(o, px, w.floor(px, pz) + 2, pz, 0.6, 0.1, -0.79, 9, out); } };
}
function mapStepper(M) { const S = mapSetup(M, null); let f = 0; return (n) => { for (let k = 0; k < n; k++, f++) mapFrame(S, f); }; }
{
  // each variant in its own process (fresh JIT, one world: the game's shape); --time: A B B A
  const kid = (v, part) => {
    const c = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), "--alloc", v, part], { cwd: ROOT, encoding: "utf8", timeout: 300e3 });
    const line = (c.stdout || "").split(String.fromCharCode(10)).map((l) => l.trim()).find((l) => l.startsWith("@@"));
    if (!line) { ok(false, `the ${v} child ran (exit ${c.status}: ${(c.stderr || "").slice(-300)})`); return null; }
    return JSON.parse(line.slice(2));
  };
  const vO = SELF ? "old" : "old", vN = SELF ? "old" : "new";
  const runs = TIME ? [[vO, 0], [vN, 1], [vN, 1], [vO, 0]] : [[vO, 0], [vN, 1]];
  const R = [[], []];
  for (const [v, k] of runs) { const r = {}; for (const part of ["pigeons", "cast", "map", ...(TIME ? ["time"] : [])]) Object.assign(r, kid(v, part) || {}); R[k].push(r); }
  // (rule alloc-check-best-of, merge3 2026-12-05: the pigeons' JS KB a frame swings 150-192 KB between processes (the
  // Maglev deopt loop beside the casts, perf9_RESUME.txt) against a 2 KB margin: the merge of claude/perf11 failed it once
  // under load (191.69 vs 186.14), the next two runs passed by 23-38 KB. Each variant counts its BEST process (the least
  // garbage a process reached, as each child already keeps its best of 3 windows), and a failed pigeons margin earns up
  // to two more old / new pairs; the self-test (old vs old) never retries)
  const best = (k, f) => Math.min(...R[k].map((r) => r[f] ?? Infinity));
  for (let extra = 0; !SELF && !TIME && extra < 2 && R[0].length && R[1].length && !(best(1, "pigeons") < best(0, "pigeons") - 2048); extra++)
    for (const [v, k] of [[vO, 0], [vN, 1]]) { const r = {}; for (const part of ["pigeons", "cast", "map"]) Object.assign(r, kid(v, part) || {}); R[k].push(r); }
  if (R[0].length && R[1].length) {
    const m = (k, f) => R[k].reduce((a, r) => a + r[f], 0) / R[k].length, kb = (b) => (b / 1024).toFixed(2);
    const pgO = TIME ? m(0, "pigeons") : best(0, "pigeons"), pgN = TIME ? m(1, "pigeons") : best(1, "pigeons"), caO = m(0, "cast"), caN = m(1, "cast"), mpO = m(0, "map"), mpN = m(1, "map");
    console.log(`perf9 allocations (JS KB a frame, new vs old, each in its own process): pigeons (200 birds) ${kb(pgN)} vs ${kb(pgO)}; boom cast x4 ${kb(caN)} vs ${kb(caO)}; minimap + route redraw ${kb(mpN)} vs ${kb(mpO)}`);
    mech(pgN < pgO - 2048, `pigeons allocate less per frame (${kb(pgN)} vs ${kb(pgO)} KB)`);
    mech(caN < caO, `the boom cast allocates less (${kb(caN)} vs ${kb(caO)} KB for 4 casts)`);
    mech(mpN < mpO - 4096, `the minimap + route redraw allocates less (${kb(mpN)} vs ${kb(mpO)} KB)`);
    if (TIME) console.log(`perf9 time (ms, mean of 2 processes' medians, A B B A, indicative): falcon frame (pigeons + 4 casts + 300 columns) ${m(1, "frameMs").toFixed(3)} vs ${m(0, "frameMs").toFixed(3)} old; minimap redraw ${m(1, "mapMs").toFixed(4)} vs ${m(0, "mapMs").toFixed(4)} old`);
  }
}

if (SELF) {
  ok(mechFails >= 4, `self-test: the mechanism checks FAIL on the old path (${mechFails} failed)`);
}
console.log(`${fails ? "FAIL" : "PASS"} perf9${SELF ? " --self-test" : ""}: ${fails ? fails + " failed" : "all checks"}`);
process.exit(fails ? 1 : 0);
