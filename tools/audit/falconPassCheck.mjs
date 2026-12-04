// node --preserve-symlinks --import ./tools/road_audit/register.mjs --import ./tools/characters/threeHook.mjs tools/audit/falconPassCheck.mjs [--quiet] [--old]
// THE FALCON FLIES IN WHERE A MODEL IS DRAWN OPEN (gate row `falconpass`, rule falcon-passages-open, claude/collide3; the
// owner's playtest 2026-12-04: the falcon was blocked at Stalle's open west door and could not fly down into the Calevoet
// underpass). The city's falcon world (viewer/falconFlight/cityStream.js CityFalconWorld + cityGymWorld.js, the gym
// controller's sphereHit) over the REAL tiles under each passage (built by the worker's own code, tools/gate/tileBuild.mjs,
// one at a time) and the models as the city places them, each passage's proxy built by addProxy with passages.js's
// options (the worker's raster, run here in this process):
//   A. Stalle (tile D5): the chapel's LOD0 (stalle.glb: Stalle + the door leaves marked userData.door as stalleModel.js
//      make() marks them + the slates) and the interior cell's Collider (interior.glb) as solid-only: a 0.35 m sphere (the
//      gym's body) flown from 12 m out on the west door's axis, 1.05 m over the threshold, through the door into the nave
//      and up to 3 m over the floor: no contact on the way; the bird can stand in the nave (a floor = the drawn floor).
//   B. the Calevoet underpass U1 (tile D6): the kiosks' LOD0 (calevoet.glb Underpass_lod0, drawn) + its collision mesh
//      (userData.collider), the ground's voids (underpassVoids): the sphere from the street before the east kiosk's mouth
//      down its stairs, along the corridor, up the west stairs and out to the street: no contact; the path's height =
//      the collision mesh's floor + 1 m, under its ceiling (a ray down / up on the mesh itself, not on the falcon world).
//   C. every hero the walker collides with (heroColliders.js HERO_ROOTS, the public art aside) has a falcon proxy: a name
//      of cityFlyer.js's list, Saint-Job's own, a bridge / tunnel of main.js's (window.__bridges), the underpass.
//   Self-test: the same run with ?collide3=old (a child process) must FAIL A, B and C.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import os from "node:os";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const args = process.argv.slice(2), QUIET = args.includes("--quiet"), OLD = args.includes("--old");
// each part builds its own tile, in a CHILD process (one tile at a time, its memory back between parts); --part X runs one
const PARTS = ["stalle", "underpass", "heroes", "tunnel:kleindal", "tunnel:brasserie", "bridge:calevoet"];
const PART = args.includes("--part") ? args[args.indexOf("--part") + 1] : null;
if (!PART) {
  const fails = [], NL = String.fromCharCode(10);
  for (const q of PARTS) {
    const r = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), "--part", q, ...args.filter((a) => a === "--quiet" || a === "--old")], { cwd: ROOT, encoding: "utf8", timeout: 280e3, stdio: ["ignore", "pipe", "inherit"] });
    process.stdout.write(r.stdout || "");
    if (r.status !== 0) fails.push(...((r.stdout || "").split(NL).filter((l) => l.startsWith("FAIL  ")).map((l) => l.slice(6).split(":")[0])), ...(r.status !== 1 ? [`part ${q} exit ${r.status}`] : []));
  }
  if (!OLD && !args.includes("--noself")) {
    const r = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), "--old", "--noself"], { cwd: ROOT, encoding: "utf8", timeout: 900e3 });
    const out = r.stdout || "", failed = (k) => new RegExp(`FAIL  ${k}`).test(out);
    const ok = r.status !== 0 && failed("Stalle: the falcon flies in") && failed("underpass: the falcon flies down") && failed("every hero") && failed("tunnel kleindal: the falcon flies through") && failed("tunnel brasserie: the falcon flies through");
    if (!ok) fails.push("self-test");
    if (!QUIET || !ok) console.log(`${ok ? "PASS" : "FAIL"}  self-test: ?collide3=old fails A, B, C and the tunnels: exit ${r.status}; ${out.split(NL).filter((l) => l.startsWith("FAIL  ")).map((l) => l.slice(6, 70)).join(" | ")}`);
  }
  console.log(`${fails.length ? "FAIL" : "PASS"} falconpass${OLD ? " (--old)" : ""}: ${fails.length ? fails.join("; ") : "all checks"}`);
  process.exit(fails.length ? 1 : 0);
}
globalThis.location = { search: OLD ? "?collide3=old" : "" };
globalThis.self ??= globalThis;
const el = () => ({ style: { setProperty() {} }, append() {}, classList: { add() {}, remove() {}, toggle() {} } });
if (!globalThis.document?.body) globalThis.document = { ...(globalThis.document || {}), createElement: el, body: el(), head: el() };
if (!globalThis.OffscreenCanvas) globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return new Proxy({}, { get: (t, k) => (k === "getImageData" ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true }); } };
let seed0 = 7; Math.random = () => { seed0 = (seed0 * 1664525 + 1013904223) >>> 0; return seed0 / 4294967296; };
const imp = (p) => import(pathToFileURL(join(ROOT, p)).href);
const J = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const src = (p) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const THREE = await import("three/webgpu");
const W_ = await imp("viewer/falconFlight/falconWorker.js");
globalThis.Worker = class { constructor() {} postMessage(m) { setTimeout(() => { try { const r = m.kind === "raster" ? W_.raster(m) : W_.trees(m); this.onmessage({ data: { id: m.id, r } }); } catch (e) { this.onmessage({ data: { id: m.id, error: e.message } }); } }, 0); } };
const { CityFalconWorld, PASS_OLD } = await imp("viewer/falconFlight/cityStream.js");
const { CityGymWorld } = await imp("viewer/falconFlight/cityGymWorld.js");
const { passageOf, bridgeProxyOpts } = await imp("viewer/falconFlight/passages.js");
const { readGlb } = await imp("tools/mesh_audit/glb.mjs");
const { tileData } = await imp("tools/gate/tileBuild.mjs");
const { Heightmap } = await imp("viewer/heightmap.js");
const { TriBVH } = await imp("viewer/character/bvh.js");
const fails = [];
const check = (name, ok, info) => { if (!ok) fails.push(name); if (!QUIET || !ok) console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${info}`); };
const freeMB = () => Math.round(os.freemem() / 1048576);
const R = 0.35;                                       // the gym body's sphere (viewer/falconGym/gymFlight.js radius)

// ------------------------------------------------------------------------------------------------ helpers
const entries = J("tools/boot3/entries.json"), manifest = J("data/tiles/manifest.json");
const base = pathToFileURL(join(ROOT, "data/tiles") + "/").href;
// (the city's hide list: main.js adds each model's replaced UrbIS solids; tools/boot3/entries.json is an older snapshot)
const HIDES = ["models/stalle/stalle.json", "models/underpass/calevoet.json", "models/villa/villa.json"].flatMap((p) => { const q = J(p).placement; return [...(q.hides_bu_ids || []), ...(q.hides_solids || [])]; });
async function tileOf(T) {
  const m = manifest.tiles.find((t) => t.name === T && t.status === "built");
  const e0 = entries.find((e) => !e.lite).entry;
  const entry = { ...e0, ...m, hide: [...new Set([...(e0.hide || []), ...HIDES])], underpass: true, cache: false };
  const log0 = console.log; console.log = () => {};
  const d = await tileData(entry, base).finally(() => { console.log = log0; });
  return { name: T, bounds: d.bounds, hm: Heightmap.from(d.hdr, d.y, d.orig), roofs: d.roofs, kit: d.buildings.kit, roofCols: d.buildings.roofKit?.cols ?? null, drive: d.drive, feats: d.feats, drawn: { lamps: [] }, groups: [new THREE.Group()], tunnelLid: d.netInfo?.tunnels?.lidCells ?? null };
}
const DIMS = { V: new Float32Array([0, 0, 8.2, 4.5, 3.0, 0.4]), nVar: 1, H: 12 };
async function world(tile) {
  const w = new CityFalconWorld({ city: { tiles: [tile], decks: [], deckY: () => null }, manifest, base, hide: [], log: () => {} });
  w.treeDims = () => DIMS;
  w.syncFurniture(); for (let k = 0; k < 100000 && w.furnStep(5000) > 0; k++);
  w.syncTrees(); for (let k = 0; k < 200 && w.treeList.length < (tile.feats?.trees?.length ? 1 : 0); k++) await new Promise((r) => setTimeout(r, 5));
  return w;
}
/** a group of meshes from GLB parts (model space), placed by (position, rotationY) as the city's root */
function placed(parts, pos, rotY, mark = () => {}) {
  const root = new THREE.Group(); root.position.set(...pos); root.rotation.y = rotY;
  const g = new THREE.Group(); g.name = "lod0"; root.add(g);
  for (const p of parts) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(p.positions), 3)); geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(p.index), 1));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicNodeMaterial()); m.name = p.slot || p.node; mark(m, p); g.add(m);
  }
  root.updateMatrixWorld(true);
  return { root, lod0: g };
}
const soupOf = (parts, pos, rotY) => {
  const c = Math.cos(rotY), s = Math.sin(rotY), out = [];
  for (const p of parts) for (let k = 0; k < p.index.length; k++) { const v = p.index[k] * 3, x = p.positions[v], y = p.positions[v + 1], z = p.positions[v + 2]; out.push(x * c + z * s + pos[0], y + pos[1], -x * s + z * c + pos[2]); }
  return Float32Array.from(out);
};
/** fly the gym's sphere along pts ([x, y, z]) in 0.1 m steps: the contacts deeper than 5 cm */
function fly(gw, pts) {
  const hits = []; let n = 0;
  const out = {};
  for (let s = 1; s < pts.length; s++) {
    const [ax, ay, az] = pts[s - 1], [bx, by, bz] = pts[s], L = Math.hypot(bx - ax, by - ay, bz - az), k = Math.max(1, Math.ceil(L / 0.1));
    for (let i = 0; i <= k; i++) {
      const t = i / k, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t; n++;
      gw.sphereHit(x, y, z, R, out);
      if (out.hit && out.depth > 0.05) hits.push({ seg: s, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), kind: out.kind, depth: +out.depth.toFixed(2) });
    }
  }
  return { n, hits };
}
const sayHits = (r) => `${r.n} samples, ${r.hits.length} in contact${r.hits.length ? ` (first ${JSON.stringify(r.hits[0])}, last ${JSON.stringify(r.hits.at(-1))})` : ""}`;

// ------------------------------------------------------------------------------------------------ A. Stalle
if (PART === "stalle") {
  const notes = J("models/stalle/stalle.json"), info = J("models/stalle/interior.json");
  const pl = notes.placement, P = pl.city_local_position, th = pl.rotation_y_rad;
  const ext = await readGlb(join(ROOT, "models/stalle/stalle.glb")), ins = await readGlb(join(ROOT, "models/stalle/interior.glb"));
  // as stalleModel.js make(0): LOD0's slots, the door's leaves (userData.door), the slates
  const { lod0 } = placed(ext.parts.filter((p) => ["Stalle", "Stalle_door", "Stalle_slates"].includes(p.node)), P, th, (m, p) => { m.userData.door = p.node === "Stalle_door"; if (m.userData.door) m.name = `door ${p.slot}`; });
  const colliders = soupOf(ins.parts.filter((p) => p.node === "Collider"), P, th);
  const tile = await tileOf("D5"), w = await world(tile);
  const pass = PASS_OLD ? null : passageOf("stalle");
  const L = { inner: { state: { cell: { colliders } } } };
  await w.addProxy("stalle", lod0, pass ? { layers: true, step: pass.step, extra: pass.extra(L) } : {});
  const gw = new CityGymWorld(w);
  const c = Math.cos(th), s = Math.sin(th);
  const at = (u, y, wv) => [u * c + wv * s + P[0], y + P[1], -u * s + wv * c + P[2]];
  const ob = info.openings.find((o) => o.name === "west door").box, wm = (ob[0][2] + ob[1][2]) / 2, sill = ob[0][1], y0 = sill + 1.05;
  const path = [at(-12, y0, wm), at(-1, y0, wm), at(1.5, y0, wm), at(6, y0, wm), at(6, info.levels_taw.floor - 30 + 3, wm)];
  const r = fly(gw, path);
  check("Stalle: the falcon flies in through the open west door", r.hits.length === 0, `west door ${(ob[1][2] - ob[0][2]).toFixed(2)} x ${(ob[1][1] - ob[0][1]).toFixed(2)} m, the sphere (r ${R} m) 12 m out -> the nave -> 3 m over its floor: ${sayHits(r)}`);
  const [nx, , nz] = at(6, 0, wm), col = w.column(nx, nz, info.levels_taw.floor + 1.5);
  check("Stalle: a floor in the nave (the interior's floor)", Math.abs(col.floor - info.levels_taw.floor) < 0.05 && col.ceil > info.levels_taw.floor + 3, `floor ${col.floor.toFixed(2)} (drawn ${info.levels_taw.floor}), ceiling ${Number.isFinite(col.ceil) ? col.ceil.toFixed(2) : "none"}`);
  // the walls still stop it: 2 m north of the door's axis, through the west wall
  const r2 = fly(gw, [at(-3, y0, wm + 2.6), at(2, y0, wm + 2.6)]);
  check("Stalle: the west wall beside the door still stops it", r2.hits.length > 0, `a path 2.6 m off the door's axis: ${r2.hits.length} contacts`);
  if (!QUIET) console.log(`      (free ${freeMB()} MB)`);
}

