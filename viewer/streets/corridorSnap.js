// THE OSM CENTRE LINE KEPT OUT OF THE BUILDINGS (claude/drive5, rules centre-line-drawn, centre-line-corridor,
// car-ways-open; docs/DRIVECHECK.md round 5). Plain JS, no three.js: the tile worker (viewer/tileData.js, before the
// road stage), the drive check and the gate row run it.
//
// The drive census of 2026-12-05 counted 54 places where the car meets a DRAWN BUILDING; 33 of them an OSM centre line
// alone over unmeasured ground. Three causes, three fixes, all on the tile's road network (roads.json) before anything
// reads it:
//   1. THE PI POLYGON IS NOT THE ROAD (rule centre-line-drawn). roads.json holds a road as its points of intersection
//      (pipeline/build_roads.py pis_from_polyline: the OSM line simplified, a radius per corner); the road engine draws
//      an ALIGNMENT through them (vendor/roads/roadAlignment.js fitAlignment: tangents + arcs that cut every corner, by
//      R (sec(D/2) - 1): 10 m at a right-angled 25 m bend). The carriageway test (viewer/streets/carriageway.js, the OSM
//      band where nothing is measured: gardens, trees, props, the census's centre line) walked the PI polygon: on the
//      corner's outside, through the houses there. roads.centreArcs (set here): those tests walk the drawn alignment
//      (roadArc below); C5 Rue de la Magnanerie, D5 Rue Rittweger, E8 / D9 Rue de la Cueillette, J4 Av. du Vert Chasseur.
//   2. A STALE OSM LINE (rule centre-line-corridor). The tiles' roads.json comes from the OSM extract of 2026-11-04 with
//      the dual carriageways collapsed (pipeline/dual.py moves shared nodes onto the centre line): some lines run 5-25 m
//      off the real street, through the block (F4 Av. du Manoir, F1 Rue Vanderkindere from Av. Albert's collapsed node,
//      E6 Ch. de Saint-Job, B7 Rue des Trois Rois, F6 Rue Geleytsbeek; today's OSM has them clear of every footprint).
//      A residential / living street whose drawn alignment takes a car body into a building footprint for a stretch is
//      moved, on that stretch only, into the open corridor: a smooth lateral offset (dynamic programming over stations
//      1 m apart and offsets 0.5 m apart, at most 0.5 m sideways per metre) with the whole carriageway width clear of
//      every footprint, preferring the MEASURED carriageway (UrbIS roadway / tram road / parking) where one is in reach,
//      then unmeasured open ground, then a measured pavement; junction nodes stay where they are, the stretch blends
//      back into the old line. Buildings are never moved or dropped.
//   3. A WAY NO CAR CAN TAKE (rule car-ways-open). An OSM car way tagged tunnel=building_passage (we build no passage
//      through a building: E3 Square Coghen's two porches), or one whose stretch inside the footprints leaves no corridor
//      a car fits (F1 Carre Cassimans: a 1.5-2 m alley between the house rows, residential in OSM), leaves the car graph
//      (meta.carOff; carriageway.js notDriven: no band, no traffic lane, no census path). It is still drawn as it was. A
//      driven road that this cuts off from the network it belonged to leaves too (carOff "island": no car stranded on a
//      piece nobody can reach).
// ?drive5=old (entry.drive5 false): none of it (the PI polygon, the stale lines, the passages driven).
import { fitAlignment, sampleAlignment } from "../../vendor/roads/roadAlignment.js";
import { ROAD_TYPES } from "../../vendor/roads/roadCrossSection.js";

