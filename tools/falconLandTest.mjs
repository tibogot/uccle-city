// node --preserve-symlinks --import ./tools/road_audit/register.mjs --import ./tools/characters/threeHook.mjs tools/falconLandTest.mjs [--quiet] [--old] [--tiles I6,H6] [--sample F4,L8]
// THE FALCON LANDS ONLY ON WHAT IS DRAWN (gate row `falconland`, rule falcon-land-drawn; owner 2026-12-02: "a lot of time
// when landing the falcon lands on a not visible mesh making it look he's floating"). Real tiles round the game's start
// (I6: the Place de Saint-Job, the church, the eyrie; H6) and a sample of the city (F4, L8), built by the tile worker's own
// code (tools/gate/tileBuild.mjs), as the city's falcon world reads them (cityStream.js CityFalconWorld + cityGymWorld.js:
// the drawn ground, the drawn roof grid, the façade kit, the lamps, the front gardens' stand-ins, the street trees' crowns
// as today's season draws them, Saint-Job's proxy from its DRAWN LOD0 (stjob.glb, until 170 m: the landing distance)).
// Every place the falcon may land is checked against the DRAWN geometry under it (within 3 cm):
//   perches   every ledge the pool offers round a grid of centres (roof edges, ridges, chimneys, sills, railings, walls,
//             pillars, lamps, the church's roosts), each at its point and, for a pad (a sill, a railing, a lamp, a ridge, a
//             church point), over its whole shape (its ends and its across range): the floor it gives there
//   touch-downs  random points over each tile and round the church: where the world lets the falcon touch down (a floor
//             that is not `noland`), the drawn top there
//   trees     today's season: bare crowns (December) give no perch and no landing floor; with the summer crowns they do
// The drawn truth: the drawn roof triangles, the drive surface, the kit pieces' own mesh (models/facadekit/kit.bin: the
// sill's top face across its depth and length, the handrail's top), the lamp model's iron, the roof kit's boxes, the
// garden walls' / pillars' boxes (drawn as such), Saint-Job's LOD0 triangles. A leafy crown is accepted as itself.
// --old: the world before round 6 (?falconland=old): must FAIL. Self-test: the same.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2), QUIET = args.includes("--quiet"), OLD = args.includes("--old"), arg = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const TILES = [...arg("--tiles", "I6,H6").split(","), ...arg("--sample", "F4,L8").split(",")].filter(Boolean);
globalThis.location = { search: OLD ? "?falconland=old" : "" };
globalThis.self ??= globalThis;
const el = () => ({ style: { setProperty() {} }, append() {}, classList: { add() {}, remove() {}, toggle() {} } });
if (!globalThis.document?.body) globalThis.document = { ...(globalThis.document || {}), createElement: el, body: el(), head: el() };
if (!globalThis.OffscreenCanvas) globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return new Proxy({}, { get: (t, k) => (k === "getImageData" ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true }); } };
let seed0 = 7; Math.random = () => { seed0 = (seed0 * 1664525 + 1013904223) >>> 0; return seed0 / 4294967296; };
let seed = 11; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const imp = (p) => import(pathToFileURL(join(ROOT, p)).href);
const THREE = await import("three/webgpu");
const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
const { tileData } = await imp("tools/gate/tileBuild.mjs");
const { Heightmap } = await imp("viewer/heightmap.js");
const W_ = await imp("viewer/falconFlight/falconWorker.js");
// (the falcon world's worker jobs, in this process: falconWorker.js's own functions)
globalThis.Worker = class { constructor() {} postMessage(m) { setTimeout(() => { try { const r = m.kind === "raster" ? W_.raster(m) : W_.trees(m); this.onmessage({ data: { id: m.id, r } }); } catch (e) { this.onmessage({ data: { id: m.id, error: e.message } }); } }, 0); } };
const { CityFalconWorld, crownSolid, LAND_OLD, lampTopOf } = await imp("viewer/falconFlight/cityStream.js");
const { CityGymWorld } = await imp("viewer/falconFlight/cityGymWorld.js");
const { driveHeight } = await imp("viewer/drive/colliders.js");
const { gardenInstancesGen, standinGeometries } = await imp("viewer/gardens/gardenKit.js");
const { placedLampSites } = await imp("viewer/streets/lampPlace.js");
const { streetFit } = await imp("viewer/streets/fitCore.js");
const { loadLampModel } = await imp("viewer/lampModel.js");
const results = [];
const check = (name, ok, info) => { results.push({ name, ok }); if (!QUIET || !ok) console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${info}`); };
const TOL = 0.03;

// ------------------------------------------------------------------------------------------------ the tiles
const entries = JSON.parse(readFileSync(join(ROOT, "tools/boot3/entries.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(ROOT, "data/tiles/manifest.json"), "utf8"));
const base = pathToFileURL(join(ROOT, "data/tiles") + "/").href;
const SG = standinGeometries();
const tiles = [];
const log0 = console.log;
const M4 = new THREE.Matrix4();
for (const T of TILES) {
  const m = manifest.tiles.find((t) => t.name === T && t.status === "built"); if (!m) continue;
  const entry = { ...entries.find((e) => !e.lite).entry, ...m, cache: false };
  console.log = () => {};
  const d = await tileData(entry, base);
  console.log = log0;
  const hm = Heightmap.from(d.hdr, d.y, d.orig), b = d.bounds;
  const group = new THREE.Group(); group.name = `features-${T}`;
  const gp = join(ROOT, "data/gardens", `${T}.json`);
  if (existsSync(gp)) {
    const doc = JSON.parse(readFileSync(gp, "utf8"));
    const gen = gardenInstancesGen(doc, (x, z) => driveHeight(hm, d.drive.ground, x, z), { hedgeFronts: true, hedges: true });
    let r; while (!(r = gen.next()).done);
    const g = r.value, hf = g.stand.hedgeFrom ?? g.stand.wall.length;
    const stand = { wall: g.stand.wall.slice(0, hf), hedge: g.stand.wall.slice(hf), pillar: g.stand.pillar, gate: g.stand.gate };
    for (const [k, nm] of [["wall", "furniture-gardenwall"], ["hedge", "furniture-gardenhedge"], ["pillar", "furniture-gardenpillar"], ["gate", "furniture-gardengate"]]) {
      const a = stand[k]; if (!a.length) continue;
      const mesh = new THREE.InstancedMesh(SG[k === "hedge" ? "wall" : k], new THREE.MeshBasicNodeMaterial(), a.length / 16);
      for (let i = 0; i < a.length / 16; i++) { M4.fromArray(a, i * 16); mesh.setMatrixAt(i, M4); }
      mesh.name = nm; mesh.visible = false; group.add(mesh);
    }
  }
  group.updateMatrixWorld(true);
  const fit = d.road?.surfaceData ? streetFit(d.road.surfaceData) : null;
  const t = { name: T, bounds: b, hm, roofs: d.roofs, kit: d.buildings.kit, roofCols: d.buildings.roofKit?.cols ?? null, drive: d.drive, feats: d.feats, drawn: { lamps: [] }, groups: [group], d };
  t.drawn.lamps = placedLampSites(d.roads, b, fit?.placeLamp).map((q) => ({ x: q.x, z: q.z, yaw: q.yaw || 0, y: driveHeight(hm, d.drive.ground, q.x, q.z) + 0.12 }));
  tiles.push(t);
}
const tileOf = (x, z) => tiles.find((t) => x >= t.bounds.x0 && x < t.bounds.x1 && z >= t.bounds.z0 && z < t.bounds.z1);

// ------------------------------------------------------------------------------------------------ the drawn truth
/** triangles in 2 m buckets: tops(x, z) -> every triangle's height over the point */
function triGrid(P, I, nTri) {
  const cell = new Map();
  for (let t = 0; t < nTri; t++) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let c = 0; c < 3; c++) { const v = I(t * 3 + c) * 3; x0 = Math.min(x0, P[v]); x1 = Math.max(x1, P[v]); z0 = Math.min(z0, P[v + 2]); z1 = Math.max(z1, P[v + 2]); }
    if (x1 - x0 > 400 || z1 - z0 > 400) continue;
    for (let i = Math.floor(x0 / 2); i <= Math.floor(x1 / 2); i++) for (let j = Math.floor(z0 / 2); j <= Math.floor(z1 / 2); j++) { const k = i * 100000 + j; let L = cell.get(k); if (!L) cell.set(k, (L = [])); L.push(t); }
  }
  return (x, z, out) => {
    const L = cell.get(Math.floor(x / 2) * 100000 + Math.floor(z / 2)); if (!L) return;
    for (const t of L) {
      const a = I(t * 3) * 3, c = I(t * 3 + 1) * 3, e = I(t * 3 + 2) * 3;
      const ax = P[a], az = P[a + 2], bx = P[c], bz = P[c + 2], cx = P[e], cz = P[e + 2];
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(den) < 1e-10) continue;
      const w1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, w2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, w3 = 1 - w1 - w2;
      if (w1 < -1e-6 || w2 < -1e-6 || w3 < -1e-6) continue;
      out.push(w1 * P[a + 1] + w2 * P[c + 1] + w3 * P[e + 1]);
    }
  };
}
const SOURCES = [];
for (const t of tiles) { const DP = t.d.buildings.roofs.position; SOURCES.push(triGrid(DP, (k) => k, DP.length / 9)); }
// Saint-Job: its drawn LOD0 (the glb's near meshes), placed as main.js places it
const SJ = JSON.parse(readFileSync(join(ROOT, "models/stjob/stjob.json"), "utf8")).placement;
const glbB = readFileSync(join(ROOT, "models/stjob/stjob.glb"));
const gltf = await new Promise((ok, no) => new GLTFLoader().parse(glbB.buffer.slice(glbB.byteOffset, glbB.byteOffset + glbB.byteLength), "", ok, no));
const church = new THREE.Group();
{
  const isFar = (o) => { for (let p = o; p; p = p.parent) if (/StJob_far/.test(p.name)) return true; return false; };
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (o.isMesh && !isFar(o)) { const m = new THREE.Mesh(o.geometry, new THREE.MeshBasicNodeMaterial()); m.applyMatrix4(o.matrixWorld); church.add(m); } });
  church.position.set(...SJ.city_local_position); church.rotation.y = SJ.rotation_y_rad; church.updateMatrixWorld(true);
  const pos = []; church.traverse((o) => { if (!o.isMesh) return; const g = o.geometry, P = g.attributes.position, I = g.index, v = new THREE.Vector3(); for (let k = 0; k < I.count; k++) { v.fromBufferAttribute(P, I.getX(k)).applyMatrix4(o.matrixWorld); pos.push(v.x, v.y, v.z); } });
  const CP = new Float32Array(pos); SOURCES.push(triGrid(CP, (k) => k, CP.length / 9));
}
// the roof kit's boxes (their tops), the garden walls' / pillars' boxes (drawn as such), the drive surface
const MI = new THREE.Matrix4(), Wm = new THREE.Matrix4(), inv = new THREE.Matrix4(), vA = new THREE.Vector3(), vB = new THREE.Vector3();
function boxTops(x, z, out) {
  for (const t of tiles) {
    const C = t.roofCols; for (let k = 0; C && k < C.length; k += 5) if (x >= C[k] && x <= C[k + 2] && z >= C[k + 1] && z <= C[k + 3]) out.push(C[k + 4]);
    for (const m of t.groups[0].children) {
      if (!m.isInstancedMesh || !/gardenwall|gardenpillar/.test(m.name)) continue;
      const bb = m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox);
      for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, MI); const e = MI.elements; if (Math.abs(e[12] - x) > 6 || Math.abs(e[14] - z) > 6) continue;
        Wm.multiplyMatrices(m.matrixWorld, MI); inv.copy(Wm).invert();
        vA.set(x, 0, z).applyMatrix4(inv); vB.set(x, 1, z).applyMatrix4(inv);
        const dy = vB.y - vA.y; if (Math.abs(dy) < 1e-9) continue;
        const s = (bb.max.y - vA.y) / dy, lx = vA.x + (vB.x - vA.x) * s, lz = vA.z + (vB.z - vA.z) * s;
        if (lx >= bb.min.x - 1e-4 && lx <= bb.max.x + 1e-4 && lz >= bb.min.z - 1e-4 && lz <= bb.max.z + 1e-4) out.push(s);
      }
    }
    if (x >= t.bounds.x0 && x < t.bounds.x1 && z >= t.bounds.z0 && z < t.bounds.z1) out.push(driveHeight(t.hm, t.drive.ground, x, z));
  }
}
// the façade kit: the sill's top face (its own mesh: the upper envelope over its depth, the slice's length), the handrail
const kitJ = JSON.parse(readFileSync(join(ROOT, "models/facadekit/kit.json"), "utf8")), kitB = readFileSync(join(ROOT, "models/facadekit/kit.bin"));
const kitBuf = kitB.buffer.slice(kitB.byteOffset, kitB.byteOffset + kitB.byteLength);
function profile(piece, under = Infinity, band = 0.02, gap = Infinity) {
  const s = kitJ.pieces[piece]?.lods[0]?.opaque; if (!s) return null;
  const P = new Float32Array(kitBuf, s.vOff, s.vCount * 3), top = new Map();
  let hi = -Infinity;
  for (let i = 0; i < s.vCount; i++) { const y = P[i * 3 + 1]; if (y < under) hi = Math.max(hi, y); }
  for (let i = 0; i < s.vCount; i++) { const y = P[i * 3 + 1]; if (y >= under || y < hi - band) continue; const z = Math.round(P[i * 3 + 2] * 2000) / 2000; top.set(z, Math.max(top.get(z) ?? -Infinity, y)); }
  const zs = [...top.keys()].sort((a, b) => a - b);
  return { z0: zs[0], z1: zs[zs.length - 1], at: (z) => { let lo = null, up = null; for (const q of zs) { if (q <= z) lo = q; if (q >= z && up == null) up = q; } if (lo == null || up == null || up - lo > gap) return null; return lo === up ? top.get(lo) : top.get(lo) + (top.get(up) - top.get(lo)) * (z - lo) / (up - lo); }, ref: kitJ.pieces[piece].ref[0], hx: kitJ.pieces[piece].bounds[1][0] };
}
const PROF = { sill: profile("sill"), balcony: profile("balcony", 0.9555, 0.006, 0.02), balconyP: profile("balcony", 0.9555, 0.006, 0.02), balconnet: profile("balconnet", 0.9755, 0.006, 0.02), balconnetP: profile("balconnet", 0.9755, 0.006, 0.02) };
if (process.env.DEBUGPAD) for (const [k, p] of Object.entries(PROF)) log0("prof", k, p?.z0, p?.z1, p?.at(p.z0), p?.at((p.z0 + p.z1) / 2));
function kitTops(x, z, out) {
  for (const t of tiles) {
    const K = t.kit?.pieces; if (!K) continue;
    for (const nm of Object.keys(PROF)) {
      const A = K[nm], pf = PROF[nm]; if (!A || !pf) continue;
      for (let o = 0; o < A.length; o += 14) {
        const dx = x - A[o], dz = z - A[o + 2]; if (Math.abs(dx) > 2.5 || Math.abs(dz) > 2.5) continue;
        const nx = A[o + 3], nz = A[o + 4], out_ = dx * nx + dz * nz, along = dx * nz - dz * nx;
        const half = pf.hx + (A[o + 5] - pf.ref) / 2;               // (the 9-slice: the ends move with the opening's width)
        if (Math.abs(along) > half || out_ < pf.z0 || out_ > pf.z1) continue;
        const y = pf.at(out_); if (y != null) out.push(A[o + 1] + y);
      }
    }
  }
}
// the lamps: the lamp model's own triangles (iron + glass, LOD0) in the lamp's frame: the highest one over the point
const LM = await loadLampModel().catch(() => null);
const LAMP_TRI = [];
let LAMP_TOP = null;
if (LM?.lods?.[0]) {
  const glass = LM.lods[0].glass, iron = LM.lods[0].iron; glass.computeBoundingBox();
  const gb = glass.boundingBox, gx = (gb.min.x + gb.max.x) / 2, gz = (gb.min.z + gb.max.z) / 2, P = iron.attributes.position;
  let top = gb.max.y, cap = gb.max.y;
  for (let i = 0; i < P.count; i++) { const r = Math.hypot(P.getX(i) - gx, P.getZ(i) - gz); if (r < 0.12) top = Math.max(top, P.getY(i)); if (r < 0.03) cap = Math.max(cap, P.getY(i)); }
  LAMP_TOP = lampTopOf(LM);
  for (const g of [iron, glass]) { const A = g.attributes.position.array, I = g.index; LAMP_TRI.push(triGrid(A, I ? (k) => I.getX(k) : (k) => k, (I ? I.count : A.length / 3) / 3)); }
}
const _lt = [];
function lampTops(x, z, out) {
  for (const t of tiles) for (const q of t.drawn.lamps) {
    if (Math.abs(q.x - x) > 3 || Math.abs(q.z - z) > 3) continue;
    const c = Math.cos(q.yaw), sn = Math.sin(q.yaw), dx = x - q.x, dz = z - q.z, lx = dx * c - dz * sn, lz = dx * sn + dz * c;
    _lt.length = 0; for (const S of LAMP_TRI) S(lx, lz, _lt);
    for (const v of _lt) out.push(q.y + v);
  }
}
const _tops = [];
/** is there a DRAWN top within TOL of y at (x, z)? (leafy crowns: the crown itself) */
function drawnAt(x, z, y) {
  _tops.length = 0;
  for (const S of SOURCES) S(x, z, _tops);
  boxTops(x, z, _tops); kitTops(x, z, _tops); lampTops(x, z, _tops);
  let best = Infinity;
  for (const h of _tops) best = Math.min(best, Math.abs(h - y));
  return best;
}

// ------------------------------------------------------------------------------------------------ the worlds
const DIMS = { V: new Float32Array([0, 0, 8.2, 4.5, 3.0, 0.4]), nVar: 1, H: 12 };    // (cityFlyer.js measureTrees "simple")
async function makeWorld(landOld, bare) {
  const city = { tiles, decks: [], deckY: () => null };
  const w = new CityFalconWorld({ city, manifest, base, hide: [], log: () => {} });
  w.landOld = landOld; w.bare = bare; w.lampTop = LAMP_TOP; w.treeDims = () => DIMS;
  w.syncFurniture(); for (let k = 0; k < 100000 && w.furnStep(5000) > 0; k++);
  w.syncTrees(); for (let k = 0; k < 200 && w.treeList.length < tiles.filter((t) => t.feats?.trees?.length).length; k++) await new Promise((r) => setTimeout(r, 5));
  w.setChurch({ position: new THREE.Vector3(...SJ.city_local_position), rotationY: SJ.rotation_y_rad });
  if (!landOld) await w.addProxy("stjob", church);
  w.ridges = []; w.buildRoosts();
  return w;
}

/** every bad landing place of a world: [{ what, x, y, z, off }] */
function audit(w) {
  const gw = new CityGymWorld(w);
  const bad = [], stats = { perches: 0, padPts: 0, touch: 0, kinds: {}, trees: 0 };
  const seen = new Set();
  const centres = [];
  for (const t of tiles) { const b = t.bounds; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) centres.push([b.x0 + (i + 0.5) * (b.x1 - b.x0) / 3, b.z0 + (j + 0.5) * (b.z1 - b.z0) / 3]); }
  centres.push([SJ.city_local_position[0], SJ.city_local_position[2]]);
  for (const [cx, cz] of centres) {
    gw.rebuild(cx, cz);
    for (const l of gw.ledges) {
      if (l.k < 0 || !tileOf(l.x, l.z)) continue;
      const key = `${Math.round(l.x * 20)},${Math.round(l.z * 20)},${Math.round(l.y * 20)}`; if (seen.has(key)) continue; seen.add(key);
      stats.perches++; stats.kinds[l.kind] = (stats.kinds[l.kind] ?? 0) + 1;
      if (l.kind === "tree") { stats.trees++; if (w.bare) bad.push({ what: "tree perch on a bare crown", x: l.x, y: l.y, z: l.z, off: Infinity }); continue; }
      const off = drawnAt(l.x, l.z, l.y);
      if (off > TOL) bad.push({ what: `${l.kind} perch`, x: l.x, y: l.y, z: l.z, off });
      // a pad: the floor it gives over its whole shape (the gym world's column there, from just over it)
      if (l.ha != null && ["ridge", "sill", "railing", "lamp", "church", "eyrie"].includes(l.kind)) {
        const pts = l.ha < 0 ? [[-l.ha * 0.95, 0], [l.ha * 0.95, 0], [0, -l.ha * 0.95], [0, l.ha * 0.95]] : [[l.ha * 0.95, 0], [-l.ha * 0.95, 0], [0, l.c0 * 0.95], [0, l.c1 * 0.95]];
        for (const [a, c] of pts) {
          // (along u, across = u turned: (uz, -ux); a disc: x / z)
          const x = l.ha < 0 ? l.x + a : l.x + l.ux * a + l.uz * c, z = l.ha < 0 ? l.z + c : l.z + l.uz * a - l.ux * c;
          const col = gw.column(x, z, l.y + 0.2);
          if (col.pad < 0 || Math.abs(col.floor - l.y) > 1e-3) continue;   // (the pad does not reach there: its own floor)
          stats.padPts++;
          const o2 = drawnAt(x, z, col.floor);
          if (o2 > TOL) bad.push({ what: `${l.kind} pad edge`, x, y: col.floor, z, off: o2 });
          if (o2 > TOL && process.env.DEBUGPAD && bad.length < 6) {
            const KP = tileOf(l.x, l.z).kit.pieces, A = l.kind === "sill" ? KP.sill : [...(KP.balcony || []), ...(KP.balconyP || []), ...(KP.balconnet || []), ...(KP.balconnetP || [])];
            let bo = -1, bd = 9; for (let o = 0; o < A.length; o += 14) { const d = Math.hypot(A[o] - l.x, A[o + 2] - l.z); if (d < bd) { bd = d; bo = o; } }
            if (bo >= 0) { const dx = x - A[bo], dz = z - A[bo + 2], nx = A[bo + 3], nz = A[bo + 4]; log0(`pad ${l.kind} ledge (${l.x.toFixed(3)},${l.z.toFixed(3)}) yaw ${l.yaw.toFixed(2)} u (${l.ux.toFixed(2)},${l.uz.toFixed(2)}) ha ${l.ha.toFixed(2)} c ${l.c0},${l.c1}; pt a ${a.toFixed(2)} c ${c.toFixed(2)}; vs piece n (${nx.toFixed(2)},${nz.toFixed(2)}) w ${A[bo + 5].toFixed(2)}: out ${(dx * nx + dz * nz).toFixed(3)} along ${(dx * nz - dz * nx).toFixed(3)} dy ${(col.floor - A[bo + 1]).toFixed(3)}`); }
          }
        }
      }
    }
  }
  // touch-downs: random points over each tile, denser round the church; the floor the gym world gives from 60 m up, and the
  // floors under a crown / an arch from just over them
  const pts = [];
  for (const t of tiles) for (let k = 0; k < 900; k++) pts.push([t.bounds.x0 + rnd() * (t.bounds.x1 - t.bounds.x0), t.bounds.z0 + rnd() * (t.bounds.z1 - t.bounds.z0)]);
  for (let k = 0; k < 900; k++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 30; pts.push([SJ.city_local_position[0] + Math.cos(a) * r, SJ.city_local_position[2] + Math.sin(a) * r]); }
  for (const [x, z] of pts) {
    if (!tileOf(x, z)) continue;
    let y = 1e4;
    for (let level = 0; level < 3; level++) {
      const c = gw.column(x, z, y);
      if (!c.noland) {
        stats.touch++;
        const off = drawnAt(x, z, c.floor);
        if (off > TOL && !(c.tree != null && !w.bare && treeLeafy(w, c))) bad.push({ what: c.tree != null ? "touch-down on a crown" : c.furn >= 0 ? "touch-down on a stand-in" : "touch-down", x, y: c.floor, z, off });
      }
      if (c.tree == null) break;
      y = c.floor - 0.5;                                             // (under a crown: the floor below it too)
    }
  }
  stats.treePerches = w.treePerches ? tiles.reduce((n, t) => n + w.treePerches((t.bounds.x0 + t.bounds.x1) / 2, (t.bounds.z0 + t.bounds.z1) / 2, 300).length, 0) : 0;
  return { bad, stats };
}
const treeLeafy = (w, c) => { const td = c.treeTile; return !td?.solid || td.solid[c.tree] === 1; };

const NEW = await makeWorld(LAND_OLD, true);
if (args.includes("--probe")) {
  const gw = new CityGymWorld(NEW);
  for (const s of arg("--probe").split(";")) {
    const [x, z, y] = s.split(",").map(Number);
    gw.rebuild(x, z);
    const c = gw.column(x, z, y + 0.3), T = [];
    for (const S of SOURCES) S(x, z, T); const tri = T.slice(); T.length = 0; boxTops(x, z, T); const bx = T.slice(); T.length = 0; kitTops(x, z, T); const kt = T.slice(); T.length = 0; lampTops(x, z, T);
    log0(`(${x}, ${z}) @${y}: floor ${c.floor.toFixed(3)} noland ${c.noland} pad ${c.pad}${c.pad >= 0 ? " " + gw.ledges[c.pad].kind + " ha " + gw.ledges[c.pad].ha.toFixed(2) : ""} furn ${c.furn} tree ${c.tree} | roof ${NEW.roof(x, z).toFixed(3)} sample ${NEW.roofSample(x, z).toFixed(3)} | tris ${tri.map((v) => v.toFixed(3)).join(" ")} | boxes ${bx.map((v) => v.toFixed(3)).join(" ")} | kit ${kt.map((v) => v.toFixed(3)).join(" ")} | lamp ${T.map((v) => v.toFixed(3)).join(" ")}`);
  }
  process.exit(0);
}
const R = audit(NEW);
const by = (L) => { const o = {}; for (const b of L) o[b.what] = (o[b.what] ?? 0) + 1; return Object.entries(o).map(([k, n]) => `${n} ${k}`).join(", ") || "none"; };
const show = (L) => L.slice(0, 4).map((b) => `${b.what} (${b.x.toFixed(2)}, ${b.y.toFixed(2)}, ${b.z.toFixed(2)}) ${Number.isFinite(b.off) ? (b.off * 100).toFixed(0) + " cm off" : ""}`).join("; ");
check(`${tiles.length} real tiles (${tiles.map((t) => t.name).join(" ")}: the game's start + a sample), Saint-Job's drawn LOD0, today's bare crowns: the pool offers its kinds`, R.stats.perches > 200 && ["roof edge", "sill", "railing", "lamp"].every((k) => (R.stats.kinds[k] ?? 0) > 0), `${R.stats.perches} perches (${Object.entries(R.stats.kinds).map(([k, n]) => `${n} ${k}`).join(", ")}), ${R.stats.padPts} pad edge points, ${R.stats.touch} touch-down floors`);
const perchBad = R.bad.filter((b) => /perch|pad/.test(b.what)), touchBad = R.bad.filter((b) => /touch/.test(b.what));
check("every perch ON a drawn top (within 3 cm): its point and a pad's whole shape", perchBad.length === 0, `${perchBad.length} bad: ${by(perchBad)}${perchBad.length ? "; " + show(perchBad) : ""}`);
check("every touch-down floor ON a drawn top (within 3 cm): no landing on a hidden or bigger collider", touchBad.length === 0, `${touchBad.length} bad of ${R.stats.touch}: ${by(touchBad)}${touchBad.length ? "; " + show(touchBad) : ""}`);
check("bare crowns (today, December): no tree perch, no crown floor to land on", R.stats.trees === 0 && R.stats.treePerches === 0, `${R.stats.trees} tree ledges, ${R.stats.treePerches} crown perches`);
{
  // the street props' stand-ins (the furniture kits' collision boxes, never drawn): a bench's box holds its backrest's top
  // over the seat, a hedge's its leaves: solid for the falcon, no touch-down; a shelter's roof slab is drawn as its box
  const t = tiles[0], g = new THREE.Group(), cx = (t.bounds.x0 + t.bounds.x1) / 2, cz = (t.bounds.z0 + t.bounds.z1) / 2;
  let px = cx, pz = cz;
  for (let k = 0; k < 400; k++) { const x = t.bounds.x0 + 30 + rnd() * 140, z = t.bounds.z0 + 30 + rnd() * 140; const free = (u) => NEW.roof(u, z) <= 0 && NEW.column(u, z, 1e4, true).floor - NEW.drawnGround(u, z) < 0.05 && Math.abs(NEW.drawnGround(u, z) - NEW.drawnGround(x, z)) < 0.3; if (free(x) && free(x + 6) && free(x + 5) && free(x + 7)) { px = x; pz = z; break; } }
  const y0 = NEW.drawnGround(px, pz), put = (name, dx, h) => { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, h, 0.6), new THREE.MeshBasicNodeMaterial(), 1); M4.makeTranslation(px + dx, NEW.drawnGround(px + dx, pz) + h / 2, pz); m.setMatrixAt(0, M4); m.name = name; m.visible = false; g.add(m); };
  put("furniture-bench", 0, 0.85); put("furniture-shelter", 6, 2.6);
  g.updateMatrixWorld(true); t.groups.push(g);
  const P = await makeWorld(LAND_OLD, true), gw = new CityGymWorld(P);
  const cb = gw.column(px, pz, y0 + 3), bench = { f: cb.floor, nl: cb.noland }, H = gw.sphereHit(px, y0 + 0.85 + 0.3, pz, 0.35, {});
  const cs = gw.column(px + 6, pz, y0 + 5), shelter = { f: cs.floor - NEW.drawnGround(px + 6, pz) + y0, nl: cs.noland };
  t.groups.pop();
  check("a bench's stand-in box (its backrest's top over the seat): solid, no touch-down; a shelter's roof slab: a landing", Math.abs(bench.f - y0 - 0.85) < 0.01 && bench.nl === 2 && H.hit && H.noland && Math.abs(shelter.f - y0 - 2.6) < 0.01 && !shelter.nl, `bench top ${(bench.f - y0).toFixed(2)} m noland ${bench.nl}, contact noland ${H.noland}; shelter top ${(shelter.f - y0).toFixed(2)} m noland ${shelter.nl}`);
}
if (!OLD) {
  const S = await makeWorld(false, false), RS = audit(S);
  check("summer crowns (?season=summer): the crowns are perches again", RS.stats.treePerches > 0, `${RS.stats.treePerches} crown perches`);
  const O = await makeWorld(true, true), RO = audit(O);
  check("self-test: the world before round 6 (?falconland=old) lands on what is not drawn", RO.bad.length > 0, `${RO.bad.length} bad: ${by(RO.bad)}`);
  console.log(`falconland counts: before ${RO.bad.length} bad (${by(RO.bad)}) of ${RO.stats.perches} perches + ${RO.stats.touch} touch-downs; now ${R.bad.length} of ${R.stats.perches} + ${R.stats.touch}`);
}
const fail = results.filter((r) => !r.ok);
console.log(`falconland: ${results.length - fail.length}/${results.length} PASS${fail.length ? ` (FAIL: ${fail.map((b) => b.name).join("; ")})` : ""}`);
process.exit(fail.length ? 1 : 0);
