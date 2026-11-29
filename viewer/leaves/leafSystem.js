// AUTUMN LEAVES WITH PHYSICS (claude/leaves, owner 2026-11-17 / 24; docs/LEAVES.md, rules autumn-leaves,
// leaves-agree-trees). GPU only: every leaf lives in ONE storage buffer, one compute pass a pool moves it, and ONE
// indirect draw (its count written by the compute pass with an atomic: the grass's way, rule indirect-pool's
// GPU-written exception) draws every leaf that shows: the falling ones, the ground ones and the piles. The CPU writes a
// few uniforms a frame (the camera, the movers, the crowns near the camera, the piles): nothing per leaf.
//
//   ground  a stable WORLD grid of 0.5 m cells round the camera (a toroidal window: a world cell always uses the same
//           slots), 8 candidate leaves a cell; the leaf field (leafFieldCore.js) says how many lie there (gutters, wall
//           feet, under crowns: many; the carriageway: few; roofs, cars, indoors: none) and of which species
//   piles   16 mounds of 384 leaves (the field's rule-based piles + scripted spots), dented by the disturbance field
//   falling 3,072 leaves spawned in the crowns near the camera (their species), fluttering down in the wind, lying a
//           while where they land, then gone (a new one leaves a crown)
// A kicked leaf (leafPush.js: the walker's feet, the car's wheels and wake, the BMX, the falcon's downwash) flies with
// the push's velocity + a lift, tumbles with drag in the wind, lands, lies where it fell, and after ~1 minute shrinks
// back to its place (the pile re-forms while its dent settles): the city goes back to its rest state.
//
// Look: real leaf shapes (textures/leaves/leaf_atlas.png: plane, maple, horse chestnut, oak, beech, lime), each card a
// leaf folded along its midrib, coloured by species and date (green -> the species' autumn colours, browning from the
// margins and the blotches as the litter ages), lit by the sun / sky / the lamp light map, receiving shadows, casting
// none (the contact darkening is the pile's own AO); no pop: leaves sink / dither out over 19-27 m (falling 32-42 m),
// the ground shader's far splat (cityWeatherize.js litter) carries the colour on.
import * as THREE from "three/webgpu";
import {
  Fn, If, uniform, uniformArray, float, int, uint, vec2, vec3, vec4, ivec2, instanceIndex, instancedArray, storage, atomicAdd, atomicStore,
  atomicLoad, hash, mix, clamp, max, min, abs, sqrt, length, normalize, cos, sin, exp, pow, floor, fract, select, smoothstep, dot,
  cameraPosition, cameraViewMatrix, positionGeometry, varying, texture, textureLoad, attribute, screenCoordinate, faceDirection, PI2,
} from "three/tsl";
import { SPECIES, ATLAS, lin } from "./leafSpecies.js";
import { CROWNS, speciesTurn } from "./crownSeason.js";
import { LeafPush } from "./leafPush.js";
import { setMotionDelta } from "../upscale.js";

export const LEAF = {
  cell: 0.5, side: 112, perCell: 8,          // ground window: 112 x 112 cells of 0.5 m (+-28 m), 8 candidates a cell
  piles: 16, perPile: 384,
  fall: 3072,
  cap: 40000,                                 // the draw list
  trees: 48,
  groundFade: [19, 27], fallFade: [32, 42],   // m: full .. gone
  above: 45,                                  // m over the ground: higher, nothing runs (the overview / the falcon high up)
};
const NG = LEAF.side * LEAF.side * LEAF.perCell, NP = LEAF.piles * LEAF.perPile, NF = LEAF.fall;
export const LEAF_SLOTS = { ground: NG, piles: NP, fall: NF, total: NG + NP + NF };
export const LEAF_TRIS = 4;                    // a card: 2 x 3 vertices, folded along the midrib

/** the card: 3 columns (left edge, midrib, right edge) x 2 rows (stalk end, tip): 4 triangles */
function cardGeometry() {
  const g = new THREE.BufferGeometry();
  const P = [], idx = [];
  for (const z of [-0.5, 0.5]) for (const x of [-0.5, 0, 0.5]) P.push(x, 0, z);
  idx.push(0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5);
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(idx);
  return g;
}

