// THIRD PERSON IN THE CITY (the "Third person" button, ?view=third): the Capsule Lab's character on the loaded
// tiles. Colliders per tile, built from what the viewer already has (no change to the shared tile worker):
//   terrain     a Heightfield over the loaded tiles' carved surface (hm.surface)
//   roads       one TriBVH per tile: the tile's road meshes (`<tile>-roads`: carriageway, raised sidewalks with their
//               kerb faces, verges, plazas) + the tram platforms (25 cm islands): the kerbs are real steps
//   buildings   UrbIS footprints (buildings.json, courtyards as holes), base to top
//   shelters    bus / tram shelters as their own triangles (back glass, side panel, posts, roof, bench) in the BVH:
//               the front is open, you walk in under the roof
//   props       one oriented box per instance, ALSO for the camera: parked cars
//   posts       blocking the body only (the camera's rays pass): LiDAR tree trunks, lamp posts, tram poles, stop
//               poles, signals, benches, bike racks, and bollards (any InstancedMesh named *bollard*, e.g. the roads
//               branch's UrbIS bollards, is picked up when it exists)
// The BVH build, the buildings.json parse and the prism hashing run in viewer/character/colliderWorker.js (a module
// worker of its own); the main thread only gathers the triangle positions and the instance boxes (a few ms), so
// streaming a tile in does not hitch. Tiles streamed in / out are picked up once a second.
// Keys: Esc back to the orbit view, G debug draw. ?char=ual|hoodie|casual|capsule (default ual: the UAL
// mannequin with the locomotion graph; hoodie = the old character), ?chardebug=1. Key C: crouch (ual).
import * as THREE from "three/webgpu";
import { ThirdPerson, CollisionWorld, Heightfield, TriBVH, PrismSet } from "./index.js";
import { lampSites } from "../lamps.js";
import { carFleet } from "../carFleet.js";
import { heroBVH } from "../heroBVH.js";
import { parkedCarRing } from "../drive/driveMode.js";
import { PROPS_ON, cityProps } from "../props/cityProps.js";
import { traceCol } from "../tileTrace.js";
import { STEPS_OLD, stepPrisms } from "./stepColliders.js";   // (claude/collide3, rule stairs-climbable) the drawn door steps

const DATA = new URL("../../data/tiles/", import.meta.url);
// instanced props by mesh name: "mesh" = its real triangles into the BVH (open shapes), "prop" = a box for body +
// camera, "post" = body only (circle if thin), "pole" = a circle at the instance origin (its geometry has an arm over
// the street)
const KIND = (m) => {
  const n = m.name || "", parent = m.parent?.name || "";
  if (m.userData.kick && PROPS_ON) return null;   // (props, docs/PROPS.md: bins, Villo bikes, terrace tables: the walker kicks them, viewer/props/)
  if (/bollard/i.test(n)) return "post";
  if (n === "furniture-shelter" || n === "furniture-adpanel" || (parent === "tram" && !n)) return "mesh";   // (stops kit: viewer/stops/cityStops.js stand-ins)
  if (/^furniture-garden(wall|gate|hedge)$/.test(n)) return "mesh";
  if (n === "furniture-fuel") return "mesh";                                      // (petrol stations: viewer/fuel/cityFuel.js stand-ins)                    // (front gardens: viewer/gardens/ stand-ins)
  if (n === "furniture-gardenpillar") return "post";
  if (n === "parked-cars" || n === "furniture-bikebox" || n === "furniture-glassbank") return "prop";   // (furniture kit 2: viewer/furniture2/)
  if (n === "tram-poles" || n === "rail-masts") return "pole";
  if (/^furniture-(bench|stopPole|signal|bikes|bin|terrace|sign|platepost|villo|streetprop|twowheel)$/.test(n)) return "post";       // (terrace: viewer/shops/ tables, parasols, planters; sign / platepost / villo: viewer/streetkit/)
  return null;
};

