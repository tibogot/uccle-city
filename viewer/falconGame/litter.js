// THE LITTER IN THE FALCON GAME (claude/falconB3, rule docs/rules/falcon-cleanup.md; ?falconcleanup=0 = none): the drawn
// items, the swoop / beak / drop hooks on the falcon's game, the markers and the clean-up round. The state is pure
// (falconItems.js); this file draws it and wires it to the game:
//   draw      ONE InstancedMesh (a fixed pool, FIELD_N) of four shapes in one geometry: a can, a plastic bottle, a
//             crumpled wrapper, a market sausage on its paper tray; each instance shows its own shape (an instanced
//             "ikind" against the vertex's "shape": the other shapes collapse to nothing). Vertex colours, roughness and
//             metalness; receives shadows, casts none (a can's shadow is a few texels); static usage, the matrices
//             written only when something moved (update ranges, needsUpdate), never DynamicDrawUsage; the motion vectors
//             of the moving ones (instMotion.js InstancePrev). No light. Drawn READABLE: x SCALE (a 12 cm can is a pixel
//             from the chase camera).
//   where     data/furniture (the city's own bins: tools/furniture/build_furniture.py) in the tiles round the eyrie: the
//             bins are the drop targets, the litter lies round them (the misses), round the bike hoops and on the Place
//             de Saint-Job; every spot checked against the falcon's world (open sky over it, the drawn street level).
//             In the Christmas season (xmasActive: the market's chalets, viewer/christmas/xmasCity.js) a sausage lies on a
//             chalet's counter: food (eat it, or feed it to the eyases).
//   grab      F with free talons: the item marked (nearest the view's centre, below) and in the swoop window -> the
//             SWOOP (falconGame.js beginSwoop: a strike path onto it, the strike camera, a light slow motion), grabbed in
//             the talons at its end; on the ground beside one: F picks it up with the BEAK (the peck: falconEat.js "pick").
//             One at a time (game.hold: PreyHold, the litter's look.litter), heavier by its mass (ITEM).
//   drop      G: from the talons / the beak, the fall predicted (falconItems.js): in a bin's catch cone it goes in (the
//             banner, the points), else it lies where it fell. While an item is held: rings on the nearest bins and the
//             drop's AIM point (green inside a cone), the arrow to the nearest bin.
//   round     the clean-up run (falconMissions.js cleanupMission): a timed round (CleanupRound), the kit's objective card
//             and timer, the score.
// Cost: one draw (the items; nothing in the shadow pass), per frame a few dozen flops per item, 2-3 style writes; nothing
// while the game is not running (no updater).
import * as THREE from "three/webgpu";
import { attribute, positionLocal, float, abs, min } from "three/tsl";
import { InstancePrev } from "../instMotion.js";
import { ItemField, ITEM, KINDS, ST, GRAB, BIN, ROUND, predictFall, CleanupRound, placeLitter } from "./falconItems.js";
import { PLACE } from "../falconFlight/church.js";
import { capOf } from "../game/gameKeys.js";
import { declutterLabels } from "./hudDeclutter.js";

// ?smallfix2=old (claude/smallfix2): the bin labels as before (no declutter: two near bins' labels drawn over each other)
const SMALLFIX2_OLD = typeof location !== "undefined" && /[?&]smallfix2=old(&|$)/.test(location.search);

export const FIELD_N = 40;
export const SCALE = 1.6;                      // (readable from the chase camera; the pigeons fly at 1.4 x in the flight)
const DATA = new URL("../../data/furniture/", import.meta.url);
const TILE = 500, TX0 = -3000, TZ0 = -2500;     // (data/furniture/<letter><n>.json: x from -3000, z from -2500, 500 m tiles)
export const tileName = (x, z) => `${String.fromCharCode(65 + Math.floor((x - TX0) / TILE))}${Math.floor((z - TZ0) / TILE)}`;

