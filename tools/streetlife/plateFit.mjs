// STREET-NAME PLATES ON THEIR MOUNT, ALONG THEIR STREET, baked (claude/nodefix 2026-12-04, rule plate-on-mount-along-street;
// census tools/audit/census/plates.mjs, gate row `plates`). Owner playtest 2026-11-18: "a street-name plate floating away
// from its pole; signs in the wrong rotation".
//
// Runs after tools/streetkit/build_streetkit.py (it calls this last) on data/streetlife + data/streetkit:
//   post plate  turned parallel to the street it NAMES where it stands (viewer/streetlife/plateFit.js streetAxisAt: that
//               street's nearest OSM centre-line piece), its face toward that street, its kit post turned with it.
//               Before: aimed along the arm's FIRST centre-line piece at the junction node (build_streetlife.py; a short
//               link or a bend there turned it across its street) and never turned again when snapProps.mjs moved it
//               out of the lane (up to 9 m, round a corner)
//   wall plate  judged against the walls the tile worker DRAWS (viewer/tileData.js in node, the heroes' solids hidden):
//               5 rays as the census; and against the street it names (parallel within 30 deg, looking at it).
//               - the drawn wall within 1.5 m behind / 0.5 m in front of it, parallel to the street: re-seated on it
//                 (2 cm off, the drawn wall's own normal)
//               - else, another plate of the same name at the same junction that is right: this one dropped
//               - else: put on its own post (the builder's fallback), the street's kerb on the plate's side nearest
//                 it (viewer/streets/carriageway.js offLane, as snapProps), out of every footprint; else dropped
// Each changed item keeps its state before this pass under `fit0` (plates [x, y, z, nx, nz, mount], posts [x, y, z, yaw];
// a post this pass added: fit0 null); dropped plates / posts are kept under platesDropped / postsDropped. ?nodefix=old in
// the viewer = plateFit.js plateOld. Idempotent: every run starts from plateOld.
//
//   node --import ./tools/road_audit/register.mjs tools/streetlife/plateFit.mjs [--all | T ...] [--dry] [--jobs N]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { runTiles, cli, json, ROOT, imp } from "../audit/census/lib_street.mjs";

const { CHILD, TILES, JOBS, flag } = cli();
const DRY = flag("--dry");
const RESEAT_BEHIND = 1.5, RESEAT_FRONT = 0.5, FACE_DEG = 30, OUT = 0.02;
// the re-seat tries: along the wall (du) and up / down (dv), nearest first
const SHIFTS = [0, -0.3, 0.3, -0.6, 0.6, -1.0, 1.0].flatMap((du) => [0, 0.35, -0.3, 0.7].map((dv) => [du, dv])).sort((a, b) => Math.abs(a[0]) + Math.abs(a[1]) - Math.abs(b[0]) - Math.abs(b[1]));

/** JSON with sorted keys (the Python writers' sort_keys=True, compact) */
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const dump = (o) => JSON.stringify(sorted(o));

if (!CHILD) {
  if (!TILES.length) { console.error("usage: plateFit.mjs [--all | T ...] [--dry]"); process.exit(2); }
  const res = await runTiles(new URL(import.meta.url), TILES, { jobs: JOBS || 1, extra: DRY ? ["--dry"] : [], log: false });
  const sum = {};
  for (const r of res) { if (r.error) continue; for (const [k, v] of Object.entries(r.stats)) sum[k] = (sum[k] || 0) + v; console.log(JSON.stringify(r)); }
  console.log(JSON.stringify({ sum, tiles: res.length, changed: res.filter((r) => r.changed).map((r) => r.tile), written: res.filter((r) => r.written).map((r) => r.tile) }));
  process.exit(res.some((r) => r.error) ? 1 : 0);
}

// ------------------------------------------------------------------ child: one tile
const T = TILES[0];
const slF = join(ROOT, "data/streetlife", `${T}.json`), skF = join(ROOT, "data/streetkit", `${T}.json`);
const sl = json(slF), sk = json(skF);
const stats = { post: 0, postTurned: 0, wall: 0, wallOk: 0, reseated: 0, dropped: 0, toPost: 0, failed: 0 };
const log = [];
if (!sl?.plates?.length || !sk) { console.log(JSON.stringify({ tile: T, stats, changed: false, written: false })); process.exit(0); }
const PF = await imp("viewer/streetlife/plateFit.js");
const slText0 = dump(sl), skText0 = dump(sk);
PF.plateOld(sl, sk);                                        // from the builders' state, every run
const rd = json(join(ROOT, "data/tiles", T, "roads.json")) || {};
const segs = PF.namedSegments(rd);
const deg = (r) => (r * 180) / Math.PI;
const r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4;
const offStreet = (nx, nz, a) => deg(Math.asin(Math.min(1, Math.abs(nx * a.ux + nz * a.uz))));
const postOf = (p) => sk.posts.find((q) => q.fit0 === undefined && Math.hypot(q.x - p.x, q.z - p.z) < 0.05);