const EDGE_OLD = /[?&]edgecol=old(&|$)/.test(location.search);
let shared = null;
carFleet.onChange((c) => {
  const b = c.walkBox; if (!b) return;
  const S = b.set, k = b.k;
  S.off[k] = c.hidden ? 1 : 0;
  if (c.hidden) return;
  const ring = parkedCarRing(c), s0 = S.ringStart[S.polyRing[k]];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  ring.forEach(([x, z], i) => { S.pts[(s0 + i) * 2] = x; S.pts[(s0 + i) * 2 + 1] = z; x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); });
  const B = S.ibox, cl = (v, o) => Math.floor((v - o) / 48);
  const moved = cl(x0, S.gx0) !== cl(B[k * 4], S.gx0) || cl(x1, S.gx0) !== cl(B[k * 4 + 2], S.gx0) || cl(z0, S.gz0) !== cl(B[k * 4 + 1], S.gz0) || cl(z1, S.gz0) !== cl(B[k * 4 + 3], S.gz0);
  B[k * 4] = x0; B[k * 4 + 1] = z0; B[k * 4 + 2] = x1; B[k * 4 + 3] = z1;
  S.iy[k * 2 + 1] = S.iy[k * 2] + 0.5 + carFleet.sizeOf(c.type)[1];       // (base = the car's foot - 0.5 m)
  if (moved) S._index();
});
/**
 * THE CITY'S COLLISION WORLD for the body on foot: one per page, shared by walk mode (first person) and third person
 * (docs/collisions/README.md: until 2026-11-13 walk mode had no collision at all). Tiles streamed in / out are picked up
 * once a second; every landmark / bridge adds its LOD0 triangles (viewer/heroColliders.js), and the UrbIS solids they
 * replace (world.hide) are left out of the footprint prisms.
 */
// claude/policespawn (rule spawn-boot-lazy, ?spawnboot=old): `lazy` = the world is returned at once (the heightfield in),
// the tiles' colliders are built in the background NEAREST FIRST round focus() (the camera's target: a teleport's
// destination as soon as it jumps), one build at a time; the caller waits for the place it needs with
// collidersNear(x, z, r) (the play loader's teleport does, after its area hold). The old path built EVERY loaded tile
// (every loaded tile, one after another; only the spawn's are needed) before returning: 5.2 s of a 8.4 s police spawn boot.
// `manifest`: the viewer's own (no second fetch).
export function cityCollision({ scene, world, log = console.log, lazy = false, manifest = null, focus = null }) {
  return (shared ??= buildCityCollision({ scene, world, log, lazy, manifest, focus }));
}