const CSS = `
.fg .fg-lit { position: absolute; left: 0; top: 0; width: 34px; height: 34px; display: none; will-change: transform; border-radius: 8px; border: 2px dashed rgba(255,214,90,.85); box-shadow: 0 0 10px rgba(255,204,51,.35); }
.fg .fg-lit.on { display: block; } .fg .fg-lit.win { border-style: solid; border-color: #8ef0a6; box-shadow: 0 0 14px rgba(120,240,150,.55); }
.fg .fg-lit span { position: absolute; left: 50%; top: 100%; transform: translateX(-50%); margin-top: 4px; font-size: 11px; font-weight: 700; white-space: nowrap; color: #ffe08a; text-shadow: 0 1px 3px rgba(0,0,0,.85); }
.fg .fg-lit b { position: absolute; left: 50%; top: -24px; transform: translateX(-50%); padding: 0 6px; height: 20px; border-radius: 5px; background: #ffcc33; color: #1a1406; font: 800 11.5px/20px system-ui; white-space: nowrap; }
.fg .fg-lit.win b { background: #8ef0a6; color: #0b1a0f; }
.fg .fg-bin { position: absolute; left: 0; top: 0; width: 44px; height: 44px; margin: -22px; display: none; will-change: transform; border-radius: 50%; border: 2px solid rgba(140,210,255,.85); box-shadow: 0 0 10px rgba(120,190,255,.4); }
.fg .fg-bin.on { display: block; } .fg .fg-bin.hot { border-color: #8ef0a6; box-shadow: 0 0 16px rgba(120,240,150,.7); }
.fg .fg-bin span { position: absolute; left: 50%; top: 100%; transform: translateX(-50%); margin-top: 3px; font-size: 11px; font-weight: 800; white-space: nowrap; color: #bfe3ff; text-shadow: 0 1px 3px rgba(0,0,0,.85); }
.fg .fg-bin.hot span { color: #b8f5c8; }
.fg .fg-bin.up span { top: auto; bottom: 100%; margin-top: 0; margin-bottom: 3px; } .fg .fg-bin.nolab span { display: none; }
.fg .fg-aim { position: absolute; left: 0; top: 0; width: 18px; height: 18px; margin: -9px; display: none; will-change: transform; }
.fg .fg-aim.on { display: block; }
.fg .fg-aim::before, .fg .fg-aim::after { content: ""; position: absolute; background: rgba(255,255,255,.85); box-shadow: 0 0 3px rgba(0,0,0,.8); }
.fg .fg-aim::before { left: 8px; top: 0; width: 2px; height: 18px; } .fg .fg-aim::after { top: 8px; left: 0; height: 2px; width: 18px; }
.fg .fg-aim.hot::before, .fg .fg-aim.hot::after { background: #8ef0a6; }
.fg .fg-clean { position: absolute; left: 50%; top: 62px; transform: translateX(-50%); padding: 6px 14px; display: none; font-size: 13px; font-weight: 700; white-space: nowrap; font-variant-numeric: tabular-nums; }
.fg .fg-clean.on { display: block; } .fg .fg-clean em { font-style: normal; color: #ffcc33; margin-left: 10px; } .fg .fg-clean i { font-style: normal; color: #8ef0a6; margin-left: 10px; }
.fg .fg-clean.low em { color: #ff8a70; }
@media (max-width: 640px) { .fg .fg-clean { top: 6px; font-size: 11.5px; } }
`;

// ------------------------------------------------------------------------------------------------ the shapes
/** the four shapes in one geometry (lying on the ground: the origin at the contact, y up; metres at life size): position,
 *  normal, color, rough, metal, shape (0 can, 1 bottle, 2 wrapper, 3 sausage) */