export const SNAP_HIGHWAYS = new Set(["residential", "living_street", "unclassified"]);
export const CAR_HALF = 1.1;          // m: the car body's half width (0.9) + 0.2, the "body in a building" test
export const MAX_OFF = 25;            // m: how far sideways a stretch may move
export const OFF_STEP = 0.25;         // m: the lateral grid
export const SLOPE = 0.5;             // m sideways per m along, at most (one grid step per station)
const STATION = OFF_STEP / SLOPE;      // m between stations (0.5: one lateral step a station at most)
export const BLEND = 50;              // m: the stretch is extended by this on both sides (blends back to the old line)
const MASK = 0.5;                     // m: the footprint / class rasters' cell
const EDGE = 4;                       // m: a stretch this near the tile's edge is left (the neighbour's buildings unknown)
// lateral costs per station (a sample across the carriageway): the measured carriageway 0, unmeasured ground 3, a
// measured non-carriageway surface (pavement, median, square) 6, a footprint / unknown ground: no
const COST_UNMEASURED = 3, COST_OTHER = 6, COST_OFF = 0.1, COST_STEP = 0.3;
const CARRIAGE = new Set([0, 1, 3]);   // viewer/surfaces.js SURF_CLASS roadway, tram road, parking

/** a road's drawn centre line: the engine's alignment through its PIs (vendor fitAlignment, the radii as authored),
 *  sampled every `step` m -> [[x, z], ...]; the PI polygon itself where the fit fails */
export function roadArc(r, N, step = 2) {
  const P = [N.get(r.a), ...(r.pts || []), N.get(r.b)].filter(Boolean);
  if (P.length < 2) return [];
  // (a straight road and the fallback polygon sampled at the same step: a caller that tests the points (the census walk,
  // drivecheck's measured / unmeasured split) must see the middle of a long straight road, not only its two ends)
  const dense = () => { const out = [[P[0].x, P[0].z]]; for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], m = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step)); for (let t = 1; t <= m; t++) out.push([a.x + ((b.x - a.x) * t) / m, a.z + ((b.z - a.z) * t) / m]); } return out; };
  if (P.length === 2) return dense();
  try {
    const al = fitAlignment(P.map((p) => ({ x: p.x, z: p.z, r: p.r })), { defaultRadius: ROAD_TYPES[r.type]?.radius ?? 25 });
    if (!(al.length > 0)) throw new Error("empty");
    const s = sampleAlignment(al, 0, al.length, { maxStep: step });
    const out = Array.from(s.x, (x, i) => [x, s.z[i]]);
    return out.length >= 2 ? out : P.map((p) => [p.x, p.z]);
  } catch { return P.map((p) => [p.x, p.z]); }
}

/** a raster of the tile (+ pad): rings filled even-odd per item, value v (later items win) */
function raster(bounds, pad) {
  const x0 = bounds.x0 - pad, z0 = bounds.z0 - pad, nx = Math.ceil((bounds.x1 - bounds.x0 + 2 * pad) / MASK), nz = Math.ceil((bounds.z1 - bounds.z0 + 2 * pad) / MASK);
  const g = new Uint8Array(nx * nz).fill(255);
  const fill = (rings, v) => {
    let zMin = Infinity, zMax = -Infinity;
    for (const ring of rings) for (const p of ring) { if (p[1] < zMin) zMin = p[1]; if (p[1] > zMax) zMax = p[1]; }
    const j0 = Math.max(0, Math.floor((zMin - z0) / MASK)), j1 = Math.min(nz - 1, Math.floor((zMax - z0) / MASK));
    for (let j = j0; j <= j1; j++) {
      const zc = z0 + (j + 0.5) * MASK, xs = [];
      for (const ring of rings) for (let k = 0, m = ring.length - 1; k < ring.length; m = k++) {
        const [ax, az] = ring[m], [bx, bz] = ring[k];
        if ((az > zc) !== (bz > zc)) xs.push(ax + ((zc - az) * (bx - ax)) / (bz - az));
      }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil((xs[q] - x0) / MASK - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[q + 1] - x0) / MASK - 0.5));
        for (let i = i0; i <= i1; i++) g[j * nx + i] = v;
      }
    }
  };
  const at = (x, z) => { const i = Math.floor((x - x0) / MASK), j = Math.floor((z - z0) / MASK); return i >= 0 && j >= 0 && i < nx && j < nz ? g[j * nx + i] : 254; };
  return { fill, at };
}

