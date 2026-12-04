import { fitBase } from "./groundFit.js";
import { repairWalls } from "./wallRepair.js";
import { coplanarCleaner } from "./coplanarClean.js";   // census class G (rule 34): overlapping coplanar UrbIS triangles cut (?zfight=old: off)   // citydefects: partial UrbIS walls rebuilt (?wallfix=old: off)
import { faceBays, storeyFit } from "./interior/facadeWindows.js";
import { litWindows } from "./nightLights/litHash.js";
import { classify, TYPE, typedStyle, typedCode, renderToneStyle } from "./buildingTypes.js";   // building types (docs/STYLES.md; opts.styles === false / ?styles=old: none)   // ?night=1 round 3: the lit windows as night light sources
// Façade analysis, pure JS (no three.js), so it can run in the tile worker (viewer/tileWorker.js).
// Groups UrbIS wall triangles into faces with façade coordinates, party walls, street faces, shopfronts,
// and builds the detail geometry (cornices, ridge caps, buttresses, chimneys, eaves, shop fascias).
// The materials that draw all this are in facades.js.
const PARTY_PROBE = 0.35, STREET_REACH = 30;
// (claude/carrefour, rule curated-shed-look) a curated look's shed: true (a retail box: the Carrefour Market by Square
// Marlow): every outer face carries aBld.y = SHED_PARTY: the painted grid's `party` mask is on over the whole face (no
// window, door, dress, cornice of a house) but under 998, so the blind party wall's ghost / flashing / streaks stay off: a
// plain clad wall. The shop kit's front (data/shops/terraces.json) gives the glazing. facades.js / farLook.js unchanged.
export const SHED_PARTY = 997;

export function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000003) / 1000003;
}

/** Wall style from a hash; tall blocks (flats) lean to render / concrete. */
export function wallStyle(r, height) {
  const tall = height > 14;
  const table = tall ? [[0, 0.15], [1, 0.25], [2, 0.3], [3, 0.55], [4, 0.7], [5, 1]] : [[0, 0.3], [1, 0.48], [2, 0.56], [3, 0.8], [4, 0.93], [5, 1]];
  for (const [s, c] of table) if (r < c) return s;
  return 0;
}

// ---------------------------------------------------------------- 2D helpers

function pip(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

class Grid {
  constructor(cell) { this.cell = cell; this.m = new Map(); }
  key(i, j) { return i * 100003 + j; }
  add(x0, z0, x1, z1, item) {
    const c = this.cell;
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++)
      for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
        const k = this.key(i, j);
        if (!this.m.has(k)) this.m.set(k, []);
        this.m.get(k).push(item);
      }
  }
  near(x, z, r = 0) {
    const c = this.cell, out = new Set();
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++)
      for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) for (const it of this.m.get(this.key(i, j)) || []) out.add(it);
    return out;
  }
}

// ---------------------------------------------------------------- smooth shading

const CREASE = Math.cos((32 * Math.PI) / 180);

/** Per-building corner normals: average of the adjacent faces within CREASE of the corner's own face
 *  (area-weighted). Curved UrbIS surfaces (domes, spires, round towers) shade round; real edges stay sharp. */
function smoother(tris) {
  const key = (q) => `${Math.round(q[0] * 50)}|${Math.round(q[1] * 50)}|${Math.round(q[2] * 50)}`;
  const adj = new Map();
  for (const t of tris) for (const q of t.p) { const k = key(q); if (!adj.has(k)) adj.set(k, []); adj.get(k).push(t); }
  return (t, q) => {
    let x = 0, y = 0, z = 0;
    for (const o of adj.get(key(q))) {
      if (o.n[0] * t.n[0] + o.n[1] * t.n[1] + o.n[2] * t.n[2] < CREASE) continue;
      x += o.n[0] * o.area; y += o.n[1] * o.area; z += o.n[2] * o.area;
    }
    const L = Math.hypot(x, y, z) || 1;
    return [x / L, y / L, z / L];
  };
}

const base0 = (b) => b.base;

function triOf(P, I, t) {
  const p = [0, 1, 2].map((q) => { const i = I[t * 3 + q]; return [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; });
  const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2];
  const wx = p[2][0] - p[0][0], wy = p[2][1] - p[0][1], wz = p[2][2] - p[0][2];
  const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
  const L = Math.hypot(nx, ny, nz);
  return L < 1e-9 ? null : { p, n: [nx / L, ny / L, nz / L], area: L / 2 };
}

// ---------------------------------------------------------------- analysis

/**
 * @param doc   buildings.json
 * @param buf   buildings.bin
 * @param roads roads.json (for street-facing walls)
 * @returns { walls: {position, normal, aWall, aBld}, roofs: {position, normal, aRoof}, stats }
 */
/** Push a quad p0 p1 p2 p3 with the flat normal n, WOUND so its geometric normal faces n (front-side culling works:
 *  docs/CITY_MESH_AUDIT.md found 68k detail triangles wound against their normal, hidden by DoubleSide). */
function pushQuad(D, p0, p1, p2, p3, n, col) {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  const order = cx * n[0] + cy * n[1] + cz * n[2] >= 0 ? [p0, p1, p2, p0, p2, p3] : [p0, p2, p1, p0, p3, p2];
  for (const q of order) { D.position.push(q[0], q[1], q[2]); D.normal.push(n[0], n[1], n[2]); D.color.push(col[0], col[1], col[2]); }
}

/** Push a box that sticks out of a wall: the wall segment A->B (xz), extruded `depth` along the outward
 *  normal (nx, nz), from yTop - height to yTop. Flat normals, one colour. The back (inside the wall) is skipped. */
function box(D, A, B, yTop, height, depth, nx, nz, col, closed = false, soffit = true) {
  if (height <= 0.01) return;
  const y0 = yTop - height, y1 = yTop;
  const ax = A[0], az = A[2], bx = B[0], bz = B[2];
  const ox = nx * depth, oz = nz * depth;
  let tx = bx - ax, tz = bz - az; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
  const quad = (p0, p1, p2, p3, n) => pushQuad(D, p0, p1, p2, p3, n, col);
  const a0 = [ax, y0, az], b0 = [bx, y0, bz], a1 = [ax, y1, az], b1 = [bx, y1, bz];
  const A0 = [ax + ox, y0, az + oz], B0 = [bx + ox, y0, bz + oz], A1 = [ax + ox, y1, az + oz], B1 = [bx + ox, y1, bz + oz];
  quad(A0, B0, B1, A1, [nx, 0, nz]);           // front
  quad(a1, A1, B1, b1, [0, 1, 0]);             // top
  if (soffit) quad(a0, b0, B0, A0, [0, -1, 0]);   // soffit (soffit = false: buried, e.g. the steps' feet 0.3 m under the ground)
  quad(a0, A0, A1, a1, [-tx, 0, -tz]);         // end at A
  quad(b0, b1, B1, B0, [tx, 0, tz]);           // end at B
  if (closed) quad(a0, b0, b1, a1, [-nx, 0, -nz]);   // the back (a box standing free: chimney stacks, caps, pots)
}

/** CLOSED BALCONY (rule 27, census class B: "people could fall from their terrace"): a slab and a U-shaped parapet
 *  (the front + both sides, one material, one height, one thickness PT) from the wall plane out to D0, as ONE shell:
 *  one soffit under slab and parapet; outer sides + front from the soffit to the parapet top; inner faces from the slab
 *  top; parapet tops MITRED at the two front corners (every edge meets one edge: no T-junction, no doubled or hidden
 *  face, no end cap in the wall). `mids`: where two balconies touch side by side, ONE shared divider (PT thick, centred
 *  on m) instead of two panels. Without dividers: 11 quads, as many as the old open slab + parapet boxes. */
export function balcony(D, f, at, tx, tz, a, c, mids, y, D0, PT, pc, sc) {
  const yb = y - 0.16, yt = y + 1.0, DI = D0 - PT, h = PT / 2;
  const P = (u, d, yy) => { const p = at(u, d); p[1] = yy; return p; };
  const n = [f.nx, 0, f.nz], nb = [-f.nx, 0, -f.nz], tp = [tx, 0, tz], tm = [-tx, 0, -tz], up = [0, 1, 0], dn = [0, -1, 0];
  const Q = (p0, p1, p2, p3, nn, col) => pushQuad(D, p0, p1, p2, p3, nn, col);
  Q(P(a, 0, yb), P(a, D0, yb), P(a, D0, yt), P(a, 0, yt), tm, pc);                 // outer side at a
  Q(P(c, 0, yb), P(c, D0, yb), P(c, D0, yt), P(c, 0, yt), tp, pc);                 // outer side at c
  const cuts = [a + PT, ...mids.flatMap((m) => [m - h, m + h]), c - PT];           // the bays between panels / dividers
  for (let i = 0; i < cuts.length; i += 2) {
    const l = cuts[i], r = cuts[i + 1];
    Q(P(l, 0, y), P(r, 0, y), P(r, DI, y), P(l, DI, y), up, sc);                   // slab top
    Q(P(l, DI, y), P(r, DI, y), P(r, DI, yt), P(l, DI, yt), nb, pc);               // inner front
    Q(P(l, 0, y), P(l, DI, y), P(l, DI, yt), P(l, 0, yt), tp, pc);                 // inner face of the panel / divider at l
    Q(P(r, 0, y), P(r, DI, y), P(r, DI, yt), P(r, 0, yt), tm, pc);                 // ... at r
  }
  Q(P(a, 0, yt), P(a + PT, 0, yt), P(a + PT, DI, yt), P(a, D0, yt), up, pc);       // side tops, mitred into the front's
  Q(P(c - PT, 0, yt), P(c, 0, yt), P(c, D0, yt), P(c - PT, DI, yt), up, pc);
  const xs = [a, ...mids.flatMap((m) => [m - h, m + h]), c];                       // soffit, outer front, front top: split at each divider
  for (let i = 0; i + 1 < xs.length; i++) {
    const ol = xs[i], or = xs[i + 1], il = i === 0 ? a + PT : ol, ir = i + 2 === xs.length ? c - PT : or;
    Q(P(ol, 0, yb), P(or, 0, yb), P(or, D0, yb), P(ol, D0, yb), dn, sc);           // soffit (slab + parapet underside: one face)
    Q(P(ol, D0, yb), P(or, D0, yb), P(or, D0, yt), P(ol, D0, yt), n, pc);
    Q(P(il, DI, yt), P(ir, DI, yt), P(or, D0, yt), P(ol, D0, yt), up, pc);
  }
  for (const m of mids) Q(P(m - h, 0, yt), P(m + h, 0, yt), P(m + h, DI, yt), P(m - h, DI, yt), up, pc);   // divider tops
}
/** a balcony's plan: an oriented box (centre, along t, out along n, half sizes) + its height range */
function balcPlan(at, f, a, c, y0, y1, D0) {
  const p = at((a + c) / 2, D0 / 2), tx = -f.nz, tz = f.nx;
  return { cx: p[0], cz: p[2], tx, tz, nx: f.nx, nz: f.nz, hu: (c - a) / 2, hv: D0 / 2, y0, y1, a, c };
}
/** a plan segment crosses a balcony plan shrunk by m (a wall just touching its outline does not count): separating axes = the box's two + the segment's normal */
function segObb(ax, az, bx, bz, P, m) {
  const sx = bx - ax, sz = bz - az, L = Math.hypot(sx, sz) || 1, cx = (ax + bx) / 2 - P.cx, cz = (az + bz) / 2 - P.cz;
  for (const [ux, uz, h] of [[P.tx, P.tz, P.hu], [P.nx, P.nz, P.hv]]) if (Math.abs(cx * ux + cz * uz) >= h - m + Math.abs(sx * ux + sz * uz) / 2) return false;
  const nx = -sz / L, nz = sx / L;
  return Math.abs(cx * nx + cz * nz) < P.hu * Math.abs(P.tx * nx + P.tz * nz) + P.hv * Math.abs(P.nx * nx + P.nz * nz) - m;
}
/** two plans overlap (or come within m) in plan: separating-axis test on the four box axes */
function obbHit(P, Q, m) {
  const dx = Q.cx - P.cx, dz = Q.cz - P.cz;
  for (const [ax, az] of [[P.tx, P.tz], [P.nx, P.nz], [Q.tx, Q.tz], [Q.nx, Q.nz]]) {
    const r = (B) => B.hu * Math.abs(B.tx * ax + B.tz * az) + B.hv * Math.abs(B.nx * ax + B.nz * az);
    if (Math.abs(dx * ax + dz * az) >= r(P) + r(Q) + m) return false;
  }
  return true;
}

// ---------------------------------------------------------------- strip details (cornices, eaves boards, gutters)
// docs/CITY_MESH_AUDIT.md "Triage" + docs/fixes1/README.md: the boxes of these strips were the façade flicker: square end
// caps at a corner lying in the next wall's plane, the corner square covered by both segments' boxes (two coplanar tops /
// soffits), collinear pieces of one eave (one box per roof triangle edge) and duplicate edges overlapping. Now every strip
// is collected for the whole tile first, then: collinear pieces of one strip are MERGED (union of their spans), strip ends
// that meet another strip of the same kind and section are MITRED on the bisector (no end cap, no overlap: inside and
// outside corners, adjoining houses), free ends get their end cap SET BACK a few mm per kind (never in the plane of the
// next wall nor of another strip's cap). Every face is wound by its normal (front-side culling).
const STRIP_SETBACK = { eb: 0.002, cu: 0.004, cl: 0.006, gu: 0.008, xx: 0.004, pi: 0.012, cp: 0.016 };   // (the roof kit's parapets: a free end is often IN the plane of the next wall, which rises: 12-16 mm clear)

/** a strip along A -> B (xz; any order), its section from yTop - h to yTop, from `off` to `off + depth` along the
 *  outward normal (nx, nz) */