export class LeafSystem {
  /**
   * renderer: WebGPURenderer (WebGPU backend). provider = { heightTex (RGBA float, R = height), hOrigin, hSize (uniforms),
   * hRes, fieldTex (RGBA8, leafFieldCore.js), fieldRes } (the field's origin / size are this.u.fOrigin / fSize).
   * opts: { atlas (texture), lamp (fn(material): the lamp light map), env ({ uSunDir, uSunColor, uNight }), wet (uniform) }
   */
  constructor(renderer, provider, { atlas, lamp = null, env = null, wet = null } = {}) {
    this.renderer = renderer;
    this.provider = provider;
    this.push = new LeafPush();
    const u = this.u = {
      cam: uniform(new THREE.Vector3()), vp: uniform(new THREE.Matrix4()), base: uniform(new THREE.Vector2()),
      dt: uniform(0), time: uniform(0), groundY: uniform(0),
      litter: uniform(1), fall: uniform(0.5), autumn: uniform(0.8), age: uniform(0.4), hide: uniform(0),
      // 1: each leaf's turn from its species' timing (the autumn crowns on: crownSeason.js), 0: the one autumn uniform
      bySpecies: uniform(CROWNS.on ? 1 : 0),
      wind: uniform(new THREE.Vector2(1.5, 0.6)), gust: uniform(0.5),
      fOrigin: uniform(new THREE.Vector2(-1e6, -1e6)), fSize: uniform(64), fieldOk: uniform(0),
      nTrees: uniform(0, "int"),
    };
    this.treeV = Array.from({ length: LEAF.trees * 2 }, () => new THREE.Vector4());
    this.treeU = uniformArray(this.treeV, "vec4").setName("leafTrees");
    this.pileV = Array.from({ length: LEAF.piles * 2 }, () => new THREE.Vector4());
    this.pileU = uniformArray(this.pileV, "vec4").setName("leafPiles");
    // species table: 6 vec4 a species (green, turnA, turnB, dead, [sizeMin, sizeMax, fall, curl], [tile0, tile1, n, 0])
    const spRows = [];
    for (const s of SPECIES) {
      for (const k of ["green", "turnA", "turnB", "dead"]) { const c = lin(s[k]); spRows.push(new THREE.Vector4(c[0], c[1], c[2], 1)); }
      spRows.push(new THREE.Vector4(s.size[0], s.size[1], s.fall, s.curl));
      // (.w, claude/autumncrowns) the species' turned share on the crowns' day (crownSeason.js speciesTurn): the leaves turn
      // with their own species' timing, as the crowns over them do
      spRows.push(new THREE.Vector4(s.tiles[0], s.tiles[1] ?? s.tiles[0], s.tiles.length, speciesTurn(SPECIES.indexOf(s), CROWNS.day)));
    }
    this.spU = uniformArray(spRows, "vec4").setName("leafSpecies");
    this.state = instancedArray(LEAF_SLOTS.total * 4, "vec4");
    this.draw = instancedArray(LEAF.cap * 5, "vec4");      // per leaf: pose, angles + kind, look, AO + last angles, last position
    const args = new Uint32Array(5);
    args[0] = 12;                                  // index count of the card
    this.indirect = new THREE.IndirectStorageBufferAttribute(args, 5);
    this.counter = storage(this.indirect, "uint", 5).toAtomic();
    this.buildCompute();
    this.mesh = this.buildMesh(atlas, { lamp, env, wet });
    this.group = new THREE.Group(); this.group.name = "autumn-leaves";
    this.group.add(this.mesh);
    this.enabled = true;
    this.pileSlots = new Map();   // pile key -> { slot, tag }
    this.pileTag = 1;
    this.stats = { threads: LEAF_SLOTS.total, trees: 0, piles: 0 };
  }

  // ------------------------------------------------------------------ TSL helpers (compute)
  /** bilinear height from the provider's float texture (texel loads: the compute stage) */
  heightAt(xz) {
    const P = this.provider, res = P.hRes;
    const c = xz.sub(P.hOrigin).div(P.hSize).mul(res).sub(0.5);
    const c0 = floor(c), f = fract(c), N1 = res - 1;
    const ld = (di, dj) => textureLoad(P.heightTex, ivec2(clamp(c0.x.add(di), 0, N1), clamp(c0.y.add(dj), 0, N1))).x;
    const h = mix(mix(ld(0, 0), ld(1, 0), f.x), mix(ld(0, 1), ld(1, 1), f.x), f.y);
    const inside = c.x.greaterThan(0).and(c.y.greaterThan(0)).and(c.x.lessThan(res - 1)).and(c.y.lessThan(res - 1));
    return select(inside.and(h.greaterThan(-1e3)), h, this.u.groundY);
  }
  /** the leaf field at xz: vec4(density, species (nearest texel), shelter, gutter) bilinear; 0 outside / not ready */
  fieldAt(xz) {
    const P = this.provider, res = P.fieldRes, u = this.u;
    const c = xz.sub(u.fOrigin).div(u.fSize).mul(res).sub(0.5);
    const c0 = floor(c), f = fract(c), N1 = res - 1;
    const ld = (di, dj) => textureLoad(P.fieldTex, ivec2(clamp(c0.x.add(di), 0, N1), clamp(c0.y.add(dj), 0, N1)));
    const a = ld(0, 0), b = ld(1, 0), cc = ld(0, 1), d = ld(1, 1);
    const v = mix(mix(a, b, f.x), mix(cc, d, f.x), f.y);
    const near = select(f.x.lessThan(0.5), select(f.y.lessThan(0.5), a.y, cc.y), select(f.y.lessThan(0.5), b.y, d.y));
    const inside = c.x.greaterThan(0.5).and(c.y.greaterThan(0.5)).and(c.x.lessThan(res - 1.5)).and(c.y.lessThan(res - 1.5)).and(u.fieldOk.greaterThan(0.5));
    // a soft border (the window's last 4 m): the leaves thin out toward the field's edge, never a cut line
    const dE = min(min(c.x, c.y), min(float(res - 1).sub(c.x), float(res - 1).sub(c.y))).mul(u.fSize.div(res));
    return select(inside, vec4(v.x.mul(smoothstep(0.5, 4, dE)), floor(near.mul(255 / 32).add(0.5)), v.z, v.w), vec4(0));
  }
  sp(s, k) { return this.spU.element(int(s).mul(6).add(k)); }

