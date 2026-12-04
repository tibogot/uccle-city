// CENSUS class C (claude/census 2026-11-18, owner playtest images 77 89 91: blocky terrain bumps, saw-tooth slopes, a
// hole, sidewalk ground with saw edges / blocky lumps). Fixed on claude/sidewalk (docs/SIDEWALK.md, rule 28
// provisional): the merge-gate row `ground` runs this on every tile with --max ceilings.
//
// Every tile is built by the tile worker's own code in node (viewer/tileData.js buildTileData), then three scans:
//
// TERRAIN (the drawn 1 m grid d.y after carve / weld / clampUnder vs the bare UrbIS DTM d.orig), on cells that are not
// under a street surface (the drive grid's delta) nor inside a building footprint, nor INTENDED earthworks (claude/
// sidewalk re-tune: within 15 m of the railway's ballast / rails / platforms / fences = cuttings, embankments, the
// tunnel approaches; within 12 m of an OSM bridge deck's line = its abutments):
//   lump      raised > LUMP m over the DTM (viewer/heightmap.js weld: a bank up to a surface edge, maxRise 2 m)
//   hole      lowered > HOLE m under the DTM (carve / clampUnder past a surface), and under the street within 4 m
//             (a bank cut down to a street's edge, not under it, is intended: claude/sidewalk)
//   spike     the grid's own curvature (cell - mean of its 4 neighbours) differs from the DTM's by > SPIKE m: a single
//             cell pulled up / down against its neighbours = the saw-tooth / blocky look of 1 m grid triangles
// Findings: 8-connected groups of flagged cells (>= 2 cells), sized in m2 and the worst metre.
//
// SURFACES (the drawn street: d.road.parts concrete = sidewalks / squares / islands, asphalt = roads), per near-flat
// triangle, against the measured kerb next to it (viewer/streets/fitCore.js nearKerb, within 6 m):
//   tilt      a SIDEWALK (class raster) triangle whose cross-fall (its slope across the kerb line) is over 15 % (a real
//             sidewalk falls ~2 % to the kerb): it climbs the bank behind it (image 91) or a lump
//   roadTilt  a ROAD (roadway / tram road) triangle whose cross-fall is over 12 %: a sharp bump across the carriageway
// Findings: groups of flagged triangles (centroids within 2 m), sized in m2 and the steepest.
//
// GARDENVOID (claude/sidewalk round 2): a garden piece seated as the city seats it with the drawn ground more than 5 cm
// under its base somewhere across its footprint (over a cut / a step: the floating hedge of H6 Perelman 4). Groups as
// SURFACES.
//
// STACKED (claude/sidewalk round 4): a retaining wall face with another wall face of the same facing 0.5-4 m behind it.
//
// GATENOSTEPS (claude/sidewalk round 5): a garden gate (data/gardens, this tile's and its 4 neighbours', inside this
// tile) standing in a retaining wall (a wall face within 3 m) whose garden (the drawn terrain 1.2-2 m behind the gate,
// the middle of three) is more than
// 0.3 m over the sidewalk in front of it (the drawn street top nearest 1 m out along the wall's normal), with no steps: fewer than 2 step
// treads (aKind 1 marked aUv2.y = 1, facing up) at different heights between the two within 2.5 m. One finding a gate.
//
// BAREBANK (claude/sidewalk round 5): behind a retaining wall, the garden's drawn terrain (where no lawn strip covers
// it) climbing steeper than 42 degrees (the ground shader's full soil: viewer/ground.js SOIL) by more than 0.3 m within
// 8 m of the face: a bare earth band over the wall's lawn (G3 Roberts Jones). Groups (2 m) over 1 m of wall.
//
// BLADE (claude/sidewalk round 3): a retaining wall's top sloping over 20 degrees along more than 1 m (a wall that starts
// as a knife edge; walls step and end at a pier now).
//
// OVER (claude/sidewalk): the drawn terrain (the 1 m grid as tileData.js terrainArrays splits it) more than OVER m above
// the highest drawn street surface, sampled every 0.25 m over the street's near-flat triangles: terrain drawn over a
// sidewalk / road (the saw-tooth zig-zag along a bank foot, a buried sidewalk). Groups as SURFACES.
//
//   node --import ./tools/road_audit/register.mjs tools/audit/census/ground.mjs [--all | T ...] [--out FILE] [--jobs N]
//        [--old] (?sidewalk=old) [--quiet] [--max kind=n,...] (exit 1 when a city-wide group count is over its ceiling)
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { runTiles, cli, at, ROOT, SC, imp } from "./lib_street.mjs";
import { buildTile, footprintIndex, streetAt, allBuiltTiles } from "./lib_mesh.mjs";

const c = cli();
const { CHILD, OUT, JOBS, WORST } = c;
const OLD = c.flag("--old"), QUIET = c.flag("--quiet"), MAX = c.opt("--max", null);
const TILES = c.ALL ? allBuiltTiles() : c.argv.filter((a) => /^[A-Z]\d+$/i.test(a)).map((t) => t.toUpperCase());
const PROBE_CENTROID = process.env.BAREPROBE === "centroid";   // (claude/nodefix) the old bareBank probe
const LUMP = 0.5, HOLE = 0.5, SPIKE = 0.5, TILT = 0.15, ROAD_TILT = 0.12, OVER = 0.02;
const KINDS = ["lump", "hole", "spike", "tilt", "roadTilt", "over", "gardenVoid", "blade", "stacked", "bareBank", "gateNoSteps"];

