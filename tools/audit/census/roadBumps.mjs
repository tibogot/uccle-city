// CENSUS: SHARP BUMPS ALONG THE ROADS (claude/nodefix 2026-12-04, owner playtest 2026-11-18 "Rue du Repos (and others):
// weird sharp bumps in the road"; rule road-profile-follows-ground, gate row `roadbumps`).
//
// Every tile is built by the tile worker's own code in node (viewer/tileData.js through the gate tile cache), then every
// OSM road centre line a car drives (data/tiles/<T>/roads.json: not footways / paths / steps / cycleways / tracks) is
// walked at STEP = 0.5 m inside the tile on the DRAWN road top (the road parts asphalt / square: the up-facing triangles,
// the layer nearest the one before; no paint decal), with the bare DTM under it (the tile's 1 m UrbIS DTM, d.orig).
// A walk is cut where no road is drawn, at a jump > 0.5 m between samples (a layer change: deck, tunnel) and near a road
// bridge / tunnel (OSM bridge / tunnel ways).
//   bump   the drawn top's curvature over a 1 m and a 2 m base (y[k] - mean(y[k-b], y[k+b])) over BUMP (5 cm) that
//          the DTM does not have (|drawn - DTM| over BUMP_DIFF 4 cm): a hump / dip / ridge made by the build, not the
//          ground. Grouped along the walk (3 m) into PLACES: metres, the worst curvature (cm), the drawn-minus-DTM
//          offset there, the cause: `kerb` (a raised class (sidewalk / square / island) under the centre line: a
//          kerb-height step in the road), `grid` (the 6 m street height field), `engine` (no measured street), `data`
//          (the DTM has the bump too: |DTM curvature| >= BUMP: a real hump if an OSM traffic_calming node is within 4 m,
//          else a DTM artefact)
//   step   a jump between two samples 0.5 m apart over STEP_MAX (6 cm) that the DTM does not have (same base)
//
//   node --import ./tools/road_audit/register.mjs tools/audit/census/roadBumps.mjs [--all | T ...] [--fine] (?roadcell=1: the 3 m street cell) [--quiet]
//        [--worst N] [--out FILE] [--max places=N,steps=M] [--street NAME] (only that street, every sample printed to --out)
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { runTiles, cli, at, ROOT, imp, json } from "./lib_street.mjs";

const c = cli();
const { CHILD, OUT, JOBS, WORST } = c;
const OLD = c.flag("--old"), FINE = c.flag("--fine"), QUIET = c.flag("--quiet"), MAX = c.opt("--max", null), STREET = c.opt("--street", null);
const TILES = c.TILES;
export const STEP = 0.5, BUMP = 0.05, BUMP_DIFF = 0.04, STEP_MAX = 0.06, LAYER_JUMP = 0.5, GROUP = 3;
const NOT_DRIVEN = new Set(["footway", "path", "cycleway", "steps", "pedestrian", "bridleway", "track", "corridor", "platform", "construction", "proposed"]);

if (!CHILD) {
  if (!TILES.length) { console.error("usage: roadBumps.mjs [--all | T ...] [--fine] [--max places=N]"); process.exit(2); }
  const res = await runTiles(new URL(import.meta.url), TILES, { jobs: JOBS || 1, extra: [...(OLD ? ["--old"] : []), ...(FINE ? ["--fine"] : []), ...(STREET ? ["--street", STREET] : [])], log: !QUIET });
  const sum = {}, places = [], samples = [];
  for (const r of res) {
    if (r.error) continue;
    for (const [k, v] of Object.entries(r.counts)) sum[k] = (sum[k] || 0) + v;
    for (const p of r.places) places.push({ tile: r.tile, ...p });
    if (r.samples) samples.push(...r.samples.map((s) => ({ tile: r.tile, ...s })));
  }
  places.sort((a, b) => b.worst - a.worst);
  const byCause = {}; for (const p of places) byCause[p.cause] = (byCause[p.cause] || 0) + 1;
  const byStreet = {}; for (const p of places) byStreet[p.street] = (byStreet[p.street] || 0) + 1;
  console.log(`road bumps${OLD ? " (old)" : ""}${FINE ? " (3 m street cell)" : ""}, ${res.length} tiles${res.some((r) => r.error) ? ` (${res.filter((r) => r.error).length} failed)` : ""}`);
  console.log(JSON.stringify(sum));
  console.log("places by cause:", JSON.stringify(byCause));
  console.log("streets with most places:", JSON.stringify(Object.entries(byStreet).sort((a, b) => b[1] - a[1]).slice(0, 15)));
  console.log(`worst places:`); for (const p of places.slice(0, WORST)) console.log(`  ${JSON.stringify(p)}`);
  if (OUT) writeFileSync(OUT, JSON.stringify({ when: new Date().toISOString(), old: OLD, sum, byCause, places, samples }, null, 1));
  let bad = res.some((r) => r.error) ? 1 : 0;
  if (MAX) for (const kv of MAX.split(",")) {
    const [k, v] = kv.split("="), n = k === "places" ? places.length : k.startsWith("cause:") ? (byCause[k.slice(6)] || 0) : sum[k] || 0;
    if (n > +v) { console.log(`FAIL ${k} ${n} > ${v}`); bad++; } else console.log(`ok ${k} ${n} <= ${v}`);
  }
  process.exit(bad ? 1 : 0);
}

