// THE RAKED LEAF PILES OF THE PARKS (claude/leafz, docs/LEAVES.md "Piles", rule park-leaf-piles): data/leaves/piles.json,
// the scripted pile spots the leaf field (viewer/leaves/leafFieldCore.js) adds to its own wind piles. Round 1 shipped
// the file empty ("ready"), and the field's own piles need a step's foot (a kerb, a wall) or a crown over the spot: a
// park's lawns and paths have no step, so the Parc de Wolvendael showed none of the piles a park keeper rakes up.
// Where the keepers rake them (the park polygons of OSM, ODbL):
//   - along the paths: on the verge beside a footway / path / track, every 18-32 m (a stable hash), on the side away from
//     the nearer other path, only where a big deciduous crown is near (the leaves come from somewhere: <= 12 m);
//   - under the big trees: about one in five crowns >= 14 m tall (LiDAR crowns, features.json) gets one at 0.5-0.8 of
//     its crown radius, on a hashed bearing;
//   - never on a path (>= 0.8 m + the pile's radius off every path's edge), in a building, in water (OSM natural=water),
//     outside the park, under a conifer (labelled species -1), within 6 m of another pile.
// The season, the snow, the ground test (no roof, no carriageway, no steep bank) and the cap (16 piles drawn round the
// camera, the scripted ones first) are the leaf system's at run time (viewer/leaves/leafFieldCore.js, rule autumn-leaves).
//     node tools/leaves/buildPiles.mjs [--check]      (--check: no write, exit 1 when the file is stale)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setCrownSpecies, speciesAt } from "../../viewer/leaves/crownSeason.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const J = (p) => JSON.parse(readFileSync(path.join(ROOT, p), "utf8"));
const OUT = path.join(ROOT, "data/leaves/piles.json");
const CHECK = process.argv.includes("--check");

// pipeline/common.py wgs_to_local as the quadratic of tools/parkfence/build.mjs (max error 0.7 mm over the city)
const toLocal = (lon, lat) => { const u = lon - 4.36, v = lat - 50.795;
  return [739.99186 + 70503.28252 * u + 12.080496 * v + 0.0552472 * u * u - 1498.13872 * u * v - 0.0076268 * v * v,
    445.514106 + 7.6565977 * u - 111239.18349 * v - 474.759393 * u * u - 0.174368 * u * v - 14.558541 * v * v]; };
const hash2 = (x, y, s) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const inRing = (R, x, z) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const [xi, zi] = R[i], [xj, zj] = R[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
const ringArea = (R) => { let s = 0; for (let i = 0; i < R.length; i++) { const a = R[i], b = R[(i + 1) % R.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s / 2); };
const dSeg = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz; let t = L ? ((x - a[0]) * dx + (z - a[1]) * dz) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz); };

export const PILES = {
  minPark: 5000,          // m2: parks smaller than this are a square's lawn: the field's piles are enough
  pathStep: [18, 32],     // m between path piles (hashed)
  treeNear: 12,           // m: a path pile needs a big deciduous crown this near
  bigTree: 14,            // m: a "big tree"
  treeShare: 0.22,        // of the big trees get a pile under them
  pathClear: 0.8,         // m off a path's edge (+ the pile's radius)
  spacing: 6,             // m between piles
  r: [0.7, 1.2], h: [0.26, 0.42],   // raked heaps: bigger than the wind piles (0.5-1.05 m, 0.12-0.28 m)
};
const PATH_W = { footway: 1.6, path: 1.2, track: 2.6, pedestrian: 3.0, cycleway: 2.0, bridleway: 2.0, service: 3.5, steps: 1.6, living_street: 4.0, residential: 5.5 };