function addStrip(S, kind, A, B, yTop, h, depth, nx, nz, col, off = 0) {
  if (h <= 0.01) return {};
  const tx = -nz, tz = nx;                                      // along, left to right seen from outside
  let ax = A[0], az = A[2], bx = B[0], bz = B[2];
  if ((bx - ax) * tx + (bz - az) * tz < 0) [ax, az, bx, bz] = [bx, bz, ax, az];
  if (Math.hypot(bx - ax, bz - az) < 0.05) return {};
  const s = { kind, ax, az, bx, bz, y: yTop, h, d: depth, off, nx, nz, col };
  S.push(s);
  return s;
}

const parCells = (q) => { const C = 8, out = []; for (let i = Math.floor(Math.min(q.A[0], q.B[0]) / C); i <= Math.floor(Math.max(q.A[0], q.B[0]) / C); i++) for (let j = Math.floor(Math.min(q.A[2], q.B[2]) / C); j <= Math.floor(Math.max(q.A[2], q.B[2]) / C); j++) out.push(i * 100003 + j); return out; };
/** a parapet drawn: into the tile's index (oneParapetPerEdge's `tile`) */
export function parapetDrawn(tile, q) { for (const c of parCells(q)) { if (!tile.grid.has(c)) tile.grid.set(c, []); tile.grid.get(c).push(q); } }
/** (claude/leafz, rule one-parapet-per-edge) a building's parapets [{ A, B (x, y, z), nx, nz, h, t, ... }] with no two
 *  over one stretch of edge: same facing (2.5 deg), same plane (5 cm), heights overlapping, spans overlapping. Longest
 *  first; a shorter one is cut to the runs the kept ones leave free (>= 0.6 m, its y interpolated along it). */
export function oneParapetPerEdge(list, stats = {}, tile = null) {
  const L = (q) => Math.hypot(q.B[0] - q.A[0], q.B[2] - q.A[2]);
  // tile: { grid: Map } the parapets kept so far in the tile (two solids of one house over one edge: Gabrielle 48)
  // (registered with parapetDrawn when it is drawn: a parapet the caller then leaves out covers nothing)
  const out = [];
  const keep = (q) => { out.push(q); };
  const nearOf = (q) => { if (!tile) return out; const s = new Set(out); for (const c of parCells(q)) for (const k of tile.grid.get(c) || []) s.add(k); return s; };
  for (const q of [...list].sort((a, b) => L(b) - L(a))) {
    const len = L(q); if (len < 1e-6) continue;
    const ex = (q.B[0] - q.A[0]) / len, ez = (q.B[2] - q.A[2]) / len;
    const cut = [];
    for (const k of nearOf(q)) {
      if (k.nx * q.nx + k.nz * q.nz < 0.999) continue;
      const pk = k.A[0] * k.nx + k.A[2] * k.nz;
      if (Math.abs(q.A[0] * k.nx + q.A[2] * k.nz - pk) > 0.05 || Math.abs(q.B[0] * k.nx + q.B[2] * k.nz - pk) > 0.05) continue;
      // their heights overlap (two flat regions 34 cm apart under one edge: the lower one's parapet inside the other's)
      if (Math.min(Math.max(q.A[1], q.B[1]) + q.h, Math.max(k.A[1], k.B[1]) + k.h) - Math.max(Math.min(q.A[1], q.B[1]), Math.min(k.A[1], k.B[1])) < 0.02) continue;
      // k's span along q (0 at q.A)
      const ua = (k.A[0] - q.A[0]) * ex + (k.A[2] - q.A[2]) * ez, ub = (k.B[0] - q.A[0]) * ex + (k.B[2] - q.A[2]) * ez;
      const u0 = Math.max(0, Math.min(ua, ub)), u1 = Math.min(len, Math.max(ua, ub));
      if (u1 - u0 > 0.02) cut.push([u0, u1]);
    }
    if (!cut.length) { keep(q); continue; }
    stats.parapetsShared = (stats.parapetsShared || 0) + 1;
    cut.sort((a, b) => a[0] - b[0]);
    const at = (u) => [q.A[0] + ex * u, q.A[1] + (q.B[1] - q.A[1]) * u / len, q.A[2] + ez * u];
    let from = 0;
    const run = (u0, u1) => { if (u1 - u0 >= 0.6) keep({ ...q, A: at(u0), B: at(u1) }); };
    for (const [c0, c1] of cut) { run(from, c0); from = Math.max(from, c1); }
    run(from, len);
  }
  return out;
}

export const _dbg = { strips: null, ribs: null };   // (ribs: an array to collect every ridge / hip beam: gate row xmas3)
export const _test = { emitStrips: (...a) => emitStrips(...a) };   // (tools/audit/leafzCheck.mjs)
function emitStrips(D, S, stats, fit = true, whole = true) {
  const r = (v, k) => Math.round(v * k);
  // 0. (rule strip-square-to-edge, claude/facades5) each strip's normal square to its own edge: a face's normal is the
  // mean of its UrbIS triangles, its top edges run up to ~2 deg off it (a sliver triangle at the eaves, a near-straight
  // run of an 18-corner footprint); with the face's normal a 2.5 m piece drifted 4 cm out of its own plane, so the
  // merge (planes within 3 cm) left collinear pieces of one cornice overlapping, their tops / fronts coplanar (Rue
  // Xavier De Bue 72B, Rue de Stalle 73, Chaussée d'Alsemberg 739 flickering). The box's front stays parallel to the edge
  // as before; only the extrusion turns by that angle. ?stripfit=old: the face's normal.
  if (fit) for (const s of S) {
    const ex = s.bx - s.ax, ez = s.bz - s.az, L = Math.hypot(ex, ez);
    if (L < 0.05) continue;
    const nx = ez / L, nz = -ex / L;                              // square to A -> B, on the given normal's side (A -> B runs along t = (-nz, nx))
    if (nx * s.nx + nz * s.nz < 0.985) continue;                  // > 10 deg off: not a near-parallel edge, keep what the caller gave
    if (nx * s.nx + nz * s.nz < 0.99999995) stats.stripSquared = (stats.stripSquared || 0) + 1;
    s.nx = nx; s.nz = nz;
  }
  // THE OWNER'S "BLUE LINE + BLACK LINE" along the wall tops (2026-11-11): the hanging zinc gutter (a 13 cm strip whose
  // top and front catch the sky: a thin pale-blue line from any distance) over the dark eaves board, on every eave,
  // also over the street cornices. A Brussels terrace has no hanging gutter on its street front: the gutter is in the
  // cornice (corniche), the roof's eave sits on it. So where the wall top carries a cornice (both ends on a cornice
  // strip's ends, parallel), the eaves board and the gutter are left out; elsewhere (rear fronts, villas) they stay.
  const cu = new Map();
  for (const s of S) if (s.kind === "cu") for (const [x, z] of [[s.ax, s.az], [s.bx, s.bz]]) cu.set(`${r(x, 20)},${r(z, 20)}`, s);
  const onCornice = (s) => {
    const c = cu.get(`${r(s.ax, 20)},${r(s.az, 20)}`) || cu.get(`${r(s.bx, 20)},${r(s.bz, 20)}`);
    return c && c.nx * s.nx + c.nz * s.nz > 0.99;
  };
  const before = S.length;
  for (let i = S.length - 1; i >= 0; i--) if ((S[i].kind === "eb" || S[i].kind === "gu") && onCornice(S[i])) S.splice(i, 1);
  stats.eavesOnCornice = before - S.length;
  // 1. merge collinear pieces of one strip (same kind, section, plane): union of their spans along t
  // (tolerant: normals within 2.5 deg, planes within 3 cm, spans overlapping or touching: UrbIS gives the same edge to
  // two adjoining solids a few mm / a fraction of a degree apart; exact keys left those as overlapping twins)
  const groups = new Map(), sec = new Map();
  for (const s of S) {
    // (fit: the height is matched in the clusters below, not by a 1 cm key: one cornice whose faces' tops differ by a few
    // mm-cm (an eave falling 5 cm over 8 m, Rue Xavier De Bue 72B) gave four collinear overlapping pieces, fronts coplanar)
    // (claude/leafz, rule strip-merge-whole-span) nor by a 1 cm key on its HEIGHT: two parapets' inner faces over one
    // edge, the same top, bottoms 5 cm apart (two flat-roof regions 5 cm apart, Rue Gabrielle 48) never met
    const k = fit && whole ? `${s.kind}|${r(s.d, 100)}|${r(s.off, 100)}` : fit ? `${s.kind}|${r(s.h, 100)}|${r(s.d, 100)}|${r(s.off, 100)}` : `${s.kind}|${r(s.y, 100)}|${r(s.h, 100)}|${r(s.d, 100)}|${r(s.off, 100)}`;
    if (!sec.has(k)) sec.set(k, []);
    sec.get(k).push(s);
  }
  let gid = 0;
  for (const list0 of sec.values()) {
    // (fit) the longest pieces seed the clusters: a short piece first could take a long one's neighbour and leave the
    // long one in a cluster of its own over the same span
    const list = fit ? [...list0].sort((p, q) => Math.hypot(q.bx - q.ax, q.bz - q.az) - Math.hypot(p.bx - p.ax, p.bz - p.az)) : list0;
    const cl = [];                                                 // clusters: { nx, nz, pl, u0, u1, items, cx, cz }
    const near = new Map(), ck = (x, z) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
    for (const s of list) {
      const pl = s.ax * s.nx + s.az * s.nz, tx = -s.nz, tz = s.nx;
      const u0 = s.ax * tx + s.az * tz, u1 = s.bx * tx + s.bz * tz, mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      let hit = null;
      for (let i = -1; i <= 1 && !hit; i++) for (let j = -1; j <= 1 && !hit; j++) for (const c of near.get(`${Math.floor(mx / 8) + i},${Math.floor(mz / 8) + j}`) || []) {
        if (c.nx * s.nx + c.nz * s.nz < 0.999) continue;
        if (Math.abs(s.ax * c.nx + s.az * c.nz - c.pl) > 0.03 || Math.abs(s.bx * c.nx + s.bz * c.nz - c.pl) > 0.03) continue;
        const v0 = s.ax * -c.nz + s.az * c.nx, v1 = s.bx * -c.nz + s.bz * c.nx;
        if (Math.min(v0, v1) > c.u1 + 0.02 || Math.max(v0, v1) < c.u0 - 0.02) continue;
        // same height (5 mm), or up to 6 cm apart where the spans OVERLAP (one cornice given twice); pieces that only touch
        // keep their own heights (a terrace stepping down a street)
        if (fit) { const dy = Math.abs(s.y - c.y), dh = whole ? Math.abs(s.h - c.h) : 0; if ((dy > 0.005 || dh > 0.005) && (dy > 0.06 || dh > 0.06 || Math.min(Math.max(v0, v1), c.u1) - Math.max(Math.min(v0, v1), c.u0) < 0.05)) continue; }
        hit = c; break;
      }
      // (claude/leafz, rule strip-merge-whole-span) a cluster is found from EVERY 8 m cell along its span (grown with it),
      // not only at its seed's two ends and middle: a piece whose middle lay > 8 m from those three points never met a
      // long cornice it lies on (Chaussée d'Alsemberg 1033A: a 78 m cornice and a 52 m copy of its south end, both drawn)
      const reg = (c, pts) => { for (const [x, z] of pts) { const k = ck(x, z); if (!near.has(k)) near.set(k, []); if (!near.get(k).includes(c)) near.get(k).push(c); } };
      const along = (c) => { const pts = []; const n = Math.max(1, Math.ceil((c.u1 - c.u0) / 4)); for (let q = 0; q <= n; q++) { const u = c.u0 + (c.u1 - c.u0) * q / n; pts.push([-c.nz * u + c.nx * c.pl, c.nx * u + c.nz * c.pl]); } return pts; };
      if (hit) { const v0 = s.ax * -hit.nz + s.az * hit.nx, v1 = s.bx * -hit.nz + s.bz * hit.nx; hit.u0 = Math.min(hit.u0, v0, v1); hit.u1 = Math.max(hit.u1, v0, v1); hit.items.push(s); if (whole) reg(hit, along(hit)); continue; }
      const c = { nx: s.nx, nz: s.nz, pl, u0, u1, y: s.y, h: s.h, items: [s] };
      cl.push(c);
      reg(c, whole ? along(c) : [[s.ax, s.az], [mx, mz], [s.bx, s.bz]]);
    }
    for (const c of cl) groups.set(gid++, c.items);
  }
  const merged = [];
  for (const g of groups.values()) {
    const s0 = g[0], tx = -s0.nz, tz = s0.nx, pl = s0.ax * s0.nx + s0.az * s0.nz;
    const iv = g.map((s) => [s.ax * tx + s.az * tz, s.bx * tx + s.bz * tz, s]).sort((a, b) => a[0] - b[0]);
    let cur = null;
    // (fit) the cluster's height: its longest piece's
    const lg = fit ? g.reduce((m, s) => (Math.hypot(s.bx - s.ax, s.bz - s.az) > m.L ? { L: Math.hypot(s.bx - s.ax, s.bz - s.az), y: s.y, h: s.h } : m), { L: -1, y: s0.y, h: s0.h }) : null;
    const yG = fit ? lg.y : null;
    const flush = () => { if (!cur) return; merged.push({ ...cur.s, ...(fit ? { y: yG } : {}), ...(fit && whole ? { h: lg.h } : {}), ax: tx * cur.u0 + s0.nx * pl, az: tz * cur.u0 + s0.nz * pl, bx: tx * cur.u1 + s0.nx * pl, bz: tz * cur.u1 + s0.nz * pl }); };
    for (const [u0, u1, s] of iv) {
      if (cur && u0 <= cur.u1 + 0.02) { if (u1 > cur.u1) cur.u1 = u1; stats.stripMerged++; continue; }
      flush(); cur = { u0, u1, s };
    }
    flush();
  }
  // 1b. (rule strip-square-to-edge, claude/facades5) two strips FACING each other (antiparallel) whose bands cross in
  // plan at overlapping heights: walls a few cm apart across a slot or a thin notch (Rue Xavier De Bue 72B: two wings
  // 15 cm apart, each cornice 34 cm deep through the other; Rue de Stalle 73: the parapets down both sides of a V-shaped
  // notch in the flat roof, their copings one in the other near its apex). Each strip keeps only the runs of its span
  // where the other's band does not cover its own (a cornice inside a slot no one sees).
  if (fit) {
    const C = 8, grid = new Map(), gk = (i, j) => i * 100003 + j;
    const band = (s) => {                                         // plan corners of the strip's band: back A, back B, front B, front A
      const o0 = s.off, o1 = s.off + s.d;
      return [[s.ax + s.nx * o0, s.az + s.nz * o0], [s.bx + s.nx * o0, s.bz + s.nz * o0], [s.bx + s.nx * o1, s.bz + s.nz * o1], [s.ax + s.nx * o1, s.az + s.nz * o1]];
    };
    merged.forEach((s, i) => {
      s.band = band(s);
      const xs = s.band.map((p) => p[0]), zs = s.band.map((p) => p[1]);
      s.bb = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
      for (let a = Math.floor(s.bb[0] / C); a <= Math.floor(s.bb[2] / C); a++) for (let b = Math.floor(s.bb[1] / C); b <= Math.floor(s.bb[3] / C); b++) {
        const k = gk(a, b); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i);
      }
    });
    const cuts = new Map();                                        // strip index -> [[u0, u1] removed, ...] (u along its t from A)
    merged.forEach((s, i) => {
      const tx = -s.nz, tz = s.nx, L = Math.hypot(s.bx - s.ax, s.bz - s.az);
      const seen = new Set();
      for (let a = Math.floor(s.bb[0] / C); a <= Math.floor(s.bb[2] / C); a++) for (let b = Math.floor(s.bb[1] / C); b <= Math.floor(s.bb[3] / C); b++) for (const j of grid.get(gk(a, b)) || []) {
        if (j === i || seen.has(j)) continue; seen.add(j);
        const q = merged[j];
        if (s.nx * q.nx + s.nz * q.nz > -0.9) continue;            // facing each other only
        if (Math.min(s.y, q.y) - Math.max(s.y - s.h, q.y - q.h) < 0.002) continue;   // heights apart
        if (q.bb[0] > s.bb[2] || q.bb[2] < s.bb[0] || q.bb[1] > s.bb[3] || q.bb[3] < s.bb[1]) continue;
        // q's band in s's frame (u along t from A, v out along n from s's line), then per 5 cm of s's span the v range
        // the band covers there
        const Q = q.band.map(([x, z]) => [(x - s.ax) * tx + (z - s.az) * tz, (x - s.ax) * s.nx + (z - s.az) * s.nz]);
        let bad = null;
        for (let u = 0; u <= L + 1e-6; u += 0.05) {
          let lo = Infinity, hi = -Infinity;
          for (let e = 0; e < 4; e++) {
            const [u0, v0] = Q[e], [u1, v1] = Q[(e + 1) % 4];
            if ((u0 - u) * (u1 - u) > 0) continue;
            const v = Math.abs(u1 - u0) < 1e-9 ? null : v0 + (v1 - v0) * (u - u0) / (u1 - u0);
            if (v === null) { lo = Math.min(lo, v0, v1); hi = Math.max(hi, v0, v1); } else { lo = Math.min(lo, v); hi = Math.max(hi, v); }
          }
          const over = Math.min(hi, s.off + s.d) - Math.max(lo, s.off) > 0.002;
          if (over) { if (!bad) bad = [u, u]; else bad[1] = u; }
          else if (bad) { (cuts.get(i) || cuts.set(i, []).get(i)).push(bad); bad = null; }
        }
        if (bad) (cuts.get(i) || cuts.set(i, []).get(i)).push(bad);
      }
    });
    if (cuts.size) {
      const keep = [];
      merged.forEach((s, i) => {
        const cs = cuts.get(i);
        delete s.band; delete s.bb;
        if (!cs) { keep.push(s); return; }
        const tx = -s.nz, tz = s.nx, L = Math.hypot(s.bx - s.ax, s.bz - s.az);
        cs.sort((p, q) => p[0] - q[0]);
        let from = 0;
        const run = (u0, u1) => { if (u1 - u0 >= 0.1) keep.push({ ...s, ax: s.ax + tx * u0, az: s.az + tz * u0, bx: s.ax + tx * u1, bz: s.az + tz * u1 }); };
        for (const [c0, c1] of cs) { run(from, c0 - 0.05); from = Math.max(from, c1 + 0.05); }
        run(from, L);
        stats.stripFacing = (stats.stripFacing || 0) + 1;
      });
      merged.length = 0; merged.push(...keep);
    } else for (const s of merged) { delete s.band; delete s.bb; }
  }
  // 2. ends: key by position (5 cm) + kind + section; exactly two ends of different strips there -> a mitred joint
  const ends = new Map();
  const ek = (s, x, z) => `${s.kind}|${r(s.y, 50)}|${r(s.h, 100)}|${r(s.d, 100)}|${r(s.off, 100)}|${r(x, 20)}|${r(z, 20)}`;
  merged.forEach((s) => {
    s.mA = s.mB = null;
    for (const [e, x, z] of [["A", s.ax, s.az], ["B", s.bx, s.bz]]) { const k = ek(s, x, z); if (!ends.has(k)) ends.set(k, []); ends.get(k).push([s, e]); }
  });
  for (const list of ends.values()) {
    if (list.length !== 2 || list[0][0] === list[1][0]) continue;
    const [[s1, e1], [s2, e2]] = list, c = s1.nx * s2.nx + s1.nz * s2.nz;
    if (1 + c < 0.15) continue;                                   // a hairpin: leave both ends free
    // the mitre: each corner (back, front) = where the two strips' own offset lines meet, so every face stays in its
    // strip's plane; near-parallel strips (not merged: planes a few cm apart) keep their own square end
    const det = s1.nx * s2.nz - s1.nz * s2.nx;
    // (the roof kit's parapets: UrbIS splits one wall into faces ~1 deg apart; a "flat" joint left a 4-12 mm wedge open
    // at their outer corner: they mitre down to 0.006 deg)
    const flatLim = s1.kind === "pi" || s1.kind === "cp" ? 1e-4 : 0.05;
    if (Math.abs(det) < flatLim) { s1["m" + e1] = s2["m" + e2] = { flat: true }; stats.stripJoins++; continue; }
    const p1 = s1.ax * s1.nx + s1.az * s1.nz, p2 = s2.ax * s2.nx + s2.az * s2.nz;
    const meet = (o) => { const c1 = p1 + o, c2 = p2 + o; return [(c1 * s2.nz - c2 * s1.nz) / det, (s1.nx * c2 - s2.nx * c1) / det]; };
    const m = { back: meet(s1.off), front: meet(s1.off + s1.d) };
    // a mitre point far from the joint (very sharp turns) is worse than an end cap
    const V = e1 === "A" ? [s1.ax, s1.az] : [s1.bx, s1.bz];
    if (Math.hypot(m.front[0] - V[0], m.front[1] - V[1]) > 3 * (s1.off + s1.d) + 0.1) continue;
    s1["m" + e1] = s2["m" + e2] = m;
    stats.stripJoins++;
  }
  // 3. faces
  for (const s of merged) {
    const tx = -s.nz, tz = s.nx, y0 = s.y - s.h, y1 = s.y, n = [s.nx, 0, s.nz], col = s.col;
    const sb = STRIP_SETBACK[s.kind] ?? 0.004;
    const corner = (e) => {                                       // [back xz, front xz] at end e
      const m = s["m" + e];
      if (m && !m.flat) return [m.back, m.front];
      const sg = e === "A" ? 1 : -1, k = m ? 0 : sb, x = (e === "A" ? s.ax : s.bx) + tx * k * sg, z = (e === "A" ? s.az : s.bz) + tz * k * sg;
      return [[x + s.nx * s.off, z + s.nz * s.off], [x + s.nx * (s.off + s.d), z + s.nz * (s.off + s.d)]];
    };
    const [bA, fA] = corner("A"), [bB, fB] = corner("B");
    const P = (q, y) => [q[0], y, q[1]];
    // s.mask (the roof kit's parapets): which long faces to draw, "f"ront / "t"op / "s"offit / "b"ack (default: those
    // three + the back only when the strip stands off the wall)
    const mk = s.mask, has = (c) => (mk ? mk.includes(c) : c !== "b" || s.off > 0);
    if (has("f")) pushQuad(D, P(fA, y0), P(fB, y0), P(fB, y1), P(fA, y1), n, col);                 // front
    if (has("t")) pushQuad(D, P(bA, y1), P(fA, y1), P(fB, y1), P(bB, y1), [0, 1, 0], col);         // top
    if (has("s")) pushQuad(D, P(bA, y0), P(bB, y0), P(fB, y0), P(fA, y0), [0, -1, 0], col);        // soffit
    if (has("b")) pushQuad(D, P(bA, y0), P(bA, y1), P(bB, y1), P(bB, y0), [-s.nx, 0, -s.nz], col);   // back
    if (!s.mA) pushQuad(D, P(bA, y0), P(fA, y0), P(fA, y1), P(bA, y1), [-tx, 0, -tz], col);           // free end caps
    if (!s.mB) pushQuad(D, P(bB, y0), P(bB, y1), P(fB, y1), P(fB, y0), [tx, 0, tz], col);
  }
  stats.strips = merged.length; _dbg.strips = merged;
}

