// WINTER CHIMNEY SMOKE (claude/chimney, owner 2026-12-03: "in winter we need smoke from chimneys ... of course it should
// be very optimized"; rule chimney-smoke-winter, docs/assets/ROOFS.md "Chimney smoke"). The plan (season, share,
// gather, cap) is three-free in viewer/roofs/chimneySmokePlan.js; this is the drawing.
//
//   ONE draw for the whole city: a Mesh of an InstancedBufferGeometry, one instance per smoking-candidate flue (the roof
//   kit's pots and cowls), SMOKE.puffs soft camera-facing puff cards per instance. Every puff is animated in the vertex
//   shader from the time + the flue's seed: it rises (a decelerating plume, less in a wind), drifts downwind (the
//   weather's wind, as the autumn leaves read it), wobbles, grows and thins out; nothing per puff on the CPU.
//   Per flue on the GPU: smoking when seed < uShare (the share of the day / hour, smoothstep: a flue starts / stops
//   smoothly), a new tile's flues fade in over SMOKE.tileFadeS, the plume fades with distance (fadeStart -> fadeEnd,
//   smooth: no pop) and near the camera (no full-screen card when the falcon flies through).
//   CPU: the flues of a tile once when it loads (tileFlues: a loop over its pot / cowl matrices), a gather on a tile
//   change or every SMOKE.regather m of travel (nearest first, at most SMOKE.cap), written into STATIC instanced
//   buffers with an update range over the live count (never DynamicDrawUsage). Per frame: a handful of uniforms.
//   Look: thin pale-grey wood / old-boiler smoke from the clay pots, whiter and shorter-lived condensing-boiler plumes
//   from the steel cowls; lit by the city's key light (sun or moon: wrapped, the side away from it darker, a little
//   forward glow toward it) + the sky's irradiance; the scene's fog. No light added, no shadow, no depth write.
//   No soft-depth fade (the scene's depth is not readable inside its own pass): puffs start small at the flue top and
//   rise away from the roofs, so they do not cut through them.
import * as THREE from "three/webgpu";
import {
  attribute, uniform, vec2, vec3, vec4, float, fract, mix, smoothstep, length, sqrt, max, dot, normalize, sin, cos, pow, exp, clamp,
  cameraPosition, cameraViewMatrix, texture, varying, select,
} from "three/tsl";
import { env } from "../lighting.js";
import { noiseTexture } from "../foliage/noise.js";
import { SMOKE, smokePlan, smokeShare, tileFlues, gatherFlues } from "./chimneySmokePlan.js";
import { SEASON } from "../seasons/seasonMode.js";
import { wind } from "../foliage/wind.js";

const qs = new URLSearchParams(typeof location !== "undefined" ? location.search : "");