async function buildCityCollision({ scene, world, log, lazy = false, manifest: man = null, focus = null }) {
  const T = (globalThis.__gameTimes ||= []); let tt = performance.now();   // (claude/policespawn: the collision world's parts)
  const mark = (k) => { const n = performance.now(); T.push([`col ${k}`, Math.round(n - tt)]); tt = n; };
  const manifest = man ?? await (await fetch(new URL("manifest.json", DATA))).json();
  const cw = new CollisionWorld();
  const tiles = world.tiles;
  const heroes = new Map();                          // landmark / bridge name -> its TriBVH (in cw)
  const heightAt = (x, z) => {                       // allocation-free tile lookup
    // the road bridge's deck until its own triangles are in (then the terrain under it is the cutting, as drawn)
    if (world.decks?.length && !heroes.has("bridge-verrewinkel")) { const d = world.deckY(x, z); if (d != null) return d; }
    for (let i = 0; i < tiles.length; i++) { const b = tiles[i].bounds; if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return tiles[i].hm.surface(x, z); }
    return tiles[0].hm.surface(x, z);
  };
  cw.add(new Heightfield(heightAt));
  mark("manifest");
  const built = new Map();                           // tile name -> { sets: [...], tile } (or "pending")
  const worker = new Worker(new URL("./colliderWorker.js", import.meta.url), { type: "module" });
  const pending = new Map();
  let reqId = 0;
  worker.onmessage = (e) => { const p = pending.get(e.data.id); pending.delete(e.data.id); if (e.data.error) p.reject(new Error(e.data.error)); else p.resolve(e.data); };

  /** Main thread: triangle positions of the tile's walkable meshes + the instance boxes, in slices of <= 4 ms. */
  async function gather(t) {
    let slice = performance.now(), busy = 0;
    const breathe = async () => { const now = performance.now(); if (now - slice > 4) { busy += now - slice; await new Promise((r) => requestAnimationFrame(r)); slice = performance.now(); } };
    const meshes = [];
    let n = 0;
    const take = (o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes?.position) { meshes.push(o); n += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; } };
    const roads = scene.getObjectByName(`${t.name}-roads`), feats = scene.getObjectByName(`${t.name}-features`);
    roads?.updateMatrixWorld(true); feats?.updateMatrixWorld(true);
    roads?.traverse(take);
    feats?.traverse((o) => { if (/^tram-platform/.test(o.name)) take(o); });
    // instanced open shapes (shelters): every instance's triangles
    const meshInst = [];
    feats?.traverse((o) => { if (o.isInstancedMesh && KIND(o) === "mesh") { meshInst.push(o); n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) * o.count; } });
    const positions = new Float32Array(n * 3);
    let k = 0;
    for (const m of meshes) {
      await breathe();
      const P = m.geometry.attributes.position.array, I = m.geometry.index?.array, e = m.matrixWorld.elements, cnt = I ? I.length : P.length / 3;
      for (let i = 0; i < cnt; i++) {
        const v = (I ? I[i] : i) * 3, x = P[v], y = P[v + 1], z = P[v + 2];
        positions[k++] = e[0] * x + e[4] * y + e[8] * z + e[12]; positions[k++] = e[1] * x + e[5] * y + e[9] * z + e[13]; positions[k++] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
    }
    {
      const IM = new THREE.Matrix4(), IW = new THREE.Matrix4();
      for (const m of meshInst) {
        await breathe();
        const P = m.geometry.attributes.position.array, I = m.geometry.index?.array, cnt = I ? I.length : P.length / 3;
        for (let j = 0; j < m.count; j++) {
          m.getMatrixAt(j, IM); IW.multiplyMatrices(m.matrixWorld, IM);
          const e = IW.elements;
          for (let i = 0; i < cnt; i++) {
            const v = (I ? I[i] : i) * 3, x = P[v], y = P[v + 1], z = P[v + 2];
            positions[k++] = e[0] * x + e[4] * y + e[8] * z + e[12]; positions[k++] = e[1] * x + e[5] * y + e[9] * z + e[13]; positions[k++] = e[2] * x + e[6] * y + e[10] * z + e[14];
          }
        }
      }
    }
    // instances -> oriented boxes (the 4 bottom corners of the geometry's box, transformed) or circles
    const props = { polys: [], circles: [] }, posts = { polys: [], circles: [] };
    const M = new THREE.Matrix4(), W = new THREE.Matrix4(), v = new THREE.Vector3(), o = new THREE.Vector3();
    const inTile = (x, z) => x >= t.bounds.x0 && x <= t.bounds.x1 && z >= t.bounds.z0 && z <= t.bounds.z1;
    const nearTile = (x, z) => x >= t.bounds.x0 - 40 && x <= t.bounds.x1 + 40 && z >= t.bounds.z0 - 40 && z <= t.bounds.z1 + 40;
    const inst = [], carRefs = [], propRefs = [];      // (props: [into, circle?, index, ref] of a prop's walker items)
    feats?.traverse((m) => { const kd = m.isInstancedMesh && KIND(m); if (kd && kd !== "mesh") inst.push(m); });
    for (const m of inst) {
      await breathe();
      const kind = KIND(m);
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox;
      for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, M); W.multiplyMatrices(m.matrixWorld, M);
        o.set(0, 0, 0).applyMatrix4(W);
        if (EDGE_OLD ? !inTile(o.x, o.z) : !nearTile(o.x, o.z)) continue;   // (collisions round 2: the tile's own pieces over its edge too)
        if (kind === "pole") { posts.circles.push({ x: o.x, z: o.z, r: 0.14, base: o.y - 2, top: o.y + 6 }); continue; }
        const ring = [];
        let y0 = Infinity, y1 = -Infinity;
        for (const [cx, cz] of [[bb.min.x, bb.min.z], [bb.max.x, bb.min.z], [bb.max.x, bb.max.z], [bb.min.x, bb.max.z]]) {
          v.set(cx, bb.min.y, cz).applyMatrix4(W); ring.push([v.x, v.z]); y0 = Math.min(y0, v.y);
          v.set(cx, bb.max.y, cz).applyMatrix4(W); y1 = Math.max(y1, v.y);
        }
        const car = m.name === "parked-cars" ? m.userData.cars?.[i] : null;
        if (car) {                                                   // the car as it is now (another type may have parked in)
          ring.splice(0, 4, ...parkedCarRing(car));
          y0 = car.y; y1 = car.y + carFleet.sizeOf(car.type)[1];
          carRefs.push([props.polys.length, car]);                   // (a box, never a circle: >= 1.7 m)
        }
        const sx = Math.hypot(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]), sz = Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]);
        const into = kind === "prop" ? props : posts, pref = PROPS_ON ? m.userData.refs?.[i] : null;
        if (Math.max(sx, sz) < 0.3) { if (pref?.prop) propRefs.push([into, true, into.circles.length, pref]); into.circles.push({ x: o.x, z: o.z, r: Math.max(0.06, Math.max(sx, sz) / 2), base: y0 - 0.5, top: y1 }); }
        else { if (pref?.prop) propRefs.push([into, false, into.polys.length, pref]); into.polys.push({ rings: [ring], base: y0 - 0.5, top: y1, id: `${m.name || "tram-shelter"}#${i}` }); }
      }
    }
    await breathe();
    for (const tr of t.feats?.trees || []) {
      const x = tr.x ?? tr[0], z = tr.z ?? tr[1];
      if (!inTile(x, z)) continue;
      const g = t.hm.surface(x, z);
      posts.circles.push({ x, z, r: Math.min(0.4, Math.max(0.18, 0.12 + 0.01 * (tr.height || 10))), base: g - 2, top: g + 6 });
    }
    // the lamps where the city DRAWS them (moved onto the measured sidewalk: main.js tile.drawn), not where lampSites
    // first puts them (invisible posts, docs/CITY_TREES.md §3)
    for (const l of t.drawn?.lamps ?? lampSites(t.roads, t.bounds)) { const g = t.hm.surface(l.x, l.z); posts.circles.push({ x: l.x, z: l.z, r: 0.12, base: g - 2, top: g + 6 }); }
    // (claude/collide3, rule stairs-climbable) the door steps the tile draws (the façade kit's, the maison de maître's):
    // prisms the body stands on and steps up (?collide3=old: none, the walker went through them at pavement level)
    if (!STEPS_OLD) stepPrisms(t.kit, t.steps, posts.polys);
    busy += performance.now() - slice;
    return { positions, props, posts, busy, carRefs, propRefs };
  }

  async function buildTile(t) {
    built.set(t.name, "pending");
    const tw = performance.now();
    const g = await gather(t);
    const tg = performance.now();
    const mainMs = g.busy;
    const entry = manifest.tiles.find((m) => m.name === t.name);
    const id = ++reqId;
    const r = await new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, positions: g.positions, buildingsUrl: new URL(entry.files.buildings, DATA).href, props: g.props, posts: g.posts, hide: world.hide || [] }, [g.positions.buffer]);
    }).catch((e) => { log(`third person: tile ${t.name} colliders failed: ${e.message}`); return null; });
    if (!r || !tiles.includes(t)) { built.delete(t.name); return; }        // failed / unloaded meanwhile
    const bvh = TriBVH.fromData(r.bvh); bvh.tag = 3;
    const buildings = PrismSet.fromData(r.buildings);
    const props = PrismSet.fromData(r.props); props.tag = 4;
    // the parked cars' boxes follow their cars (road fix round 3): off while the car is pulled out into the traffic,
    // the new type's size when another car parks into the slot (carFleet.touch -> onChange below)
    for (const [k, c] of g.carRefs) { c.walkBox = { set: props, k }; props.off[k] = c.hidden ? 1 : 0; }
    const posts = PrismSet.fromData(r.posts); posts.tag = 5; posts.ray = false;
    // (props, rule 25 / 44, docs/PROPS.md) a knocked / snapped / bent prop's walker item follows it (propWorld.js syncCols):
    // off while it is not standing there, its top lowered while it leans; set now to the state it is in
    for (const [into, circ, j, ref] of g.propRefs) {
      const S = into === g.props ? props : posts, k = circ ? into.polys.length + j : j;
      (ref.walk ||= []).push([S, k, S.iy[k * 2 + 1]]);
      cityProps.world?.syncCols(ref.prop);
    }
    const sets = [bvh, buildings, props, posts];
    for (const s of sets) cw.add(s);
    built.set(t.name, { sets, tile: t });
    (globalThis.__gameTimes ||= []).push([`col tile ${t.name}`, Math.round(performance.now() - tw), Math.round(tg - tw), Math.round(mainMs), r.ms.bvh, r.ms.prisms]);
    traceCol(t.name, tw, performance.now(), { gather: Math.round(tg - tw), main: Math.round(mainMs), bvh: r.ms.bvh, prisms: r.ms.prisms, loader: !!window.__playLoader?.active });   // (claude/tilespeed)   // (wall, gather wall, gather busy, worker bvh, prisms)
    log(`third person: tile ${t.name} colliders: ${r.counts.tris} road + platform + shelter triangles, ${r.counts.buildings} footprints, ${r.counts.props} parked cars, ${r.counts.posts} posts; main thread ${mainMs.toFixed(1)} ms in slices of <= 4 ms, worker BVH ${r.ms.bvh} ms + prisms ${r.ms.prisms} ms`);
  }
  // (claude/xmasreview, rule walker-statics) colliders of layers placed after the tiles (the Christmas firs' planter +
  // crown, the market chalets): window.__walkerStatics = [{ polys, circles, tag, ray, id }], taken at once and on
  // every sync (a layer may place them before or after the collision world exists)
  const takeExtras = () => {
    const q = window.__walkerStatics;
    while (q?.length) { const e = q.shift(); const set = new PrismSet(e.polys ?? [], e.circles ?? []); set.tag = e.tag ?? 5; set.ray = !!e.ray; set.name = e.id; cw.add(set); (window.__walkerStaticsIn ??= []).push(e.id); }
  };
  async function sync() {
    takeExtras();
    for (const t of tiles) if (!built.has(t.name)) await buildTile(t);
    for (const [name, s] of built) if (s !== "pending" && !tiles.includes(s.tile)) { for (const x of s.sets) cw.remove(x); built.delete(name); }
  }
  // (lazy) one sync at a time; each step takes the unbuilt loaded tile nearest focus() (re-read after every tile)
  const dTile = (t, x, z) => Math.hypot(Math.max(t.bounds.x0 - x, 0, x - t.bounds.x1), Math.max(t.bounds.z0 - z, 0, z - t.bounds.z1));
  const LAZY_HELD_R = 150;                            // (= the teleport's collidersNear radius, main.js)
  let syncing = null;
  const syncNear = () => (syncing ??= (async () => {
    takeExtras();
    for (;;) {
      const f = focus?.() ?? null;
      let best = null, bd = Infinity;
      for (const t of tiles) if (!built.has(t.name)) { const d = f ? dTile(t, f.x, f.z) : 0; if (d < bd) { bd = d; best = t; } }
      if (!best) break;
      // under the play loader only the spawn's (what collidersNear waits for): the rest after it lifts, so the
      // collider worker and the gathers do not compete with the ring's tiles the loader is waiting for
      if (f && bd > LAZY_HELD_R && window.__playLoader?.active) break;
      await buildTile(best);
    }
    for (const [name, s] of built) if (s !== "pending" && !tiles.includes(s.tile)) { for (const x of s.sets) cw.remove(x); built.delete(name); }
  })().catch((e) => log(`third person: colliders: ${e.message}`)).finally(() => { syncing = null; }));
  if (lazy) { syncNear(); setInterval(syncNear, 1000); mark("lazy start"); }
  else {
    await sync();
    mark(`first sync (${built.size} tiles)`);
    setInterval(sync, 1000);
  }
  // the landmarks' and bridges' own triangles (built in the collider worker, no hitch)
  const addHero = async (name, tris) => {
    if (heroes.has(name)) return;
    heroes.set(name, null);
    // (shared with the orbit camera: viewer/heroBVH.js builds each landmark's BVH once, in the collider worker)
    const src = await heroBVH(name, tris);
    if (!src) { log(`collisions: ${name} triangles failed`); heroes.delete(name); return; }
    const bvh = Object.assign(Object.create(TriBVH.prototype), src, { enabled: true, tag: 6 });   // own flags, shared arrays
    cw.add(bvh); heroes.set(name, bvh);
    log(`collisions on foot: ${name} by its LOD0, ${bvh.count} triangles`);
  };
  const hook = async () => {
    for (let i = 0; i < 100 && !window.__heroCols; i++) await new Promise((r) => setTimeout(r, 100));
    window.__heroCols?.onTriangles((name, tris) => addHero(name, tris));
  };
  if (lazy) hook(); else { await hook(); mark("hero hook"); }
  /** Are the tile's colliders in, and every landmark / bridge whose car colliders are built (heroColliders.js) in too? */
  const ready = (name) => { const b = built.get(name); if (!b || b === "pending") return false; for (const n of window.__heroCols?.done.keys() ?? []) if (!heroes.get(n)) return false; return true; };
  /** (lazy) resolves once every loaded tile within r of (x, z) has its colliders in; false at the time limit. Kicks a build at once (no wait for the next second's sync). */
  const collidersNear = async (x, z, r = 150, limitMs = 30000) => {
    const t0 = performance.now();
    // The tiles' own colliders only (what the old path's first sync guaranteed before the spawn): the landmarks' BVHs
    // (addHero) come as before when heroColliders hands their triangles over; waiting for them too held two of four
    // measured police starts to the 30 s limit (a landmark on the spawn's tiles never reported in; 2026-11-29)
    const done = () => {
      for (const t of tiles) if (dTile(t, x, z) <= r) { const b = built.get(t.name); if (!b || b === "pending") return false; }
      return true;
    };
    while (!done()) {
      if (performance.now() - t0 > limitMs) { log(`third person: colliders near ${x.toFixed(0)}, ${z.toFixed(0)} not in after ${limitMs} ms`); return false; }
      if (lazy) syncNear();                                  // (the old path: its own sync every second)
      await new Promise((res) => setTimeout(res, 50));
    }
    return true;
  };
  return { cw, sync, heroes, heightAt, ready, collidersNear };
}