if (!CHILD) {
  if (!TILES.length) { console.error("usage: ground.mjs [--all | T ...] [--out FILE] [--old] [--max kind=n,...]"); process.exit(2); }
  const res = await runTiles(new URL(import.meta.url), TILES, { jobs: JOBS ?? 3, extra: OLD ? ["--old"] : [], log: !QUIET });
  const sum = Object.fromEntries(KINDS.flatMap((k) => [[k, 0], [k + "M2", 0]])), items = [];
  let tiles = 0, errors = 0;
  const perf = { roadMs: 0, weldMs: 0, surfMs: 0, roadTris: 0 };
  for (const r of res) {
    if (r.error) { errors++; continue; } tiles++;
    for (const k of Object.keys(sum)) sum[k] += r.sum[k] || 0;
    for (const k of Object.keys(perf)) perf[k] += r.perf?.[k] || 0;
    for (const it of r.items) items.push({ tile: r.tile, ...it });
  }
  for (const k of Object.keys(sum)) sum[k] = Math.round(sum[k]);
  console.log(`class C${OLD ? " (?sidewalk=old)" : ""}, ${tiles} tiles: ${JSON.stringify(sum)}`);
  console.log(`per tile: roads stage ${(perf.roadMs / tiles).toFixed(0)} ms (surfaces + width fit ${(perf.surfMs / tiles).toFixed(0)}, terrain weld ${(perf.weldMs / tiles).toFixed(0)}), road triangles ${(perf.roadTris / tiles).toFixed(0)}`);
  if (!QUIET) for (const k of KINDS) {
    const L = items.filter((i) => i.kind === k).sort((a, b) => b.score - a.score);
    console.log(`worst ${k} (${L.length}):`);
    for (const it of L.slice(0, WORST)) console.log(`  ${JSON.stringify(it)}`);
  }
  if (OUT) writeFileSync(join(ROOT, OUT), JSON.stringify({ when: new Date().toISOString(), old: OLD, sum, perf, tiles: res.map((r) => ({ tile: r.tile, sum: r.sum, perf: r.perf })), items: items.sort((a, b) => b.score - a.score).slice(0, 3000) }, null, 1));
  let fail = errors > 0;
  if (errors) console.log(`FAIL ${errors} tile(s) did not build`);
  if (MAX) for (const kv of MAX.split(",")) {
    const [k, v] = kv.split("="), n = sum[k];
    if (n > +v) { fail = true; console.log(`FAIL ${k}: ${n} groups > ceiling ${v}`); }
    else console.log(`ok ${k}: ${n} <= ${v}`);
  }
  process.exit(fail ? 1 : 0);
}

const T = TILES[0];
const { d, bDoc } = await buildTile(T, OLD ? { sidewalkLevel: false } : {});
const { streetFit } = await imp("viewer/streets/fitCore.js");
const fit = d.road.surfaceData ? streetFit(d.road.surfaceData) : null;
const H = d.hdr, Y = d.y, O = d.orig, NC = H.cols, NR = H.rows, st = H.step, b = d.bounds;
const delta = d.drive?.ground?.delta;
const fp = footprintIndex(bDoc.buildings);
const sum = Object.fromEntries(KINDS.flatMap((k) => [[k, 0], [k + "M2", 0]])), items = [];
const nodata = (k) => H.min != null && O[k] <= H.min + 0.02;      // (outside the Brussels DTM: its lowest value)

// ---------------------------------------------------------------- intended earthworks (not counted)
const intended = new Uint8Array(NC * NR);
const markNear = (x, z, R) => {
  const c0 = Math.max(0, Math.floor((x - R - H.x0) / st)), c1 = Math.min(NC - 1, Math.ceil((x + R - H.x0) / st));
  const r0 = Math.max(0, Math.floor((z - R - H.z0) / st)), r1 = Math.min(NR - 1, Math.ceil((z + R - H.z0) / st));
  for (let r = r0; r <= r1; r++) for (let cc = c0; cc <= c1; cc++) if ((H.x0 + cc * st - x) ** 2 + (H.z0 + r * st - z) ** 2 <= R * R) intended[r * NC + cc] = 1;
};
for (const name of ["ballast", "rails", "platforms", "fences"]) {
  const P = d.rail?.[name]?.position; if (!P) continue;
  const seen = new Set();
  for (let i = 0; i < P.length; i += 3) { const key = `${Math.round(P[i] / 4)},${Math.round(P[i + 2] / 4)}`; if (seen.has(key)) continue; seen.add(key); markNear(P[i], P[i + 2], 15); }
}
for (const dk of d.bridgeDecks || []) for (const [x, z] of dk.pts || []) markNear(x, z, 12);