  buildCompute() {
    const u = this.u, st = this.state, push = this.push;
    const cnt = this.counter, dl = this.draw;
    this.reset = Fn(() => { atomicStore(cnt.element(1), uint(0)); })().compute(1);
    this.reset.setName("leaves reset");
    this.clamp = Fn(() => { const n = atomicLoad(cnt.element(1)); atomicStore(cnt.element(1), min(n, uint(LEAF.cap))); })().compute(1);
    this.clamp.setName("leaves clamp");
    const DT = () => min(u.dt, 0.05);

    // the air at a point: the wind (gusting) + a mover's push through it
    const airAt = (P, pa) => {
      const g = hash(floor(P.xz.div(9)).dot(vec2(1, 57)).add(floor(u.time.mul(0.4)))).mul(0.5).add(0.75);
      return vec3(u.wind.x.mul(g), 0, u.wind.y.mul(g)).add(vec3(pa.x, 0, pa.y).mul(pa.z));
    };
    /** one airborne step: drag toward the air (fall speed = the species' terminal speed), the flutter (a swing across the
     *  leaf's heading, the glide pauses), the spin; returns nothing (vars updated) */
    const fly = (P, V, A, E, seed, spec) => {
      const dt = DT();
      const pz = push.at(P.xz);
      const air = airAt(P, pz.a);
      const vt = this.sp(spec, 4).z;                                    // terminal fall speed (m/s)
      const kv = float(9.81).div(vt), kh = float(2.0);
      const acc = vec3(air.x.sub(V.x).mul(kh), float(-9.81).sub(V.y.mul(kv)), air.z.sub(V.z).mul(kh));
      // a mover's lift under a flying leaf (a falcon's downwash, a car's wake) keeps it up
      acc.y.addAssign(pz.b.y.mul(6));
      V.addAssign(acc.mul(dt));
      // flutter: a swing across the heading, strongest when falling near the terminal speed
      E.z.addAssign(dt.mul(hash(seed.add(21)).mul(3).add(2.5)));
      const falling = smoothstep(0.2, 0.9, V.y.negate().div(vt));
      const sw = sin(E.z).mul(falling).mul(hash(seed.add(22)).mul(0.6).add(0.45));
      const hd = vec3(cos(A.x), 0, sin(A.x));
      P.addAssign(V.add(hd.mul(sw.mul(1.4))).mul(dt));
      P.y.addAssign(cos(E.z.mul(2)).mul(falling).mul(0.25).mul(dt));     // the glide pauses
      // spin: the kick's energy tumbles it, the flutter rocks it
      const en = E.x;
      A.x.addAssign(dt.mul(hash(seed.add(23)).sub(0.5).mul(4).mul(en.add(0.3))));
      A.y.addAssign(dt.mul(hash(seed.add(24)).sub(0.5).mul(14).mul(en)));
      A.z.assign(mix(A.z, sw.mul(0.9), min(dt.mul(6), 1)).add(dt.mul(hash(seed.add(25)).sub(0.5).mul(10).mul(en))));
      E.x.assign(en.mul(exp(dt.mul(-0.6))));
    };
    /** a resting leaf kicked by the field? -> launches it (V, mode, energy) */
    const kick = (P, V, mode, E, seed) => {
      const pz = push.at(P.xz);
      const speed = length(pz.a.xy), lift = pz.b.y;
      const power = pz.a.z.mul(speed.mul(0.9).add(lift).add(0.3));
      If(power.greaterThan(hash(seed.add(9)).mul(1.8).add(0.35)), () => {
        const j = vec2(hash(seed.add(10)).sub(0.5), hash(seed.add(11)).sub(0.5));
        const h = pz.a.xy.mul(hash(seed.add(12)).mul(0.55).add(0.3)).add(j.mul(speed.mul(0.5).add(lift.mul(1.4)).add(0.6)));
        V.assign(vec3(h.x, hash(seed.add(13)).mul(speed.mul(0.32).add(1.2)).add(lift.mul(0.9)).add(1.1), h.y));
        mode.assign(1); E.x.assign(1); E.y.assign(1);
      });
    };
    /** append a visible leaf to the draw list */
    const emit = (P, size, A, spec, tile, look, fadeR, Pp, Ap) => {
      const d = length(P.sub(u.cam));
      const fade = float(1).sub(smoothstep(fadeR[0], fadeR[1], d));
      const clip = u.vp.mul(vec4(P, 1));
      const m = size.add(0.3);
      If(fade.greaterThan(0.004).and(size.greaterThan(0.004)).and(abs(clip.x).lessThan(clip.w.add(m))).and(abs(clip.y).lessThan(clip.w.add(m))).and(clip.w.greaterThan(m.negate())), () => {
        const slot = atomicAdd(cnt.element(1), uint(1));
        If(slot.lessThan(uint(LEAF.cap)), () => {
          const o = slot.mul(5);
          dl.element(o).assign(vec4(P, size));
          dl.element(o.add(1)).assign(vec4(A, float(spec).add(tile.mul(8))));
          dl.element(o.add(2)).assign(vec4(look.xyz, fade));
          // last frame's pose (the TAAU's motion vectors: a flying leaf is not smeared); a jump (a respawn) = no motion
          const jump = length(Pp.sub(P)).greaterThan(2);
          dl.element(o.add(3)).assign(vec4(look.w, select(jump, A, Ap)));
          dl.element(o.add(4)).assign(vec4(select(jump, P, Pp), 0));
        });
      });
    };
    /** the per-leaf look: (turn, colour mix, browning age, AO), curl */
    // (x 1.2: the atlas leaf fills ~70 % of its card, the fold takes a little more: the card is a bit bigger than the leaf)
    const leafSize = (spec, seed) => mix(this.sp(spec, 4).x, this.sp(spec, 4).y, hash(seed.add(30))).mul(1.2);
    const tileOf = (spec, seed, broken) => {
      const t = this.sp(spec, 5);
      return select(t.z.greaterThan(1.5).and(hash(seed.add(31)).lessThan(broken)), t.y, t.x);
    };

    // ---------------------------------------------------------------- ground
    const S = LEAF.side, K = LEAF.perCell;
    this.groundStep = Fn(() => {
      const i = instanceIndex;
      const k = i.mod(uint(K)), c = i.div(uint(K));
      const sx = int(c.mod(uint(S))), sz = int(c.div(uint(S)));
      const bx = int(u.base.x), bz = int(u.base.y);
      const gx = bx.add(sx.sub(bx).mod(S).add(S).mod(S)), gz = bz.add(sz.sub(bz).mod(S).add(S).mod(S));
      const tag = float(gx.bitAnd(4095).mul(4096).add(gz.bitAnd(4095)));
      const seed = uint(gx.add(1048576)).mul(uint(73856093)).bitXor(uint(gz.add(1048576)).mul(uint(19349663))).bitXor(uint(k).mul(uint(83492791))).toVar();
      const home = vec2(float(gx).add(hash(seed)), float(gz).add(hash(seed.add(1)))).mul(LEAF.cell).toVar();
      const o = i.mul(4);
      const s0 = st.element(o).toVar(), s1 = st.element(o.add(1)).toVar(), s2 = st.element(o.add(2)).toVar(), s3 = st.element(o.add(3)).toVar();
      const fresh = s0.w.notEqual(tag);
      If(fresh, () => {
        s0.assign(vec4(home.x, 0, home.y, tag)); s1.assign(vec4(0)); s3.assign(vec4(0, 0, hash(seed.add(5)).mul(6.28), 0));
        s2.assign(vec4(hash(seed.add(2)).mul(PI2), hash(seed.add(3)).sub(0.5).mul(0.3), hash(seed.add(4)).sub(0.5).mul(0.3), 0));
      });
      const Pp = vec3(s0.xyz).toVar(), Ap = vec3(s2.xyz).toVar();
      const F = this.fieldAt(home);
      const kept = hash(seed.add(6)).lessThan(F.x.mul(u.litter).mul(float(1).sub(u.hide))).toVar();
      const mode = s1.w.toVar();
      If(kept.or(mode.greaterThan(0.5)), () => {
        const P = vec3(s0.xyz).toVar(), V = vec3(s1.xyz).toVar(), A = vec3(s2.xyz).toVar(), E = vec3(s3.x, s3.y, s3.z).toVar();
        const timer = s2.w.toVar();
        const spec = select(hash(seed.add(7)).lessThan(0.2), floor(hash(seed.add(8)).mul(6)), F.y).toVar();
        // the gutter's leaves overlap: each lies a little higher by its rank
        const lift = hash(seed.add(14)).mul(0.008).mul(F.w.mul(2).add(1)).add(0.003);
        If(mode.lessThan(0.5), () => {
          P.assign(vec3(home.x, this.heightAt(home).add(lift), home.y));
          E.y.assign(min(E.y.add(DT()), 1));
          kick(P, V, mode, E, seed);
        }).ElseIf(mode.lessThan(1.5), () => {
          fly(P, V, A, E, seed, spec);
          const gy = this.heightAt(P.xz);
          If(P.y.lessThan(gy.add(lift)).and(V.y.lessThan(0)), () => { P.y.assign(gy.add(lift)); V.assign(vec3(0)); mode.assign(2); timer.assign(0); });
        }).Else(() => {
          // lying where it fell: on the ground under it, settling flat; after its rest it shrinks and goes home
          P.y.assign(this.heightAt(P.xz).add(lift));
          A.y.assign(mix(A.y, hash(seed.add(3)).sub(0.5).mul(0.3), min(DT().mul(8), 1)));
          A.z.assign(mix(A.z, hash(seed.add(4)).sub(0.5).mul(0.3), min(DT().mul(8), 1)));
          timer.addAssign(DT());
          const rest = hash(seed.add(15)).mul(40).add(45);
          E.y.assign(clamp(float(1).sub(timer.sub(rest)), 0, 1));
          If(E.y.lessThan(0.001), () => { mode.assign(0); timer.assign(0); });
          kick(P, V, mode, E, seed);
        });
        // a far displaced leaf goes home at once (the window moved on)
        If(mode.greaterThan(1.5).and(length(P.xz.sub(home)).greaterThan(12)), () => { mode.assign(0); E.y.assign(0); });
        s0.assign(vec4(P, tag)); s1.assign(vec4(V, mode)); s2.assign(vec4(A, timer)); s3.assign(vec4(E, s3.w));
        If(kept.or(mode.equal(1)), () => {
          const sz = leafSize(spec, seed).mul(E.y);
          const look = vec4(hash(seed.add(16)), hash(seed.add(17)), u.age.mul(hash(seed.add(18)).mul(0.7).add(0.55)), mix(float(0.78), float(1), hash(seed.add(19))).mul(mix(float(1), float(0.88), F.w)));
          emit(P, sz, A, spec, tileOf(spec, seed, u.age.mul(0.8)), look, LEAF.groundFade, Pp, Ap);
        });
      });
      // (not lying here now: its size back to 0, so it GROWS in over 1 s when the field / the litter / the snow lets it
      // lie again: no pop when a new field arrives)
      If(kept.not().and(mode.lessThan(0.5)), () => { s3.y.assign(0); });
      st.element(o).assign(s0); st.element(o.add(1)).assign(s1); st.element(o.add(2)).assign(s2); st.element(o.add(3)).assign(s3);
    })().compute(NG, [64]);
    this.groundStep.setName("leaves ground");

    // ---------------------------------------------------------------- piles
    const M = LEAF.perPile;
    this.pileStep = Fn(() => {
      const i = instanceIndex;
      const p = i.div(uint(M)), j = i.mod(uint(M));
      const A0 = this.pileU.element(int(p).mul(2)), B0 = this.pileU.element(int(p).mul(2).add(1));
      const tag = B0.y, on = B0.z;
      const seed = uint(tag.mul(7919)).bitXor(j.mul(uint(2654435761))).toVar();
      const o = uint(NG).add(i).mul(4);
      const s0 = st.element(o).toVar(), s1 = st.element(o.add(1)).toVar(), s2 = st.element(o.add(2)).toVar(), s3 = st.element(o.add(3)).toVar();
      // the leaf's place on the mound: denser at the middle, the top of the mound
      const rr = pow(hash(seed), float(0.62)).mul(A0.z), th = hash(seed.add(1)).mul(PI2);
      const home = vec2(A0.x.add(cos(th).mul(rr)), A0.y.add(sin(th).mul(rr))).toVar();
      If(s0.w.notEqual(tag), () => {
        s0.assign(vec4(home.x, 0, home.y, tag)); s1.assign(vec4(0)); s3.assign(vec4(0, 0, hash(seed.add(5)).mul(6.28), 0));
        s2.assign(vec4(hash(seed.add(2)).mul(PI2), 0, 0, 0));
      });
      const Pp = vec3(s0.xyz).toVar(), Ap = vec3(s2.xyz).toVar();
      const spec = select(hash(seed.add(7)).lessThan(0.25), floor(hash(seed.add(8)).mul(6)), B0.x).toVar();
      const mode = s1.w.toVar();
      If(on.greaterThan(0.5).or(mode.greaterThan(0.5)), () => {
        const P = vec3(s0.xyz).toVar(), V = vec3(s1.xyz).toVar(), A = vec3(s2.xyz).toVar(), E = vec3(s3.x, s3.y, s3.z).toVar();
        const timer = s2.w.toVar();
        const q = rr.div(max(A0.z, 0.05));
        const dent = push.at(home).b.x;
        const mound = A0.w.mul(pow(max(float(1).sub(q.mul(q)), 0), float(0.7))).mul(float(1).sub(dent.mul(0.85)).mul(float(1).sub(u.hide)));
        const depth = hash(seed.add(14)).mul(0.04);
        If(mode.lessThan(0.5), () => {
          P.assign(vec3(home.x, this.heightAt(home).add(max(mound.sub(depth), 0)).add(0.004), home.y));
          // lying along the mound's slope
          const slope = A0.w.mul(1.4).mul(q).div(max(A0.z, 0.05)).mul(float(1).sub(dent));
          A.y.assign(mix(A.y, sin(th.sub(A.x)).mul(slope).mul(0.8).add(hash(seed.add(3)).sub(0.5).mul(0.4)), 0.2));
          A.z.assign(mix(A.z, cos(th.sub(A.x)).mul(slope).mul(-0.8).add(hash(seed.add(4)).sub(0.5).mul(0.4)), 0.2));
          E.y.assign(min(E.y.add(DT()), 1).mul(on));
          kick(P, V, mode, E, seed);
        }).ElseIf(mode.lessThan(1.5), () => {
          fly(P, V, A, E, seed, spec);
          const gy = this.heightAt(P.xz);
          If(P.y.lessThan(gy.add(0.004)).and(V.y.lessThan(0)), () => { P.y.assign(gy.add(0.004)); V.assign(vec3(0)); mode.assign(2); timer.assign(0); });
        }).Else(() => {
          P.y.assign(this.heightAt(P.xz).add(0.004));
          A.y.assign(mix(A.y, 0, min(DT().mul(8), 1))); A.z.assign(mix(A.z, 0, min(DT().mul(8), 1)));
          timer.addAssign(DT());
          const rest = hash(seed.add(15)).mul(30).add(35);
          E.y.assign(clamp(float(1).sub(timer.sub(rest)), 0, 1));
          If(E.y.lessThan(0.001), () => { mode.assign(0); timer.assign(0); });
          kick(P, V, mode, E, seed);
        });
        s0.assign(vec4(P, tag)); s1.assign(vec4(V, mode)); s2.assign(vec4(A, timer)); s3.assign(vec4(E, s3.w));
        const sz = leafSize(spec, seed).mul(E.y);
        const look = vec4(hash(seed.add(16)), hash(seed.add(17)), u.age.mul(hash(seed.add(18)).mul(0.6).add(0.5)), mix(float(0.62), float(1), q.mul(0.4).add(float(1).sub(depth.mul(25))).mul(0.5).add(0.25)));
        emit(P, sz, A, spec, tileOf(spec, seed, u.age.mul(0.6)), look, LEAF.groundFade, Pp, Ap);
      });
      st.element(o).assign(s0); st.element(o.add(1)).assign(s1); st.element(o.add(2)).assign(s2); st.element(o.add(3)).assign(s3);
    })().compute(NP, [64]);
    this.pileStep.setName("leaves piles");

    // ---------------------------------------------------------------- falling
    this.fallStep = Fn(() => {
      const i = instanceIndex;
      const o = uint(NG + NP).add(i).mul(4);
      const s0 = st.element(o).toVar(), s1 = st.element(o.add(1)).toVar(), s2 = st.element(o.add(2)).toVar(), s3 = st.element(o.add(3)).toVar();
      const cycle = s3.w;
      const seed = uint(i).mul(uint(2246822519)).bitXor(uint(cycle).mul(uint(3266489917))).toVar();
      const P = vec3(s0.xyz).toVar(), V = vec3(s1.xyz).toVar(), A = vec3(s2.xyz).toVar(), E = vec3(s3.x, s3.y, s3.z).toVar();
      const Pp = vec3(s0.xyz).toVar(), Ap = vec3(s2.xyz).toVar();
      const mode = s1.w.toVar(), timer = s2.w.toVar(), spec = s0.w.toVar(), cyc = cycle.toVar();
      If(mode.lessThan(0.5), () => {
        // dormant: wait, then leave a crown (the rate follows the season's fall x the wind)
        timer.subAssign(DT());
        If(timer.lessThan(0), () => {
          cyc.addAssign(1);
          const s2d = uint(i).mul(uint(2246822519)).bitXor(uint(cyc).mul(uint(3266489917)));
          If(u.nTrees.greaterThan(0).and(hash(s2d).lessThan(u.fall)), () => {
            const t = int(floor(hash(s2d.add(1)).mul(float(u.nTrees))));
            const T0 = this.treeU.element(t.mul(2)), T1 = this.treeU.element(t.mul(2).add(1));
            const a = hash(s2d.add(2)).mul(PI2), r = sqrt(hash(s2d.add(3))).mul(T0.w).mul(0.9);
            P.assign(vec3(T0.x.add(cos(a).mul(r)), T0.y.add(hash(s2d.add(4)).sub(0.6).mul(T0.w).mul(0.8)), T0.z.add(sin(a).mul(r))));
            V.assign(vec3(u.wind.x.mul(0.3), 0, u.wind.y.mul(0.3)));
            A.assign(vec3(hash(s2d.add(5)).mul(PI2), hash(s2d.add(6)).sub(0.5), hash(s2d.add(7)).sub(0.5)));
            E.assign(vec3(hash(s2d.add(8)).mul(0.5), 0, hash(s2d.add(9)).mul(6.28)));
            spec.assign(T1.x); mode.assign(1); timer.assign(0);
          }).Else(() => { timer.assign(hash(s2d.add(10)).mul(1.5).add(0.5)); });
        });
      }).ElseIf(mode.lessThan(1.5), () => {
        fly(P, V, A, E, seed, spec);
        E.y.assign(min(E.y.add(DT().mul(2)), 1));              // it grows in as it leaves the crown (no pop)
        const gy = this.heightAt(P.xz);
        If(P.y.lessThan(gy.add(0.005)).and(V.y.lessThan(0)), () => { P.y.assign(gy.add(0.005)); V.assign(vec3(0)); mode.assign(2); timer.assign(0); });
        If(length(P.xz.sub(u.cam.xz)).greaterThan(60).or(P.y.lessThan(gy.sub(3))), () => { mode.assign(0); timer.assign(1); E.y.assign(0); });
      }).Else(() => {
        // landed: lies a while, can be kicked again, then shrinks away
        P.y.assign(this.heightAt(P.xz).add(0.005));
        A.y.assign(mix(A.y, 0, min(DT().mul(8), 1))); A.z.assign(mix(A.z, 0, min(DT().mul(8), 1)));
        timer.addAssign(DT());
        const rest = hash(seed.add(15)).mul(10).add(8);
        E.y.assign(clamp(float(1).sub(timer.sub(rest)), 0, 1));
        If(E.y.lessThan(0.001), () => { mode.assign(0); timer.assign(hash(seed.add(16)).mul(2)); });
        kick(P, V, mode, E, seed);
      });
      st.element(o).assign(vec4(P, spec)); st.element(o.add(1)).assign(vec4(V, mode)); st.element(o.add(2)).assign(vec4(A, timer)); st.element(o.add(3)).assign(vec4(E, cyc));
      If(mode.greaterThan(0.5), () => {
        const sz = leafSize(spec, seed).mul(E.y);
        const look = vec4(hash(seed.add(16)), hash(seed.add(17)), u.age.mul(hash(seed.add(18)).mul(0.25)), float(1));
        emit(P, sz, A, spec, tileOf(spec, seed, 0), look, LEAF.fallFade, Pp, Ap);
      });
    })().compute(NF, [64]);
    this.fallStep.setName("leaves falling");
  }