export function buildPiles() {
  const area = J("data/raw/osm/area.json").elements;
  const N = new Map(), W = new Map(), Rl = new Map();
  for (const e of area) (e.type === "node" ? N : e.type === "way" ? W : Rl).set(e.id, e);
  const ll = (id) => { const q = N.get(id); return q ? toLocal(q.lon, q.lat) : null; };
  const ringOf = (ids) => { const r = ids.map(ll); return r.some((p) => !p) ? null : r; };
  // ---- the parks: closed ways + multipolygons' outer rings
  const parks = [];
  for (const w of W.values()) if (w.tags?.leisure === "park" && w.nodes[0] === w.nodes[w.nodes.length - 1]) { const r = ringOf(w.nodes); if (r) parks.push({ id: `w${w.id}`, name: w.tags.name || "", rings: [r] }); }
  for (const rel of Rl.values()) {
    if (rel.tags?.leisure !== "park") continue;
    const segs = rel.members.filter((m) => m.type === "way" && m.role === "outer" && W.get(m.ref)).map((m) => W.get(m.ref).nodes.slice());
    const rings = [];
    while (segs.length) {
      let ring = segs.shift();
      while (ring[0] !== ring[ring.length - 1]) { const last = ring[ring.length - 1]; const i = segs.findIndex((s) => s[0] === last || s[s.length - 1] === last); if (i < 0) break; let s = segs.splice(i, 1)[0]; if (s[0] !== last) s = s.reverse(); ring = ring.concat(s.slice(1)); }
      if (ring[0] === ring[ring.length - 1]) { const r = ringOf(ring); if (r) rings.push(r); }
    }
    if (rings.length) parks.push({ id: `r${rel.id}`, name: rel.tags.name || "", rings });
  }
  const parkList = parks.map((p) => ({ ...p, area: p.rings.reduce((s, r) => s + ringArea(r), 0) })).filter((p) => p.area >= PILES.minPark).sort((a, b) => a.id.localeCompare(b.id));
  // ---- paths, water (polylines / rings in city metres)
  const paths = [], water = [];
  for (const w of W.values()) {
    const t = w.tags || {};
    if (t.highway && PATH_W[t.highway] !== undefined) { const p = ringOf(w.nodes); if (p) paths.push({ pts: p, hw: (+t.width || PATH_W[t.highway]) / 2, kind: t.highway }); }
    if (t.natural === "water" && w.nodes[0] === w.nodes[w.nodes.length - 1]) { const r = ringOf(w.nodes); if (r) water.push(r); }
  }
  // ---- the city: tiles' buildings + LiDAR crowns
  const manifest = J("data/tiles/manifest.json");
  setCrownSpecies(existsSync(path.join(ROOT, "data/leaves/leaf_species.json")) ? J("data/leaves/leaf_species.json") : null);
  const out = [], perPark = {};
  const G = new Map(), gk = (x, z) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
  const tooClose = (x, z) => { const i = Math.floor(x / 8), j = Math.floor(z / 8); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of G.get(`${i + a},${j + b}`) || []) if (Math.hypot(p[0] - x, p[1] - z) < PILES.spacing) return true; return false; };
  const keep = (p) => { out.push(p); const k = gk(p[0], p[1]); if (!G.has(k)) G.set(k, []); G.get(k).push(p); };
  for (const park of parkList) {
    const xs = park.rings.flat().map((p) => p[0]), zs = park.rings.flat().map((p) => p[1]);
    const bb = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
    const inPark = (x, z) => park.rings.some((r) => inRing(r, x, z));
    const tiles = manifest.tiles.filter((t) => t.bounds.x[1] > bb[0] && t.bounds.x[0] < bb[2] && t.bounds.z[1] > bb[1] && t.bounds.z[0] < bb[3] && existsSync(path.join(ROOT, "data/tiles", t.name, "features.json")));
    const blds = [], trees = [];
    for (const t of tiles) {
      for (const b of J(`data/tiles/${t.name}/buildings.json`).buildings) { const r = b.footprint[0]; if (r.some(([x, z]) => x > bb[0] - 5 && x < bb[2] + 5 && z > bb[1] - 5 && z < bb[3] + 5)) blds.push(r); }
      for (const tr of J(`data/tiles/${t.name}/features.json`).trees || []) {
        if (tr.x < t.bounds.x[0] || tr.x >= t.bounds.x[1] || tr.z < t.bounds.z[0] || tr.z >= t.bounds.z[1]) continue;
        if ((tr.height ?? 0) >= PILES.bigTree && inPark(tr.x, tr.z) && speciesAt(tr.x, tr.z) >= 0) trees.push({ x: tr.x, z: tr.z, r: tr.crown ?? Math.max(1.5, tr.height * 0.22) });
      }
    }
    const near = paths.filter((p) => p.pts.some(([x, z]) => x > bb[0] - 10 && x < bb[2] + 10 && z > bb[1] - 10 && z < bb[3] + 10));
    const offPaths = (x, z, r) => near.every((p) => { for (let i = 0; i < p.pts.length - 1; i++) if (dSeg(x, z, p.pts[i], p.pts[i + 1]) < p.hw + PILES.pathClear + r) return false; return true; });
    const free = (x, z, r) => inPark(x, z) && offPaths(x, z, r) && !blds.some((R) => inRing(R, x, z)) && !water.some((R) => inRing(R, x, z)) && !tooClose(x, z);
    const treeNear = (x, z) => trees.some((t) => Math.hypot(t.x - x, t.z - z) < PILES.treeNear + t.r * 0.5);
    let n = 0;
    const pile = (x, z, s) => { const r = PILES.r[0] + (PILES.r[1] - PILES.r[0]) * hash2(Math.round(x * 4), Math.round(z * 4), s); const h = PILES.h[0] + (PILES.h[1] - PILES.h[0]) * hash2(Math.round(x * 4), Math.round(z * 4), s + 1); return [+x.toFixed(2), +z.toFixed(2), +r.toFixed(2), +h.toFixed(2)]; };
    // 1. along the paths inside the park
    for (const p of near) {
      if (p.kind === "steps" || p.kind === "residential" || p.kind === "living_street") continue;
      let walked = 0, next = PILES.pathStep[0] + (PILES.pathStep[1] - PILES.pathStep[0]) * hash2(Math.round(p.pts[0][0]), Math.round(p.pts[0][1]), 51);
      for (let i = 0; i < p.pts.length - 1; i++) {
        const a = p.pts[i], b = p.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) continue;
        const tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L;
        while (walked + L >= next) {
          const u = next - walked, x0 = a[0] + tx * u, z0 = a[1] + tz * u;
          next += PILES.pathStep[0] + (PILES.pathStep[1] - PILES.pathStep[0]) * hash2(Math.round(x0), Math.round(z0), 53);
          if (!inPark(x0, z0) || !treeNear(x0, z0)) continue;
          const side0 = hash2(Math.round(x0), Math.round(z0), 55) < 0.5 ? 1 : -1;
          for (const side of [side0, -side0]) {
            const q = pile(x0, z0, 57), off = p.hw + PILES.pathClear + q[2] + 0.15;
            const x = x0 - tz * off * side, z = z0 + tx * off * side;
            if (!free(x, z, q[2])) continue;
            keep(pile(x, z, 57)); n++; break;
          }
        }
        walked += L;
      }
    }
    // 2. under the big trees
    for (const t of trees.sort((a, b) => a.x - b.x || a.z - b.z)) {
      const hx = Math.round(t.x * 4), hz = Math.round(t.z * 4);
      if (hash2(hx, hz, 61) > PILES.treeShare) continue;
      const ang = 2 * Math.PI * hash2(hx, hz, 63), f = 0.5 + 0.3 * hash2(hx, hz, 65), x = t.x + Math.cos(ang) * t.r * f, z = t.z + Math.sin(ang) * t.r * f;
      const q = pile(x, z, 67);
      if (!free(x, z, q[2])) continue;
      keep(q); n++;
    }
    perPark[park.name || park.id] = (perPark[park.name || park.id] || 0) + n;
  }
  out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { source: "claude/leafz: raked leaf piles in the parks (OSM leisure=park >= 0.5 ha, ODbL): along the paths' verges near big deciduous crowns and under one in five big trees, via tools/leaves/buildPiles.mjs; [x, z, radius m, height m]",
    parks: perPark, piles: out };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const doc = buildPiles(), text = JSON.stringify(doc);
  const old = existsSync(OUT) ? readFileSync(OUT, "utf8") : "";
  const top = Object.entries(doc.parks).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(", ");
  if (CHECK) { const same = old.trim() === text.trim(); console.log(`${same ? "PASS" : "FAIL"} piles.json ${same ? "current" : "stale (node tools/leaves/buildPiles.mjs)"}: ${doc.piles.length} piles (${top})`); process.exit(same ? 0 : 1); }
  writeFileSync(OUT, text + "\n");
  console.log(`data/leaves/piles.json: ${doc.piles.length} piles in ${Object.keys(doc.parks).length} parks (${top})`);
}