// ---------------------------------------------------------------- terrain cells
// (claude/sidewalk re-tune) a cell lowered under the DTM that stays above the lowest street surface within 4 m (+ BANK_TOL
// under it) is the bank cut down to a street's edge (viewer/heightmap.js clampUnder bank), not a pit: not a hole
const BANK_TOL = 0.3;
const besideStreet = (k) => { if (!delta) return false; for (const q of [k - 1, k + 1, k - NC, k + NC, k - NC - 1, k - NC + 1, k + NC - 1, k + NC + 1]) { const v = delta[q]; if (v > 0 && v !== 65535) return true; } return false; };
// (round 5) and the bank cut down to a retaining wall's lawn strip (clampUnder banks from the strip's back edge too):
// the lawn (grass part, near-flat triangles over the terrain) on the 1 m grid, its lowest top a cell
const lawnLo = new Map();
{
  const G = d.road.parts?.grass;
  if (G) { const pos = G.position, I = G.index; for (let t = 0; t < I.length; t += 3) for (let q = 0; q < 3; q++) {
    const a = I[t + q] * 3, k = Math.round((pos[a + 2] - H.z0) / st) * NC + Math.round((pos[a] - H.x0) / st), o = lawnLo.get(k);
    if (o === undefined || pos[a + 1] < o) lawnLo.set(k, pos[a + 1]);
  } }
}
const bankCut = (k) => {
  const r = Math.floor(k / NC), cc = k % NC; let lo = Infinity;
  for (let dr = -4; dr <= 4; dr++) for (let dc = -4; dc <= 4; dc++) {
    const rr = r + dr, c2 = cc + dc; if (rr < 0 || c2 < 0 || rr >= NR || c2 >= NC || dr * dr + dc * dc > 16) continue;
    const q = rr * NC + c2, v = delta ? delta[q] : 0; if (v > 0 && v !== 65535) lo = Math.min(lo, Y[q] + v / 100);
    const l = lawnLo.get(q); if (l !== undefined) lo = Math.min(lo, l);
  }
  return lo < Infinity && Y[k] >= lo - BANK_TOL;
};
const flag = new Uint8Array(NC * NR), val = new Float32Array(NC * NR);
for (let r = 1; r < NR - 1; r++) for (let cc = 1; cc < NC - 1; cc++) {
  const k = r * NC + cc, x = H.x0 + cc * st, z = H.z0 + r * st;
  if (x < b.x0 || x >= b.x1 || z < b.z0 || z >= b.z1 || nodata(k) || intended[k]) continue;
  // under / at a street surface (any of the 4 cells round the vertex): not terrain that shows
  let cov = false;
  if (delta) for (const q of [k, k - 1, k - NC, k - NC - 1]) { const v = delta[q]; if (v > 0 && v !== 65535) { cov = true; break; } }
  if (cov || (fit && fit.classAt(x, z) >= 0)) continue;
  if (fp.at(x, z, 0.5) >= 0) continue;
  const dy = Y[k] - O[k];
  const lapY = Y[k] - (Y[k - 1] + Y[k + 1] + Y[k - NC] + Y[k + NC]) / 4, lapO = O[k] - (O[k - 1] + O[k + 1] + O[k - NC] + O[k + NC]) / 4;
  if (dy > LUMP) { flag[k] = 1; val[k] = dy; }
  else if (dy < -HOLE) { if (!bankCut(k)) { flag[k] = 2; val[k] = -dy; } }
  // (claude/sidewalk re-tune: not beside a street, where a neighbour is the hidden notch under its edge (heightmap.js
  // clampUnder bank): the Laplacian there measures geometry the surface covers; nor the crease of a bank cut down to a
  // street's edge (lowered, above the street: the 45 degree bank's toe / crest, intended))
  else if (Math.abs(lapY - lapO) > SPIKE && !besideStreet(k) && !(dy < -0.05 && bankCut(k))) { flag[k] = 3; val[k] = Math.abs(lapY - lapO); }
}
const seen = new Uint8Array(NC * NR);
for (let k = 0; k < flag.length; k++) {
  if (!flag[k] || seen[k]) continue;
  const f = flag[k], stack = [k], cells = []; seen[k] = 1;
  while (stack.length) {
    const q = stack.pop(); cells.push(q);
    const r = Math.floor(q / NC), cc = q % NC;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, c2 = cc + dc; if (rr < 0 || c2 < 0 || rr >= NR || c2 >= NC) continue; const n = rr * NC + c2; if (flag[n] === f && !seen[n]) { seen[n] = 1; stack.push(n); } }
  }
  if (cells.length < 2) continue;
  const kind = KINDS[f - 1];
  let w = cells[0]; for (const q of cells) if (val[q] > val[w]) w = q;
  const x = H.x0 + (w % NC) * st, z = H.z0 + Math.floor(w / NC) * st;
  sum[kind]++; sum[kind + "M2"] += cells.length * st * st;
  items.push({ kind, m2: cells.length * st * st, worst: +val[w].toFixed(2), score: cells.length * val[w], at: at(x, z), street: streetAt(T, x, z) });
}

/** flagged points { x, z, area, v } -> groups (within 2 m), counted as `kind` (>= 0.5 m2) */
const group = (bad, kind, minM2 = 0.5) => {
  const g = new Map(), key = (x, z) => `${Math.floor(x / 2)},${Math.floor(z / 2)}`;
  bad.forEach((q, i) => { const k = key(q.x, q.z); if (!g.has(k)) g.set(k, []); g.get(k).push(i); });
  const done = new Uint8Array(bad.length);
  for (let i = 0; i < bad.length; i++) {
    if (done[i]) continue;
    const stack = [i], mem = []; done[i] = 1;
    while (stack.length) {
      const j = stack.pop(), q = bad[j]; mem.push(q);
      const gi = Math.floor(q.x / 2), gj = Math.floor(q.z / 2);
      for (let a2 = gi - 1; a2 <= gi + 1; a2++) for (let b3 = gj - 1; b3 <= gj + 1; b3++) for (const n of g.get(`${a2},${b3}`) || []) if (!done[n] && Math.hypot(bad[n].x - q.x, bad[n].z - q.z) < 2) { done[n] = 1; stack.push(n); }
    }
    const m2 = mem.reduce((s, q) => s + q.area, 0); if (m2 < minM2) continue;
    let w = mem[0]; for (const q of mem) if (q.v > w.v) w = q;
    sum[kind]++; sum[kind + "M2"] += m2;
    items.push({ kind, m2: +m2.toFixed(1), worst: +w.v.toFixed(2), score: m2 * w.v, at: at(w.x, w.z), street: streetAt(T, w.x, w.z) });
  }
};