/** the corridor tests of one tile: inBuilding(x, z) (the UrbIS footprints, every ring), cls(x, z) (the measured
 *  street surfaces' class, -1 none), inside(x, z) (in the tile, EDGE m in) */
export function corridorTests({ bDoc, surf, bounds }) {
  const B = raster(bounds, 0);
  for (const b of bDoc?.buildings || []) if (b.footprint?.length && b.footprint[0]?.length >= 3) B.fill(b.footprint, 1);
  const S = surf?.surfaces?.length ? raster(bounds, 0) : null;
  // (the carriageway classes last: where a surface overlaps a pavement, the carriageway wins, as the drawn street does)
  if (S) for (const pass of [false, true]) for (const s of surf.surfaces) if (CARRIAGE.has(s.c) === pass && s.rings?.length) S.fill(s.rings, s.c);
  const inside = (x, z) => x >= bounds.x0 + EDGE && x < bounds.x1 - EDGE && z >= bounds.z0 + EDGE && z < bounds.z1 - EDGE;
  return {
    inBuilding: (x, z) => B.at(x, z) === 1,
    cls: (x, z) => { if (!S) return -1; const v = S.at(x, z); return v >= 200 ? -1 : v; },
    inside,
  };
}

/** stations every STATION m along an arc: { x, z, nx, nz } (n = the left normal of the travel direction) */
function stations(arc) {
  const out = [];
  for (let k = 1; k < arc.length; k++) {
    const [ax, az] = arc[k - 1], [bx, bz] = arc[k], L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L, n = Math.max(1, Math.round(L / STATION));
    for (let j = 0; j < n; j++) out.push({ x: ax + (bx - ax) * j / n, z: az + (bz - az) * j / n, nx: uz, nz: -ux });
  }
  const [lx, lz] = arc[arc.length - 1], q = out[out.length - 1];
  if (q) out.push({ x: lx, z: lz, nx: q.nx, nz: q.nz });
  return out;
}

const circumradius = (a, b, c) => {
  const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
  const cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return cross < 1e-9 ? Infinity : (ab * bc * ca) / (2 * cross);
};
function simplify(P, tol) {
  if (P.length <= 2) return P.slice();
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1;
  const st = [[0, P.length - 1]];
  while (st.length) {
    const [i, j] = st.pop(), [ax, az] = P[i], [bx, bz] = P[j], L = Math.hypot(bx - ax, bz - az) || 1e-9;
    let best = -1, bd = tol;
    for (let k = i + 1; k < j; k++) { const d = Math.abs((bx - ax) * (az - P[k][1]) - (ax - P[k][0]) * (bz - az)) / L; if (d > bd) { bd = d; best = k; } }
    if (best >= 0) { keep[best] = 1; st.push([i, best], [best, j]); }
  }
  return P.filter((_, k) => keep[k]);
}

/** the carriageway half width the corridor must hold clear (the road's own stack, 1.2 .. 3 m a side) */
function clearHalf(r) {
  const sum = (a) => (a || []).filter((l) => l.type === "driving" || l.type === "bike" || l.type === "bus").reduce((s, l) => s + (+l.width || 0), 0);
  const t = r.lanes?.left || r.lanes?.right ? r.lanes : ROAD_TYPES[r.type] || ROAD_TYPES.local;
  const h = Math.max(sum(t.left), sum(t.right), ((+t.center?.width || 0) / 2) + Math.max(sum(t.left), sum(t.right)) / 2);
  return Math.min(3, Math.max(1.2, h || 1.5));
}

/** the body of station s at lateral offset o: in a building (true) */
const bodyIn = (T, s, o, half = CAR_HALF) => [0, half, -half].some((w) => T.inBuilding(s.x + s.nx * (o + w), s.z + s.nz * (o + w)));

/**
 * The tile's road network, in place: centre-line arcs on, stale stretches into the open corridor, passages / narrow
 * alleys / islands off the car graph. T = corridorTests(...). Returns the report { snapped: [...], off: [...], stats }.
 */