/** Push a capping beam along a 3D roof edge P0->P1 (ridge tiles, hip ribs): a square-ish section of width w
 *  and height h sitting on the edge, oriented by the edge direction. Top and both sides only.
 *  faces (claude/xmas3, rule rib-shoulders-reach-roof): the two roof faces' (upward) normals; each shoulder's lower edge
 *  then goes 2 cm INTO its own face (the face's real drop at the beam's half-width), not a fixed 0.35 h under the edge:
 *  a slope steeper than ~21 deg across the crease fell away from the fixed edge (a 50 deg roof's hip: 3.5 cm, a 45 deg
 *  gable's ridge: 8 cm), and under the floating shoulder the shaded roof read as a dark line, in dashes on the snow
 *  days (the snow layer half filling the gap). null = the fixed section as before (?xmas3=old). Exported for the row. */
// the deepest shoulder (m): a mansard curb's steep face (75-80 deg) needs 0.5-0.75 m; past it a "face" is a wall
export const RIB_DROP_MAX = 0.8;
export function beamDrops(P0, P1, w, h, faces) {
  let dx = P1[0] - P0[0], dy = P1[1] - P0[1], dz = P1[2] - P0[2];
  const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
  let sx = -dz, sz = dx; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl;
  const ux = -sz * dy, uy = sz * dx - sx * dz, uz = sx * dy;
  const hw = w / 2, lo = -h * 0.35;
  if (!faces) return [lo, lo];
  // +s side: the face whose normal leans to +s; its height across the crease = -(n.s / n.up') per metre out
  const drop = (sg) => {
    let best = null;
    for (const n of faces) { const ns = n[0] * sx + n[2] * sz, nu = n[0] * ux + n[1] * uy + n[2] * uz; if (ns * sg > 0 && nu > 0.05 && (!best || Math.abs(ns) > Math.abs(best[0]))) best = [ns, nu]; }
    return best ? Math.min(lo, -Math.min(Math.abs(best[0] / best[1]) * hw + 0.02, RIB_DROP_MAX)) : lo;
  };
  return [drop(1), drop(-1)];
}