// ------------------------------------------------------------------ child: one tile
const T = TILES[0];
const { buildTile, streetAt } = await imp("tools/audit/census/lib_mesh.mjs");
const { Heightmap } = await imp("viewer/heightmap.js");
const { d } = await buildTile(T, { ...(OLD ? { nodefix: false } : {}), ...(FINE ? { roadCell: true } : {}) });   // --fine = ?roadcell=1
const hm = Heightmap.from(d.hdr, d.y, d.orig), b = d.bounds;
const inTile = (x, z) => x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1;
// the drawn road top: up-facing triangles of the asphalt / square parts in a 2 m grid
const CELL = 2, grid = new Map(), key = (i, j) => i * 100003 + j, tris = [];
for (const name of ["asphalt", "square"]) {
  const part = d.road?.parts?.[name]; if (!part?.position) continue;
  const P = part.position, I = part.index, n = I ? I.length : P.length / 3;
  for (let q = 0; q + 2 < n; q += 3) {
    const a = (I ? I[q] : q) * 3, bb = (I ? I[q + 1] : q + 1) * 3, cc = (I ? I[q + 2] : q + 2) * 3;
    const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[bb], by = P[bb + 1], bz = P[bb + 2], cx = P[cc], cy = P[cc + 1], cz = P[cc + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz);
    if (L < 1e-9 || Math.abs(ny) / L < 0.7) continue;
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
    if (x1 < b.x0 - 2 || x0 > b.x1 + 2 || z1 < b.z0 - 2 || z0 > b.z1 + 2) continue;
    const id = tris.push([ax, ay, az, bx, by, bz, cx, cy, cz]) - 1;
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) { const k = key(i, j); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(id); }
  }
}
function drawnAt(x, z, near) {
  let best = null;
  for (const id of grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris[id];
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(det) < 1e-12) continue;
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
    const y = l1 * ay + l2 * by + l3 * cy;
    if (best == null || Math.abs(y - near) < Math.abs(best - near)) best = y;
  }
  return best;
}
// the measured class raster (kerb cause) and the OSM traffic calming nodes (real humps)
const { streetFit } = await imp("viewer/streets/fitCore.js");
const sd = d.road?.surfaceData, fit = sd ? streetFit(sd) : null;
const RAISED = new Set([4, 5, 6]);
const rd = json(join(ROOT, "data/tiles", T, "roads.json")) || {};
const feats = json(join(ROOT, "data/tiles", T, "features.json")) || {};
const calming = (feats.points || []).filter((p) => p.tags?.traffic_calming).map((p) => [p.x ?? p.at?.[0], p.z ?? p.at?.[1]]);
// (claude/drive5, rule centre-line-drawn: every carriageway test walks the drawn alignment) where the tile build moved a
// stale stretch out of the buildings (viewer/streets/corridorSnap.js fixCentreLines, roads.centreArcs on the built tile),
// the walk takes the moved line, as tools/road_audit/tile.mjs does: Rue du Repos F5 (14387652) moved <= 4.8 m, its old
// line ran 43 m beside the drawn road and the walk lost those samples; ?drive5=old (BUILD_OVER drive5 false): the raw line
if (d.roads?.centreArcs && rd.roads) {
  const { fixCentreLines, corridorTests } = await imp("viewer/streets/corridorSnap.js");
  const { notDriven } = await imp("viewer/streets/carriageway.js");
  const surfRaw = json(join(ROOT, "data/tiles", T, "surfaces.json"));
  fixCentreLines(rd, corridorTests({ bDoc: json(join(ROOT, "data/tiles", T, "buildings.json")), surf: surfRaw, bounds: b }), { notDriven });
}
const N = new Map((rd.nodes || []).map((n) => [n.id, n]));
const structure = [];   // bridge / tunnel ways' points: walks cut within 6 m
for (const r of rd.roads || []) if (r.meta?.bridge || r.meta?.tunnel || r.profile?.mode && r.profile.mode !== "terrain") for (const p of [N.get(r.a), ...(r.pts || []), N.get(r.b)].filter(Boolean)) structure.push([p.x, p.z]);
for (const l of feats.lines || []) if (l.tags?.bridge || l.tags?.tunnel) for (const p of l.line || []) structure.push(p);
const nearStructure = (x, z) => structure.some(([sx, sz]) => Math.abs(sx - x) < 8 && Math.abs(sz - z) < 8 && Math.hypot(sx - x, sz - z) < 8);