export function fixCentreLines(roads, T, { notDriven = null } = {}) {
  const N = new Map((roads?.nodes || []).map((n) => [n.id, n]));
  const report = { snapped: [], off: [], left: [], stats: { roads: 0, bad: 0, snapped: 0, passages: 0, narrow: 0, islands: 0 } };
  roads.centreArcs = true;
  const deg = new Map();
  for (const r of roads.roads || []) for (const id of [r.a, r.b]) deg.set(id, (deg.get(id) || 0) + 1);
  const driven = (r) => !(notDriven ? notDriven(r.meta) : false);
  const before = components(roads.roads.filter(driven));
  // (a continuation node (two roads of one OSM way, degree 2) standing in a footprint, F6 Rue Geleytsbeek: both its
  // roads end there, so neither stretch could leave the building; it moves first to the nearest spot within MAX_OFF / 2
  // where a car body is clear all round, the open ground or the measured carriageway, then the stretches are fitted)
  const byNode = new Map();
  for (const r of roads.roads || []) for (const id of [r.a, r.b]) { if (!byNode.has(id)) byNode.set(id, []); byNode.get(id).push(r); }
  for (const [id, rs] of byNode) {
    const n = N.get(id);
    if (rs.length !== 2 || !n || !T.inside(n.x, n.z) || rs.some((r) => !driven(r) || !SNAP_HIGHWAYS.has(r.meta?.highway) || r.meta?.bridge || r.meta?.tunnel) || rs[0].meta?.osm !== rs[1].meta?.osm) continue;
    const clear = (x, z) => T.inside(x, z) && [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].every(([dx, dz]) => !T.inBuilding(x + dx, z + dz));
    if (clear(n.x, n.z)) continue;
    let best = null;
    for (let rr = 0.5; rr <= MAX_OFF / 2 && !best; rr += 0.5) for (let a = 0; a < 32; a++) {
      const x = n.x + Math.cos(a * Math.PI / 16) * rr, z = n.z + Math.sin(a * Math.PI / 16) * rr;
      if (clear(x, z) && (!best || (CARRIAGE.has(T.cls(x, z)) && !CARRIAGE.has(T.cls(best[0], best[1]))))) best = [x, z];
    }
    if (!best) continue;
    report.nodes = (report.nodes || []).concat({ id, from: [n.x, n.z], to: [+best[0].toFixed(2), +best[1].toFixed(2)] });
    n.x = +best[0].toFixed(2); n.z = +best[1].toFixed(2);
    report.stats.nodes = (report.stats.nodes || 0) + 1;
  }
  for (const r of roads.roads || []) {
    const hw = r.meta?.highway;
    if (!driven(r)) continue;
    // 3a. a building passage we do not build: off the car graph (it stays drawn)
    if (r.meta?.tunnel === "building_passage") { r.meta.carOff = "passage"; report.off.push({ id: r.id, why: "passage" }); report.stats.passages++; continue; }
    if (!SNAP_HIGHWAYS.has(hw) || r.meta?.bridge || r.meta?.tunnel) continue;
    report.stats.roads++;
    const arc = roadArc(r, N, 1), S = stations(arc);
    if (S.length < 3) continue;
    const bad = S.map((s) => T.inside(s.x, s.z) && bodyIn(T, s, 0));
    const nBad = bad.reduce((a, b) => a + b, 0);
    if (nBad < 8) continue;      // (4 m of line: a graze of the body's edge (D6 Rue Francois Vervloet, 3 m) moved 5 m of street over 100 m for nothing the census or the drawn road missed)
    report.stats.bad++;
    const b0 = bad.indexOf(true), b1 = bad.lastIndexOf(true);
    const bl = Math.round(BLEND / STATION), w0 = Math.max(0, b0 - bl), w1 = Math.min(S.length - 1, b1 + bl);
    // (a stretch reaching the tile's edge: the buildings past it are the neighbour's: left as it is)
    const skip = (why) => { report.stats[why] = (report.stats[why] || 0) + 1; report.left.push({ id: r.id, why, bad: nBad, x: +S[(b0 + b1) >> 1].x.toFixed(1), z: +S[(b0 + b1) >> 1].z.toFixed(1) }); };
    if (!S.slice(b0, b1 + 1).every((s) => T.inside(s.x, s.z))) { skip("edge"); continue; }
    // (the line where UrbIS measures the carriageway under it: the street IS there, only narrower than a car between the
    // footprints (an alley between two house rows, Carre Cassimans): never moved off its measured street; a dead end of
    // that kind is no car way (3b), a through street is left as it is)
    let onCarr = 0; for (let i = b0; i <= b1; i++) if (bad[i] && CARRIAGE.has(T.cls(S[i].x, S[i].z))) onCarr++;
    const deadEnd = deg.get(r.a) === 1 || deg.get(r.b) === 1;
    if (onCarr >= 0.5 * nBad) {
      if (deadEnd && nBad >= 4) { r.meta.carOff = "narrow"; report.off.push({ id: r.id, why: "narrow", m: nBad }); report.stats.narrow++; }
      else skip("measured");
      continue;
    }
    const half = clearHalf(r);
    const freeA = w0 === 0 && deg.get(r.a) === 1, freeB = w1 === S.length - 1 && deg.get(r.b) === 1;
    const sol = corridorDP(S.slice(w0, w1 + 1), T, half, freeA, freeB);
    if (!sol) continue;
    // 3b. no corridor a car fits along the stretch (an alley between two house rows, a dead end): off the car graph
    if (sol.blocked >= 4 && deadEnd) { r.meta.carOff = "narrow"; report.off.push({ id: r.id, why: "narrow", m: sol.blocked }); report.stats.narrow++; continue; }
    if (!sol.off) { skip("noCorridor"); continue; }
    const maxShift = Math.max(...sol.off.map(Math.abs));
    if (maxShift < 0.25) { skip("noShift"); continue; }
    // the moved line: the road's own PIs outside the stretch kept as they are (their radii too), the offset stations
    // inside simplified to PIs as the pipeline makes them (vertices on the line, the corner radius from the three
    // points, clamped to the road type's); the offsets smoothed as far as the house clearance allows (the widest running
    // mean whose line and lanes are as clear as the light 2 m one's: a jagged corridor line made slalom lanes, roadsim D6 2026-12-05)
    const A = N.get(r.a), B = N.get(r.b), rmax = ROAD_TYPES[r.type]?.radius ?? 25;
    const near = (p) => { let b = Infinity, bi = 0; for (let i = 0; i < S.length; i++) { const q = (S[i].x - p.x) ** 2 + (S[i].z - p.z) ** 2; if (q < b) { b = q; bi = i; } } return bi; };
    const own = (r.pts || []).map((p) => ({ p, i: near(p) }));
    const build = (off) => {
      const W = []; for (let i = w0; i <= w1; i++) W.push([S[i].x + S[i].nx * off[i - w0], S[i].z + S[i].nz * off[i - w0]]);
      if (w1 === S.length - 1 && !freeB) W.push([B.x, B.z]);     // (stations stop short of the road's end; a free end moves with them)
      const V = simplify(W, 0.3);
      const nA = freeA ? { ...A, x: +V[0][0].toFixed(2), z: +V[0][1].toFixed(2) } : A, nB = freeB && w1 === S.length - 1 ? { ...B, x: +V[V.length - 1][0].toFixed(2), z: +V[V.length - 1][1].toFixed(2) } : B;
      const mid = V.slice(w0 === 0 ? 1 : 0, w1 === S.length - 1 ? -1 : V.length).map(([x, z]) => ({ x, z, r: null }));
      const L = [nA, ...own.filter((o) => o.i < w0).map((o) => o.p), ...mid, ...own.filter((o) => o.i > w1).map((o) => o.p), nB];
      const pts = [];
      for (let k = 1; k + 1 < L.length; k++) { const q = L[k]; pts.push(q.r != null ? q : { x: +q.x.toFixed(2), z: +q.z.toFixed(2), r: +Math.max(6, Math.min(rmax, circumradius([L[k - 1].x, L[k - 1].z], [q.x, q.z], [L[k + 1].x, L[k + 1].z]))).toFixed(2) }); }
      const NN = new Map([[r.a, nA], [r.b, nB]]);
      const S2 = stations(roadArc({ ...r, pts }, NN, 1));
      // (after: the car body on the line; wide: the traffic lanes' cars beside it, the road's half width + 0.9 m)
      const wide = S2.reduce((a, s) => a + (T.inside(s.x, s.z) && [half, -half, half + 0.9, -half - 0.9].some((w) => T.inBuilding(s.x + s.nx * w, s.z + s.nz * w)) ? 1 : 0), 0);
      return { pts, nA, nB, after: S2.reduce((a, s) => a + (T.inside(s.x, s.z) && bodyIn(T, s, 0) ? 1 : 0), 0), wide };
    };
    const smooth = (off, w, passes) => { let o = off; for (let p = 0; p < passes; p++) { const h = w >> 1, n = o.length, q = o.slice(); for (let i = 0; i < n; i++) { const hh = Math.min(h, i, n - 1 - i); let t = 0; for (let j = i - hh; j <= i + hh; j++) t += o[j]; q[i] = t / (2 * hh + 1); } o = q; } return o; };
    const base = build(smooth(sol.off, 5, 1));
    let pick = base;
    for (const [w, passes] of [[61, 2], [31, 2], [11, 1]]) { const c = build(smooth(sol.off, w, passes)); if (c.after <= base.after && c.wide <= base.wide) { pick = c; break; } }
    const { pts, nA, nB, after } = pick;
    if (after >= nBad) { skip("noGain"); continue; }
    report.snapped.push({ id: r.id, osm: r.meta?.osm, name: (r.meta?.name || "").split(" - ")[0], bad: nBad, after, maxShift: +maxShift.toFixed(1), x: +S[(b0 + b1) >> 1].x.toFixed(1), z: +S[(b0 + b1) >> 1].z.toFixed(1) });
    report.stats.snapped++;
    r.pts = pts;
    (r.meta ??= {}).corridor = { shift: +maxShift.toFixed(1), bad: nBad, after };
    if (freeA) { A.x = nA.x; A.z = nA.z; }
    if (freeB) { B.x = nB.x; B.z = nB.z; }
  }
  // 3c. a driven road the passages / alleys cut off from the network it was part of: off too (no car stranded); of the
  // pieces a component falls into, the longest stays
  const left = roads.roads.filter(driven).filter((r) => !r.meta?.carOff), after = components(left);
  const len = new Map(left.map((r) => { const P = [N.get(r.a), ...(r.pts || []), N.get(r.b)].filter(Boolean); let L = 0; for (let k = 1; k < P.length; k++) L += Math.hypot(P[k].x - P[k - 1].x, P[k].z - P[k - 1].z); return [r.id, L]; }));
  for (const comp of before.list) {
    const parts = new Map();
    for (const id of comp) { const c = after.of.get(id); if (c != null) parts.set(c, (parts.get(c) || 0) + len.get(id)); }
    if (parts.size < 2) continue;
    const keep = [...parts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    for (const r of left) if (comp.has(r.id) && after.of.get(r.id) !== keep) { r.meta.carOff = "island"; report.off.push({ id: r.id, why: "island" }); report.stats.islands++; }
  }
  return report;
}

/** connected components of roads (through shared nodes): { of: road id -> component, list: [Set of road ids] } */
function components(list) {
  const byNode = new Map();
  for (const r of list) for (const n of [r.a, r.b]) { if (!byNode.has(n)) byNode.set(n, []); byNode.get(n).push(r); }
  const of = new Map(), sets = [];
  for (const r of list) {
    if (of.has(r.id)) continue;
    const c = sets.length, set = new Set(), st = [r];
    of.set(r.id, c);
    while (st.length) { const q = st.pop(); set.add(q.id); for (const n of [q.a, q.b]) for (const o of byNode.get(n) || []) if (!of.has(o.id)) { of.set(o.id, c); st.push(o); } }
    sets.push(set);
  }
  return { of, list: sets };
}

/** the corridor through stations S: one offset per station (OFF_STEP grid, at most one step per station), the whole
 *  half width clear of the footprints, cheapest on the measured carriageway. Ends held at 0 unless free. ->
 *  { off: [m], blocked: stations with no clear offset reachable } */
function corridorDP(S, T, half, freeA, freeB) {
  const K = Math.round(MAX_OFF / OFF_STEP), W = 2 * K + 1, n = S.length;
  // (feasible: the car body, CAR_HALF + 0.2 a side, clear of the footprints and in the tile; the road's own half width
  // beyond it a cost per sample in a footprint, so a narrow street between two facades keeps its line)
  const body = CAR_HALF + 0.2, ws = [];
  for (let w = -half; w <= half + 1e-6; w += Math.min(0.6, half)) ws.push(w);
  // (and the outer lanes' cars: half + 0.9 m a side, soft too: a line that holds the car body clear but puts the lane
  // beside it into the facade, E6 Ch. de Saint-Job, is not the corridor)
  ws.push(-half - 0.9, half + 0.9);
  for (const w of [-body, body]) if (!ws.some((v) => Math.abs(v - w) < 0.05)) ws.push(w);
  const INF = 1e9, HARD = 500;     // (a station with the body in a footprint: possible, at a price: the path always exists)
  const cost = new Float64Array(n * W);
  let blocked = 0;
  for (let i = 0; i < n; i++) {
    const s = S[i]; let any = false;
    for (let k = 0; k < W; k++) {
      const o = (k - K) * OFF_STEP;
      let c = COST_OFF * Math.abs(o), ok = true;
      for (const w of ws) {
        const x = s.x + s.nx * (o + w), z = s.z + s.nz * (o + w);
        const hard = Math.abs(w) <= body + 1e-6;
        if (!T.inside(x, z)) { if (hard) { ok = false; break; } c += COST_OTHER; continue; }
        if (T.inBuilding(x, z)) { if (hard) { ok = false; break; } c += 2 * COST_OTHER; continue; }
        const q = T.cls(x, z);
        c += (q < 0 ? COST_UNMEASURED : CARRIAGE.has(q) ? 0 : COST_OTHER) / ws.length;
      }
      cost[i * W + k] = ok ? c : HARD + c;
      if (ok) any = true;
    }
    if (!any) blocked++;
  }
  if (blocked) return { off: null, blocked };
  // (the ends: held on the old line where a junction / continuation is; a blocked end costs, never impossible)
  const D = new Float64Array(n * W).fill(INF), from = new Int16Array(n * W);
  for (let k = 0; k < W; k++) if (freeA || k === K) D[k] = cost[k];
  for (let i = 1; i < n; i++) for (let k = 0; k < W; k++) {
    const c = cost[i * W + k];
    let best = INF, bk = -1;
    for (let d = -1; d <= 1; d++) { const kk = k + d; if (kk < 0 || kk >= W) continue; const v = D[(i - 1) * W + kk] + COST_STEP * Math.abs(d); if (v < best) { best = v; bk = kk; } }
    if (bk < 0 || best >= INF) continue;
    D[i * W + k] = best + c; from[i * W + k] = bk;
  }
  let kEnd = -1, bestEnd = INF;
  for (let k = 0; k < W; k++) { if (!freeB && k !== K) continue; if (D[(n - 1) * W + k] < bestEnd) { bestEnd = D[(n - 1) * W + k]; kEnd = k; } }
  if (kEnd < 0) return { off: null, blocked: 0 };
  const off = new Array(n);
  for (let i = n - 1, k = kEnd; i >= 0; i--) { off[i] = (k - K) * OFF_STEP; k = i ? from[i * W + k] : k; }
  return { off, blocked: 0 };
}
