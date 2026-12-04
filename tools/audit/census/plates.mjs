// CENSUS: STREET-NAME PLATES ON THEIR MOUNT, PARALLEL TO THE STREET THEY NAME (claude/nodefix 2026-12-04, owner playtest
// 2026-11-18 "a street-name plate floating away from its pole; signs in the wrong rotation"; rule plate-on-mount-along-street,
// gate row `plates`). The plates as the city DRAWS them: data/streetlife plates through the street-life worker
// (viewer/streetlife/streetlifeWorker.js: ART_CLEAR wall plates dropped) and layout.js (a post plate 2.6 m up, 4 cm in front
// of its post's axis; a wall plate's back on the data spot, which the builder put 2 cm in front of the wall), their posts
// as the street kit draws them (data/streetkit posts), the walls as the tile worker builds them (viewer/tileData.js through
// the gate tile cache: walls, kit walls, details, roofs; the heroes' solids hidden).
//
//   postGap   a post plate whose kit post stands elsewhere: > 0.15 m apart, the post's foot not at the plate's foot
//             (|dy| > 0.05 m) or the post turned away from the plate (> 5 deg): the plate hangs in the air beside its post
//   wallGap   a wall plate with no drawn wall behind it: 5 rays (centre, +-0.35 m across, +-0.12 m up / down) from 1 m in
//             front of the plate along -n; the drawn wall more than 8 cm behind the plate's back (floating: the solid it
//             was put on is hidden by a hero, or the drawn wall stands elsewhere) or more than 4 mm in front of it (buried
//             in the wall); kind `none` = no wall within 1.5 m behind
//   facing    a plate not parallel to the street it names: its face more than 30 deg off the axis of that street's
//             nearest centre-line piece (OSM, data/tiles/<T>/roads.json, same name, within 40 m), or a wall plate whose
//             face looks away from that street (on the back of its wall). A plate is read from the street it names.
//
//   node --import ./tools/road_audit/register.mjs tools/audit/census/plates.mjs [--all | T ...] [--old] [--nowalls]
//        [--max postGap=0,wallGap=N,facing=M] [--out FILE] [--quiet]
//   --old: the plates as before claude/nodefix (?nodefix=old: each plate's `fit0` original, tools/streetlife/plateFit.mjs)
//   one tile at a time (a tile build is ~0.6 GB; --jobs N to run more)
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { runTiles, cli, json, at, ROOT, imp } from "./lib_street.mjs";

const { CHILD, TILES, OUT, JOBS, WORST, flag, opt } = cli();
const OLD = flag("--old"), NOWALLS = flag("--nowalls"), QUIET = flag("--quiet"), MAX = opt("--max", null);
export const LIM = { gap: 0.15, dy: 0.05, yawDeg: 5, wallBehind: 0.08, wallFront: 0.004, wallReach: 1.5, faceDeg: 30, nameReach: 40 };

if (!CHILD) {
  if (!TILES.length) { console.error("usage: plates.mjs [--all | T ...] [--old] [--nowalls] [--max k=v,...]"); process.exit(2); }
  const res = await runTiles(new URL(import.meta.url), TILES, { jobs: JOBS || 1, extra: [...(OLD ? ["--old"] : []), ...(NOWALLS ? ["--nowalls"] : [])], log: !QUIET });
  const sum = {}, items = { postGap: [], wallGap: [], facing: [] };
  for (const r of res) {
    if (r.error) continue;
    for (const [k, v] of Object.entries(r.counts)) sum[k] = (sum[k] || 0) + v;
    for (const k of Object.keys(items)) for (const it of r.items[k] || []) items[k].push({ tile: r.tile, ...it });
  }
  items.postGap.sort((a, b) => b.gap - a.gap); items.wallGap.sort((a, b) => Math.abs(b.off ?? 9) - Math.abs(a.off ?? 9)); items.facing.sort((a, b) => b.off - a.off);
  const byKind = {}; for (const it of items.wallGap) byKind[it.kind] = (byKind[it.kind] || 0) + 1;
  const byCause = {}; for (const it of items.facing) byCause[it.mount] = (byCause[it.mount] || 0) + 1;
  console.log(`plates census${OLD ? " (old)" : ""}, ${res.length} tiles${res.some((r) => r.error) ? ` (${res.filter((r) => r.error).length} failed)` : ""}`);
  console.log(JSON.stringify(sum));
  console.log("wallGap by kind:", JSON.stringify(byKind), " facing by mount:", JSON.stringify(byCause));
  for (const k of Object.keys(items)) { console.log(`worst ${k}:`); for (const it of items[k].slice(0, WORST)) console.log(`  ${it.tile} ${JSON.stringify(it)}`); }
  if (OUT) writeFileSync(OUT, JSON.stringify({ when: new Date().toISOString(), old: OLD, sum, items }, null, 1));
  let bad = res.some((r) => r.error) ? 1 : 0;
  if (MAX) for (const kv of MAX.split(",")) {
    const [k, v] = kv.split("="), n = sum[k] || 0;
    if (n > +v) { console.log(`FAIL ${k} ${n} > ${v}`); bad++; } else console.log(`ok ${k} ${n} <= ${v}`);
  }
  process.exit(bad ? 1 : 0);
}