export function litterGeometry() {
  const P = [], N = [], C = [], R = [], M = [], S = [];
  const tri = (a, b, c, col, ro, me, sh) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) { P.push(p[0], p[1], p[2]); N.push(nx, ny, nz); C.push(col[0], col[1], col[2]); R.push(ro); M.push(me); S.push(sh); }
  };
  // a solid of revolution along x: rings [[x, r, col, rough, metal]], seg sides, lying on the ground (centre y = rMax)
  const lathe = (rings, seg, sh, yc) => {
    for (let i = 0; i < rings.length - 1; i++) {
      const [x0, r0, c0, ro0, m0] = rings[i], [x1, r1] = rings[i + 1];
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
        const p = (x, r, a) => [x, yc + Math.cos(a) * r, Math.sin(a) * r];
        tri(p(x0, r0, a0), p(x1, r1, a0), p(x1, r1, a1), c0, ro0, m0, sh);
        tri(p(x0, r0, a0), p(x1, r1, a1), p(x0, r0, a1), c0, ro0, m0, sh);
      }
    }
    // the end caps
    for (const [ri, s] of [[0, -1], [rings.length - 1, 1]]) {
      const [x, r, c, ro, m] = rings[ri];
      if (r < 1e-4) continue;
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2, o = [x, yc, 0];
        const p0 = [x, yc + Math.cos(a0) * r, Math.sin(a0) * r], p1 = [x, yc + Math.cos(a1) * r, Math.sin(a1) * r];
        if (s > 0) tri(o, p0, p1, c, ro, m, sh); else tri(o, p1, p0, c, ro, m, sh);
      }
    }
  };
  // 0 the can (33 cl: 6.6 cm across, 11.5 cm): a red printed body, the aluminium ends, a dent
  const red = [0.62, 0.07, 0.06], white = [0.86, 0.85, 0.82], alu = [0.72, 0.73, 0.75];
  lathe([[-0.0575, 0.026, alu, 0.35, 0.9], [-0.054, 0.033, alu, 0.35, 0.9], [-0.048, 0.033, red, 0.4, 0.55], [-0.01, 0.031, white, 0.4, 0.5], [0.0, 0.031, red, 0.4, 0.55], [0.048, 0.033, red, 0.4, 0.55], [0.054, 0.033, alu, 0.35, 0.9], [0.0575, 0.027, alu, 0.35, 0.9]], 12, 0, 0.033);
  // 1 the plastic bottle (50 cl): pale green-clear, a label band, the neck, a blue cap
  const pet = [0.52, 0.66, 0.6], lab = [0.85, 0.3, 0.18], cap = [0.12, 0.3, 0.72];
  lathe([[-0.1, 0.0, pet, 0.12, 0], [-0.098, 0.031, pet, 0.12, 0], [-0.09, 0.034, pet, 0.12, 0], [-0.04, 0.034, lab, 0.45, 0], [0.01, 0.034, lab, 0.45, 0], [0.04, 0.034, pet, 0.12, 0], [0.07, 0.024, pet, 0.12, 0], [0.085, 0.013, pet, 0.12, 0], [0.09, 0.015, cap, 0.5, 0], [0.105, 0.015, cap, 0.5, 0], [0.106, 0.0, cap, 0.5, 0]], 10, 1, 0.034);
  // 2 the crumpled wrapper (a crisp packet / a paper wrap): a lumpy low dome, white with a red print
  {
    const seg = 9, ring = 2, rr = 0.07, h = 0.035;
    const pt = (i, k) => {
      if (i === 0) return [0, h, 0];
      const a = (k / seg) * Math.PI * 2, j = 0.75 + 0.35 * Math.sin(k * 2.7 + i * 1.3), r = rr * (i / ring) * j;
      return [Math.cos(a) * r, h * (1 - (i / ring) ** 1.6) * (0.7 + 0.5 * Math.cos(k * 1.9)) + 0.004, Math.sin(a) * r * 0.8];
    };
    for (let i = 0; i < ring; i++) for (let k = 0; k < seg; k++) {
      const col = (k + i) % 3 === 0 ? [0.78, 0.12, 0.1] : [0.88, 0.87, 0.84];
      const a = pt(i, k), b = pt(i + 1, k), c = pt(i + 1, k + 1), d = pt(i, k + 1);
      tri(a, c, b, col, 0.85, 0, 2); if (i > 0) tri(a, d, c, col, 0.85, 0, 2);
    }
  }
  // 3 the market sausage (a bratwurst, 15 cm) on its white paper tray
  {
    const brown = [0.42, 0.17, 0.07], tray = [0.9, 0.88, 0.82];
    lathe([[-0.078, 0.0, brown, 0.45, 0], [-0.074, 0.012, brown, 0.45, 0], [-0.066, 0.017, brown, 0.45, 0], [0.066, 0.017, brown, 0.45, 0], [0.074, 0.012, brown, 0.45, 0], [0.078, 0.0, brown, 0.45, 0]], 8, 3, 0.029);
    const x0 = -0.09, x1 = 0.09, z0 = -0.035, z1 = 0.035, y = 0.011;
    tri([x0, y, z0], [x0, y, z1], [x1, y, z1], tray, 0.9, 0, 3); tri([x0, y, z0], [x1, y, z1], [x1, y, z0], tray, 0.9, 0, 3);
    tri([x0, 0, z0], [x1, 0, z0], [x1, y, z0], tray, 0.9, 0, 3); tri([x0, 0, z0], [x1, y, z0], [x0, y, z0], tray, 0.9, 0, 3);
    tri([x0, 0, z1], [x1, y, z1], [x1, 0, z1], tray, 0.9, 0, 3); tri([x0, 0, z1], [x0, y, z1], [x1, y, z1], tray, 0.9, 0, 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute("rough", new THREE.Float32BufferAttribute(R, 1));
  g.setAttribute("metal", new THREE.Float32BufferAttribute(M, 1));
  g.setAttribute("shape", new THREE.Float32BufferAttribute(S, 1));
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------------------------------------ the layer
export class FalconLitter {
  constructor({ flyer, scene, camera }) {
    this.flyer = flyer; this.scene = scene; this.camera = camera;
    this.field = new ItemField(FIELD_N);
    this.field.onBin = (i, kind, b, h, miss) => this.binned(i, kind, b, h, miss);
    this.round = new CleanupRound();
    this.anchors = []; this.chalets = []; this.loaded = false;
    this.heldI = -1; this.ti = -1; this.tiWin = false; this.pickI = -1; this.near = -1;
    this.stats = { grabs: 0, picks: 0, drops: 0, binned: 0, missedBins: 0, eaten: 0, fed: 0, swoops: 0, swoopMiss: 0 };
    this.onScore = null;                     // (pts, labels, kind) an item in a bin (falconGameDef.js: the kit's score)
    this.onBanner = null;                    // (title, line, small, miss) the hunt layer's banner
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new THREE.Vector3();
    this._pp = { x: 0, z: 0, t: 0 }; this._home = { x: 0, y: 0, z: 0, label: "the bin" };
    this.build();
  }

  build() {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.FrontSide });
    m.name = "falcon-litter";
    m.colorNode = attribute("color", "vec3");
    m.roughnessNode = attribute("rough", "float");
    m.metalnessNode = attribute("metal", "float");
    // each instance shows its own shape: the others collapse to a point (no area, nothing rasterised)
    const keep = float(1).sub(min(abs(attribute("shape", "float").sub(attribute("ikind", "float"))), 1));
    m.positionNode = positionLocal.mul(keep);
    const g = litterGeometry();
    this.kindAttr = new THREE.InstancedBufferAttribute(new Float32Array(FIELD_N), 1);
    g.setAttribute("ikind", this.kindAttr);
    const mesh = this.mesh = new THREE.InstancedMesh(g, m, FIELD_N);
    mesh.name = "falcon-litter"; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
    mesh.count = 0; mesh.visible = false;
    const Z = this._m.makeScale(0, 0, 0);
    for (let i = 0; i < FIELD_N; i++) mesh.setMatrixAt(i, Z);
    this.prev = new InstancePrev(FIELD_N, "litterPrev");
    this.prev.register(mesh, FIELD_N); this.prev.hook(m);
    this.scene.add(mesh);
    if (typeof document !== "undefined" && document.getElementById) {      // (headless: no HUD)
      if (!document.getElementById("falconlitter-css")) { const st = document.createElement("style"); st.id = "falconlitter-css"; st.textContent = CSS; document.head.append(st); }
      const host = document.querySelector?.(".fg");
      const el = this.el = document.createElement("div");
      el.innerHTML = `<div class="fg-lit"><span></span><b></b></div><div class="fg-bin"><span>BIN</span></div><div class="fg-bin"><span>BIN</span></div><div class="fg-aim"></div><div class="fg-card fg-clean"><span></span><em></em><i></i></div>`;
      const q = (s) => el.querySelector?.(s);
      this.e = { lit: q(".fg-lit"), litL: q(".fg-lit span"), litB: q(".fg-lit b"), bins: [...(el.querySelectorAll?.(".fg-bin") || [])], aim: q(".fg-aim"), clean: q(".fg-clean"), cleanL: q(".fg-clean span"), cleanT: q(".fg-clean em"), cleanS: q(".fg-clean i") };
      this.e.binL = this.e.bins.map((b) => b.querySelector("span"));
      (host || document.body).append?.(...(el.children ? [...el.children] : []));
    }
    this.cache = new Map();
  }
  set(k, el, v, prop = "textContent") { if (!el || this.cache.get(k) === v) return; this.cache.set(k, v); el[prop] = v; }
  cls(k, el, name, on) { if (!el) return; const key = `${k}.${name}`; if (this.cache.get(key) === on) return; this.cache.set(key, on); el.classList.toggle(name, on); }

  /** the bins and hoops of the tiles round (x, z) (data/furniture), the market's chalets (Christmas): the anchors */
  async load(x, z, r = 420) {
    const names = new Set();
    for (let dx = -r; dx <= r; dx += r) for (let dz = -r; dz <= r; dz += r) names.add(tileName(x + dx, z + dz));
    // (rule boot-no-404: only the tiles data/furniture/summary.json perTile lists with bins or hoops are asked for)
    const sum = await fetch(new URL("summary.json", DATA)).then((q) => (q.ok ? q.json() : null)).catch(() => null);
    const per = sum?.perTile || {};
    const want = [...names].filter((n) => per[n] && (per[n].bins > 0 || per[n].hoops > 0));
    const docs = await Promise.all(want.map((n) => fetch(new URL(`${n}.json`, DATA)).then((q) => (q.ok ? q.json() : null)).catch(() => null)));
    this.setData(docs.filter(Boolean), x, z, r);
    return this;
  }
  /** (tests: no fetch) the furniture docs -> the bins (the drop targets) and the anchors (where litter lies) */
  setData(docs, x, z, r = 420) {
    const bins = [], anchors = [];
    for (const d of docs) {
      for (const b of d.bins || []) if (Math.hypot(b.x - x, b.z - z) < r) { bins.push({ x: b.x, y: b.y, z: b.z, piece: b.piece }); anchors.push({ x: b.x, z: b.z, r0: 1.2, r1: 7, w: b.why === "square" ? 3 : 1.5 }); }
      for (const h of d.hoops || []) if (Math.hypot(h.x - x, h.z - z) < r) anchors.push({ x: h.x, z: h.z, r0: 1, r1: 5, w: 0.3 });
    }
    anchors.push({ x: PLACE.x, z: PLACE.z, r0: 4, r1: 30, w: 4 });
    this.field.bins = bins; this.anchors = anchors; this.loaded = true;
  }
  /** the litter laid out: n items round the anchors (seed: the round), a sausage on a market chalet's counter (the
   *  Christmas season); ok(x, z) -> the ground's height or null */
  scatter(n, seed, ok, chalets = this.chalets) {
    const F = this.field;
    F.clear(); this.heldI = -1; this.ti = -1;
    const L = placeLitter(this.anchors, n, seed, ok);
    for (const p of L) F.add(p.kind, p.x, p.y, p.z, p.yaw);
    // the sausage: on a chalet's counter (its front: 1.25 m out along its facing, 1.0 m up)
    if (chalets?.length) {
      const c = chalets[seed % chalets.length], fx = Math.sin(c.yaw ?? 0), fz = Math.cos(c.yaw ?? 0);
      const sx = c.x + fx * 1.25, sz = c.z + fz * 1.25, gy = ok(sx, sz);
      const y = (c.y ?? gy ?? 0) + 0.98;
      if (gy != null || c.y != null) F.add("sausage", sx, y, sz, (c.yaw ?? 0) + Math.PI / 2);
    }
    this.mesh.count = F.n; this.mesh.visible = F.n > 0;
    this.writeAll();
    return L.length;
  }

  // ---------------------------------------------------------------------------------------------- the game's hooks
  /** wire to the falcon game: the item hook (falconGame.js update), the hold's events */
  attach(g) {
    this.g = g;
    g.itemHook = (dt, inp) => this.hook(dt, inp);
    g.itemPicked = () => this.picked();
    this.offs = [
      g.hold.on("drop", (H) => this.dropped(H)),
      g.hold.on("eat", (H) => { if (this.heldI >= 0 && H.look?.item === this.heldI) { this.field.gone(this.heldI); this.heldI = -1; this.stats.eaten++; } }),
      g.hold.on("deliver", (H) => { if (this.heldI >= 0 && H.look?.item === this.heldI) { this.field.gone(this.heldI); this.heldI = -1; this.stats.fed++; } }),
      g.hold.on("stolen", (H) => { if (this.heldI >= 0 && H.look?.item === this.heldI) { this.field.gone(this.heldI); this.heldI = -1; } }),
    ];
    this.mesh.visible = this.field.n > 0;
  }
  detach() {
    const g = this.g;
    if (g && g.itemHook) { g.itemHook = null; g.itemPicked = null; }
    for (const o of this.offs || []) o();
    this.offs = null;
    if (g && this.heldI >= 0 && g.hold.held && g.hold.look?.item === this.heldI) { g.hold.release("gone", g.t); g.f.extraMass = 0; }
    this.heldI = -1; this.g = null;
    this.mesh.visible = false; this.show(false);
  }
  /** per game frame (falconGame.js update, game dt): the mark, the swoop, the beak */
  hook(dt, inp) {
    const g = this.g, F = this.field, f = g.f;
    if (!g || g.hold.held || g.sr?.on || g.sw?.on || g.meal?.on) { if (!g?.hold.held) this.ti = -1; return; }
    const pressed = inp.actions?.has?.("strike"), held = !!inp.talons;
    if (g.mode === "fly") {
      // the mark: nearest the view's centre (the camera's look: the falcon's path), below or level
      const vx = f.vel.x, vy = f.vel.y, vz = f.vel.z, V = Math.max(Math.hypot(vx, vy, vz), 0.1);
      const cam = this.camera, d = cam?.getWorldDirection ? cam.getWorldDirection(this._v) : null;
      const dx = d ? d.x : vx / V, dy = d ? d.y : vy / V, dz = d ? d.z : vz / V;
      // (a pigeon locked nearer than any item: the pigeon's (free flight); the clean-up run hunts nothing)
      const pw = g.window && !g.noHunt ? g.window.d : Infinity;
      let i = F.target(f.pos.x, f.pos.y, f.pos.z, dx, dy, dz, 0.7, true);
      if (i >= 0 && F.td > pw) i = -1;
      this.ti = i;
      this.tiWin = i >= 0 && F.inWindow(i, f.pos.x, f.pos.y, f.pos.z, vx, vy, vz, V);
      if (this.tiWin && (pressed || held)) {
        const it = i;
        if (g.beginSwoop(F.x[it], F.y[it], F.z[it], (dd) => this.swooped(it, dd))) { this.stats.swoops++; inp.take?.("strike"); }
      }
    } else if (g.mode === "perch") {
      // the beak: an item at the feet (on the ground: the gym's feet, the other bird's body centre - its feet 0.3 m under)
      const fy = g.gw ? f.feetY : f.pos.y - 0.3;
      const fx = f.pos.x - Math.sin(f.heading) * 0.25, fz = f.pos.z - Math.cos(f.heading) * 0.25;
      this.near = F.near(fx, fy, fz, GRAB.pickR);
      this.ti = this.near;
      this.tiWin = this.near >= 0;
      if (this.near >= 0 && pressed && g.beginMeal("pick")) { this.pickI = this.near; inp.take?.("strike"); }
    } else this.ti = -1;
  }
  /** the swoop's end: grabbed within GRAB.grip m (in the talons), else missed */
  swooped(i, d) {
    const g = this.g, F = this.field;
    if (!g || F.state[i] !== ST.ground) return;
    if (d <= GRAB.grip) this.take(i, false);
    else { this.stats.swoopMiss++; this.onBanner?.("MISSED", "too fast or off line: come round lower and slower", "", true); }
  }
  /** the beak's pick (the meal "pick" over: falconGame.js mealDone calls g.itemPicked) */
  picked() {
    const i = this.pickI; this.pickI = -1;
    if (i >= 0 && this.field.state[i] === ST.ground) this.take(i, true);
  }
  /** item i held (the talons, or the beak): the hold (one at a time), the mass */
  take(i, beak) {
    const g = this.g, F = this.field, kind = F.kindName(i), K = ITEM[kind];
    if (g.hold.held) return false;
    F.hold(i); this.heldI = i;
    const look = (this._look ??= { litter: true, food: false, beak: false, item: -1 });
    look.litter = !K.food; look.food = !!K.food; look.beak = beak && K.beak !== false; look.item = i;
    g.hold.take(kind, "litter", look, g.t);
    g.f.extraMass = K.mass;
    g.score.grabs++;
    if (beak) this.stats.picks++; else this.stats.grabs++;
    this.onBanner?.(K.food ? "A SAUSAGE!" : "GOT IT", K.food ? `${capOf("KeyE")} on a perch: eat it · or feed it to the eyases` : `${K.label} · ${capOf("KeyG")} over a bin`, look.beak ? "in the beak" : "in the talons", false);
    return true;
  }
  /** G: the held item let go (the hold's "drop"): its fall from where it is carried, the falcon's velocity */
  dropped(H) {
    const g = this.g, i = this.heldI;
    if (!g || i < 0 || H.look?.item !== i) return;
    this.heldI = -1; this.stats.drops++;
    const f = g.f, F = this.field;
    const b = F.drop(i, F.x[i], F.y[i], F.z[i], f.vel.x * 0.85, f.vel.y * 0.85, f.vel.z * 0.85);
    if (b < 0 && ITEM[F.kindName(i)]?.food !== true) { this.stats.missedBins++; if (g.mode === "fly") this.onBanner?.("MISSED THE BIN", "it lies where it fell: pick it up again", "", true); }
  }
  /** an item in a bin (falconItems.js onBin): the points (the round's, or free flight's) */
  binned(i, kind, b, h, miss) {
    this.stats.binned++;
    const pts = this.round.add(kind, h, miss), L = this.round.last.labels;
    this.onScore?.(pts, L, kind);
    this.onBanner?.("IN THE BIN!", `${ITEM[kind]?.label ?? kind} · +${pts}`, L, false);
  }

  // ---------------------------------------------------------------------------------------------- per frame
  /** where the held item rides: the beak's tip or the talons' grip (world), its yaw the falcon's */
  carryPoint(out) {
    const g = this.g, b = this.flyer?.bird, f = g.f;
    if (g.hold.beak && b?.model) {
      const tip = (this._tip ??= b.model.getObjectByName?.("mouth_upper_tip") || null);
      if (tip) { tip.getWorldPosition(out); out.y -= 0.025; return out; }
    }
    if (b?.toes && b.gripPoint) { b.root.updateMatrixWorld(true); b.gripPoint(out, true); out.y -= 0.04 * SCALE; return out; }
    out.set(f.pos.x, (g.gw ? f.feetY : f.pos.y - 0.3), f.pos.z);
    return out;
  }
  /** per frame (the game's updater): the held / falling items, the matrices, the markers. dt real s */
  frame(dt) {
    const g = this.g, F = this.field;
    if (!g || !F.n) return;
    const gdt = dt * (g.timeScale ?? 1);
    if (this.heldI >= 0) {
      const p = this.carryPoint(this._w), i = this.heldI;
      F.carry(i, p.x, p.y, p.z, g.f.heading);
      F.dirty = true;
    }
    const w = this.flyer?.w;
    const moved = F.step(gdt, w ? (this._floorFn ??= (x, z, y) => w.column(x, z, y + 0.3).floor) : null);
    if (moved || F.dirty || this._was) this.writeAll();
    this._was = moved || this.heldI >= 0;
    F.dirty = false;
    this.markers();
  }
  /** every item's matrix (the pool is small: 40), the motion vectors, one update range */
  writeAll() {
    const F = this.field, M = this._m, m = this.mesh, K = this.kindAttr.array, cam = this.camera?.position;
    if (cam) this.prev.begin(cam);
    for (let i = 0; i < F.n; i++) {
      const st = F.state[i], shown = st === ST.ground || st === ST.held || st === ST.falling;
      K[i] = F.kind[i];
      if (!shown) M.makeScale(0, 0, 0);
      else {
        // lying: a turn about y; held: along the falcon (a can held across the talons); falling: tumbling
        const tumble = st === ST.falling ? F.yaw[i] * 0.7 : 0;
        this._q.setFromEuler(this._e.set(tumble, st === ST.held ? F.yaw[i] + Math.PI / 2 : F.yaw[i], tumble * 0.4));
        const s = SCALE * (st === ST.held && this.g?.hold.beak ? 0.75 : 1);
        M.compose(this._w.set(F.x[i], F.y[i], F.z[i]), this._q, this._s.set(s, s, s));
      }
      m.setMatrixAt(i, M);
      if (cam) this.prev.put(m, i, i, F.gen[i] * 8 + (shown ? 0 : 1), F.x[i], F.y[i], F.z[i], st === ST.held ? F.yaw[i] + Math.PI / 2 : F.yaw[i]);
    }
    if (cam) this.prev.end();
    const im = m.instanceMatrix;
    im.clearUpdateRanges(); im.addUpdateRange(0, Math.max(1, F.n) * 16); im.needsUpdate = true;
    this.kindAttr.clearUpdateRanges(); this.kindAttr.addUpdateRange(0, Math.max(1, F.n)); this.kindAttr.needsUpdate = true;
    m.count = F.n;
  }
  show(on) {
    const E = this.e; if (!E) return;
    if (!on) { for (const k of ["lit", "aim"]) this.cls(k, E[k], "on", false); E.bins.forEach((b, k) => this.cls(`bin${k}`, b, "on", false)); this.cls("clean", E.clean, "on", false); }
  }
  /** the marks: the item to grab (its pill), the bins and the drop's aim while one is held, the round's card */
  markers() {
    const g = this.g, E = this.e, F = this.field, cam = this.camera;
    if (!E || !cam) return;
    const fl = this.flyer, flying = g.mode === "fly" && !fl?.intro, f = g.f;
    const W = innerWidth, H = innerHeight;
    // the item to grab
    const i = this.ti, litOn = i >= 0 && !g.hold.held && !g.sw?.on && F.state[i] === ST.ground;
    let v = litOn ? this.proj(F.x[i], F.y[i] + 0.05, F.z[i]) : null;
    this.cls("lit", E.lit, "on", !!v);
    if (v) {
      const d = Math.hypot(F.x[i] - f.pos.x, F.y[i] - f.pos.y, F.z[i] - f.pos.z);
      const sz = Math.max(22, Math.min(46, 0.5 * H / (2 * Math.tan((cam.fov || 60) * Math.PI / 360) * Math.max(d, 1)) * 6));
      E.lit.style.transform = `translate(${((v.x * 0.5 + 0.5) * W - sz / 2).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * H - sz / 2).toFixed(1)}px)`;
      const s = sz.toFixed(0); if (this.cache.get("lit.sz") !== s) { this.cache.set("lit.sz", s); E.lit.style.width = E.lit.style.height = `${s}px`; }
      const kind = F.kindName(i), food = kind === "sausage";
      this.cls("lit", E.lit, "win", this.tiWin);
      this.set("litL", E.litL, flying ? `${ITEM[kind].label.replace(/^an? /, "")} · ${Math.round(d / 5) * 5} m` : ITEM[kind].label.replace(/^an? /, ""));
      const pill = this.tiWin ? (flying ? `${capOf("KeyF")} GRAB` : `${capOf("KeyF")} PICK UP`) : food ? "a snack" : d > 40 ? "" : "closer, lower";
      this.set("litB", E.litB, pill);
      this.set("litBd", E.litB.style, pill ? "" : "none", "display");
    }
    // holding litter: the nearest two bins, the drop's aim
    const holding = this.heldI >= 0 && !g.hold.food && flying;
    let hot = -1;
    if (holding) {
      const i0 = this.heldI, P = this._pp;
      hot = F.binFor(F.x[i0], F.y[i0], F.z[i0], f.vel.x * 0.85, f.vel.y * 0.85, f.vel.z * 0.85);
      // the aim: where a drop now crosses the nearest bin's opening (or the ground)
      const nb = this.nearBins(f.pos.x, f.pos.z);
      const top = nb[0] >= 0 ? F.bins[nb[0]].y + BIN.top : (fl?.w ? fl.w.ground(f.pos.x, f.pos.z) : 0);
      predictFall(F.x[i0], F.y[i0], F.z[i0], f.vel.x * 0.85, f.vel.y * 0.85, f.vel.z * 0.85, top, P);
      v = P.t < Infinity ? this.proj(P.x, top, P.z) : null;
      this.cls("aim", E.aim, "on", !!v); this.cls("aim", E.aim, "hot", hot >= 0);
      if (v) E.aim.style.transform = `translate(${((v.x * 0.5 + 0.5) * W).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * H).toFixed(1)}px)`;
      const LB = (this._lb ??= E.bins.map(() => ({ on: false, x: 0, y: 0, text: "", pri: 0, show: false, up: false })));
      for (let k = 0; k < E.bins.length; k++) {
        const b = nb[k], B = b >= 0 ? F.bins[b] : null, vb = B ? this.proj(B.x, B.y + BIN.top, B.z) : null, it = LB[k];
        this.cls(`bin${k}`, E.bins[k], "on", !!vb); this.cls(`bin${k}`, E.bins[k], "hot", !!B && b === hot);
        it.on = !!vb;
        if (vb) {
          it.x = (vb.x * 0.5 + 0.5) * W; it.y = (-vb.y * 0.5 + 0.5) * H;
          E.bins[k].style.transform = `translate(${it.x.toFixed(1)}px, ${it.y.toFixed(1)}px)`;
          it.text = b === hot ? `${capOf("KeyG")} DROP!` : `BIN · ${Math.round(Math.hypot(B.x - f.pos.x, B.z - f.pos.z) / 5) * 5} m`;
          it.pri = (b === hot ? 0 : 2) + k;          // (the hot bin first, then the nearer: nb is nearest first)
          this.set(`binL${k}`, E.binL[k], it.text);
        }
      }
      // (rule hud-labels-declutter) the two labels never drawn over each other: under / over the ring, else hidden
      if (!SMALLFIX2_OLD) {
        declutterLabels(LB);
        for (let k = 0; k < E.bins.length; k++) { this.cls(`bin${k}`, E.bins[k], "up", LB[k].on && LB[k].up); this.cls(`bin${k}`, E.bins[k], "nolab", LB[k].on && !LB[k].show); }
      }
      // the arrow (hunt.js) to the nearest bin
      const B = nb[0] >= 0 ? F.bins[nb[0]] : null, Hm = this._home;
      if (B) { Hm.x = B.x; Hm.y = B.y + BIN.top; Hm.z = B.z; Hm.label = "the bin"; Hm.marked = !SMALLFIX2_OLD && LB[0].on; g.carryHome = Hm; } else g.carryHome = null;   // (marked: the arrow hides over the ring, hudDeclutter arrowOverMarker)
      g.holdChip = `${F.kindName(i0).toUpperCase()} · ${capOf("KeyG")} over a bin`;
    } else {
      this.cls("aim", E.aim, "on", false);
      for (let k = 0; k < E.bins.length; k++) this.cls(`bin${k}`, E.bins[k], "on", false);
      // (the clean-up run: the arrow to the nearest litter on the ground)
      let best = -1, bd = Infinity;
      if (g.noHunt && flying && this.heldI < 0 && this.ti < 0) for (let k = 0; k < F.n; k++) {
        if (F.state[k] !== ST.ground || F.kind[k] === ITEM.sausage.id) continue;
        const dx = F.x[k] - f.pos.x, dz = F.z[k] - f.pos.z, dd = dx * dx + dz * dz;
        if (dd < bd) { bd = dd; best = k; }
      }
      if (best >= 0) { const Hm = (this._lit ??= { x: 0, y: 0, z: 0, label: "litter" }); Hm.x = F.x[best]; Hm.y = F.y[best]; Hm.z = F.z[best]; g.carryHome = Hm; }
      else g.carryHome = null;
      g.holdChip = this.heldI >= 0 && g.hold.food ? `SAUSAGE · ${capOf("KeyE")} perched: eat · the eyrie: feed` : "";
    }
    // the round's card
    const R = this.round;
    this.cls("clean", E.clean, "on", R.on && !fl?.intro);
    if (R.on) {
      const left = Math.ceil(R.left), mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, "0");
      this.set("cleanL", E.cleanL, `CLEAN-UP ${R.n} · ${R.binned} / ${R.goal} in the bins`);
      this.set("cleanT", E.cleanT, `${mm}:${ss}`);
      this.set("cleanS", E.cleanS, `${R.score} pts`);
      this.cls("clean", E.clean, "low", left <= 20);
    }
  }
  /** a world point on screen (this._v, NDC) or null (behind / off screen) */
  proj(x, y, z) { const v = this._v.set(x, y, z).project(this.camera); return v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 ? v : null; }
  /** the two bins nearest (x, z) (indices, -1 none; one reused array) */
  nearBins(x, z) {
    const out = (this._nb ??= [-1, -1]), B = this.field.bins;
    out[0] = out[1] = -1; let d0 = Infinity, d1 = Infinity;
    for (let b = 0; b < B.length; b++) {
      const d = (B[b].x - x) ** 2 + (B[b].z - z) ** 2;
      if (d < d0) { d1 = d0; out[1] = out[0]; d0 = d; out[0] = b; } else if (d < d1) { d1 = d; out[1] = b; }
    }
    if (d0 > 250 * 250) out[0] = -1;
    if (d1 > 160 * 160) out[1] = -1;
    return out;
  }
}
export { ROUND, KINDS };
