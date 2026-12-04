// THE AUTUMN LEAVES IN THE CITY (claude/leaves, docs/LEAVES.md; rules autumn-leaves, leaves-agree-trees). One
// LeafSystem (leafSystem.js) for the session, wired to:
//   the calendar     leafSeason.js LEAVES (1 Oct - 31 Dec Brussels; ?leaves=0 / 1): litter, fall, colour, age
//   the ground       the weather's overhead map (cityWeather.js: its topmost-solid heights, the carriageway cells),
//                    baked round the camera while the leaves need it (also in clear weather: needsMap hook); after each
//                    bake the leaf field (leafFieldCore.js) is built in a worker with the terrain under the window
//   the trees        every loaded tile's crowns (features.json trees) with their species (data/leaves/leaf_species.json:
//                    the street-tree inventory + OSM, else Uccle's mix by a stable hash); the nearest ones drop leaves
//   the movers       the player's car / two-wheeler (wheels + wake), the walker, the third-person character, the
//                    nearest traffic cars, the player's falcon (downwash): uniforms of the disturbance field
//   the snow         on the snow days the cover hides the ground leaves (uHide from the weather's cover x depth)
// The ground shader's far splat (cityWeatherize.js `litter`) reads leafLook below (no texture: one gated block).
import * as THREE from "three/webgpu";
import { LEAVES } from "./leafSeason.js";
import { LeafSystem, LEAF, loadLeafAtlas } from "./leafSystem.js";
import { SNAP, SPECIES } from "./leafSpecies.js";
import { loadCrownSpecies, speciesAt as crownSpeciesAt } from "./crownSeason.js";

import { LEAVES_ON, leafLook } from "./leafLook.js";
export { LEAVES_ON, leafLook };

const FIELD_RES = 256;
// (claude/leafz, rule park-leaf-piles) ?leafz=old: no scripted piles (round 1: data/leaves/piles.json was empty)
const LEAFZ_OLD = typeof location !== "undefined" && /[?&]leafz=old(&|$)/.test(location.search);
const sm = THREE.MathUtils.smoothstep;