// ------------------------------------------------------------------------------------------------ B. the Calevoet underpass
if (PART === "underpass") {
  const notes = J("models/underpass/calevoet.json"), F = notes.frame, pl = notes.placement;
  const surf = await readGlb(join(ROOT, "models/underpass/calevoet.glb"));
  const P = pl.city_local_position, th = pl.rotation_y_rad;
  const { lod0 } = placed(surf.parts.filter((p) => p.node === "Underpass_lod0" || p.node === "Underpass_collision"), P, th, (m, p) => { if (p.node === "Underpass_collision") { m.visible = false; m.userData.collider = true; } });
  const tile = await tileOf("D6"), w = await world(tile);
  const pass = PASS_OLD ? null : passageOf("underpass");
  const L = { notes };
  await w.addProxy("underpass", lod0, pass ? { layers: true, step: pass.step } : {});
  if (pass?.voids) w.voids = pass.voids(L);
  const gw = new CityGymWorld(w);
  // the path's height from the collision mesh itself (+ LOD0 for the kiosks' roofs): 1 m over its floor, under its ceiling
  const bvh = new TriBVH(soupOf(surf.parts.filter((p) => p.node === "Underpass_collision" || p.node === "Underpass_lod0"), P, th));
  const city = (u, wv) => [F.origin_city[0] + F.u[0] * u + F.w[0] * wv, F.origin_city[1] + F.u[1] * u + F.w[1] * wv];
  const hit = new Float64Array(5);
  const { inVoid } = await imp("viewer/character/world.js"), voidsW = (await imp("viewer/underground/underpass.js")).underpassVoids(notes);
  const ray = (x, y, z, dy) => { const Rr = new Float64Array([x, y, z, 0, dy, 0]); hit[0] = 30; hit[4] = -1; bvh.raycast(Rr, hit); return hit[0] < 30 ? y + dy * hit[0] : null; };
  const st = notes.stairs, lv = notes.levels;
  const ue = st.east.top_uw[0], uw = (st.west.top_line_uw[0][0] + st.west.top_line_uw[1][0]) / 2, wc = (lv.corridor_uw[1][0] + lv.corridor_uw[1][1]) / 2;
  const route = [[ue, st.east.top_uw[1] + 4], [ue, st.east.top_uw[1] + 1], [ue, wc], [uw, wc], [uw, st.west.top_uw[1] - 1], [uw, st.west.top_uw[1] - 4]];
  const pts = [];
  for (let s = 1; s < route.length; s++) {
    const [ua, wa] = route[s - 1], [ub, wb] = route[s], k = Math.ceil(Math.hypot(ub - ua, wb - wa) / 0.25);
    for (let i = s === 1 ? 0 : 1; i <= k; i++) {
      const u = ua + (ub - ua) * i / k, wv = wa + (wb - wa) * i / k, [x, z] = city(u, wv);
      // every surface of the model under the point (a ray down, on through each hit), the street's ground unless the
      // point is in a void there; the lowest one with >= 1.4 m of air over it is the way's floor
      const g = tile.hm.ground(x, z), S = [];
      for (let y = g + 4, q = 0; q < 12; q++) { const h = ray(x, y, z, -1); if (h == null) break; S.push(h); y = h - 0.01; }
      if (!inVoid(voidsW, x, z, g - 0.01)) S.push(g);
      S.sort((p, q) => p - q);
      let fl = g, ce = Infinity;
      for (let q = 0; q < S.length; q++) { const up = S.find((v) => v > S[q] + 0.05) ?? Infinity; if (up - S[q] >= 1.4) { fl = S[q]; ce = up; break; } }
      pts.push([x, fl, z, ce]);
    }
  }
  // the height: 1.6 m over the floor, half way to the ceiling at most, and 0.5 m under any ceiling within 0.75 m along
  // the way (a bird ducks under a soffit's edge before it reaches it)
  const FL = pts.map((p) => p[1]), CE = pts.map((p) => p[3]);
  for (let i = 0; i < pts.length; i++) {
    let c = CE[i];
    for (let j = Math.max(0, i - 3); j <= Math.min(pts.length - 1, i + 3); j++) c = Math.min(c, CE[j]);
    pts[i] = [pts[i][0], Math.max(FL[i] + 0.45, Math.min(FL[i] + 1.6, FL[i] + (CE[i] - FL[i]) / 2, c - 0.5)), pts[i][2]];
  }
  const low = Math.min(...pts.map((p) => p[1]));
  const r = fly(gw, pts);
  check("underpass: the falcon flies down the east stairs, along the corridor and up the west stairs", r.hits.length === 0 && low < lv.soffit, `street -> east kiosk -> stairs -> corridor (floor ${lv.floor}, soffit ${lv.soffit}) -> west stairs -> street, lowest point ${low.toFixed(2)}: ${sayHits(r)}`);
  // the bird can stand on the corridor's floor and is under its soffit there
  const [cx, cz] = city((lv.corridor_uw[0][0] + lv.corridor_uw[0][1]) / 2, wc), col = w.column(cx, cz, lv.floor + 1.2);
  check("underpass: in the corridor, floor and ceiling are the corridor's", Math.abs(col.floor - lv.floor) < 0.1 && Math.abs(col.ceil - lv.soffit) < 0.1, `floor ${col.floor.toFixed(2)} (want ${lv.floor}), ceiling ${Number.isFinite(col.ceil) ? col.ceil.toFixed(2) : "none"} (want ${lv.soffit})`);
  // the street over the corridor still carries it (the void stops under the soffit)
  const [ox, oz] = city((lv.corridor_uw[0][0] + lv.corridor_uw[0][1]) / 2, wc), og = tile.hm.ground(ox, oz), oc = w.column(ox, oz, og + 1);
  check("underpass: the ground over the corridor is still a floor", oc.floor > lv.slab_top - 0.05, `at ${og.toFixed(2)} + 1 m: floor ${oc.floor.toFixed(2)}`);
  if (!QUIET) console.log(`      (free ${freeMB()} MB)`);
}