// ------------------------------------------------------------------ child: one tile
const T = TILES[0];
const sl = json(join(ROOT, "data/streetlife", `${T}.json`)) || {};
const sk = json(join(ROOT, "data/streetkit", `${T}.json`)) || {};
const rd = json(join(ROOT, "data/tiles", T, "roads.json")) || {};
const { plateOld, namedSegments, streetAxisAt, drawnPlates } = await imp("viewer/streetlife/plateFit.js");
const { ART_CLEAR } = await imp("viewer/publicart/artRoots.js");
if (OLD) { plateOld(sl, sk); }
// as streetlifeWorker.js: a plate the pass dropped is not drawn, nor a wall plate on the public art kit's hidden solids
const plates = drawnPlates(sl.plates).filter((p) => p.mount !== "wall" || !ART_CLEAR.some(([x, z, r]) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r));
const counts = { plates: 0, post: 0, wall: 0, postGap: 0, wallGap: 0, wallNone: 0, wallFloat: 0, wallBuried: 0, facing: 0, facingWall: 0, facingPost: 0, facingBack: 0 };
const items = { postGap: [], wallGap: [], facing: [] };
const segs = namedSegments(rd);

// ---- post plates vs their posts
for (const p of plates) {
  counts.plates++;
  if (p.mount === "wall") { counts.wall++; continue; }
  counts.post++;
  let q = null, bd = Infinity;
  for (const o of sk.posts || []) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; q = o; } }
  const yawOff = q ? Math.abs(((q.yaw - Math.atan2(p.nx, p.nz)) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) * 180 / Math.PI : 180;
  // (a post plate's text is on both faces: a post turned half round still carries it)
  const yawd = Math.min(yawOff, 180 - yawOff);
  const dy = q ? Math.abs(q.y - p.y) : 99;
  if (!q || bd > LIM.gap || dy > LIM.dy || yawd > LIM.yawDeg) {
    counts.postGap++;
    items.postGap.push({ gap: +(q ? bd : 99).toFixed(2), dy: +dy.toFixed(2), yaw: Math.round(yawd), at: at(p.x, p.z), street: p.fr });
  }
}

// ---- every plate vs the street it names
for (const p of plates) {
  const a = streetAxisAt(segs, p.name, p.x, p.z, LIM.nameReach);
  if (!a) { counts.noStreet = (counts.noStreet || 0) + 1; continue; }
  const off = Math.asin(Math.min(1, Math.abs(p.nx * a.ux + p.nz * a.uz))) * 180 / Math.PI;     // 0 = parallel to the street
  const toward = (a.cx - p.x) * p.nx + (a.cz - p.z) * p.nz;                                          // > 0: the face looks at it
  const back = p.mount === "wall" && toward < 0;
  if (off > LIM.faceDeg || back) {
    counts.facing++; counts[p.mount === "wall" ? "facingWall" : "facingPost"]++; if (back) counts.facingBack++;
    items.facing.push({ mount: p.mount, off: Math.round(off), back, d: +a.d.toFixed(1), at: at(p.x, p.z), street: p.fr });
  }
}

// ---- wall plates vs the drawn walls
if (!NOWALLS && plates.some((p) => p.mount === "wall")) {
  const { buildTile, Bvh, concatSoups } = await imp("tools/audit/census/lib_mesh.mjs");
  const { d } = await buildTile(T);
  const B = d.buildings;
  const soup = concatSoups([{ name: "walls", pos: B.walls?.position }, { name: "kitWalls", pos: B.walls?.kit?.position }, { name: "details", pos: B.details?.position }, { name: "roofs", pos: B.roofs?.position }]);
  const bvh = soup.pos.length ? new Bvh(soup.pos) : null;
  for (const p of plates) {
    if (p.mount !== "wall") continue;
    let worst = null;
    for (const [u, v] of [[0, 0], [-0.35, 0], [0.35, 0], [0, -0.12], [0, 0.12]]) {
      const ox = p.x + p.nx * 1.0 + p.nz * u, oz = p.z + p.nz * 1.0 - p.nx * u;
      const h = bvh?.hit(ox, p.y + v, oz, -p.nx, 0, -p.nz, 1.0 + LIM.wallReach);
      const off = h && !h.back ? h.t - 1.0 : null;                    // + = the wall behind the plate's back
      const bad = off == null ? 9 : off > LIM.wallBehind ? off : off < -LIM.wallFront ? -off : 0;
      if (bad && (!worst || bad > worst.bad)) worst = { bad, off, u, v };
    }
    if (!worst) continue;
    const kind = worst.off == null ? "none" : worst.off > 0 ? "float" : "buried";
    counts.wallGap++; counts[kind === "none" ? "wallNone" : kind === "float" ? "wallFloat" : "wallBuried"]++;
    items.wallGap.push({ kind, off: worst.off == null ? null : +worst.off.toFixed(3), ray: [worst.u, worst.v], at: at(p.x, p.z), y: p.y, street: p.fr });
  }
}
console.log(JSON.stringify({ tile: T, counts, items }));