export async function startThirdPerson({ scene, camera, renderer, controls, world, start, setView, log = console.log, lazy = false, manifest = null }) {
  const qp = new URLSearchParams(location.search);
  const t0 = performance.now();
  const col = await cityCollision({ scene, world, log, lazy, manifest, focus: () => controls.target });
  const { cw } = col;
  (globalThis.__gameTimes ||= []).push(["third collision world", Math.round(performance.now() - t0)]);
  const heightAt = (x, z) => world.walkY(x, z);

  const tp = new ThirdPerson({ scene, camera, dom: renderer.domElement, world: cw });
  const near0 = camera.near;
  const hud = document.createElement("div");
  Object.assign(hud.style, { position: "fixed", left: "50%", bottom: "14px", transform: "translateX(-50%)", padding: "6px 12px", borderRadius: "8px",
    background: "rgba(20,24,30,.72)", color: "#e6e9ee", font: "12px/1.35 ui-monospace, monospace", zIndex: 2, pointerEvents: "none", whiteSpace: "pre", display: "none" });
  document.body.append(hud);
  const place = (x, z, yaw) => {
    const top = heightAt(x, z) + 40, t = cw.ray(x, top, z, 0, -1, 0, 80);
    tp.start(x, (t < Infinity ? top - t : heightAt(x, z)) + 0.05, z, yaw);
  };
  const api = {
    tp, world: cw, on: false, character: "capsule",
    /** (claude/policespawn) the colliders round (x, z) are in (cityCollision collidersNear) */
    collidersNear: (x, z, r, limitMs) => col.collidersNear(x, z, r, limitMs),
    /** (Re)start: at the last place the character stood, else at the start point. */
    resume() {
      if (api.on) return;
      api.on = true;
      camera.near = 0.1; camera.updateProjectionMatrix();           // the camera may come within 30 cm of a wall
      controls.enabled = false;
      if (api.last) tp.start(api.last[0], api.last[1] + 0.05, api.last[2], api.last[3]);
      else place(start?.x ?? controls.target.x, start?.z ?? controls.target.z, start?.yaw != null ? start.yaw + Math.PI : 0);
      hud.style.display = "";
    },
    update(dt) {
      if (!api.on) return;
      tp.update(dt);
      controls.target.set(tp.x, tp.y + 1, tp.z);               // the viewer streams tiles and aims the shadows round it
      if ((api._n = (api._n || 0) + 1) % 10 === 0) {
        const c = tp.ctl, P = tp.perf;
        hud.textContent = `WASD move · Shift run · Space jump · drag orbit · wheel zoom · G debug · Esc exit\n` +
          `${c.grounded ? "ground" : "air"} ${Math.hypot(c.vel[0], c.vel[2]).toFixed(1)} m/s · character CPU ${P.ms.toFixed(3)} ms (anim + foot IK ${P.animMs.toFixed(3)}) · ${cw.sources.length} collider sets`;
      }
    },
    stop() {
      if (!api.on) return;
      api.on = false;
      api.last = [tp.ctl.pos[0], tp.ctl.pos[1], tp.ctl.pos[2], tp.ctl.yaw];
      tp.stop(); hud.style.display = "none";
      camera.near = near0; camera.updateProjectionMatrix();
      controls.enabled = true;
    },
  };
  tp.input.onKey = (code) => {
    if (code === "Escape") { api.stop(); setView?.("stjob"); }
    else if (code === "KeyG") tp.debug.visible = !tp.debug.visible;
  };
  tp.debug.visible = qp.get("chardebug") === "1";
  api.resume();
  // the character (compiled before it replaces the capsule)
  const want = qp.get("char") || "ual";
  if (want !== "capsule") tp.useCharacter(want, renderer).then((info) => { api.character = want; log(`third person: ${info.label}, ${info.tris} triangles, one material; clips ${JSON.stringify(info.clips)}; authored walk ${info.walk} / run ${info.run} m/s${info.gaits ? `; gaits ${JSON.stringify(info.gaits)}` : "; foot IK on"}`); })
    .catch((e) => log(`third person: character ${want} failed (${e.message}), the capsule stays`));
  window.__third = api;
  return api;
}