// ------------------------------------------------------------------------------------------------ C. every hero has a proxy
if (PART === "heroes") {
  const hc = src("viewer/heroColliders.js"), fl = src("viewer/falconFlight/cityFlyer.js");
  const list = JSON.parse((/export const HERO_ROOTS = (\[[^\]]*?)\.\.\./.exec(hc)?.[1] || "[").replace(/,\s*$/, "") + "]");
  const heroes = JSON.parse((/const heroes = (\[[^\]]*\]);/.exec(fl) || [, "[]"])[1]);
  if (PASS_OLD) heroes.splice(heroes.indexOf("villa"), 2);           // (as cityFlyer.js under ?collide3=old)
  const { heroBridgeNames } = await imp("viewer/rail/railData.js");
  const { TUNNELS } = await imp("viewer/rail/tunnels.js");
  const bridges = new Set(heroBridgeNames(true));
  const name = (h) => (h === "underpass-calevoet" ? "underpass" : h);
  const missing = [...list, "underpass-calevoet"].filter((h) => {
    if (h === "stjob") return !/await w\.addProxy\("stjob", g\)/.test(fl);
    if (h.startsWith("bridge-")) return !bridges.has(h.slice(7));
    if (h.startsWith("tunnel-")) return !TUNNELS.includes(h.slice(7));
    return !heroes.includes(name(h));
  });
  check("every hero the walker collides with has a falcon proxy", missing.length === 0 && list.length >= 20, `${list.length} hero roots (+ the underpass): ${missing.length ? "missing " + missing.join(", ") : "all in cityFlyer.js's list / Saint-Job / main.js's bridges and tunnels"}`);
}