export const cityLeaves = {
  on: LEAVES_ON, mode: LEAVES, sys: null, tileAt: new Map(), fieldBakeAt: null,
  tiles: new Map(),          // tile name -> Float32Array [x, y (ground), z, height, crown, species] per crown
  stats: { fields: 0, fieldMs: 0, trees: 0, piles: 0 },
  movers: null,              // main.js: { driver, walker, third: () => third, traffic: () => ..., falcon: () => obj }
  /** main.js, after the weather started (its overhead map): build, compile once */
  async start({ scene, renderer, camera, updaters, world, weather, pipe = null, log = console.log }) {
    if (!this.on) { log(`leaves: off (${LEAVES.why})`); return; }
    if (!renderer.backend?.isWebGPUBackend || !weather?.map) { this.on = false; leafLook.uLitter.value = 0; log("leaves: need WebGPU + the weather's overhead map"); return; }
    const t0 = performance.now();
    const map = weather.map;
    const fieldData = new Uint8Array(FIELD_RES * FIELD_RES * 4);
    const fieldTex = new THREE.DataTexture(fieldData, FIELD_RES, FIELD_RES, THREE.RGBAFormat, THREE.UnsignedByteType);
    fieldTex.minFilter = fieldTex.magFilter = THREE.NearestFilter; fieldTex.generateMipmaps = false; fieldTex.colorSpace = THREE.NoColorSpace;
    fieldTex.needsUpdate = true;
    const provider = { heightTex: map.tex, hOrigin: map.uOrigin, hSize: map.uSize, hRes: map.res, fieldTex, fieldRes: FIELD_RES };
    const atlas = loadLeafAtlas(new URL("../../textures/leaves/leaf_atlas.png", import.meta.url).href);
    const [{ addLampLight }, { env }, { wx }] = await Promise.all([import("../lampLight.js"), import("../lighting.js"), import("../weather/weatherState.js")]);
    const sys = new LeafSystem(renderer, provider, { atlas, lamp: addLampLight, env, wet: wx.uWet });
    Object.assign(this, { sys, scene, renderer, camera, world, weather, map, fieldTex, fieldData, log, wx });
    sys.u.litter.value = LEAVES.litter; sys.u.fall.value = LEAVES.fall; sys.u.autumn.value = LEAVES.autumn; sys.u.age.value = LEAVES.age;
    scene.add(sys.group);
    // the species data + the scripted piles
    // (claude/autumncrowns) the species lookup the crowns use (crownSeason.js: one load, one answer per crown)
    const [, pileDoc] = await Promise.all([
      loadCrownSpecies(),
      fetch(new URL("../../data/leaves/piles.json", import.meta.url)).then((r) => r.json()).catch(() => null)]);
    this.spots = LEAFZ_OLD ? [] : pileDoc?.piles ?? [];
    for (const [name, t] of this.pending ?? []) this.addTile(name, ...t);
    this.pending = null;
    this.worker = new Worker(new URL("./leafFieldWorker.js", import.meta.url), { type: "module" });
    this.worker.onmessage = (e) => this.fieldDone(e.data);
    this.worker.onerror = (e) => { log(`leaves: field worker ${e.message}`); this.busy = false; };
    // the weather bakes its map while the leaves need it (clear weather too), every 30 s when only for the leaves
    weather.leavesNeed = () => this.sys?.mesh.visible !== false;
    let last = performance.now();
    updaters.push((camPos, cam) => {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      this.update(cam, dt);
    });
    // compile now (boot): one dispatch + the draw at count 0
    try {
      sys.u.dt.value = 0;
      renderer.compute(sys.frame(camera, 0));
      const { precompile } = await import("../warmup.js");
      await precompile(renderer, sys.group, camera, scene, { target: pipe?.passTarget ?? null, mrt: pipe?.passMRT ?? null });
    } catch (e) { log(`leaves: compile ${e.message}`); }
    window.__leaves = this;
    log(`leaves: on (${LEAVES.why}; litter ${LEAVES.litter.toFixed(2)}, fall ${LEAVES.fall.toFixed(2)}${LEAVES.bare ? ", bare crowns: nothing falls" : ""}) in ${(performance.now() - t0).toFixed(0)} ms, ?leaves=0: off`);
  },

  /** a loaded tile's crowns (main.js loadTile, after its trees): trees = features.json trees, ground(x, z) */
  addTile(name, trees, bounds, ground) {
    if (!this.on) return;
    // (claude/spawn3, rule spawn-leaves-placed: when each tile came, so the play loader knows a field predates it: leafHold.js)
    if (bounds && !this.tileAt.has(name)) this.tileAt.set(name, { t: performance.now(), b: bounds });
    if (!this.sys) { (this.pending ??= []).push([name, [trees, bounds, ground]]); return; }
    const out = [];
    for (const t of trees ?? []) {
      if (bounds && (t.x < bounds.x0 || t.x >= bounds.x1 || t.z < bounds.z0 || t.z >= bounds.z1)) continue;
      const h = t.height ?? 9, r = t.crown ?? Math.max(1.5, h * 0.22);
      if (h < 4.5 || r < 1.2) continue;               // shrubs, hedges: their own system
      out.push(t.x, ground ? ground(t.x, t.z) : (t.y ?? 0), t.z, h, r, this.speciesAt(t.x, t.z));
    }
    this.tiles.set(name, new Float32Array(out));
  },
  removeTile(name) { this.tiles.delete(name); this.tileAt.delete(name); this.pending = this.pending?.filter(([n]) => n !== name) ?? null; },
  /** the labelled tree within SNAP m, else a stable hash of the position (crownSeason.js speciesAt: the crowns' own) */
  speciesAt(x, z) { return crownSpeciesAt(x, z, SNAP); },
  /** the crowns within R of p: [{ x, y, z, r, h, species }] nearest first (species >= 0 only: conifers drop none) */
  crownsNear(p, R = 46, max = LEAF.trees) {
    const list = [];
    for (const a of this.tiles.values()) for (let k = 0; k < a.length; k += 6) {
      const dx = a[k] - p.x, dz = a[k + 2] - p.z; if (Math.abs(dx) > R || Math.abs(dz) > R) continue;
      const d = Math.hypot(dx, dz); if (d > R) continue;
      list.push({ d, x: a[k], y: a[k + 1] + a[k + 3] * 0.62, z: a[k + 2], r: Math.min(7, a[k + 4] * 0.9), h: a[k + 3], species: a[k + 5], g: a[k + 1] });
    }
    list.sort((a, b) => a.d - b.d);
    return list.slice(0, max);
  },

  update(cam, dt) {
    const sys = this.sys; if (!sys) return;
    const W = this.weather, wx = this.wx, map = this.map, p = cam.position;
    // the camera's ground (the leaves sleep high over the city), the snow cover, the wind
    sys.u.groundY.value = this.world?.tiles?.length ? this.world.ground(p.x, p.z) : p.y - 2;
    const snow = Math.min(1, wx.uSnowCover.value * Math.min(1, wx.uSnowDepth.value / 0.02));
    sys.u.hide.value = snow;
    leafLook.uLitter.value = LEAVES.litter * (1 - snow);
    const Wi = W.weather?.input, wOn = (W.w ?? 0) > 0.01;
    const spd = wOn ? Wi.wind : 2.2, dir = ((wOn ? Wi.windDir : 230) + 180) * Math.PI / 180;      // (windDir: where it blows FROM)
    sys.u.wind.value.set(Math.sin(dir) * spd, -Math.cos(dir) * spd);
    sys.u.fall.value = LEAVES.fall * (0.55 + 0.45 * Math.min(1, spd / 5));
    // ---- the crowns near the camera (twice a second)
    if ((this.tT = (this.tT ?? 0) - dt) <= 0) {
      this.tT = 0.5;
      sys.setTrees(LEAVES.bare ? [] : this.crownsNear(p));
    }
    // ---- a new overhead bake -> a new leaf field
    if (map.ready && !this.busy && (W.stats.bakes !== this.bakeSeen)) this.buildField();
    this.feedMovers(dt);
    const nodes = sys.frame(cam, dt);
    if (nodes.length) this.renderer.compute(nodes);
  },

  buildField() {
    const map = this.map, W = this.weather;
    this.bakeSeen = W.stats.bakes; this.busy = true;
    const N = map.res, cell = map.cell, o = map.uOrigin.value, x0 = o.x, z0 = o.y, size = map.size;
    // the terrain under the window (1 m), so roofs, car tops and copings are not ground
    const tn = Math.round(size) + 1, td = new Float32Array(tn * tn);
    for (let j = 0; j < tn; j++) for (let i = 0; i < tn; i++) td[j * tn + i] = this.world.ground(x0 + i, z0 + j);
    const trees = [];
    for (const t of this.crownsNear({ x: x0 + size / 2, z: z0 + size / 2 }, size * 0.75, 600)) trees.push(t.x, t.z, t.r, t.species);
    const spots = this.spots.filter((s) => s[0] > x0 && s[0] < x0 + size && s[1] > z0 && s[1] < z0 + size);
    this.job = { x0, z0, size, bakeAt: W.bakeStartAt ?? null };
    this.worker.postMessage({ N, cell, origin: [x0, z0], H: map.H.slice(), road: map.road ? map.road.slice() : null, terrain: { n: tn, cell: 1, data: td }, trees: new Float32Array(trees), spots });
  },
  fieldDone(r) {
    this.busy = false;
    const sys = this.sys, j = this.job;
    this.fieldData.set(r.data); this.fieldTex.needsUpdate = true;
    sys.u.fOrigin.value.set(j.x0, j.z0); sys.u.fSize.value = j.size; sys.u.fieldOk.value = 1;
    this.fieldBakeAt = j.bakeAt;                       // (claude/spawn3: the bake this field was built from started then)
    sys.setPiles(r.piles);
    Object.assign(this.stats, { fields: this.stats.fields + 1, fieldMs: r.ms, piles: r.piles.length, trees: sys.stats.trees });
  },

  /** the movers -> the disturbance field's uniforms (pushers 0-11) */
  feedMovers(dt) {
    const P = this.movers, push = this.sys.push, k = dt > 0 ? 1 / dt : 0;
    if (!P) return;
    const ground = (x, z) => this.world.ground(x, z);
    const vel = (key, x, y, z) => { const q = (this._prev ??= {})[key]; this._prev[key] = { x, y, z }; return q && dt > 0 ? { vx: (x - q.x) * k, vy: (y - q.y) * k, vz: (z - q.z) * k } : { vx: 0, vy: 0, vz: 0 }; };
    if (Object.keys(this._prev ?? {}).length > 300) this._prev = {};
    let n = 0;
    const set = (o) => { if (n < 12) push.set(n++, o); };
    // the player's car / two-wheeler: its two axles + a wake behind it (the air it drags lifts the leaves after it)
    const D = P.driver, c = D?.on ? D.state : null;
    if (c) {
      // (the car's own vx / vz are not kept up to date by every model: its velocity from its positions)
      const y = c.y ?? ground(c.x, c.z), cv = vel("car", c.x, y, c.z);
      const s = Math.sin(c.heading), co = Math.cos(c.heading), bike = !!D.twoWheel, sp = Math.min(60, Math.hypot(cv.vx, cv.vz));
      const lvx = sp < 60 ? cv.vx : 0, lvz = sp < 60 ? cv.vz : 0;
      for (const f of bike ? [0.7, -0.7] : [1.3, -1.25]) {
        const x = c.x + s * f, z = c.z + co * f, gy = ground(x, z);
        set({ x, y: Math.min(y, gy + 0.1), z, r: bike ? 0.55 : 1.25, vx: lvx, vz: lvz, strength: 1, ground: gy, dent: 0.9 });
      }
      if (sp > 3) { const x = c.x - s * (bike ? 1.4 : 3.2), z = c.z - co * (bike ? 1.4 : 3.2), gy = ground(x, z); set({ x, y: gy, z, r: bike ? 1.0 : 1.8, vx: lvx * 0.7, vz: lvz * 0.7, strength: Math.min(1, sp / 12), ground: gy, lift: Math.min(3, sp * 0.18), dent: 0.2 }); }
    }
    // on foot: first person / third person
    const Wk = P.walker;
    if (Wk?.on) { const gy = ground(Wk.x, Wk.z), v = vel("walker", Wk.x, gy, Wk.z); set({ x: Wk.x, y: gy, z: Wk.z, r: 0.42, vx: v.vx, vz: v.vz, strength: 0.9, ground: gy, dent: 0.7 }); }
    const T = P.third?.();
    if (T?.on && T.tp) {
      const x = T.tp.x, z = T.tp.z, y = T.tp.y ?? ground(x, z), gy = ground(x, z), v = vel("third", x, y, z);
      set({ x, y, z, r: 0.45, vx: v.vx, vz: v.vz, strength: 0.95, ground: gy, dent: 0.75 });
    }
    // the falcon: its downwash near the ground (wingbeats blow the leaves out and up), a landing presses the pile
    const F = P.falcon?.();
    if (F?.visible) {
      const w = F.getWorldPosition(this._fp ??= new THREE.Vector3()), gy = ground(w.x, w.z), h = w.y - gy;
      if (h < 3.5) { const v = vel("falcon", w.x, w.y, w.z); set({ x: w.x, y: w.y, z: w.z, r: 2.4, vx: v.vx * 0.5, vz: v.vz * 0.5, strength: 1, ground: gy, radial: 2.2, lift: 2.6 * (1 - h / 3.5) + 0.6, dent: h < 0.6 ? 0.6 : 0 }); }
    }
    // the nearest traffic cars (within 25 m of the camera)
    const TT = P.traffic?.()?.T, sim = TT?.sim, cp = this.camera.position;
    if (sim && n < 12) {
      const a = TT.alpha ?? 1, b1 = 1 - a, near = [];
      for (let i = 0; i < sim.cap; i++) {
        if (!sim.alive[i]) continue;
        const x = sim.px[i] * b1 + sim.x[i] * a, z = sim.pz[i] * b1 + sim.z[i] * a, d = Math.hypot(x - cp.x, z - cp.z);
        if (d < 25) near.push({ d, x, z, i });
      }
      near.sort((p, q) => p.d - q.d);
      for (const t of near) {
        if (n >= 12) break;
        const v = vel(`tr${t.i}`, t.x, 0, t.z), gy = ground(t.x, t.z), sp = Math.hypot(v.vx, v.vz);
        if (sp > 60) continue;                         // a respawn jump
        set({ x: t.x, y: gy, z: t.z, r: 1.5, vx: v.vx, vz: v.vz, strength: 1, ground: gy, lift: Math.min(2.5, sp * 0.15), dent: 0.8 });
      }
    }
    for (let i = n; i < 12; i++) push.clear(i);
    this.stats.movers = n;
  },
};
export { SPECIES };