function beam(D, P0, P1, w, h, col, end0 = "cap", end1 = "cap", faces = null) {
  let dx = P1[0] - P0[0], dy = P1[1] - P0[1], dz = P1[2] - P0[2];
  const L = Math.hypot(dx, dy, dz); if (L < 0.3) return;
  dx /= L; dy /= L; dz /= L;
  let sx = -dz, sz = dx; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl;   // horizontal, across the edge
  const ux = -sz * dy, uy = sz * dx - sx * dz, uz = sx * dy;                        // up' = s x d
  const hw = w / 2, hi = h * 0.65;
  const [loP, loN] = beamDrops(P0, P1, w, h, faces);                                 // (+s / -s shoulders' lower edges)
  // ends at a junction of non-collinear beams stop short (the apex block covers the joint): no overlapping tops
  // a free end (a gable) stops 4 mm inside the gable wall's plane: its cap was IN that plane (2.6k z-fight items on I6)
  const inset = (e) => (e === "junction" ? hw * 1.1 : e === "cap" ? 0.004 : 0);
  const i0 = inset(end0), i1 = inset(end1);
  if (L - i0 - i1 < 0.1) return;
  const Q0 = [P0[0] + dx * i0, P0[1] + dy * i0, P0[2] + dz * i0], Q1 = [P1[0] - dx * i1, P1[1] - dy * i1, P1[2] - dz * i1];
  const at = (P, a, b) => [P[0] + sx * a + ux * b, P[1] + uy * b, P[2] + sz * a + uz * b];
  // a quad with its own FLAT normal (the face's plane, wound outward from the beam's axis): no bent normals on flat faces
  const flat = (p0, p1, p2, p3, hint) => {
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p3[0] - p0[0], by = p3[1] - p0[1], bz = p3[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
    pushQuad(D, p0, p1, p2, p3, [nx, ny, nz], col);
  };
  // three faces: top, and two sloped shoulders (the bottom sits on the roof)
  const s1 = [ux * 0.6 + sx * 0.8, uy * 0.6, uz * 0.6 + sz * 0.8], s2 = [ux * 0.6 - sx * 0.8, uy * 0.6, uz * 0.6 - sz * 0.8];
  flat(at(Q0, -hw * 0.6, hi), at(Q1, -hw * 0.6, hi), at(Q1, hw * 0.6, hi), at(Q0, hw * 0.6, hi), [ux, uy, uz]);
  flat(at(Q0, hw * 0.6, hi), at(Q1, hw * 0.6, hi), at(Q1, hw, loP), at(Q0, hw, loP), s1);
  flat(at(Q0, -hw, loN), at(Q1, -hw, loN), at(Q1, -hw * 0.6, hi), at(Q0, -hw * 0.6, hi), s2);
  // end caps (a free end, a junction): the section's pentagon as two quads, facing out along the axis
  for (const [Q, sg, e] of [[Q0, -1, end0], [Q1, 1, end1]]) {
    if (e === "open") continue;
    const o = [dx * sg, dy * sg, dz * sg];
    flat(at(Q, -hw, loN), at(Q, hw, loP), at(Q, hw * 0.6, hi), at(Q, -hw * 0.6, hi), o);
  }
}

/** a small closed block over a junction of ridge / hip beams (the beams stop short of it) */
function apexBlock(D, P, w, h, dirX, dirZ, col) {
  const hw = w * 0.62, l = Math.hypot(dirX, dirZ) || 1, ax = dirX / l, az = dirZ / l;
  const A = [P[0] - ax * hw - az * hw, 0, P[2] - az * hw + ax * hw], B = [P[0] + ax * hw - az * hw, 0, P[2] + az * hw + ax * hw];
  box(D, A, B, P[1] + h * 0.65 + 0.015, h + 0.015, 2 * hw, az, -ax, col, true);
}

/** opts.kit: a façade-kit collector (viewer/facadeKit/placement.js kitCollector): every wall face is offered to it;
 *  the faces it takes go to walls.kit (a separate mesh: its material cuts the openings the kit's pieces fill, aKit =
 *  (on, arch rise)) and the result gets kit = collector.finish(). */
export function analyseBuildings(doc, buf, roads, feats, opts = {}) {
  const kit = opts.kit || null;
  // the roof kit (viewer/roofs/roofPlace.js roofCollector, docs/assets/ROOFS.md): chimney stacks, parapets, roof
  // windows, solar, flat-roof furniture as instanced pieces; null = the roofs as before (?roofs=old: box chimneys)
  const roofs = opts.roofs || null;
  const dv = new DataView(buf);
  const V = dv.getUint32(0, true), T = dv.getUint32(4, true);
  const P = new Float32Array(buf, 8, V * 3);
  const I = new Uint32Array(buf, 8 + V * 12, T * 3);

  // footprints for party-wall probes
  const fp = new Grid(25);
  doc.buildings.forEach((b, bi) => {
    const ring = b.footprint[0];
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of ring) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    fp.add(x0, z0, x1, z1, { bi, ring, x0, z0, x1, z1 });
  });
  /** Roof height of building bi above (x, z): highest roof triangle covering the point, else its eaves. */
  const roofAt = (bi, x, z) => {
    const b = doc.buildings[bi];
    let best = -Infinity;
    for (let t = b.roof.first; t < b.roof.first + b.roof.count; t++) {
      const a = I[t * 3] * 3, c = I[t * 3 + 1] * 3, d = I[t * 3 + 2] * 3;
      const ax = P[a], az = P[a + 2], bx = P[c], bz = P[c + 2], cx = P[d], cz = P[d + 2];
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-9) continue;
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, l3 = 1 - l1 - l2;
      if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
      best = Math.max(best, l1 * P[a + 1] + l2 * P[c + 1] + l3 * P[d + 1]);
    }
    return best > -Infinity ? best : (b.eaves ?? b.top);
  };
  /** the roof of building bi exactly at (x, z): the highest roof triangle there, -Infinity off its roof (the roof kit) */
  const ownRoof = (bi, x, z) => {
    const b = doc.buildings[bi];
    let best = -Infinity;
    for (let t = b.roof.first; t < b.roof.first + b.roof.count; t++) {
      const a = I[t * 3] * 3, c = I[t * 3 + 1] * 3, d = I[t * 3 + 2] * 3;
      const ax = P[a], az = P[a + 2], bx = P[c], bz = P[c + 2], cx = P[d], cz = P[d + 2];
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-9) continue;
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, l3 = 1 - l1 - l2;
      if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
      best = Math.max(best, l1 * P[a + 1] + l2 * P[c + 1] + l3 * P[d + 1]);
    }
    return best;
  };
  /** a chimney's brick (roof kit tones: 0 red-brown, 1 dark klinker, 2 orange-red, 3 yellow) from the house's wall */
  const stackTone = (style, rnd) => (style < 0.5 ? 0 : style < 1.5 ? 1 : style < 2.5 ? 3 : [0, 0, 2, 1][Math.floor(rnd * 4) % 4]);
  /** Neighbour at (x, z): its building index or -1 (largest top if several). */
  const otherAt = (x, z, bi) => {
    let best = -1;
    for (const f of fp.near(x, z)) if (f.bi !== bi && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && pip(x, z, f.ring))
      if (best < 0 || doc.buildings[f.bi].top > doc.buildings[best].top) best = f.bi;
    return best;
  };

  // road centreline segments (end nodes + PIs) for street-facing walls
  const segs = new Grid(40);
  const N = new Map(roads.nodes.map((n) => [n.id, n]));
  for (const r of roads.roads) {
    if (r.meta?.highway === "service") continue;
    const pts = [N.get(r.a), ...r.pts, N.get(r.b)];
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k];
      segs.add(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z), [a.x, a.z, b.x, b.z]);
    }
  }
  const facesStreet = (cx, cz, nx, nz) => {
    let best = Infinity;
    for (const [ax, az, bx, bz] of segs.near(cx, cz, STREET_REACH)) {
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / L2));
      const qx = ax + dx * t - cx, qz = az + dz * t - cz, d = Math.hypot(qx, qz);
      if (d < best && d > 0.5 && (qx * nx + qz * nz) / d > 0.55) best = d;
    }
    return best < STREET_REACH;
  };

  const W = { position: [], normal: [], aWall: [], aBld: [], aFN: [], aCel: [] };
  const NW = [];                       // (night round 3) the LIT windows: litHash.js NIGHT_WIN_STRIDE records
  const WK = { position: [], normal: [], aWall: [], aBld: [], aFN: [], aKit: [], aCel: [] };
  // joins2 (docs/JOINS2.md; entry.cellar === false / ?cellar=0: none): THE BASEMENT under a tall downhill plinth. Per face,
  // the wall exposed UNDER the ground-floor line where the drawn ground is highest along its foot (0.35 m out, every
  // 0.5 m): the band the shader can open cellar windows / a lower-ground floor in, never cut by the ground (aCel, m)
  const cellarOf = (f, base, u0, width, tx, tz) => {
    if (!opts.ground || opts.cellar === false || width < 1.6) return 0;
    let dd = 0, nq = 0;
    for (const { p } of f.tris) for (const q of p) { dd += q[0] * f.nx + q[2] * f.nz; nq++; }
    dd = dd / nq + 0.35;
    let hi = -Infinity;
    for (let u = 0.3; u <= width - 0.3 + 1e-6; u += 0.5) {
      const g = opts.ground(tx * (u0 + u) + f.nx * dd, tz * (u0 + u) + f.nz * dd);
      if (Number.isFinite(g) && g > hi) hi = g;
    }
    return hi === -Infinity ? 0 : Math.max(0, base - hi);
  };   // the kit's faces
  // OSM shops (features.json points kind "shop") -> a shopfront on the nearest street face
  const shops = new Grid(40);
  // opts.fronts (the street-life layer is on, viewer/streetlife/): ITS shopfronts (data/streetlife/<T>.json pois[].face:
  // centre on the wall, normal, width) replace the OSM shop points: the wall shader and the facade kit leave their
  // ground-floor openings out exactly there, and this file draws no fascia / awning of its own (the layer has them)
  const fronts = opts.fronts ? new Grid(40) : null;
  if (fronts) for (const q of opts.fronts) fronts.add(q.x, q.z, q.x, q.z, q);
  else for (const p of feats?.points || []) if (p.kind === "shop") { p.used = false; shops.add(p.x, p.z, p.x, p.z, p); }
  const PAINT = [[0.03, 0.09, 0.06], [0.2, 0.035, 0.045], [0.03, 0.05, 0.13], [0.025, 0.025, 0.025]];
  const AWNING = new Set(["cafe", "restaurant", "bar", "pub", "bakery", "ice_cream", "butcher", "greengrocer", "pastry", "chocolate"]);
  const D = { position: [], normal: [], color: [] };                             // detail geometry
  const SD = [];                                                                 // strip details, emitted mitred at the end (emitStrips)
  const BALC = opts.balcony !== false, balcPlans = [];                           // closed balconies (rule 27; ?balcony=old: open sides), every one placed in the tile
  const chimneysAt = [], buttressAt = [], apexAt = [];                                        // one stack per party wall, one buttress per spot
  const parTile = { grid: new Map() };                                                         // (claude/leafz) the parapets drawn in the tile
  const buttressQ = [];                                                                        // (claude/leafz) the candidates, the tallest per spot kept at the end
  const R = { position: [], normal: [], aRoof: [], aRoofCol: [] };
  const fitOut = opts.ground ? new Float32Array(doc.buildings.length).fill(NaN) : null;
  // BUILDING TYPES (viewer/buildingTypes.js, docs/STYLES.md): the type, wall material and garage per building from its
  // form (footprint, height, party walls, flat roof) and the commune's real period shares; aBld.z = street + 2 type +
  // 16 garage (facades.js decodes it). opts.styles === false: the generic façade for all (?styles=old)
  const cls = opts.styles === false ? null : classify(doc, P, I, (b, key) => wallStyle(hash01(key + "s"), b.height));
  const stats = { fit: {}, faces: 0, party: 0, street: 0, cornices: 0, buttresses: 0, ridges: 0, chimneys: 0, shops: 0, strips: 0, stripMerged: 0, stripJoins: 0, chimneysShared: 0 };
  // (claude/zfight, rule 34; opts.zfight === false = ?zfight=old: the UrbIS triangles as given)
  // (claude/smallfix2, rule coplanar-gap-over-overlap) the gap measured over the overlap, not at the corners (?smallfix2=old)
  const clean = opts.zfight === false ? null : coplanarCleaner({ sepOverOverlap: opts.smallfix2 !== false });
  const stepPlans = [];                                                          // (rule 34) the door steps placed in the tile (plans)
  // (claude/collide3, rule stairs-climbable) the maison de maître steps drawn in the details mesh, as walker boxes:
  // ax, az, bx, bz (the face line), nx, nz, depth, top, foot (viewer/character/stepColliders.js)
  const stepBoxes = [];
  doc.buildings.forEach((b, bi) => {
    let base = b.base, eaves = (b.eaves ?? b.top) - base;
    const key = String(b.attrs?.BU_ID ?? b.id);
    const landmark = b.attrs?._landmark;
    const rnd = hash01(key);
    // landmark towers (small footprint, tall): style 6.25 -> louvred belfry openings instead of lancets
    let ext = 0;
    if (landmark) {
      const xs = b.footprint[0].map((q) => q[0]), zs = b.footprint[0].map((q) => q[1]);
      ext = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    }
    // (a curated LOOK, data/overrides.json buildingLooks by UrbIS solid id: the wall style / roof colour a local knows,
    // checked on Street View: Le Relais Saint-Job's white render and red tiles; ?looks=old: none)
    const look = opts.looks?.[b.id.split("/").pop()];
    const btype = look?.type != null ? look.type : cls && !landmark ? cls.type[bi] : 0, bgar = look?.garage === false ? 0 : look?.garage === true ? 1 : cls && !landmark ? cls.garage[bi] : 0;   // (a curated look's type: the police school's blocks as the station's 1960s fronts; garage true: a garage door the classifier did not give)
    // (cortenbosch2) the 1990s house / the curtain wall carry their sub-look in the style's fraction (buildingTypes.js typedStyle)
    // (claude/places2) a curated render tone (buildingTypes.js renderToneStyle: Le Pigeon Noir's ochre-mustard) in the fraction
    const style = renderToneStyle((cls && typedStyle(btype, look, key)) ?? (look?.style != null ? look.style : landmark ? (ext < 11 && b.height > 16 ? 6.25 : 6) : cls ? cls.style[bi] : wallStyle(hash01(key + "s"), b.height)), btype, look);
    if (cls) { stats.types = stats.types || [0, 0, 0, 0, 0, 0, 0, 0]; stats.types[btype]++; }
    const roofStyle = hash01(key + "r") + (look?.roofTile === "concrete" ? 2 : 0);   // (cortenbosch2) + 2: concrete interlocking tiles (facades.js roofMaterial)
    // real roof colour from the orthophoto (build_roofcolors.py), else a guess from the hash
    const rc = look?.roofColor || b.roofColor || (roofStyle < 0.4 ? [0.27, 0.085, 0.05] : [0.06, 0.065, 0.075]);
    let hasStack = false;                              // (the roof kit) a gable / party-wall stack was placed for this building
    let all = [];
    for (let t = b.walls.first; t < b.walls.first + b.walls.count; t++) { const o = triOf(P, I, t); if (o) all.push(o); }
    // citydefects: a footprint edge the UrbIS wall mesh covers only in part (Av. Carsoel 13: a lone diagonal triangle across
    // the door) rebuilt as one wall from the base to its own top (viewer/wallRepair.js; opts.wallFix false = ?wallfix=old)
    if (opts.wallFix !== false && all.length) {
      const roofTris = [];                       // (holes: the recess test sees the soffits / the roof's inside)
      for (let t = b.roof.first; t < b.roof.first + b.roof.count; t++) { const o = triOf(P, I, t); if (o) roofTris.push(o); }
      const r = repairWalls(all, b.footprint[0], base0(b), { party: (x, z) => otherAt(x, z, bi) >= 0, roofs: roofTris, empty: opts.wallEmpty !== false });   // (claude/walls2: empty UrbIS edges too; ?wallempty=old: skipped)
      const n = r.edges.filter((e) => e.rebuilt).length;
      if (n) { all = r.tris; stats.wallsRebuilt = (stats.wallsRebuilt || 0) + n; }
    }
    // (census class G, rule 34) the UrbIS triangles that overlap one already kept in their plane (fans of one roof
    // polygon over each other, a wall given twice, a solid twice): cut to what is not drawn yet (viewer/coplanarClean.js)
    if (clean) all = clean(all);
    const wallTris = all.length;
    { const rt = []; for (let t = b.roof.first; t < b.roof.first + b.roof.count; t++) { const o = triOf(P, I, t); if (o) rt.push(o); } all.push(...(clean ? clean(rt) : rt)); }
    if (!all.length) { stats.solidsGone = (stats.solidsGone || 0) + 1; return; }   // (a solid wholly under another: Av. Hamoir 8's second copy)
    const smooth = smoother(all);
    // --- walls: group triangles into planar faces
    const faces = new Map();
    for (let k0 = 0; k0 < wallTris; k0++) {
      const tri = all[k0], p = tri.p, [nx, ny, nz] = tri.n;
      const h = Math.hypot(nx, nz) || 1;
      const d = (p[0][0] * nx + p[0][2] * nz) / h;
      const k = `${Math.round(Math.atan2(nz, nx) * 20)}|${Math.round(d * 4)}`;   // ~3°, 25 cm
      if (!faces.has(k)) faces.set(k, { tris: [], nx: nx / h, nz: nz / h });
      faces.get(k).tris.push({ p, n: tri.n, src: tri });
    }
    // merge faces of one plane split by the key rounding (same direction within ~3°, offset within 0.3 m,
    // touching along the face): a gable front must be ONE face so its openings are laid out once
    const fl = [...faces.values()];
    for (const f of fl) {
      const tx = -f.nz, tz = f.nx;
      let u0 = Infinity, u1 = -Infinity, dd = 0, k = 0;
      for (const { p } of f.tris) for (const q of p) { const uu = q[0] * tx + q[2] * tz; u0 = Math.min(u0, uu); u1 = Math.max(u1, uu); dd += q[0] * f.nx + q[2] * f.nz; k++; }
      f.u0 = u0; f.u1 = u1; f.d = dd / k;
    }
    for (let i = 0; i < fl.length; i++) {
      const a = fl[i]; if (a.dead) continue;
      for (let j = i + 1; j < fl.length; j++) {
        const c = fl[j]; if (c.dead) continue;
        if (a.nx * c.nx + a.nz * c.nz < 0.9985 || Math.abs(a.d - c.d) > 0.3) continue;
        if (c.u0 > a.u1 + 0.15 || a.u0 > c.u1 + 0.15) continue;
        a.tris.push(...c.tris); a.u0 = Math.min(a.u0, c.u0); a.u1 = Math.max(a.u1, c.u1); c.dead = true; j = i;   // rescan
      }
    }
    const ownRing = b.footprint[0];
    const live = fl.filter((q) => !q.dead);
    // first pass: orientation, extent, party wall, street (the second pass needs every face's: the kit gives a corner
    // house ONE front door, on its widest street face)
    for (const f of live) {
      // outward: a point 0.5 m along the normal must be outside the building's own footprint
      {
        let mx = 0, mz = 0, k = 0;
        for (const { p } of f.tris) for (const q of p) { mx += q[0]; mz += q[2]; k++; }
        mx /= k; mz /= k;
        if (pip(mx + f.nx * 0.5, mz + f.nz * 0.5, ownRing) && !pip(mx - f.nx * 0.5, mz - f.nz * 0.5, ownRing)) { f.nx = -f.nx; f.nz = -f.nz; }
      }
      const tx = -f.nz, tz = f.nx;                       // along the face, left to right seen from outside
      let u0 = Infinity, u1 = -Infinity, cx = 0, cz = 0, n = 0, top = -Infinity;
      for (const { p } of f.tris) for (const q of p) {
        const u = q[0] * tx + q[2] * tz;
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); cx += q[0]; cz += q[2]; n++; top = Math.max(top, q[1]);
      }
      cx /= n; cz /= n;
      const width = u1 - u0;
      // THE FACE'S OWN EAVES (docs/STOREYS.md): the lowest point of its top edge, sampled every 0.4 m across the face
      // (0.2 m in from its ends): a front under a pitched roof = its top, a gable = its corners. b.eaves is the lowest
      // roof vertex of the WHOLE building (a rear annex, a porch roof): it took the first floor off many fronts.
      let topMin = Infinity;
      // (only where the face rises over the building's eaves: else the max below keeps the building's)
      if (opts.storeys !== false && !landmark && top > (b.eaves ?? b.top) + 0.05) {
        const T2 = f.tris.map(({ p }) => p.map((q) => [q[0] * tx + q[2] * tz, q[1]]));
        for (let uu = u0 + 0.2; uu <= u1 - 0.2 + 1e-6; uu += 0.4) {
          let hi = -Infinity;
          for (const t of T2) for (let e = 0; e < 3; e++) {
            const A = t[e], B = t[(e + 1) % 3];
            if ((A[0] - uu) * (B[0] - uu) > 0) continue;
            const y = Math.abs(B[0] - A[0]) < 1e-6 ? Math.max(A[1], B[1]) : A[1] + (B[1] - A[1]) * (uu - A[0]) / (B[0] - A[0]);
            if (y > hi) hi = y;
          }
          if (hi > -Infinity && hi < topMin) topMin = hi;
        }
      }
      // party wall: blank below this height above base. Separate houses: the whole wall (property line);
      // parts of the same building or a landmark: only up to the neighbour's top, windows above it.
      const ob = width > 0.3 ? otherAt(cx + f.nx * PARTY_PROBE, cz + f.nz * PARTY_PROBE, bi) : -1;
      const sameBld = ob >= 0 && b.attrs?.BU_ID && doc.buildings[ob].attrs?.BU_ID === b.attrs.BU_ID;
      const partyH = ob < 0 ? 0 : (sameBld || landmark) ? Math.max(0.01, roofAt(ob, cx + f.nx * PARTY_PROBE, cz + f.nz * PARTY_PROBE) - base) : 999;
      const street = partyH < 999 && facesStreet(cx, cz, f.nx, f.nz) ? 1 : 0;
      f.pre = { tx, tz, u0, u1, cx, cz, top, width, partyH, street, topMin };
    }
    const terraced = live.some((f) => f.pre.partyH >= 999);        // (the roof kit: a house in a row)
    // the widest street face carries the front door (the kit only: the painted façade keeps a door per street face)
    let doorFace = null;
    for (const f of live) if (f.pre.street && f.pre.width >= 1.6 && (!doorFace || f.pre.width > doorFace.pre.width)) doorFace = f;
    // GROUND FIT (viewer/groundFit.js, docs/GROUND_FIT.md; ?groundfit=old: the lowest DTM point, as before): the
    // ground-floor line from the drawn ground in front of the front door; the party heights move with it
    if (opts.ground && !landmark && !opts.fitExclude?.has(key)) {
      let foot = Infinity;
      for (let k0 = 0; k0 < wallTris; k0++) for (const q of all[k0].p) foot = Math.min(foot, q[1]);
      const door = (f) => { const { bw, doorBay } = faceBays({ width: f.pre.width, rnd: Math.fround(rnd) }); return 0.55 + bw * (doorBay + 0.5); };
      const fit = fitBase(b, live, doorFace, door, opts.ground, foot, (x, z) => otherAt(x, z, bi) >= 0);
      if (fit.base !== base) {
        for (const f of live) if (f.pre.partyH > 0 && f.pre.partyH < 999) f.pre.partyH = Math.max(0.01, f.pre.partyH + base - fit.base);
        base = fit.base; eaves = (b.eaves ?? b.top) - base;
      }
      if (fitOut) fitOut[bi] = base;
      stats.fit[fit.how] = (stats.fit[fit.how] || 0) + 1;
    }
    /** (styles, docs/STYLES.md) the type's own geometry on one face, in the tile's detail mesh (no new draw call):
     *  a maison de maître's entrance steps (where the kit, which places its own, is off), the entrance canopy of the
     *  interwar / post-war fronts, the apartment blocks' balconies */
    function typeDetails(f, q) {
      const { btype, street, kitOn, width, faceEaves, base, u0, tx, tz, rnd: rq, key: kk, shopW: sw } = q;
      let dd = 0, nq = 0;
      for (const { p } of f.tris) for (const v of p) { dd += v[0] * f.nx + v[2] * f.nz; nq++; }
      dd /= nq;
      const at = (u, d = 0) => [tx * (u0 + u) + f.nx * (dd + d), 0, tz * (u0 + u) + f.nz * (dd + d)];
      const { bw, doorBay, nb } = faceBays({ width, rnd: Math.fround(rq) });
      const du = 0.55 + bw * (doorBay + 0.5);
      // the face's own wall at (u, h over the base)? (a face can hold two wings in one plane with a gap between them, or
      // stop short of the eaves on one side: no slab may cross the air)
      const T2 = f.tris.map(({ p }) => p.map((v) => [v[0] * tx + v[2] * tz - u0, v[1] - base]));
      const on = (u, hh) => T2.some(([A, B, C]) => {
        const det = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
        if (Math.abs(det) < 1e-9) return false;
        const l1 = ((B[1] - C[1]) * (u - C[0]) + (C[0] - B[0]) * (hh - C[1])) / det, l2 = ((C[1] - A[1]) * (u - C[0]) + (A[0] - C[0]) * (hh - C[1])) / det;
        return l1 >= -1e-4 && l2 >= -1e-4 && 1 - l1 - l2 >= -1e-4;
      });
      /** [a, c] cut to the runs where the wall stands at both heights (sampled every 0.25 m) */
      const runsOn = (a, c, h0, h1) => {
        const out = []; let s0 = null;
        for (let u = a; u <= c + 1e-6; u += 0.25) {
          const ok = on(u, h0) && on(u, h1);
          if (ok && s0 === null) s0 = u;
          if ((!ok || u + 0.25 > c + 1e-6) && s0 !== null) { const e = ok ? Math.min(u, c) : u - 0.25; if (e - s0 > 0.01) out.push([s0, e]); s0 = null; }
        }
        return out;
      };
      const doorHere = street && width >= 1.6 && faceEaves >= 2.8 && !(sw > 0.5);
      // (rule 34) the painted façade has a door on every street face: two parallel street faces a step apart (a recessed
      // porch, a stepped front: Homborch 10) put two flights in one place, their treads coplanar; the second is left out
      const stepPlan = btype === TYPE.MAITRE && doorHere && !kitOn ? balcPlan(at, f, du - 0.79, du + 0.79, 0, 0.51, 0.95) : null;
      if (stepPlan && opts.zfight !== false && stepPlans.some((Q) => obbHit(stepPlan, Q, -0.01))) stats.stepsShared = (stats.stepsShared || 0) + 1;
      else if (stepPlan) {
        stepPlans.push(stepPlan);
        // three 17 cm steps up to the raised door (TYPE_GRID raise 0.51 m): a landing and two treads, each lower one 2 cm
        // wider a side (no coplanar end caps), run 0.3 m into the ground
        const g = opts.ground ? opts.ground(tx * (u0 + du) + f.nx * (dd + 0.6), tz * (u0 + du) + f.nz * (dd + 0.6)) : base;
        let foot = Math.min(base, Number.isFinite(g) ? g : base) - 0.3;
        const flight = [[0.51, 0.35, 0.75], [0.34, 0.65, 0.77], [0.17, 0.95, 0.79]];
        // (claude/collide3, rule stairs-climbable; opts.stepsMore, ?collide3=old: the three) up to 3 more steps while the
        // ground in front of the lowest is more than a riser (0.21 m) under it: the three alone left a first riser up to
        // 0.4 m where the pavement lies under the ground-floor line (the walker stopped at it)
        if (opts.stepsMore && opts.ground) {
          const gA = (dist) => opts.ground(tx * (u0 + du) + f.nx * (dd + dist), tz * (u0 + du) + f.nz * (dd + dist));
          for (let j = 1; j <= 3; j++) {
            const [y0, d0] = flight.at(-1);
            if (!(base + y0 - gA(d0 + 0.15) > 0.21)) break;
            const y = y0 - 0.17, d = d0 + 0.3;
            if (!(base + y >= gA(d - 0.15) + 0.04)) break;
            flight.push([y, d, 0.79 + 0.02 * j]);
            foot = Math.min(foot, gA(d) - 0.3);
          }
        }
        for (const [y, d, hw] of flight) {
          box(D, at(du - hw), at(du + hw), base + y, base + y - foot, d, f.nx, f.nz, [0.15, 0.155, 0.16], false, opts.zfight === false);   // (rule 34) no soffits: the three are buried 0.3 m in one plane (24,900 coplanar pairs city-wide)
          const A = at(du - hw), B = at(du + hw);
          stepBoxes.push(A[0], A[2], B[0], B[2], f.nx, f.nz, d, base + y, foot);     // (claude/collide3) the same box for the walker
        }
        stats.typeSteps = (stats.typeSteps || 0) + 1;
      }
      if ((btype === TYPE.DECO || btype === TYPE.BELETAGE || btype === TYPE.BLOCK) && doorHere) {
        // a flat concrete canopy over the entrance (interwar / post-war): door width + 0.5 m, 0.7 m deep, 10 cm thick
        const sk = storeyFit(Math.fround(faceEaves), opts.storeys !== false, btype);
        const y = base + 0.72 * sk.G + 0.22, hw = btype === TYPE.BLOCK ? 1.4 : 0.85;
        if (faceEaves > 0.72 * sk.G + 1.2 && on(du - hw, y - base - 0.05) && on(du + hw, y - base - 0.05)) { box(D, at(du - hw), at(du + hw), y, 0.1, btype === TYPE.BLOCK ? 1.1 : 0.7, f.nx, f.nz, [0.5, 0.49, 0.47]); stats.canopies = (stats.canopies || 0) + 1; }
      }
      /** (rule 27) the parts of the run [a, c] where a balcony 0.16 m under to 1.0 m over its floor (y0..y1) and D0 deep
       *  is clear of every balcony already placed in the tile (an inside corner: the other face's balconies) and of
       *  building mass (its own roof over the slab there, a neighbour standing higher), 2 cm apart; 0.25 m steps */
      function balcClear(f, at, a, c, y0, y1, D0) {
        const hits = (P, list) => list.some((Q) => obbHit(P, Q, 0.02)) || wallHit(P);
        // its own building's other walls standing in the balcony's box (an inside corner's other wing); NOT a roof high
        // over it (an upper storey overhanging a loggia: the balcony stands under it) nor a lower roof (a terrace)
        const walls = [];
        for (const g of live) if (g !== f) for (const { p, n } of g.tris) {
          if (Math.abs(n[1]) > 0.3) continue;
          let ylo = Infinity, yhi = -Infinity; for (const v of p) { ylo = Math.min(ylo, v[1]); yhi = Math.max(yhi, v[1]); }
          if (yhi <= y0 + 0.01 || ylo >= y1 - 0.01) continue;
          let best = -1, A = null, B = null;
          for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const L = Math.hypot(p[i][0] - p[j][0], p[i][2] - p[j][2]); if (L > best) { best = L; A = p[i]; B = p[j]; } }
          if (best > 0.01) walls.push([A[0], A[2], B[0], B[2]]);
        }
        const wallHit = (P) => {
          for (const [ax, az, bx, bz] of walls) if (segObb(ax, az, bx, bz, P, 0.02)) return true;
          const k = Math.max(1, Math.ceil((P.c - P.a) / 0.5));                    // every <= 0.5 m, both ends
          for (let i = 0; i <= k; i++) for (const d of [0.4, D0 - 0.03]) {
            const [x, , z] = at(P.a + (P.c - P.a) * i / k, d);
            const r = ownRoof(bi, x, z); if (r > y0 + 0.12 && r < y1 + 0.5) return true;   // its own roof sloping through it
            const o = otherAt(x, z, bi); if (o >= 0 && doc.buildings[o].top > y0) return true;
          }
          return false;
        };
        const whole = balcPlan(at, f, a, c, y0, y1, D0);
        const near = balcPlans.filter((Q) => Q.y0 < y1 && y0 < Q.y1 && obbHit(whole, Q, 0.02));
        if (!near.length && !wallHit(whole)) return [[a, c]];
        const out = []; let s0 = null;
        for (let u = a; u < c - 1e-6; u += 0.25) {
          const e = Math.min(u + 0.25, c), clear = !hits(balcPlan(at, f, u, e, y0, y1, D0), near);
          if (clear && s0 === null) s0 = u;
          if ((!clear || e >= c - 1e-6) && s0 !== null) { const r = clear ? e : u; if (r - s0 >= 1.2) out.push([s0, r]); s0 = null; }
        }
        stats.balcCut = (stats.balcCut || 0) + 1; if (near.length) stats.balcCutCorner = (stats.balcCutCorner || 0) + 1;
        if (!out.length) stats.balcDropped = (stats.balcDropped || 0) + 1;
        return out;
      }
      if (btype === TYPE.BLOCK && width >= 5 && hash01(kk + "|balc") < 0.65) {
        // BALCONIES on every upper storey: a 16 cm slab 1.25 m deep and a 1.0 m parapet on its front edge (concrete,
        // white enamelled panels, frosted glass or dark metal per building), continuous along the face (60 %) or one
        // per window pair; the slab stops behind the parapet (no coplanar faces), the ends stop 0.35 m from the corners
        const sk = storeyFit(Math.fround(faceEaves), opts.storeys !== false, TYPE.BLOCK);
        const pc = [[0.42, 0.41, 0.39], [0.62, 0.62, 0.6], [0.3, 0.36, 0.37], [0.06, 0.062, 0.066]][Math.floor(hash01(kk + "|par") * 4)];
        const cont = hash01(kk + "|cont") < 0.6;
        const spans = cont ? [[0.35, width - 0.35]] : [];
        if (!cont) for (let i = 0; i < nb; i += 2) spans.push([0.55 + bw * i + 0.15, Math.min(0.55 + bw * Math.min(i + 2, nb) - 0.15, width - 0.35)]);
        const D0 = 1.25, PT = 0.06, SC = [0.4, 0.39, 0.37];
        for (let fl = 1; fl < 40; fl++) {
          const y = sk.G + (fl - 1) * sk.S;                     // the storey's floor over the ground-floor line
          if (y + 2.2 > faceEaves) break;
          const runs = spans.flatMap(([a0, c0]) => runsOn(a0, c0, y - 0.1, y + 1.05)).filter(([a, c]) => c - a >= 1.2);
          if (!BALC) {
            // (?balcony=old) open at the sides: slab + front parapet only (census class B)
            for (const [a, c] of runs) {
              box(D, at(a), at(c), base + y, 0.16, D0 - PT, f.nx, f.nz, SC);                                   // slab
              box(D, at(a, D0 - PT), at(c, D0 - PT), base + y + 1.0, 1.16, PT, f.nx, f.nz, pc, true);           // parapet
              stats.balconies = (stats.balconies || 0) + 1;
            }
            continue;
          }
          // closed (rule 27): each run cut to where it is clear of other balconies and walls, then runs that touch
          // side by side (gap < 2 panels) chained into one balcony with ONE shared divider between them
          const ok = runs.flatMap(([a, c]) => balcClear(f, at, a, c, base + y - 0.16, base + y + 1.0, D0)).sort((p, q) => p[0] - q[0]);
          for (let i = 0; i < ok.length; ) {
            let j = i; const mids = [];
            while (j + 1 < ok.length && ok[j + 1][0] - ok[j][1] < 2 * PT + 0.05) { mids.push((ok[j][1] + ok[j + 1][0]) / 2); j++; }
            const a = ok[i][0], c = ok[j][1];
            balcony(D, f, at, tx, tz, a, c, mids, base + y, D0, PT, pc, SC);
            balcPlans.push(balcPlan(at, f, a, c, base + y - 0.16, base + y + 1.0, D0));
            stats.balconies = (stats.balconies || 0) + 1; stats.balcDividers = (stats.balcDividers || 0) + mids.length;
            i = j + 1;
          }
        }
      }
    }
    for (const f of live) {
      const { tx, tz, u0, u1, cx, cz, top, width, topMin } = f.pre;
      let { partyH, street } = f.pre;
      const shed = !!look?.shed && !landmark && partyH < 999;                       // (a curated retail box: SHED_PARTY)
      if (shed) { partyH = SHED_PARTY; street = 0; stats.shedFaces = (stats.shedFaces || 0) + 1; }
      // landmarks: windows sized to each wall's own top (a church's LoD2 walls stop low; drums and towers are separate faces);
      // houses: the face's own eaves line, never under the building's (?storeys=old: the building's lowest roof point)
      const faceEaves = landmark ? top - base : Number.isFinite(topMin) ? Math.max(eaves, topMin - base) : eaves;
      const party = partyH > 0 ? 1 : 0;
      stats.faces++; stats.party += party; stats.street += street;
      // shopfront: an unused shop point inside this building (or up to 6 m in front of the face), within the face's span
      let shopU = 0, shopW = 0;
      if (fronts && !landmark) {
        // every street-life front on this wall plane (within 0.6 m of it, facing the same way, inside its span):
        // one slot for all of them (the face carries one shop span), from the first one's left to the last one's right
        let lo = Infinity, hi = -Infinity;
        for (const q of fronts.near(cx, cz, width / 2 + 8)) {
          if (q.nx * f.nx + q.nz * f.nz < 0.8) continue;
          if (Math.abs((q.x - cx) * f.nx + (q.z - cz) * f.nz) > 0.6) continue;
          const uu = q.x * tx + q.z * tz;
          if (uu < u0 - 0.5 || uu > u1 + 0.5) continue;
          lo = Math.min(lo, uu - q.w / 2 - 0.1); hi = Math.max(hi, uu + q.w / 2 + 0.1);
        }
        lo = Math.max(lo, u0); hi = Math.min(hi, u1);
        if (hi - lo > 0.5) { shopU = (lo + hi) / 2 - u0; shopW = Math.min(hi - lo, 9.9); stats.shops++; }
      } else if (street && !landmark && width > 3.2) {
        let best = null;
        for (const sp of shops.near(cx, cz, width / 2 + 12)) {
          if (sp.used) continue;
          const dp = (sp.x - cx) * f.nx + (sp.z - cz) * f.nz, uu = sp.x * tx + sp.z * tz;
          if (uu < u0 - 1 || uu > u1 + 1) continue;
          if (!(dp > 0 && dp < 6) && !(dp <= 0 && dp > -14 && pip(sp.x, sp.z, ownRing))) continue;
          if (!best || Math.abs(dp) < best.d) best = { sp, d: Math.abs(dp), uu };
        }
        if (best) {
          best.sp.used = true;
          const sw = Math.min(width - 0.8, 6.5), paint = Math.floor(hash01(best.sp.id) * 4);
          const uc = Math.min(Math.max(best.uu, u0 + sw / 2 + 0.4), u1 - sw / 2 - 0.4);
          shopU = uc - u0; shopW = sw + 10 * paint;
          // fascia board and (food / drink shops) a canopy, as geometry
          const ox = cx - tx * ((cx * tx + cz * tz) - uc), oz = cz - tz * ((cx * tx + cz * tz) - uc);   // face point at u = uc
          const fa = [ox - tx * (sw / 2 + 0.15), 0, oz - tz * (sw / 2 + 0.15)], fb = [ox + tx * (sw / 2 + 0.15), 0, oz + tz * (sw / 2 + 0.15)];
          const pc = PAINT[paint];
          box(D, fa, fb, base + 3.5, 0.55, 0.12, f.nx, f.nz, pc);
          const kind = best.sp.tags?.shop || best.sp.tags?.amenity;
          if (AWNING.has(kind)) {
            const ac = hash01(best.sp.id + "a") < 0.5 ? [0.45, 0.06, 0.05] : [0.6, 0.55, 0.42];
            box(D, fa, fb, base + 2.95, 0.07, 1.25, f.nx, f.nz, ac);
            box(D, [fa[0] + f.nx * 1.2, 0, fa[2] + f.nz * 1.2], [fb[0] + f.nx * 1.2, 0, fb[2] + f.nz * 1.2], base + 2.95, 0.28, 0.05, f.nx, f.nz, ac);   // valance
          }
          stats.shops++;
        }
      }
      // (claude/carrefour) a retail box's front is the shop kit's own (its curated width / place): no painted span on its wall
      if (shed) { shopU = 0; shopW = 0; }

      // ---- detail geometry: cornices along the eaves, buttresses on landmarks
      const faceH = top - base;
      if ((partyH < 999 || shed) && width > 1.2 && faceH > 3) {
        const seen = new Set();
        for (const { p } of f.tris) for (let e = 0; e < 3; e++) {
          const A = p[e], B = p[(e + 1) % 3];
          if (Math.abs(A[1] - B[1]) > 0.05 || Math.abs(A[1] - top) > 0.08) continue;     // horizontal edge at the face top
          const L = Math.hypot(B[0] - A[0], B[2] - A[2]);
          const key = [A[0], A[2], B[0], B[2]].map((v) => Math.round(v * 20)).sort().join();
          if (L < 0.6 || seen.has(key)) continue;
          seen.add(key);
          const col = landmark ? [0.5, 0.47, 0.42] : style >= 3 ? [0.6, 0.58, 0.54] : [0.52, 0.5, 0.46];
          if (shed) {
            // (claude/carrefour) the retail box: a thin dark metal coping, no moulding
            addStrip(SD, "cu", A, B, top + 0.01, 0.14, 0.05, f.nx, f.nz, [0.06, 0.062, 0.065]);
          } else if (btype === TYPE.NINETIES) {
            // (cortenbosch2) the 1990s house: a fascia board over a 35 cm soffit (cream-painted / dark-stained timber, grey
            // fibre-cement: the style's code, buildingTypes.js typedStyle), no moulding
            const fc = [[0.62, 0.58, 0.48], [0.075, 0.05, 0.035], [0.36, 0.365, 0.36], [0.2, 0.1, 0.048]][Math.floor(typedCode(style) % 12 / 3)] || [0.62, 0.58, 0.48];
            addStrip(SD, "cu", A, B, top - 0.02, 0.2, 0.36, f.nx, f.nz, fc);
          } else if (btype === TYPE.CURTAIN) {
            // (cortenbosch2) the curtain wall: a thin metal coping in the grid's colour
            const gc = [[0.26, 0.035, 0.05], [0.07, 0.072, 0.078], [0.5, 0.51, 0.52], [0.04, 0.09, 0.06]][typedCode(style) % 4];
            addStrip(SD, "cu", A, B, top + 0.01, 0.16, 0.06, f.nx, f.nz, gc);
          } else if (btype === TYPE.DECO || btype === TYPE.BELETAGE || btype === TYPE.BLOCK) {
            // (styles) interwar / post-war fronts: no classical cornice, a plain projecting coping band (a concrete
            // edge on the blocks)
            const cc = btype === TYPE.BLOCK ? [0.44, 0.43, 0.41] : btype === TYPE.DECO ? [0.62, 0.6, 0.56] : [0.5, 0.49, 0.47];
            addStrip(SD, "cu", A, B, top - 0.02, btype === TYPE.BLOCK ? 0.3 : 0.18, btype === TYPE.DECO ? 0.1 : 0.06, f.nx, f.nz, cc);
          } else if (btype === TYPE.MAITRE) {
            // (styles) the maison de maître's heavy cornice: a deep corona over a frieze course
            addStrip(SD, "cu", A, B, top - 0.02, 0.2, 0.34, f.nx, f.nz, col);
            addStrip(SD, "cl", A, B, top - 0.22, 0.14, 0.16, f.nx, f.nz, col.map((c) => c * 0.93));
          } else {
          // two-step moulding: a deep top course and a shallower one under it
          addStrip(SD, "cu", A, B, top - 0.02, 0.16, landmark ? 0.32 : 0.22, f.nx, f.nz, col);
          addStrip(SD, "cl", A, B, top - 0.18, 0.12, landmark ? 0.18 : 0.12, f.nx, f.nz, col.map((c) => c * 0.93));
          }
          stats.cornices++;
        }
      }
      if (landmark && partyH < 999 && width >= 4 && faceH >= 5 && faceH <= 16) {    // nave and aisles, not towers or drums
        const nbL = Math.max(1, Math.floor(width / 3.6 + 0.5)), bwL = width / nbL;
        let q0 = f.tris[0].p[0];
        const uq = q0[0] * tx + q0[2] * tz - u0;
        for (let k = 0; k <= nbL; k++) {
          const uu = Math.min(width - 0.35, Math.max(0.35, k * bwL)) - uq;
          const cxk = q0[0] + tx * uu, czk = q0[2] + tz * uu;
          const hw = 0.4, A = [cxk - tx * hw, 0, czk - tz * hw], B = [cxk + tx * hw, 0, czk + tz * hw];
          const h1 = base + faceH * 0.55, h2 = base + faceH * 0.85;
          // one buttress per spot (two faces of one wall would both put one there: overlapping boxes)
          // (claude/leafz, rule one-buttress-per-spot) whatever their heights: two faces of one wall plane with different
          // tops (a nave face and a lower face, Rue Baron Guillaume Van Hamme 56) put two boxes there 2.6 m apart in
          // height, their sides coplanar from the foot up; the tallest is kept (placed after the tile's faces).
          // ?leafz=old: a second one when the tops differ by >= 1 m
          const fn = f.nx, fz = f.nz, bb = base;
          const emitB = () => {
            box(D, A, B, h1, h1 - bb + 0.3, 0.55, fn, fz, [0.5, 0.47, 0.41]);      // lower stage, deep
            box(D, A, B, h1 + 0.12, 0.12, 0.62, fn, fz, [0.44, 0.42, 0.38]);         // weathering cap
            box(D, A, B, h2, h2 - h1 - 0.12, 0.32, fn, fz, [0.52, 0.49, 0.43]);      // upper stage, set back, on the cap
            stats.buttresses++;
          };
          if (opts.leafz !== false) { buttressQ.push({ x: cxk, z: czk, top: h2, emit: emitB }); continue; }
          if (buttressAt.some(([x, z, y]) => Math.hypot(x - cxk, z - czk) < 0.9 && Math.abs(y - h1) < 1)) continue;
          buttressAt.push([cxk, czk, h1]);
          emitB();
        }
      }
      // chimney stacks: Brussels terraces put them on the party walls, at the highest point of the gable
      // (the roof kit: the same rule as kit pieces, plus a stack on ~40 % of the gables of houses with no neighbour)
      // (a gable stack: one per house at most, only on houses with no party wall (villas, detached), 45 %)
      if (roofs && !landmark && faceH > 5 && width > 3 && (partyH >= 999 ? hash01(key + "c" + Math.round(cx) + Math.round(cz)) < 0.7
        : partyH === 0 && !hasStack && !terraced && width < 14 && hash01(key + "g") < 0.45)) {
        let hq = null;
        for (const { p } of f.tris) for (const q of p) if (!hq || q[1] > hq[1]) hq = q;
        if (hq && hq[1] - base > eaves + 0.8) {
          const uq = hq[0] * tx + hq[2] * tz;
          const um = Math.min(Math.max(uq, u0 + 0.8), u1 - 0.8) - uq;
          const ob = partyH >= 999 ? otherAt(hq[0] + f.nx * PARTY_PROBE, hq[2] + f.nz * PARTY_PROBE, bi) : -1;
          const st = roofs.gableChimney({ key, x: hq[0] + tx * um, z: hq[2] + tz * um, tx, tz, nx: f.nx, nz: f.nz, top: hq[1], party: partyH >= 999,
            roofAt: (x, z) => ownRoof(bi, x, z), otherRoof: ob >= 0 ? (x, z) => ownRoof(ob, x, z) : null, tone: stackTone(style, rnd) });
          if (st) stats.chimneys++;
          hasStack = true;
        }
      } else if (!roofs && !landmark && partyH >= 999 && faceH > 5 && width > 3 && hash01(key + "c" + Math.round(cx) + Math.round(cz)) < 0.7) {
        let hq = null;
        for (const { p } of f.tris) for (const q of p) if (!hq || q[1] > hq[1]) hq = q;
        if (hq && hq[1] - base > eaves + 0.8) {                                     // only on a real gable (pitched roof)
          const uq = hq[0] * tx + hq[2] * tz;
          const um = Math.min(Math.max(uq, u0 + 0.8), u1 - 0.8) - uq;              // keep the stack on the wall
          const cxq = hq[0] + tx * um, czq = hq[2] + tz * um;
          const hw = 0.45, A = [cxq - tx * hw, 0, czq - tz * hw], B = [cxq + tx * hw, 0, czq + tz * hw];
          const top = hq[1] + 1.1, brick = style <= 2 ? [0.2, 0.085, 0.055] : [0.24, 0.11, 0.07];
          // straddles the party wall (half on each side); both neighbours would build it: the first one does, closed
          const shared = chimneysAt.some(([x, z]) => Math.hypot(x - cxq, z - czq) < 1.0);
          if (shared) stats.chimneysShared++;
          else chimneysAt.push([cxq, czq, top]);
          if (!shared) {
          const A2 = [A[0] + f.nx * 0.3, 0, A[2] + f.nz * 0.3], B2 = [B[0] + f.nx * 0.3, 0, B[2] + f.nz * 0.3];
          box(D, A2, B2, top, 2.4, 0.6, -f.nx, -f.nz, brick, true);
          const cA = [A2[0] - tx * 0.06 + f.nx * 0.06, 0, A2[2] - tz * 0.06 + f.nz * 0.06];
          const cB = [B2[0] + tx * 0.06 + f.nx * 0.06, 0, B2[2] + tz * 0.06 + f.nz * 0.06];
          box(D, cA, cB, top + 0.1, 0.14, 0.72, -f.nx, -f.nz, [0.42, 0.41, 0.39], true);   // stone cap
          for (const k of [-0.2, 0.2]) {                                            // two clay pots
            const px = cxq + tx * k - f.nx * 0.0, pz = czq + tz * k - f.nz * 0.0;
            box(D, [px - tx * 0.09, 0, pz - tz * 0.09], [px + tx * 0.09, 0, pz + tz * 0.09], top + 0.42, 0.32, 0.18, f.nx, f.nz, [0.33, 0.13, 0.07], true);
          }
          stats.chimneys++;
          }
        }
      }
      // (shops2, a curated look's bayScale [s, nx, nz]: the face facing (nx, nz) lays its painted window grid out in u x s,
      // so a narrow front gets the window count it really has: Le Relais Saint-Job's corner, 4.2 m, has TWO first-floor
      // windows where the grid's 2.6 m bays give one; the kit and the type's details stay off that face, the shop span
      // and the lit-window lights follow the scale; ?looks=old: none)
      const bsl = look?.bayScale, bs = bsl && f.nx * bsl[1] + f.nz * bsl[2] > 0.85 ? bsl[0] : 1;
      // the façade kit takes this face? (street faces of eligible buildings, every opening on the wall)
      const k = kit && bs === 1 && !shed ? kit.face({ key, building: b, doorFace: f === doorFace, wallStyle: style, type: btype, garage: bgar, landmark: !!landmark, rnd, width, eaves: faceEaves, eavesBld: landmark ? top - base : eaves, partyH, street, roofAt: (x, z) => roofAt(bi, x, z),
        shopU, shopW, base, top, nx: f.nx, nz: f.nz, tx, tz, u0, tris: f.tris }) : null;
      const T = k?.on ? WK : W;
      // (ground fit) the painted façade has a door on EVERY street face: one whose door bay stands off the ground (a
      // second street face along a slope, a gable over a falling garden) or under it gets the window instead
      let streetA = street;
      if (opts.ground && street && !k?.on && !landmark) {
        const { bw, doorBay } = faceBays({ width: width * bs, rnd: Math.fround(rnd) }), du = (0.55 + bw * (doorBay + 0.5)) / bs;
        let dd = 0, nq = 0;
        for (const { p } of f.tris) for (const q of p) { dd += q[0] * f.nx + q[2] * f.nz; nq++; }
        dd = dd / nq + 0.35;
        const gd = opts.ground(tx * (u0 + du) + f.nx * dd, tz * (u0 + du) + f.nz * dd);
        if (Number.isFinite(gd) && Math.abs(gd - base) > 0.25) { streetA = 0; stats.doorsOff = (stats.doorsOff || 0) + 1; }
      }
      const cel = !landmark && !shed && partyH < 999 ? cellarOf(f, base, u0, width, tx, tz) : 0;
      if (cel > 1.5) { stats.cellarFaces = (stats.cellarFaces || 0) + 1; if (cel > 2.4) stats.lowerGround = (stats.lowerGround || 0) + 1; }
      if (cls && btype && !shed && partyH < 999 && bs === 1) typeDetails(f, { btype, street: streetA, kitOn: !!k?.on, width, faceEaves, base, u0, tx, tz, rnd, key, shopW });
      for (const { p, n: nn, src } of f.tris) for (const q of p) {
        T.aCel.push(cel);
        T.position.push(q[0], q[1], q[2]);
        const sn = src ? smooth(src, q) : nn;
        T.normal.push(sn[0], sn[1], sn[2]);
        T.aWall.push((q[0] * tx + q[2] * tz - u0) * bs, width * bs, q[1] - base, faceEaves);
        T.aBld.push(style, partyH, cls ? streetA + 2 * btype + 16 * bgar : streetA, rnd);
        T.aFN.push(f.nx, f.nz, shopU * bs, bs === 1 ? shopW : (shopW % 10) * bs + 10 * Math.floor(shopW / 10));   // outward normal (xz), shopfront centre / width + 10 * paint
        if (T === WK) WK.aKit.push(1, k.rise, k.doorless, k.french);
      }
      // (night round 3, docs/NIGHT_HOOKUP.md step 6) this face's LIT windows, the shader's own hash (litHash.js): the
      // night pool's window lights and the ground light map's window spill
      if (!landmark && !shed && partyH < 999) {
        let dd = 0, nq = 0;
        for (const { p } of f.tris) for (const q of p) { dd += q[0] * f.nx + q[2] * f.nz; nq++; }
        const fr = Math.fround;
        litWindows({ width: fr(width * bs), eaves: fr(faceEaves), partyH: fr(partyH), street: T === WK ? (streetA && !k.doorless ? 1 : 0) : streetA, rnd: fr(rnd), landmark: false, type: btype, garage: bgar,
          shop: fr(bs === 1 ? shopW : (shopW % 10) * bs + 10 * Math.floor(shopW / 10)), shopU: fr(shopU * bs), fit: opts.storeys !== false, u0, tx, tz, nx: f.nx, nz: f.nz, dd: dd / nq, base, us: bs }, NW);
      }
    }
    // --- the roof kit (docs/assets/ROOFS.md): the building's roofs -> parapets, chimneys, solar, roof windows, furniture
    if (roofs && !landmark) {
      const ring = b.footprint[0];
      let fa = 0;
      for (let k = 0; k < ring.length; k++) { const [x0, z0] = ring[k], [x1, z1] = ring[(k + 1) % ring.length]; fa += (x0 * z1 - x1 * z0) / 2; }
      const np = roofs.parapets.length;
      roofs.building({ key, rnd, height: b.height, base, eaves, landmark: !!landmark, style, roofTris: all.slice(wallTris), footArea: Math.abs(fa),
        hasStack, roofTop: b.top, tone: stackTone(style, rnd), roofColor: rc,
        streetNormals: live.filter((f) => f.pre.street).map((f) => [f.nx, f.nz]),
        roofAt: (x, z) => ownRoof(bi, x, z),
        otherTop: (x, z) => { const ob = otherAt(x, z, bi); return ob >= 0 ? ownRoof(ob, x, z) : -Infinity; } });
      // the parapets of its flat roofs: the outer face continues the wall below it (the wall material, aWall.w < 0 = a
      // parapet: no windows, no blind-wall marks), the inner face (the membrane dressed up it) and the coping as strips
      // (claude/leafz, rule one-parapet-per-edge) ONE parapet per stretch of edge: two flat regions of one building over
      // the same edge (UrbIS gives a flat roof twice, 5 cm apart: Rue Gabrielle 48) each put a parapet on it, two outer
      // faces in the wall's plane and two inner faces / copings over each other. The longest is kept; a shorter one keeps
      // only what the kept ones do not cover (>= 0.6 m). ?leafz=old: every region's own
      const parList = opts.leafz === false ? roofs.parapets.slice(np) : oneParapetPerEdge(roofs.parapets.slice(np), stats, parTile);
      for (const q of parList) {
        const { A, B, nx, nz, h, t } = q;
        const y = (A[1] + B[1]) / 2;
        let face = null, rises = false;
        const ua = A[0] * -nz + A[2] * nx, ub = B[0] * -nz + B[2] * nx, uLo = Math.min(ua, ub) + 0.05, uHi = Math.max(ua, ub) - 0.05;
        for (const f of live) {
          if (f.nx * nx + f.nz * nz < 0.985) continue;
          const pd = f.tris[0].p[0][0] * f.nx + f.tris[0].p[0][2] * f.nz;
          if (Math.abs(A[0] * f.nx + A[2] * f.nz - pd) > 0.2) continue;
          // the building's own wall goes on up in this plane over the edge (a gable, a higher part): no parapet there
          for (const { p } of f.tris) {
            const q = p.map((v) => [v[0] * -nz + v[2] * nx, v[1]]);
            for (let j = 0; j <= 6 && !rises; j++) {
              const u = uLo + (uHi - uLo) * j / 6;
              // the triangle's top at u (its edges crossing the vertical line u)
              for (let e = 0; e < 3; e++) {
                const [u0, y0] = q[e], [u1, y1] = q[(e + 1) % 3];
                if ((u0 - u) * (u1 - u) > 0 || Math.abs(u1 - u0) < 1e-6) continue;
                if (y0 + (y1 - y0) * (u - u0) / (u1 - u0) > y + 0.08) { rises = true; break; }
              }
            }
            if (rises) break;
          }
          if (!face && Math.abs(f.pre.top - y) < 0.3) face = f;
        }
        if (rises) continue;
        // an END where a slope of the same building comes down (its eaves board / gutter / ridge beam end there) or one
        // of its walls rises over the edge (the parapet's end would lie in that wall's plane): stop 30 cm short
        const conflict = (Q) => {
          for (let k2 = 0; k2 < all.length; k2++) {
            const tri = all[k2], wall = k2 < wallTris;
            if (!wall && tri.n[1] > 0.97) continue;
            if (!tri.p.some((v) => Math.abs(v[0] - Q[0]) < 0.06 && Math.abs(v[2] - Q[2]) < 0.06)) continue;
            // a wall triangle at that corner reaching over the edge (anywhere: a sloping wall top rises away from the
            // corner), or a sloping roof triangle meeting the corner
            if (wall ? tri.p.some((v) => v[1] > Q[1] + 0.08) : tri.p.some((v) => Math.abs(v[1] - Q[1]) < 0.6)) return true;
          }
          return false;
        };
        const L0 = Math.hypot(B[0] - A[0], B[2] - A[2]), ex = (B[0] - A[0]) / L0, ez = (B[2] - A[2]) / L0;
        const cA = conflict(A), cB = conflict(B);
        if (L0 - (cA ? 0.3 : 0) - (cB ? 0.3 : 0) < 0.6) continue;
        if (cA) q.A = [A[0] + ex * 0.3, A[1] + (B[1] - A[1]) * 0.3 / L0, A[2] + ez * 0.3];
        if (cB) q.B = [B[0] - ex * 0.3, B[1] - (B[1] - A[1]) * 0.3 / L0, B[2] - ez * 0.3];
        emitParapet(q);
      }
    }
    function emitParapet(q) {
      {
        const { A, B, nx, nz, h, t } = q;
        const y = (A[1] + B[1]) / 2;
        let face = null;
        for (const f of live) {
          if (f.nx * nx + f.nz * nz < 0.985) continue;
          const pd = f.tris[0].p[0][0] * f.nx + f.tris[0].p[0][2] * f.nz;
          if (Math.abs(A[0] * f.nx + A[2] * f.nz - pd) > 0.2) continue;
          if (Math.abs(f.pre.top - y) < 0.3) { face = f; break; }
        }
        const tx = -nz, tz = nx, u0 = face ? face.pre.u0 : 0, fw = face ? face.pre.width : Math.hypot(B[0] - A[0], B[2] - A[2]);
        const fstyle = style;
        const quadW = [[A[0], A[1], A[2]], [B[0], B[1], B[2]], [B[0], B[1] + h, B[2]], [A[0], A[1] + h, A[2]]];
        const ux = quadW[1][0] - quadW[0][0], uz = quadW[1][2] - quadW[0][2];
        // wound so its geometric normal faces (nx, nz) (as pushQuad): (B - A) x (B + up - A) . n = h (ux nz - uz nx)
        const ord = ux * nz - uz * nx >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
        for (const i of ord) {
          const v = quadW[i];
          W.position.push(v[0], v[1], v[2]); W.normal.push(nx, 0, nz);
          W.aWall.push(v[0] * tx + v[2] * tz - u0, fw, v[1] - base, -Math.max(eaves, 0.01));
          W.aBld.push(fstyle, 0, 0, rnd); W.aFN.push(nx, nz, 0, 0); W.aCel.push(0);
        }
        const top = Math.max(A[1], B[1]) + h, inner = [rc[0] * 0.85, rc[1] * 0.85, rc[2] * 0.85];
        const cope = q.cope < 0.5 ? [0.44, 0.45, 0.46] : q.cope < 0.65 ? [0.38, 0.37, 0.34] : q.cope < 0.8 ? [0.085, 0.09, 0.095] : [0.06, 0.063, 0.068];
        // (down to 2 cm under the LOWER end: a flat roof's edge may fall a little along its length; JOINS)
        addStrip(SD, "pi", A, B, top, top - Math.min(A[1], B[1]) + 0.02, t, nx, nz, inner, -t).mask = "b";
        addStrip(SD, "cp", A, B, top + 0.05, 0.05, t + 0.06, nx, nz, cope, -(t + 0.03)).mask = "ftsb";
        stats.parapets = (stats.parapets || 0) + 1;
        if (opts.leafz !== false) parapetDrawn(parTile, q);
      }
    }
    // --- ridge tiles and hip ribs: convex roof edges shared by two roof faces that meet at > 12°
    {
      const edges = new Map(), kv = (q) => `${Math.round(q[0] * 50)},${Math.round(q[1] * 50)},${Math.round(q[2] * 50)}`;
      for (let k = wallTris; k < all.length; k++) {
        const tri = all[k];
        for (let e = 0; e < 3; e++) {
          const A = tri.p[e], B = tri.p[(e + 1) % 3], ka = kv(A), kb = kv(B);
          const key = ka < kb ? ka + "|" + kb : kb + "|" + ka;
          if (!edges.has(key)) edges.set(key, []);
          edges.get(key).push({ tri, A, B, C: tri.p[(e + 2) % 3] });
        }
      }
      const capCol = landmark ? [0.47, 0.45, 0.4] : [rc[0] * 0.72, rc[1] * 0.72, rc[2] * 0.72];
      const beams = [];
      for (const list of edges.values()) {
        // eaves: a roof edge with no other roof face, horizontal, the low edge of a pitched slope ->
        // the roof oversails the wall by 30 cm, with a zinc gutter under its lip
        if (list.length === 1 && !landmark) {
          const { tri, A, B, C } = list[0], n = tri.n[1] < 0 ? tri.n.map((v) => -v) : tri.n;
          if (n[1] > 0.2 && n[1] < 0.97 && Math.abs(A[1] - B[1]) < 0.05 && C[1] > A[1] + 0.3) {
            const hl = Math.hypot(n[0], n[2]) || 1, ox = n[0] / hl, oz = n[2] / hl;   // downhill, outward
            addStrip(SD, "eb", A, B, A[1] + 0.03, 0.1, 0.32, ox, oz, [rc[0] * 0.8, rc[1] * 0.8, rc[2] * 0.8]);
            addStrip(SD, "gu", A, B, A[1] - 0.05, 0.12, 0.13, ox, oz, [0.2, 0.205, 0.21], 0.26);    // the gutter, 26 cm out (weathered zinc)
            stats.eaves = (stats.eaves || 0) + 1;
          }
          continue;
        }
        if (list.length !== 2) continue;
        const [e1, e2] = list, up = (n) => (n[1] < 0 ? n.map((v) => -v) : n), n1 = up(e1.tri.n), n2 = up(e2.tri.n);
        if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] > 0.978) continue;               // coplanar-ish
        if (n1[1] < 0.15 || n2[1] < 0.15) continue;                                         // not a roof slope
        const C = e2.C, A = e1.A;                                                           // convex: e2's far corner below e1's plane
        if ((C[0] - A[0]) * n1[0] + (C[1] - A[1]) * n1[1] + (C[2] - A[2]) * n1[2] > -0.02) continue;
        beams.push([e1.A, e1.B, [n1, n2]]);                                                // (claude/xmas3: its two faces, rib-shoulders-reach-roof)
        stats.ridges++;
      }
      // (rule strip-square-to-edge, claude/facades5) one ridge line, one beam: overlapping roof fans (UrbIS) give the
      // same ridge as two collinear edges with different ends (8.0 m and 6.4 m from one corner, Chaussée d'Alsemberg
      // 739): two beams in one place, their tops and sides coplanar. Collinear overlapping beams become their union.
      if (opts.stripFit !== false) for (let i = 0; i < beams.length; i++) for (let j = i + 1; j < beams.length; j++) {
        const [P, Q] = beams[i], [R, S] = beams[j];
        const d = [Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]], L = Math.hypot(...d); if (L < 1e-6) continue;
        const u = d.map((c) => c / L);
        const off = (X) => { const w = [X[0] - P[0], X[1] - P[1], X[2] - P[2]], t = w[0] * u[0] + w[1] * u[1] + w[2] * u[2]; return [t, Math.hypot(w[0] - u[0] * t, w[1] - u[1] * t, w[2] - u[2] * t)]; };
        const [tr, dr] = off(R), [ts, ds] = off(S);
        if (dr > 0.02 || ds > 0.02) continue;                                              // not on P -> Q's line
        if (Math.min(Math.max(tr, ts), L) - Math.max(Math.min(tr, ts), 0) < 0.05) continue; // no common span
        const pts = [[0, P], [L, Q], [tr, R], [ts, S]].sort((a, b) => a[0] - b[0]);
        beams[i] = [pts[0][1], pts[3][1], beams[i][2]]; beams.splice(j, 1); j = i;                   // the union; look again from i
        stats.ridgeDup = (stats.ridgeDup || 0) + 1;
      }
      // the beams' ends: shared by two collinear beams = open (one continuous ridge), by a junction = stop short + an
      // apex block, free = an end cap
      const ends = new Map();
      for (const [P, Q] of beams) for (const [X, Y] of [[P, Q], [Q, P]]) { const k = kv(X); if (!ends.has(k)) ends.set(k, []); ends.get(k).push([X, Y]); }
      const kind = (X) => {
        const l = ends.get(kv(X));
        if (l.length === 1) return "cap";
        if (l.length === 2) {
          const d = l.map(([a, b]) => { const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(...v) || 1; return v.map((c) => c / n); });
          if (d[0][0] * d[1][0] + d[0][1] * d[1][1] + d[0][2] * d[1][2] < -0.995) return "open";
        }
        return "junction";
      };
      const w = landmark ? 0.34 : 0.26, h = landmark ? 0.2 : 0.14;
      for (const [P, Q, F] of beams) {
        const faces = opts.xmas3 === false ? null : F;                                   // (?xmas3=old: the fixed section)
        beam(D, P, Q, w, h, capCol, kind(P), kind(Q), faces);
        if (_dbg.ribs) _dbg.ribs.push({ P, Q, F, w, h, drops: beamDrops(P, Q, w, h, faces) });
      }
      for (const l of ends.values()) if (l.length >= 2 && kind(l[0][0]) === "junction") {
        const [X, Y] = l[0];
        if (apexAt.some((q) => Math.hypot(q[0] - X[0], q[1] - X[1], q[2] - X[2]) < w)) continue;     // one block per junction
        apexAt.push(X);
        apexBlock(D, X, w, h, Y[0] - X[0], Y[2] - X[2], capCol);
      }
    }
    // --- roofs: slope-aligned coordinates, smoothed shading normals, real colour
    // (the roof kit: a flat roof's (u, v) run along the footprint's longest side: the membrane's rolls and seams follow it)
    let fc = 1, fs = 0;
    if (roofs) {
      const ring = b.footprint[0];
      let best = 0;
      for (let k = 0; k < ring.length; k++) {
        const [x0, z0] = ring[k], [x1, z1] = ring[(k + 1) % ring.length], L = Math.hypot(x1 - x0, z1 - z0);
        if (L > best) { best = L; fc = (x1 - x0) / L; fs = (z1 - z0) / L; }
      }
    }
    for (let k = wallTris; k < all.length; k++) {
      const tri = all[k], p = tri.p;
      const [nx, ny, nz] = tri.n;
      const flat = ny > 0.97 ? 1 : 0;
      const h = Math.hypot(nx, nz) || 1, dx = nx / h, dz = nz / h;   // downhill, horizontal
      for (const q of p) {
        R.position.push(q[0], q[1], q[2]);
        // citydefects (owner image 59, ?roofflat=old): a flat roof's triangles keep their FACE normal; the 32 deg crease
        // smoothing averaged them with a slightly pitched neighbour (a parapet cap, a gutter strip): 16 % of I6's flat-roof
        // triangles carried normals 1-30 deg off the plane, broad light / dark bands across the roof under a low sun
        const sn = flat && opts.roofFlat !== false ? tri.n : smooth(tri, q);
        R.normal.push(sn[0], sn[1], sn[2]);
        R.aRoofCol.push(rc[0], rc[1], rc[2]);
        if (flat) R.aRoof.push(q[0] * fc + q[2] * fs, -q[0] * fs + q[2] * fc, 1, roofStyle);
        else R.aRoof.push(q[0] * -dz + q[2] * dx, (q[0] * dx + q[2] * dz) / Math.max(ny, 0.2), 0, roofStyle);
      }
    }
  });
  // (claude/leafz, rule one-buttress-per-spot) one buttress a spot (0.9 m), the tallest
  { const kept = []; for (const q of buttressQ.sort((a, b) => b.top - a.top)) { if (kept.some((k) => Math.hypot(k.x - q.x, k.z - q.z) < 0.9)) { stats.buttressShared = (stats.buttressShared || 0) + 1; continue; } kept.push(q); q.emit(); } }
  emitStrips(D, SD, stats, opts.stripFit !== false, opts.leafz !== false);
  if (clean) stats.coplanar = { cut: clean.stats.cut, dropped: clean.stats.dropped, pieces: clean.stats.pieces, m2: Math.round(clean.stats.m2) };
  const f32 = (a) => new Float32Array(a);
  return {
    walls: { position: f32(W.position), normal: f32(W.normal), aWall: f32(W.aWall), aBld: f32(W.aBld), aFN: f32(W.aFN), aCel: f32(W.aCel),
      kit: kit ? { position: f32(WK.position), normal: f32(WK.normal), aWall: f32(WK.aWall), aBld: f32(WK.aBld), aFN: f32(WK.aFN), aKit: f32(WK.aKit), aCel: f32(WK.aCel) } : null,
      nightWindows: f32(NW) },        // (night round 3) the lit windows (litHash.js NIGHT_WIN_STRIDE)
    kit: kit ? kit.finish() : null,
    roofKit: roofs ? roofs.finish() : null,
    details: { position: f32(D.position), normal: f32(D.normal), aCol: f32(D.color) },
    roofs: { position: f32(R.position), normal: f32(R.normal), aRoof: f32(R.aRoof), aRoofCol: f32(R.aRoofCol) },
    stats: { ...stats, triangles: T, vertices: V },
    fit: fitOut,                       // the ground-floor line per building (NaN: kept), opts.ground only
    steps: f32(stepBoxes),             // (claude/collide3) the maison de maître steps as walker boxes (9 floats each)
  };
}

// ---------------------------------------------------------------- materials