// ---- post plates: parallel to their street where they stand
for (const p of sl.plates) {
  if (p.mount === "wall") continue;
  stats.post++;
  const a = PF.streetAxisAt(segs, p.name, p.x, p.z, 40);
  if (!a) continue;
  const [nx, nz] = PF.faceToStreet(a, p.x, p.z, [p.nx, p.nz]);
  if (Math.acos(Math.max(-1, Math.min(1, nx * p.nx + nz * p.nz))) < (1 * Math.PI) / 180) continue;
  const q = postOf(p);
  p.fit0 = [p.x, p.y, p.z, p.nx, p.nz, p.mount];
  Object.assign(p, { nx: r4(nx), nz: r4(nz), tx: r4(nz), tz: r4(-nx) });
  if (q) { q.fit0 = [q.x, q.y, q.z, q.yaw]; q.yaw = r4(Math.atan2(nx, nz)); }
  stats.postTurned++;
}

// ---- wall plates against the drawn walls and their street
const walls = sl.plates.filter((p) => p.mount === "wall");
stats.wall = walls.length;
if (walls.length) {
  const { buildTile, Bvh, concatSoups, footprintIndex } = await imp("tools/audit/census/lib_mesh.mjs");
  const { ART_CLEAR } = await imp("viewer/publicart/artRoots.js");
  const { d, bDoc } = await buildTile(T);
  const B = d.buildings;
  const soup = concatSoups([{ name: "walls", pos: B.walls?.position }, { name: "kitWalls", pos: B.walls?.kit?.position }, { name: "details", pos: B.details?.position }, { name: "roofs", pos: B.roofs?.position }]);
  const bvh = new Bvh(soup.pos), P = soup.pos;
  const fp = footprintIndex(bDoc.buildings);
  const triN = (t) => { const p = t * 9, ux = P[p + 3] - P[p], uz = P[p + 5] - P[p + 2], uy = P[p + 4] - P[p + 1], vx = P[p + 6] - P[p], vy = P[p + 7] - P[p + 1], vz = P[p + 8] - P[p + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, nz) || 1; return [nx / L, nz / L, Math.abs(ny) / (Math.hypot(nx, ny, nz) || 1)]; };
  const RAYS = [[0, 0], [-0.35, 0], [0.35, 0], [0, -0.12], [0, 0.12]];
  /** the drawn wall behind the plate on each ray: offsets (+ = behind its back), null = none within reach */
  const rays = (x, y, z, nx, nz) => RAYS.map(([u, v]) => { const h = bvh.hit(x + nx + nz * u, y + v, z + nz - nx * u, -nx, 0, -nz, 1.0 + RESEAT_BEHIND); return h && !h.back ? { off: h.t - 1.0, tri: h.tri } : null; });
  const onWall = (x, y, z, nx, nz) => rays(x, y, z, nx, nz).every((r) => r && r.off <= 0.08 && r.off >= -0.004);
  const faced = (p, nx, nz, x, z) => { const a = PF.streetAxisAt(segs, p.name, x, z, 40); if (!a) return true; return offStreet(nx, nz, a) <= FACE_DEG && (a.cx - x) * nx + (a.cz - z) * nz > 0; };
  const good = (p) => onWall(p.x, p.y, p.z, p.nx, p.nz) && faced(p, p.nx, p.nz, p.x, p.z);
  const hidden = (p) => ART_CLEAR.some(([x, z, r]) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r);
  let S = null;                                             // the street stage (lanes, the measured street), on demand
  const drop = [];
  for (const p of walls) {
    if (hidden(p) || good(p)) { stats.wallOk++; continue; }
    const f0 = [p.x, p.y, p.z, p.nx, p.nz, p.mount];
    // (1) the drawn wall is there, a little off, or the plate cuts a door canopy / pilaster / band on it: re-seated on
    // the drawn wall (each try's centre ray from 0.5 m in front, so a buried plate finds its face), slid along it and
    // up / down by up to 1 m / 0.7 m, the nearest spot where all 5 rays meet the wall
    let seated = false;
    for (const [du, dv] of SHIFTS) {
      const tx = p.nz, tz = -p.nx, qx = p.x + tx * du, qz = p.z + tz * du, y = p.y + dv;
      const h = bvh.hit(qx + p.nx * (1 + RESEAT_FRONT), y, qz + p.nz * (1 + RESEAT_FRONT), -p.nx, 0, -p.nz, 1 + RESEAT_FRONT + RESEAT_BEHIND);
      if (!h || h.back) continue;
      const [wx, wz, up] = triN(h.tri);
      if (up > 0.3) continue;                                          // a ledge / canopy top, not a wall
      const hx = qx + p.nx * (1 + RESEAT_FRONT - h.t), hz = qz + p.nz * (1 + RESEAT_FRONT - h.t);
      const flip = wx * p.nx + wz * p.nz < 0, nx = flip ? -wx : wx, nz = flip ? -wz : wz;
      const x = hx + nx * OUT, z = hz + nz * OUT;
      if (onWall(x, y, z, nx, nz) && faced(p, nx, nz, x, z)) {
        Object.assign(p, { x: r2(x), y: r2(y), z: r2(z), nx: r4(nx), nz: r4(nz), fit0: f0 });
        stats.reseated++; log.push(["reseated", p.fr, r2(x), r2(z), du, dv]); seated = true; break;
      }
    }
    if (seated) continue;
    // (2) another plate of this name at this junction is right: this one goes
    const twin = sl.plates.find((o) => o !== p && o.name === p.name && o.jx != null && Math.hypot(o.jx - p.jx, o.jz - p.jz) < 30 && (o.mount !== "wall" || good(o)) && !drop.includes(o));
    if (twin) { drop.push(p); stats.dropped++; log.push(["dropped (twin)", p.fr, p.x, p.z]); continue; }
    // (3) on its own post at the kerb of the street it names, on the plate's side
    const a = PF.streetAxisAt(segs, p.name, p.x, p.z, 40);
    if (!a) { drop.push(p); stats.dropped++; log.push(["dropped (no street)", p.fr, p.x, p.z]); continue; }
    if (!S) {
      const LS = await imp("tools/audit/census/lib_street.mjs");
      const st = await LS.streetTile(T);
      const CW = await imp("viewer/streets/carriageway.js");
      const { smoothPolyline } = await imp("viewer/track.js");
      const tracks = CW.trackIndex(st.tram.map((l) => smoothPolyline(l.line)));
      const hm = st.tile.hm;
      S = { st, CW, tracks, floorY: (x, z) => hm.sample(hm.orig, x, z) + (st.fit ? st.fit.lift(x, z) : 0) };
    }
    const sx = -a.uz, sz = a.ux, side = (p.x - a.cx) * sx + (p.z - a.cz) * sz >= 0 ? 1 : -1;
    let spot = null;
    for (const lat of [1.0, 0.0, 2.0]) {
      const qx = a.cx + sx * side * lat, qz = a.cz + sz * side * lat;
      const r = S.CW.offLane(qx, qz, S.st.lanes, S.st.fit, { tram: S.tracks, osm: true });
      if (!r.moved) continue;
      if (fp.at(r.x, r.z, 0.4) >= 0) continue;                         // in / against a building
      if ((r.x - a.cx) * sx * side + (r.z - a.cz) * sz * side < 0) continue;   // crossed to the far side
      spot = r; break;
    }
    if (!spot) { drop.push(p); stats.dropped++; log.push(["dropped (no kerb spot)", p.fr, p.x, p.z]); continue; }
    const a2 = PF.streetAxisAt(segs, p.name, spot.x, spot.z, 40) || a;
    const [nx, nz] = PF.faceToStreet(a2, spot.x, spot.z);
    const y = r2(S.floorY(spot.x, spot.z));
    Object.assign(p, { x: r2(spot.x), y, z: r2(spot.z), nx: r4(nx), nz: r4(nz), tx: r4(nz), tz: r4(-nx), mount: "post", fit0: f0 });
    sk.posts.push({ x: r2(spot.x), y, z: r2(spot.z), yaw: r4(Math.atan2(nx, nz)), fit0: null });
    stats.toPost++; log.push(["to post", p.fr, r2(spot.x), r2(spot.z)]);
  }
  for (const p of drop) { p.fit0 ??= [p.x, p.y, p.z, p.nx, p.nz, p.mount]; p.drop = true; }
}
if (sk.counts) sk.counts.posts = sk.posts.length;
const changed = dump(sl) !== slText0 || dump(sk) !== skText0;
if (changed && !DRY) { writeFileSync(slF, dump(sl)); writeFileSync(skF, dump(sk)); }
console.log(JSON.stringify({ tile: T, stats, changed, written: changed && !DRY, log }));