// ---------------------------------------------------------------- street surfaces: cross-fall against the kerb
if (fit) for (const [part, want, lim, kind] of [["concrete", [SC.sidewalk], TILT, "tilt"], ["asphalt", [SC.roadway, SC.tramRoad], ROAD_TILT, "roadTilt"]]) {
  const P = d.road.parts?.[part]; if (!P) continue;
  const pos = P.position, I = P.index, bad = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b2 = I[t + 1] * 3, c2 = I[t + 2] * 3;
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], ux = pos[b2] - ax, uy = pos[b2 + 1] - ay, uz = pos[b2 + 2] - az, vx = pos[c2] - ax, vy = pos[c2 + 1] - ay, vz = pos[c2 + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz);
    if (L < 1e-9 || Math.abs(ny) < 0.6 * L) continue;                       // kerb faces, skirts
    const area = Math.abs(ny) / 2; if (area < 0.02) continue;
    const cx = ax + (ux + vx) / 3, cz = az + (uz + vz) / 3;
    if (cx < b.x0 || cx >= b.x1 || cz < b.z0 || cz >= b.z1) continue;
    if (!want.includes(fit.classAt(cx, cz))) continue;
    const kb = fit.nearKerb(cx, cz, 6); if (!kb) continue;
    const gx = -nx / ny, gz = -nz / ny, cross = Math.abs(gx * kb.lx + gz * kb.lz);
    if (cross > lim) bad.push({ x: cx, z: cz, area, v: cross });
  }
  group(bad, kind);
}