// ------------------------------------------------------------------------------------------------ D. the road tunnels, E. the Calevoet rail bridge
// (the falcon's proxy as cityFlyer.js adds it from window.__bridges: tunnelOpts / bridge { mask: false, under: true })
if (PART?.startsWith("tunnel:") || PART?.startsWith("bridge:")) {
  const [kind, nm] = PART.split(":"), file = kind === "tunnel" ? `tunnel_${nm}` : nm;
  const info = J(`models/rail/${file}.json`), pl = info.placement, P = pl.city_local_position, th = pl.rotation_y_rad;
  const glb = await readGlb(join(ROOT, `models/rail/${file}.glb`));
  const { lod0 } = placed(glb.parts.filter((p) => !/_(far|xfar|lod\d)$/i.test(p.node)), P, th);
  const T = manifest.tiles.find((t) => P[0] >= t.bounds.x[0] && P[0] < t.bounds.x[1] && P[2] >= t.bounds.z[0] && P[2] < t.bounds.z[1]).name;
  const tile = await tileOf(T), w = await world(tile);
  await w.addProxy(`bridge ${file}`, lod0, bridgeProxyOpts(file));
  const gw = new CityGymWorld(w);
  const c = Math.cos(th), s = Math.sin(th);
  const at = (x, y, z) => [x * c + z * s + P[0], y + P[1], -x * s + z * c + P[2]];       // model frame -> city (three.js rotation.y)
  if (kind === "tunnel") {
    // along the road through the bore, 2 m over the road (the barrel's crown at 4.2 / 7.5 m), from 14 m before a portal
    // to 14 m past the other; the road's grade on the way
    const L = info.barrel.length / 2 + 14, g = info.grade || 0, pts = [];
    for (let x = -L; x <= L + 1e-6; x += 1) pts.push(at(x, 2 + g * x, 0));
    const r = fly(gw, pts);
    check(`tunnel ${nm}: the falcon flies through the bore`, r.hits.length === 0, `${info.road}, barrel ${info.barrel.length} m, r ${info.barrel.r} m, crown ${info.barrel.crown} m: ${sayHits(r)}`);
    // the earth the bore runs under is solid for the bird (the drawn terrain over the barrel: no slot in the embankment)
    // (the drawn lid: the tile's lid cells; at the bore's middle it is the embankment, metres over the crown)
    const L0 = tile.tunnelLid, [ex, , ez] = at(0, 0, 0), ci = L0 ? Math.round((ex - L0.x0) / L0.step) : -1, ri = L0 ? Math.round((ez - L0.z0) / L0.step) : -1;
    const qi = L0 ? Array.from(L0.k).indexOf(ri * L0.cols + ci) : -1, lid = qi >= 0 ? L0.h[qi] : NaN, ey = P[1] + info.barrel.crown + 1.5, col = w.column(ex, ez, ey);
    check(`tunnel ${nm}: the embankment over the bore is solid`, qi >= 0 && lid > ey + 0.5 && col.floor >= lid - 0.05, `the drawn lid over the bore's middle ${Number.isFinite(lid) ? lid.toFixed(2) : "none"}, a bird 1.5 m over the crown (${ey.toFixed(2)}): floor ${col.floor.toFixed(2)}`);
  } else {
    // through every opening, across the track, 3 m over the ground under it
    const bad = [];
    let n = 0, nt = 0;
    for (const o of info.openings) {
      const x = (o.x0 + o.x1) / 2, pts = [];
      for (let z = -info.deck.width / 2 - 8; z <= info.deck.width / 2 + 8 + 1e-6; z += 0.5) { const [cx, , cz] = at(x, 0, z); pts.push([cx, w.drawnGround(cx, cz) + 3, cz]); }
      // (a LiDAR tree's crown in an arch is a drawn tree, not the bridge: counted apart)
      const r = fly(gw, pts), trees = r.hits.filter((h) => /crown|trunk|tree/.test(h.kind)); n += r.n; nt += trees.length;
      r.hits = r.hits.filter((h) => !trees.includes(h));
      if (r.hits.length) bad.push(`opening x ${x.toFixed(1)}: ${sayHits(r)}`);
    }
    check(`bridge ${nm}: the falcon flies through every opening`, bad.length === 0, `${info.openings.length} openings (${info.road}), ${n} samples${bad.length ? ": " + bad.join("; ") : ", 0 in contact with the bridge"}${nt ? ` (${nt} in a drawn tree's crown)` : ""}`);
  }
  if (!QUIET) console.log(`      (free ${freeMB()} MB)`);
}

console.log(`${fails.length ? "FAIL" : "PASS"} falconpass part ${PART}${OLD ? " (--old)" : ""}: ${fails.length ? fails.join("; ") : "all checks"}`);
process.exit(fails.length ? 1 : 0);