/** the puff cards of one flue: SMOKE.puffs quads, position = (corner x, corner y, puff index) */
function puffGeometry(K = SMOKE.puffs) {
  const P = [], I = [];
  for (let k = 0; k < K; k++) {
    const v = k * 4;
    P.push(-1, -1, k, 1, -1, k, 1, 1, k, -1, 1, k);
    I.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  const base = new THREE.BufferGeometry();
  base.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  base.setIndex(I);
  return base;
}

export const smokeLook = {
  uTime: uniform(0),
  uShare: uniform(0),
  uWind: uniform(new THREE.Vector2(0, 0)),       // m/s toward (x east, z south)
  uFadeEnd: uniform(SMOKE.fadeEnd),
  uKey: uniform(new THREE.Vector3(1, 1, 1)),     // the key light's irradiance (sun or moon), the façades' own
  uAmb: uniform(new THREE.Vector3(0.3, 0.35, 0.4)),
  uDensity: uniform(1),
};

function smokeMaterial() {
  const U = smokeLook, K = SMOKE.puffs;
  const S = attribute("aSrc", "vec4"), X = attribute("aAux", "vec2");
  const G = attribute("position", "vec3");
  const kind = select(S.w.greaterThan(1.5), float(1), float(0));             // 0 clay pot, 1 steel cowl (boiler)
  const seed = fract(S.w);
  const k = G.z;
  const h1 = fract(sin(seed.mul(91.7).add(k.mul(13.37))).mul(43758.5453));
  const h2 = fract(sin(seed.mul(27.1).add(k.mul(7.91)).add(1.3)).mul(24634.6345));
  // ---- the puff's age 0..1: one life per flue, the K puffs evenly staggered (a steady stream)
  const life = mix(float(8.5), float(4.5), kind).mul(fract(seed.mul(37.0)).mul(0.35).add(0.85));
  const a = fract(U.uTime.div(life).add(k.div(K)).add(seed.mul(17.0)));
  // ---- where: a decelerating rise (less in a wind: the plume lies over), downwind drift, a wobble
  const ws = length(U.uWind);
  const H = mix(float(6.5), float(2.8), kind).mul(fract(seed.mul(53.0)).mul(0.4).add(0.8)).div(ws.mul(0.18).add(1));
  const rise = H.mul(float(1).sub(pow(float(1).sub(a), 1.7))).add(a.mul(0.4));
  const t = a.mul(life);
  const drift = U.uWind.mul(t).mul(0.55);
  const wob = vec2(sin(a.mul(5.1).add(seed.mul(40.0)).add(k)), cos(a.mul(4.3).add(seed.mul(23.0)).add(k.mul(1.7)))).mul(a.mul(0.6).add(0.08));
  const C = S.xyz.add(vec3(drift.x.add(wob.x), rise, drift.y.add(wob.y)));
  // ---- how big / how thick
  const size = mix(float(0.45), float(2.4), pow(a, 0.5)).mul(mix(float(1), float(0.72), kind)).mul(h1.mul(0.3).add(0.85));
  const toCam = cameraPosition.sub(C), dist = length(toCam);
  const share = smoothstep(seed, seed.add(0.035), U.uShare);                 // this flue smokes now (smooth on / off)
  const tileIn = smoothstep(X.x, X.x.add(SMOKE.tileFadeS), U.uTime);         // a new tile's flues start smoothly
  const far = float(1).sub(smoothstep(U.uFadeEnd.mul(SMOKE.fadeStart / SMOKE.fadeEnd), U.uFadeEnd, dist));
  const near = smoothstep(SMOKE.nearFade[0], SMOKE.nearFade[1], dist.sub(size));
  const env0 = smoothstep(0, 0.1, a).mul(pow(float(1).sub(a), mix(float(1.5), float(2.6), kind)));
  const alpha = mix(float(0.36), float(0.42), kind).mul(env0).mul(share).mul(tileIn).mul(far).mul(near).mul(U.uDensity);
  // ---- the card: camera-facing (the view's right / up), turned by a random angle that turns slowly with age
  const V = cameraViewMatrix;
  const right = vec3(V.element(0).x, V.element(1).x, V.element(2).x), up = vec3(V.element(0).y, V.element(1).y, V.element(2).y);
  const ang = h2.mul(6.283).add(a.mul(0.9).mul(select(h1.greaterThan(0.5), float(1), float(-1))));
  const ca = cos(ang), sa = sin(ang);
  const qx = G.x.mul(ca).sub(G.y.mul(sa)), qy = G.x.mul(sa).add(G.y.mul(ca));
  const R = size.mul(select(alpha.greaterThan(0.0005), float(1), float(0)));   // an invisible puff: a zero-size card (no fragments)
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true });
  m.lights = false;
  m.positionNode = C.add(right.mul(qx.mul(R))).add(up.mul(qy.mul(R)));
  // ---- the light, per corner (interpolated over the card: the side away from the key light darker)
  const vdir = toCam.div(max(dist, 0.001));
  const nrm = normalize(right.mul(qx).add(up.mul(qy)).add(vdir.mul(0.6)));
  const L = env.uSunDir;
  const wrap = clamp(dot(nrm, L).mul(0.5).add(0.5), 0, 1);
  const forward = pow(max(dot(vdir.negate(), L), 0), 6).mul(0.5);          // looking toward the light: a little glow
  const albedo = mix(vec3(0.5, 0.51, 0.54), vec3(0.78, 0.79, 0.8), kind);    // pale blue-grey smoke, white steam
  const lit = U.uKey.mul(wrap.mul(0.75).add(0.25).add(forward)).add(U.uAmb).mul(albedo).mul(1 / Math.PI);
  const vCol = varying(lit, "vSmokeCol"), vA = varying(alpha, "vSmokeA");
  const vQ = varying(vec4(G.x, G.y, seed.mul(7.31).add(k.mul(0.137)), a), "vSmokeQ");
  // ---- the fragment: a soft round puff broken up by the shared noise (it billows as the puff ages)
  const r = length(vQ.xy);
  const shape = exp(r.mul(r).mul(-2.0)).sub(exp(-2.0)).max(0).div(1 - Math.exp(-2.0));
  const n = texture(noiseTexture(), vQ.xy.mul(0.22).add(vec2(vQ.z, vQ.z.mul(1.7))).add(vQ.w.mul(0.12)));
  const d = shape.mul(n.r.mul(1.1).add(0.45)).mul(n.a.mul(0.4).add(0.8)).sub(r.mul(0.12));
  m.colorNode = vec4(vCol, clamp(d, 0, 1).mul(vA));
  m.name = "chimney-smoke";
  void sqrt;
  return m;
}