  buildMesh(atlas, { lamp, env, wet }) {
    const u = this.u, dl = this.draw;
    const geo = cardGeometry();
    geo.setIndirect(this.indirect, 0);
    const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.78, metalness: 0 });
    mat.alphaTest = 0.5;
    const o = instanceIndex.mul(5);
    const d0 = dl.element(o), d1 = dl.element(o.add(1)), d2 = dl.element(o.add(2)), d3 = dl.element(o.add(3)), d4 = dl.element(o.add(4));
    const C = d0.xyz, size = d0.w, yaw = d1.x, pitch = d1.y, roll = d1.z;
    const code = d1.w, tile = floor(code.div(8)), spec = code.sub(tile.mul(8));
    const turnR = d2.x, mixR = d2.y, age = d2.z, fade = d2.w, ao = d3.x;
    const curl = this.sp(spec, 4).w.mul(mix(float(0.5), float(1.2), age.add(mixR.mul(0.3))));
    // the folded card in leaf space (x across, z along, y up): the halves rise from the midrib
    const lx = positionGeometry.x, lz = positionGeometry.z;
    const ql = vec3(lx.mul(size).mul(0.92), abs(lx).mul(2).mul(curl).mul(size).mul(0.22), lz.mul(size));
    const nl = normalize(vec3(lx.sign().negate().mul(curl).mul(0.55), 1, 0));
    // R = Ry(yaw) Rx(pitch) Rz(roll)
    const rotBy = (q, yaw, pitch, roll) => {
      const cz = cos(roll), sz = sin(roll), cx = cos(pitch), sx = sin(pitch), cy = cos(yaw), sy = sin(yaw);
      const a = vec3(q.x.mul(cz).sub(q.y.mul(sz)), q.x.mul(sz).add(q.y.mul(cz)), q.z);
      const b = vec3(a.x, a.y.mul(cx).sub(a.z.mul(sx)), a.y.mul(sx).add(a.z.mul(cx)));
      return vec3(b.x.mul(cy).add(b.z.mul(sy)), b.y, b.z.mul(cy).sub(b.x.mul(sy)));
    };
    const rot = (q) => rotBy(q, yaw, pitch, roll);
    // (a leaf that shows: sinks a little into the ground as it fades, no pop)
    mat.positionNode = C.add(rot(ql)).sub(vec3(0, float(1).sub(fade).mul(0.01), 0));
    // the TAAU's motion: where this vertex was last frame (the leaf's last pose), minus where it is now
    setMotionDelta(mat, d4.xyz.add(rotBy(ql, d3.y, d3.z, d3.w)).sub(C.add(rot(ql))));
    const nW = varying(rot(nl), "v_lfN");
    mat.normalNode = normalize(cameraViewMatrix.mul(vec4(nW, 0)).xyz).mul(faceDirection);
    // the atlas (flipY off: a tile's top row is its tip)
    const col = tile.mod(ATLAS.cols), row = floor(tile.div(ATLAS.cols));
    const uvA = varying(vec2(col.add(lx.add(0.5)).div(ATLAS.cols), row.add(float(0.5).sub(lz)).div(ATLAS.rows)), "v_lfUV");
    const t = texture(atlas, uvA);
    // dithered fade (screen noise against the fade: no pop, no blended sorting)
    const sc = screenCoordinate.xy;
    const dn = fract(sin(dot(floor(sc), vec2(12.9898, 78.233))).mul(43758.5453));
    const vFade = varying(fade, "v_lfF");
    mat.opacityNode = t.a.mul(select(dn.lessThan(vFade), float(1), float(0)));
    // colour: the species' green -> its autumn colours (per leaf), browning from the atlas's order with the age
    const vSpec = varying(spec, "v_lfS"), vTurn = varying(clamp(mix(u.autumn, this.sp(spec, 5).w, u.bySpecies).mul(1.3).sub(0.3).add(turnR.sub(0.5).mul(0.55)), 0, 1), "v_lfT");   // (crownSeason.js turnOf)
    const vMix = varying(mixR, "v_lfM"), vAge = varying(age, "v_lfA"), vAo = varying(ao, "v_lfO");
    const S = (k) => this.spU.element(int(vSpec.add(0.5)).mul(6).add(k)).xyz;
    const base = mix(S(0), mix(S(1), S(2), vMix), vTurn);
    const brown = smoothstep(float(1).sub(vAge).sub(0.09), float(1).sub(vAge).add(0.09), t.y);
    let c = mix(base, S(3), brown);
    c = mix(c, c.mul(1.32).add(0.015), t.z.mul(0.45));
    c = c.mul(t.x.mul(1.32)).mul(vAo);
    if (wet) c = c.mul(float(1).sub(wet.mul(0.3)));
    mat.colorNode = c;
    mat.roughnessNode = wet ? mix(float(0.78), float(0.32), wet) : float(0.78);
    // light through a leaf against the sun (thin blades glow when backlit), on both faces
    if (env?.uSunDir) {
      const vdir = normalize(positionGeometry.mul(0).add(C).sub(cameraPosition));
      const through = pow(clamp(dot(varying(vdir, "v_lfV"), env.uSunDir), 0, 1), float(5)).mul(0.55).mul(float(1).sub(env.uNight ?? float(0)));
      mat.emissiveNode = c.mul(vec3(env.uSunColor ?? vec3(1))).mul(through);
    }
    if (lamp) lamp(mat);
    mat.name = "autumn-leaves";
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
    mesh.name = "autumn-leaves";
    this.material = mat;
    return mesh;
  }

  /** the crowns leaves fall from: [{ x, y (crown centre), z, r, species }] (the nearest LEAF.trees) */
  setTrees(list) {
    const n = Math.min(LEAF.trees, list.length);
    for (let i = 0; i < n; i++) { const t = list[i]; this.treeV[i * 2].set(t.x, t.y, t.z, t.r); this.treeV[i * 2 + 1].set(t.species, t.h ?? 10, 0, 0); }
    this.u.nTrees.value = n;
    this.stats.trees = n;
  }
  /** the piles: [[x, z, r, h, species], ...]: a pile keeps its slot (and its leaves' state) while it stays in the list */
  setPiles(list) {
    const key = (p) => `${Math.round(p[0] * 4)},${Math.round(p[1] * 4)}`;
    const want = new Map(list.slice(0, LEAF.piles).map((p) => [key(p), p]));
    const used = new Set();
    for (const [k, s] of [...this.pileSlots]) { if (!want.has(k)) this.pileSlots.delete(k); else used.add(s.slot); }
    for (const [k] of want) if (!this.pileSlots.has(k)) {
      let slot = 0; while (used.has(slot)) slot++;
      used.add(slot); this.pileSlots.set(k, { slot, tag: this.pileTag++ });
    }
    for (let s = 0; s < LEAF.piles; s++) this.pileV[s * 2 + 1].z = 0;
    for (const [k, s] of this.pileSlots) {
      const p = want.get(k);
      this.pileV[s.slot * 2].set(p[0], p[1], p[2], p[3]);
      this.pileV[s.slot * 2 + 1].set(p[4] ?? 0, s.tag, 1, 0);
    }
    this.stats.piles = this.pileSlots.size;
  }

  /** CPU per frame: uniforms; returns the compute nodes to run (one renderer.compute call), [] when nothing shows */
  frame(camera, dt) {
    const cam = camera.position, u = this.u;
    const on = this.enabled && cam.y - u.groundY.value < LEAF.above;
    this.mesh.visible = on;
    if (!on) return [];
    u.cam.value.copy(cam);
    u.dt.value = dt; u.time.value += dt;
    u.vp.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    u.base.value.set(Math.floor(cam.x / LEAF.cell) - LEAF.side / 2, Math.floor(cam.z / LEAF.cell) - LEAF.side / 2);
    const ps = this.push.frame(cam, dt);
    return [...(ps ? [ps] : []), this.reset, this.groundStep, this.pileStep, this.fallStep, this.clamp];
  }
  update(camera, dt) {
    const nodes = this.frame(camera, dt);
    if (nodes.length) this.renderer.compute(nodes);
  }
  /** leaves drawn (async read-back, occasional) */
  async readCount() {
    const a = new Uint32Array(await this.renderer.getArrayBufferAsync(this.indirect));
    this.stats.drawn = Math.min(a[1], LEAF.cap);
    return this.stats.drawn;
  }
  dispose() { this.mesh.geometry.dispose(); this.material.dispose(); this.group.removeFromParent(); }
}

/** the leaf atlas (data texture: R detail, G browning order, B veins, A shape); mips by the GPU */
export function loadLeafAtlas(url) {
  const tex = new THREE.TextureLoader().load(url);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.name = "leaf atlas";
  return tex;
}