// ---------------------------------------------------------------- terrain drawn over the street
{
  const terr = (x, z) => {                     // the drawn terrain grid (tileData.js terrainArrays, fitDiagonals on)
    const fc = (x - H.x0) / st, fr = (z - H.z0) / st, c0 = Math.floor(fc), r0 = Math.floor(fr);
    if (c0 < 0 || r0 < 0 || c0 >= NC - 1 || r0 >= NR - 1) return -Infinity;
    const u = fc - c0, v = fr - r0, a = r0 * NC + c0, bb = a + NC, cc = a + 1, dd = bb + 1;   // bb = +z, cc = +x
    if (Math.abs(Y[a] - Y[dd]) < Math.abs(Y[bb] - Y[cc]) - 0.01) {   // split a-d
      return u >= v ? Y[a] + u * (Y[cc] - Y[a]) + v * (Y[dd] - Y[cc]) : Y[a] + v * (Y[bb] - Y[a]) + u * (Y[dd] - Y[bb]);
    }
    return u + v <= 1 ? Y[a] + u * (Y[cc] - Y[a]) + v * (Y[bb] - Y[a]) : Y[dd] + (1 - u) * (Y[bb] - Y[dd]) + (1 - v) * (Y[cc] - Y[dd]);
  };
  const S = 0.25, top = new Map();
  // (not the grass part: islands, and the retaining walls' lawn strips at the garden level, where terrain grass over
  // the strip's grass is the garden itself: claude/sidewalk round 2)
  for (const name of ["asphalt", "concrete", "square", "pits"]) {
    const P = d.road.parts?.[name]; if (!P) continue;
    const pos = P.position, I = P.index;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b2 = I[t + 1] * 3, c2 = I[t + 2] * 3;
      const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], bx = pos[b2], by = pos[b2 + 1], bz = pos[b2 + 2], cx = pos[c2], cy = pos[c2 + 1], cz = pos[c2 + 2];
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (Math.abs(ny) < 0.6 * Math.hypot(nx, ny, nz)) continue;
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(det) < 1e-9) continue;
      const i0 = Math.ceil(Math.max(Math.min(ax, bx, cx), b.x0) / S), i1 = Math.floor(Math.min(Math.max(ax, bx, cx), b.x1 - 1e-6) / S);
      const j0 = Math.ceil(Math.max(Math.min(az, bz, cz), b.z0) / S), j1 = Math.floor(Math.min(Math.max(az, bz, cz), b.z1 - 1e-6) / S);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = i * S, pz = j * S;
        const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / det, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / det, l3 = 1 - l1 - l2;
        if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
        const y = l1 * ay + l2 * by + l3 * cy, key = (i + 50000) * 100000 + (j + 50000), o = top.get(key);
        if (o === undefined || y > o) top.set(key, y);
      }
    }
  }
  const bad = [];
  for (const [key, y] of top) {
    const i = Math.floor(key / 100000) - 50000, j = (key % 100000) - 50000, x = i * S, z = j * S;
    const ck = Math.round((z - H.z0) / st) * NC + Math.round((x - H.x0) / st);
    if (intended[ck]) continue;
    const v = terr(x, z) - y;
    if (v > OVER) bad.push({ x, z, area: S * S, v });
  }
  group(bad, "over");
}
// ---------------------------------------------------------------- garden pieces over a void (claude/sidewalk round 2)
// Every garden piece (data/gardens: wall / railing segments every 0.5 m, pillars, hedge points) is seated as the city
// seats it (viewer/gardens/gardenKit.js settle, gardenHedge.js: its base on the LOWEST drawn ground of its centre and
// its two sides, +-0.18 m for walls and posts, +-half its width for hedges). A void: the drawn ground anywhere across its
// footprint (every 5 cm) more than VOID under that base: the piece stands over a cut / a step with nothing under it.
{
  const gp = join(ROOT, "data/gardens", T + ".json"), gdoc = existsSync(gp) ? JSON.parse(readFileSync(gp, "utf8")) : null;
  const VOID = 0.05;
  // (as viewer/main.js gardenGround seats them: the drawn terrain, or a street surface over it (a wall's lawn strip);
  // --old: the terrain only, as ?sidewalk=old)
  const gAt = (x, z) => {
    const fc = Math.min(Math.max((x - H.x0) / st, 0), NC - 1.001), fr = Math.min(Math.max((z - H.z0) / st, 0), NR - 1.001);
    const c0 = Math.floor(fc), r0 = Math.floor(fr), u = fc - c0, v = fr - r0, k = r0 * NC + c0;
    const t = (Y[k] * (1 - u) + Y[k + 1] * u) * (1 - v) + (Y[k + NC] * (1 - u) + Y[k + NC + 1] * u) * v;
    if (OLD || !delta) return t;
    const s = (q) => { const dl = delta[q]; return Y[q] + (dl > 0 && dl !== 65535 ? dl * 0.01 : 0); };
    return Math.max(t, (s(k) * (1 - u) + s(k + 1) * u) * (1 - v) + (s(k + NC) * (1 - u) + s(k + NC + 1) * u) * v);
  };
  const bad = [];
  const probe = (x, z, nx, nz, hw) => {
    if (x < b.x0 || x >= b.x1 || z < b.z0 || z >= b.z1) return;
    const k = Math.round((z - H.z0) / st) * NC + Math.round((x - H.x0) / st);
    if (intended[k]) return;
    const base = Math.min(gAt(x, z), gAt(x + nx * hw, z + nz * hw), gAt(x - nx * hw, z - nz * hw));
    let lo = Infinity; for (let s2 = -hw; s2 <= hw + 1e-6; s2 += 0.05) lo = Math.min(lo, gAt(x + nx * s2, z + nz * s2));
    if (base - lo > VOID) bad.push({ x, z, area: 0.5 * 2 * hw, v: base - lo });
  };
  if (gdoc) {
    for (const g of gdoc.segs || []) {
      const dx = g[3] - g[0], dz = g[5] - g[2], L = Math.hypot(dx, dz) || 1e-6, nx = -dz / L, nz = dx / L, n = Math.max(2, Math.ceil(L / 0.5) + 1);
      for (let k = 0; k < n; k++) probe(g[0] + dx * k / (n - 1), g[2] + dz * k / (n - 1), nx, nz, 0.18);
    }
    for (const p of gdoc.pillars || []) { probe(p[0], p[2], 1, 0, 0.18); probe(p[0], p[2], 0, 1, 0.18); }
    for (const hdg of gdoc.hedges || []) {
      const P = hdg.points || [], hw = Math.min(0.99, hdg.width || 0.7) / 2;
      for (let k = 1; k < P.length; k++) { const dx = P[k][0] - P[k - 1][0], dz = P[k][1] - P[k - 1][1], L = Math.hypot(dx, dz) || 1e-6; probe(P[k][0], P[k][1], -dz / L, dx / L, hw); }
    }
  }
  group(bad, "gardenVoid");
}
// ---------------------------------------------------------------- retaining-wall blade ends (claude/sidewalk round 3)
// A retaining wall's face (concrete part, aKind 4 brick / 5 stone: viewer/streets/retainWalls.js) whose top edge slopes
// more than BLADE (20 degrees): the top ramping up a thin wedge where a wall starts. Counted in groups (2 m) of more
// than 1 m of such top edge (the "area" here is the edge's plan length).
{
  const P = d.road.parts?.concrete, K = P?.attributes?.aKind?.array, bad = [], TAN = Math.tan((20 * Math.PI) / 180);
  if (P && K) {
    // the boundary edges of the vertical wall faces (used once among them, by position: a quad's diagonal is used twice)
    // whose third vertex lies under them: the faces' top edges. (aKind 1 too: round 2 drew its faces in blue stone; the
    // kerb faces' tops follow the street, < 20 degrees)
    const pos = P.position, I = P.index, key = (q) => `${Math.round(pos[q] * 200)},${Math.round(pos[q + 1] * 200)},${Math.round(pos[q + 2] * 200)}`;
    const use = new Map();
    for (let t = 0; t < I.length; t += 3) {
      const k = K[I[t]]; if (!(k > 0.5 && k < 1.5) && !(k > 3.5 && k < 5.5)) continue;
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const ny = uz * vx - ux * vz, L = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
      if (L < 1e-9 || Math.abs(ny) > 0.2 * L) continue;                       // vertical faces only
      for (const [p, q, r] of [[a, b, c], [b, c, a], [c, a, b]]) {
        const kk = [key(p), key(q)].sort().join("|"), o = use.get(kk);
        if (o) o.n++; else use.set(kk, { n: 1, p, q, r });
      }
    }
    for (const { n, p, q, r } of use.values()) {
      if (n !== 1) continue;
      const hz = Math.hypot(pos[q] - pos[p], pos[q + 2] - pos[p + 2]); if (hz < 0.05) continue;
      const t = Math.max(0, Math.min(1, ((pos[r] - pos[p]) * (pos[q] - pos[p]) + (pos[r + 2] - pos[p + 2]) * (pos[q + 2] - pos[p + 2])) / (hz * hz)));
      const drop = pos[p + 1] + (pos[q + 1] - pos[p + 1]) * t - pos[r + 1];
      if (drop < 0.35) continue;      // not a top edge, or a kerb / skirt (<= 0.25 m tall: on a steep path its top follows it)
      const sl = Math.abs(pos[q + 1] - pos[p + 1]) / hz;
      if (sl > TAN) bad.push({ x: (pos[p] + pos[q]) / 2, z: (pos[p + 2] + pos[q + 2]) / 2, area: hz, v: sl });
    }
  }
  group(bad, "blade", 1.0);
}
// ---------------------------------------------------------------- stacked retaining walls (claude/sidewalk round 4)
// A wall face (aKind 4 / 5, vertical) with ANOTHER wall face of the same facing 0.5-4 m straight behind it (into the
// garden): a second wall line behind the first. Step faces and piers' sides face along the run (not the same facing);
// a pier's front stands 6 cm in front of its wall. Triangles over 0.2 m2 (no corner slivers); groups (2 m) of more
// than 2 m2 of face.
{
  const P = d.road.parts?.concrete, K = P?.attributes?.aKind?.array, faces = [];
  if (P && K) {
    const pos = P.position, I = P.index;
    for (let t = 0; t < I.length; t += 3) {
      const k = K[I[t]]; if (k < 3.5 || k > 5.5) continue;
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz), Lh = Math.hypot(nx, nz);
      if (L < 1e-9 || Math.abs(ny) > 0.2 * L) continue;
      const fx = (pos[a] + pos[b] + pos[c]) / 3, fz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
      // (a wall's FRONT face: 0.5 m in front of it is a measured street surface; step faces and piers' sides face along
      // the wall, into its own garden or the next run)
      if (!fit || fit.classAt(fx + nx / Lh * 0.5, fz + nz / Lh * 0.5) < 0 || L / 2 < 0.2) continue;   // (no corner slivers)
      // (no piers: a run-end pier's 0.45 m front is a run's END, counted with its own wall, not a second wall line)
      if (Math.hypot(Math.max(pos[a], pos[b], pos[c]) - Math.min(pos[a], pos[b], pos[c]), Math.max(pos[a + 2], pos[b + 2], pos[c + 2]) - Math.min(pos[a + 2], pos[b + 2], pos[c + 2])) < 0.6) continue;
      faces.push({ x: fx, z: fz, nx: nx / Lh, nz: nz / Lh, area: L / 2 });
    }
    const B = 4, g = new Map(), key = (x, z) => `${Math.floor(x / B)},${Math.floor(z / B)}`;
    faces.forEach((f, i) => { const k = key(f.x, f.z); if (!g.has(k)) g.set(k, []); g.get(k).push(i); });
    const bad = [];
    for (const f of faces) {
      let hit = false;
      for (let i = Math.floor(f.x / B) - 1; i <= Math.floor(f.x / B) + 1 && !hit; i++) for (let j = Math.floor(f.z / B) - 1; j <= Math.floor(f.z / B) + 1 && !hit; j++) for (const o of g.get(`${i},${j}`) || []) {
        const h = faces[o];
        if (h.nx * f.nx + h.nz * f.nz < 0.85) continue;                  // not the same facing (a pier's back faces the garden)
        const dx = h.x - f.x, dz = h.z - f.z, along = Math.abs(dx * f.nx + dz * f.nz), side = Math.abs(-dx * f.nz + dz * f.nx);
        if (along >= 0.5 && along <= 4 && side < 0.5) { hit = true; break; }
      }
      if (hit) bad.push({ x: f.x, z: f.z, area: f.area, v: 1 });
    }
    group(bad, "stacked", 2.0);
  }
}
// ---------------------------------------------------------------- bare earth bank behind a retaining wall (round 5)
{
  const P = d.road.parts?.concrete, K = P?.attributes?.aKind?.array, G = d.road.parts?.grass;
  if (P && K) {
    const terr = (x, z) => {                     // the drawn terrain grid (as OVER)
      const fc = (x - H.x0) / st, fr = (z - H.z0) / st, c0 = Math.floor(fc), r0 = Math.floor(fr);
      if (c0 < 0 || r0 < 0 || c0 >= NC - 1 || r0 >= NR - 1) return NaN;
      const u = fc - c0, v = fr - r0, a = r0 * NC + c0, bb = a + NC, cc = a + 1, dd = bb + 1;
      if (Math.abs(Y[a] - Y[dd]) < Math.abs(Y[bb] - Y[cc]) - 0.01) return u >= v ? Y[a] + u * (Y[cc] - Y[a]) + v * (Y[dd] - Y[cc]) : Y[a] + v * (Y[bb] - Y[a]) + u * (Y[dd] - Y[bb]);
      return u + v <= 1 ? Y[a] + u * (Y[cc] - Y[a]) + v * (Y[bb] - Y[a]) : Y[dd] + (1 - u) * (Y[bb] - Y[dd]) + (1 - v) * (Y[cc] - Y[dd]);
    };
    // the lawn strips (grass part, near-flat): their top on a 0.25 m raster
    const S = 0.25, lawn = new Map(), LK = (x, z) => (Math.round(x / S) + 50000) * 100000 + (Math.round(z / S) + 50000);
    if (G) { const pos = G.position, I = G.index; for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b2 = I[t + 1] * 3, c2 = I[t + 2] * 3;
      const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], bx = pos[b2], by = pos[b2 + 1], bz = pos[b2 + 2], cx = pos[c2], cy = pos[c2 + 1], cz = pos[c2 + 2];
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(det) < 1e-9) continue;
      for (let j = Math.ceil(Math.min(az, bz, cz) / S); j <= Math.floor(Math.max(az, bz, cz) / S); j++) for (let i = Math.ceil(Math.min(ax, bx, cx) / S); i <= Math.floor(Math.max(ax, bx, cx) / S); i++) {
        const px = i * S, pz = j * S, l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / det, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / det, l3 = 1 - l1 - l2;
        if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
        const y = l1 * ay + l2 * by + l3 * cy, k = LK(px, pz), o = lawn.get(k); if (o === undefined || y > o) lawn.set(k, y);
      }
    } }
    const pos = P.position, I = P.index, bad = [], seen = new Set(), TAN = Math.tan(42 * Math.PI / 180);
    for (let t = 0; t < I.length; t += 3) {
      const k = K[I[t]]; if (k < 3.5 || k > 5.5) continue;
      const a = I[t] * 3, b2 = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = pos[b2] - pos[a], uy = pos[b2 + 1] - pos[a + 1], uz = pos[b2 + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz), Lh = Math.hypot(nx, nz);
      if (L < 1e-9 || Math.abs(ny) > 0.2 * L) continue;
      const fx = (pos[a] + pos[b2] + pos[c]) / 3, fz = (pos[a + 2] + pos[b2 + 2] + pos[c + 2]) / 3, ex = nx / Lh, ez = nz / Lh;
      if (!fit || fit.classAt(fx + ex * 0.5, fz + ez * 0.5) < 0) continue;            // a FRONT face (a street in front)
      if (fx < b.x0 || fx >= b.x1 || fz < b.z0 || fz >= b.z1) continue;
      // one probe per 0.5 m of face ALONG the wall (claude/nodefix): stations at absolute 0.5 m steps along the face, not
      // one per triangle centroid, so a wall cut into more triangles (the 3 m street cell) is not counted longer; env
      // BAREPROBE=centroid = the old per-centroid probe
      const tx = -ez, tz = ex, pr = [a, b2, c].map((o) => pos[o] * tx + pos[o + 2] * tz), c0 = fx * tx + fz * tz;
      const probes = [];
      if (PROBE_CENTROID) probes.push(0); else for (let s0 = Math.ceil(Math.min(...pr) * 2) / 2; s0 <= Math.max(...pr) + 1e-9; s0 += 0.5) probes.push(s0 - c0);
      for (const ds of probes) {
        const qx = fx + tx * ds, qz = fz + tz * ds;
        if (qx < b.x0 || qx >= b.x1 || qz < b.z0 || qz >= b.z1) continue;
        const key = Math.round(qx * 2) * 100003 + Math.round(qz * 2); if (seen.has(key)) continue; seen.add(key);
        // walk into the garden (against the face's normal): the drawn surface = the lawn where it covers, else the terrain
        let bare = 0, py = NaN;
        for (let dd = 0.25; dd <= 8 + 1e-6; dd += 0.25) {
          const x = qx - ex * dd, z = qz - ez * dd, ty = terr(x, z), ly = lawn.get(LK(x, z));
          if (!(ty === ty)) break;
          const shows = ly === undefined || ty > ly + 0.02;
          if (shows && py === py && ty - py > TAN * 0.25) bare += ty - py;
          py = shows ? ty : NaN;
        }
        if (bare > 0.3) bad.push({ x: qx, z: qz, area: 0.5, v: bare });
      }
    }
    group(bad, "bareBank", 1.0);
  }
}
// ---------------------------------------------------------------- a gate in a wall over a level jump, no steps (round 5)
{
  const P = d.road.parts?.concrete, K = P?.attributes?.aKind?.array, U2 = P?.attributes?.aUv2?.array;
  const docs = [];
  const m = /^([A-Z])(\d+)$/.exec(T);
  for (const n of [T, ...(m ? [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dz]) => String.fromCharCode(m[1].charCodeAt(0) + dx) + (+m[2] + dz)) : [])]) {
    const gp = join(ROOT, "data/gardens", n + ".json"); if (existsSync(gp)) docs.push(JSON.parse(readFileSync(gp, "utf8")));
  }
  const gates = docs.flatMap((g) => g.gates || []).filter((q) => q[0] >= b.x0 && q[0] < b.x1 && q[2] >= b.z0 && q[2] < b.z1);
  if (P && K && gates.length) {
    const terr = (x, z) => {
      const fc = (x - H.x0) / st, fr = (z - H.z0) / st, c0 = Math.floor(fc), r0 = Math.floor(fr);
      if (c0 < 0 || r0 < 0 || c0 >= NC - 1 || r0 >= NR - 1) return NaN;
      const u = fc - c0, v = fr - r0, a = r0 * NC + c0, bb = a + NC, cc = a + 1, dd = bb + 1;
      if (Math.abs(Y[a] - Y[dd]) < Math.abs(Y[bb] - Y[cc]) - 0.01) return u >= v ? Y[a] + u * (Y[cc] - Y[a]) + v * (Y[dd] - Y[cc]) : Y[a] + v * (Y[bb] - Y[a]) + u * (Y[dd] - Y[bb]);
      return u + v <= 1 ? Y[a] + u * (Y[cc] - Y[a]) + v * (Y[bb] - Y[a]) : Y[dd] + (1 - u) * (Y[bb] - Y[dd]) + (1 - v) * (Y[cc] - Y[dd]);
    };
    // the wall faces, the treads (aKind 1 facing up) and the street tops (near-flat, not aKind 1 / 4 / 5), as points
    const pos = P.position, I = P.index, faces = [], treads = [], tops = [];
    for (let t = 0; t < I.length; t += 3) {
      const k = K[I[t]], a = I[t] * 3, b2 = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = pos[b2] - pos[a], uy = pos[b2 + 1] - pos[a + 1], uz = pos[b2 + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz); if (L < 1e-9) continue;
      const cx = (pos[a] + pos[b2] + pos[c]) / 3, cy = (pos[a + 1] + pos[b2 + 1] + pos[c + 1]) / 3, cz = (pos[a + 2] + pos[b2 + 2] + pos[c + 2]) / 3;
      if (k > 3.5 && k < 5.5) { if (Math.abs(ny) < 0.2 * L) { const h = Math.hypot(nx, nz); if (fit && fit.classAt(cx + nx / h * 0.5, cz + nz / h * 0.5) >= 0) faces.push(cx, cz, nx / h, nz / h); } }   // (FRONT faces: a street 0.5 m in front; a pier's side gave a wrong garden direction)
      else if (k > 0.5 && k < 1.5) { if (ny > 0.9 * L && U2 && U2[I[t] * 2 + 1] > 0.5) treads.push(cx, cy, cz); }   // (a step: aUv2.y = 1; kerbs / copings 0)
      else if (Math.abs(ny) > 0.9 * L) tops.push(cx, cy, cz);
    }
    const bad = [];
    for (const q of gates) {
      const gx = q[0], gz = q[2];
      // (in a wall: the nearest wall face within 3 m; the garden lies against its normal (a face's normal points at the street
      // or along it; the front ones dominate the nearest few))
      let best = 9, fnx = 0, fnz = 0; for (let i = 0; i < faces.length; i += 4) { const d2 = (faces[i] - gx) ** 2 + (faces[i + 1] - gz) ** 2; if (d2 < best) { best = d2; fnx = faces[i + 2]; fnz = faces[i + 3]; } }
      if (best >= 9) continue;
      // (the sidewalk in front of it: the street top nearest a point 1 m out along the face's normal, within 1.5 m; the
      // lowest top within 3 m took a street below on another level (H6 Perelman 1: 4 m down))
      const fx = gx + fnx * 1.0, fz = gz + fnz * 1.0; let lo = Infinity, bd = 2.25;
      for (let i = 0; i < tops.length; i += 3) { const d2 = (tops[i] - fx) ** 2 + (tops[i + 2] - fz) ** 2; if (d2 < bd) { bd = d2; lo = tops[i + 1]; } }
      // (a measured path / drive behind the gate (the street surfaces go on into the garden): its own levels, not a wall
      // opening over a jump (K10 Paysages 2))
      if (fit && [[1.2, 0], [1.6, 0], [2.0, 0], [0.8, 1], [0.8, -1], [1.6, 1], [1.6, -1]].some(([dd, sd]) => fit.classAt(gx - fnx * dd + fnz * sd, gz - fnz * dd - fnx * sd) >= 0)) continue;   // (or beside it, within 1 m: K10 Paysages 2)
      const gy = [1.2, 1.6, 2.0].map((dd) => terr(gx - fnx * dd, gz - fnz * dd)).sort((a, c) => a - c)[1];   // (the garden level, as the walls read it)
      if (!(lo < Infinity) || !(gy === gy) || gy - lo <= 0.3) continue;
      const hs = new Set(); for (let i = 0; i < treads.length; i += 3) if ((treads[i] - gx) ** 2 + (treads[i + 2] - gz) ** 2 < 6.25 && treads[i + 1] > lo + 0.05 && treads[i + 1] < gy + 0.1) hs.add(Math.round(treads[i + 1] * 20));
      if (hs.size < 2) bad.push({ x: gx, z: gz, area: 2, v: gy - lo });
    }
    group(bad, "gateNoSteps", 1.0);
  }
}
items.sort((a, c3) => c3.score - a.score);
const tm = d.times || {};
const perf = { roadMs: tm.roads || 0, weldMs: (tm["terrain weld"] || 0) + (tm["edge field"] || 0), surfMs: tm["surfaces + width fit"] || 0, roadTris: d.road.triangles || 0 };
console.log(JSON.stringify({ tile: T, sum, perf, items: items.slice(0, 200) }));