const counts = { roads: 0, metres: 0, samples: 0, bumps: 0, steps: 0 };
const places = [], samplesOut = [];
for (const r of rd.roads || []) {
  if (NOT_DRIVEN.has(r.meta?.highway)) continue;
  if (STREET && !(r.meta?.name || r.id).startsWith(STREET)) continue;
  const pts = [N.get(r.a), ...(r.pts || []), N.get(r.b)].filter(Boolean);
  // samples along the centre line, inside the tile
  const S = [];
  let prev = null, s = 0;
  for (let i = 1; i < pts.length; i++) {
    const A = pts[i - 1], B = pts[i], L = Math.hypot(B.x - A.x, B.z - A.z);
    for (let t = i === 1 ? 0 : (STEP - ((s - 0) % STEP)) % STEP; t < L; t += STEP) {
      const x = A.x + ((B.x - A.x) * t) / L, z = A.z + ((B.z - A.z) * t) / L;
      const g = hm.ground(x, z);
      let y = inTile(x, z) && !nearStructure(x, z) ? drawnAt(x, z, prev ?? hm.surface(x, z)) : null;
      if (y != null && prev != null && Math.abs(y - prev) > LAYER_JUMP) y = null;
      S.push({ s: s + t, x, z, y, g, cls: fit ? fit.classAt(x, z) : -1 });
      prev = y ?? prev;
      if (y == null) prev = null;
    }
    s += L;
  }
  if (!S.some((q) => q.y != null)) continue;
  counts.roads++;
  const name = r.meta?.name || r.id;
  const flagged = [];
  for (let k = 0; k < S.length; k++) {
    const q = S[k]; if (q.y == null) continue;
    counts.samples++; counts.metres += STEP;
    if (STREET) samplesOut.push({ road: r.id, s: +q.s.toFixed(1), x: +q.x.toFixed(2), z: +q.z.toFixed(2), y: +q.y.toFixed(3), dtm: +q.g.toFixed(3), cls: q.cls });
    let worst = null;
    for (const bse of [2, 4]) {   // 1 m and 2 m bases
      const a = S[k - bse], c2 = S[k + bse];
      if (!a || !c2 || a.y == null || c2.y == null) continue;
      const dd = q.y - (a.y + c2.y) / 2, dg = q.g - (a.g + c2.g) / 2;
      if (Math.abs(dd) > BUMP && Math.abs(dd - dg) > BUMP_DIFF && (!worst || Math.abs(dd) > Math.abs(worst.dd))) worst = { dd, dg, base: bse * STEP };
      else if (Math.abs(dd) > BUMP && Math.abs(dg) >= BUMP && (!worst || Math.abs(dd) > Math.abs(worst.dd))) worst = { dd, dg, base: bse * STEP, data: true };
    }
    const n1 = S[k + 1];
    if (n1?.y != null) { const st = n1.y - q.y, sg = n1.g - q.g; if (Math.abs(st) > STEP_MAX && Math.abs(st - sg) > BUMP_DIFF) { counts.steps++; flagged.push({ k, step: st, dd: st, dg: sg, base: STEP }); continue; } }
    if (worst) { counts.bumps++; flagged.push({ k, ...worst }); }
  }
  // places: flagged samples within GROUP m along the walk
  let cur = null;
  const close = () => {
    if (!cur) return;
    const q = S[cur.at], raised = cur.ks.some((k) => RAISED.has(S[k].cls)), engine = cur.ks.every((k) => S[k].cls < 0);
    const data = cur.data;
    const hump = data && calming.some(([cx, cz]) => Math.hypot(cx - q.x, cz - q.z) < 4);
    places.push({ street: name, at: at(q.x, q.z), m: +((S[cur.ks[cur.ks.length - 1]].s - S[cur.ks[0]].s) + STEP).toFixed(1), worst: +(Math.abs(cur.worst) * 100).toFixed(1), sign: cur.worst > 0 ? "hump" : "dip", step: cur.step,
      off: +(q.y - q.g).toFixed(2), cause: hump ? "hump" : data ? "data" : raised ? "kerb" : engine ? "engine" : "grid" });
    cur = null;
  };
  for (const f of flagged) {
    if (cur && S[f.k].s - S[cur.ks[cur.ks.length - 1]].s > GROUP) close();
    if (!cur) cur = { ks: [], worst: 0, at: f.k, data: true, step: false };
    cur.ks.push(f.k); if (!f.data) cur.data = false; if (f.step != null) cur.step = true;
    if (Math.abs(f.dd) > Math.abs(cur.worst)) { cur.worst = f.dd; cur.at = f.k; }
  }
  close();
}
for (const p of places.slice(0, 40)) p.addr = streetAt(T, ...p.at.split(", ").map(Number));
console.log(JSON.stringify({ tile: T, counts: { ...counts, metres: Math.round(counts.metres), places: places.length }, places, ...(STREET ? { samples: samplesOut } : {}) }));