export const chimneySmoke = {
  plan: null, on: false, mesh: null, tiles: new Map(), n: 0, gathers: 0, far: Infinity,
  stats: { flues: 0, tiles: 0, gathers: 0, lastGatherMs: 0 },
  /** the plan at module load (the tiles can arrive before start) */
  init(params = qs, day = SEASON.day) {
    if (this.plan) return this.plan;
    this.plan = smokePlan(params, day);
    this.on = this.plan.on;
    return this.plan;
  },
  start({ scene, updaters, lighting, weather = null, log = console.log }) {
    this.init();
    if (!this.on) { log(`chimney smoke: off (${this.plan.why})`); return null; }
    this.lighting = lighting; this.weather = weather;
    const cap = SMOKE.cap;
    const g = new THREE.InstancedBufferGeometry();
    const base = puffGeometry();
    g.setAttribute("position", base.attributes.position); g.setIndex(base.index);
    // static instanced buffers (update ranges over the live count; never DynamicDrawUsage)
    this.aSrc = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.aAux = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    g.setAttribute("aSrc", this.aSrc); g.setAttribute("aAux", this.aAux);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, smokeMaterial());
    this.mesh.name = "chimney-smoke"; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 3; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false;
    scene.add(this.mesh);
    this.t0 = performance.now(); this.last = this.t0;
    this.gx = Infinity; this.gz = Infinity; this.dirty = true;
    this.scratch = [];
    updaters.push((eye, cam) => this.update(cam));
    window.__chimneySmoke = this;
    log(`chimney smoke: on (${this.plan.why}; ?chimneysmoke=0 off), cap ${cap} flues x ${SMOKE.puffs} puffs, 1 draw`);
    return this;
  },
  /** a tile's roof kit (cityRoofs.addTile): its flues, once */
  addTile(name, roofKit) {
    this.init();
    if (!this.on || !roofKit?.pieces) return;
    const had = this.tiles.get(name);
    if (had) this.removeTile(name);                               // (a pending tile handed again once the kit loads)
    const flues = tileFlues(roofKit.pieces, roofKit.stride ?? 24);
    const now = had ? had.t0 : this.mesh ? this.smokeT() : 0;
    this.tiles.set(name, { flues, t0: now });
    this.stats.flues += flues.length / 5; this.stats.tiles = this.tiles.size;
    this.dirty = true;
  },
  removeTile(name) {
    const t = this.tiles.get(name); if (!t) return;
    this.tiles.delete(name);
    this.stats.flues -= t.flues.length / 5; this.stats.tiles = this.tiles.size;
    this.dirty = true;
  },
  smokeT() { return smokeLook.uTime.value; },
  gather(cam) {
    const t0 = performance.now();
    const { n, far } = gatherFlues(this.tiles.values(), cam.position.x, cam.position.z, SMOKE.gatherR, SMOKE.cap, this.aSrc.array, this.aAux.array, this.scratch);
    this.n = n; this.far = far; this.gx = cam.position.x; this.gz = cam.position.z; this.dirty = false;
    const g = this.mesh.geometry;
    g.instanceCount = n;
    if (n > 0) for (const [a, s] of [[this.aSrc, 4], [this.aAux, 2]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * s); a.needsUpdate = true; }
    this.stats.gathers++; this.stats.lastGatherMs = performance.now() - t0;
  },
  update(cam) {
    if (!this.mesh) return;
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    const U = smokeLook;
    // the tour's still frames (debug/tour.js freezes the foliage wind's clock): a fixed smoke time, not the boot's length
    U.uTime.value = wind.frozen ? wind.uTime.value + 10000 : U.uTime.value + dt;
    if (this.dirty || Math.hypot(cam.position.x - this.gx, cam.position.z - this.gz) > SMOKE.regather) this.gather(cam);
    // the fade's end: inside the farthest flue kept when the cap cut the gather (eased: no jump)
    const want = Math.min(SMOKE.fadeEnd, this.far - 15);
    U.uFadeEnd.value += (want - U.uFadeEnd.value) * Math.min(1, dt * 1.5);
    // the share of the day and hour (+ a little under snow / frost)
    const L = this.lighting, W = this.weather, Wi = W?.weather?.input, wOn = (W?.w ?? 0) > 0.01;
    const boost = wOn && Wi && Wi.temp < 2 ? 0.15 : 0;
    U.uShare.value = smokeShare(L?.day ?? SEASON.day, L?.hour ?? 12, boost);
    // the wind (where it blows FROM, the weather's windDir: as the autumn leaves read it), eased
    const spd = wOn ? Wi.wind : 2.2, dir = ((wOn ? Wi.windDir : 230) + 180) * Math.PI / 180;
    const k = Math.min(1, dt * 0.5);
    U.uWind.value.x += (Math.sin(dir) * spd - U.uWind.value.x) * k;
    U.uWind.value.y += (-Math.cos(dir) * spd - U.uWind.value.y) * k;
    // the light: the key light's irradiance (sun or moon) and the sky's
    // (Firmament: lighting.keyColor = the key light's colour x intensity, what the façades get; the old sky: the sun's)
    if (L?.keyColor) U.uKey.value.set(L.keyColor.r, L.keyColor.g, L.keyColor.b);
    else if (L?.sun) { const s = L.sun, i = s.intensity; U.uKey.value.set(s.color.r * i, s.color.g * i, s.color.b * i); }
    const si = L?.sky?.light?.()?.skyIrradiance;                // (the sky's radiance: x pi = the irradiance on a puff)
    if (si) U.uAmb.value.set(si[0] * Math.PI, si[1] * Math.PI, si[2] * Math.PI);
    this.mesh.visible = !this.hidden && this.n > 0 && U.uShare.value > 0;      // (hidden: the GPU A/B, debug/gpuAB.js alternate)
  },
  report() {
    return { on: this.on, why: this.plan?.why, tiles: this.tiles.size, flues: this.stats.flues, drawn: this.n, cap: SMOKE.cap, puffs: SMOKE.puffs,
      share: +smokeLook.uShare.value.toFixed(3), fadeEnd: Math.round(smokeLook.uFadeEnd.value), gathers: this.stats.gathers, lastGatherMs: +this.stats.lastGatherMs.toFixed(2) };
  },
};
