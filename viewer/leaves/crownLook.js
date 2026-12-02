// THE AUTUMN CROWNS' SHADER NODES (claude/autumncrowns, docs/LEAVES.md "Autumn crowns", rule autumn-crowns): the TSL twin
// of crownSeason.js cardLook / impostorLook / orthoTint, read by
//   the city tree pool (treesStylized.js makeTreePool: every LOD's leaf colour + depth + shadow masks): per CARD
//   the far impostors (impostorKit/types.js treeShade + material.js alphaScale): per TREE, the 8-sample mean
//   the orthophoto (main.js far tiles, ground.js far blend): the city's mean crown factor on canopy texels
// No new draw, pass, texture or light: a table of uniforms (4 vec4 a species), one day uniform, the species code in
// the instances' existing treeSlot (pool) / ikTint.y (impostor kit). Everything per card / tree is evaluated in the
// VERTEX stage and handed over as one vec4 varying + the card's leaf level (claude/foliageblob, rules crown-thin-by-leaf +
// crown-look-field: the colour hashes from the crown's patch field at the drawn corners, interpolated over the card; the
// thinning a third of a card's leaves at a time; no per-pixel hash noise).
import * as THREE from "three/webgpu";
import { uniform, uniformArray, vec2, vec3, vec4, float, fract, floor, sin, dot, clamp, smoothstep, mix, max, select, vertexStage, materialColor, positionWorld } from "three/tsl";
import { CROWNS, crownRows, cityLook, SHIFT, WINTER_F, TWIG_COVER, LATE, CROWN_FIRST, IMP_SAMPLES, OWN, FIELD_CELL, FIELD_Q, CROWN_FIELD, THIN_LEVELS } from "./crownSeason.js";

export const crownU = {
  day: uniform(CROWNS.day),
  rows: uniformArray(crownRows().map((r) => new THREE.Vector4(...r)), "vec4"),
  city: uniform(new THREE.Vector4()),          // the city's mean look (crownSeason.js cityLook): G, t
  cityTw: uniform(0),                            // its twigs' share
};
const setCity = (d) => { const L = cityLook(d); crownU.city.value.set(L.G[0], L.G[1], L.G[2], L.t); crownU.cityTw.value = L.tw; };
setCity(CROWNS.day);
const hashV2 = (q, k) => fract(sin(dot(q, vec2(127.1, 311.7)).add(k * 17.13)).mul(43758.5453));
const hashV3 = (p, k) => fract(sin(dot(p, vec3(12.9898, 78.233, 37.719)).add(k * 17.13)).mul(43758.5453));
const W = vec3(...WINTER_F);

/** the tree's two hashes from its foot (world x, z; folded first: float precision at +-3 km) */
function treeHashes(foot) {
  const q = fract(foot.xz.mul(vec2(0.0731, 0.0419)));
  return { h1: hashV2(q, 1), h2: hashV2(q, 2) };
}
/** ONE card (crownSeason.js cardLook): code = species code + 1 (0 = not a tree: F 1, leafy), foot = the tree's foot,
 *  hA / aoA = the card's height in the crown / occlusion, hs = the card's 5 hashes [t, r, m, k, n] (nodes or numbers).
 *  Returns { F (vec3), leafy (float 0 / 1), thin } as nodes (stage-agnostic) */
function card(code, foot, hA, aoA, hs) {
  const i = max(code.sub(1), float(0)).toInt().mul(5), R = (k) => crownU.rows.element(i.add(k));
  const r0 = R(0), r1 = R(1), r2 = R(2), r3 = R(3), r4 = R(4), { h1, h2 } = treeHashes(foot), d = crownU.day;
  const [t, r, m, k, n] = hs.map((x) => (typeof x === "number" ? float(x) : x));
  const e = clamp(hA.mul(0.55).add(aoA.sub(0.35).mul(0.65)), 0, 1);
  const shift = h1.sub(0.5).mul(SHIFT.tree).add(e.sub(0.5).mul(SHIFT.expo)).add(t.sub(0.5).mul(r3.y));
  const turn = clamp(smoothstep(r0.w, r1.w, d.add(shift)).mul(1.3).sub(0.3).add(r.sub(0.5).mul(0.55)), 0, 1);
  const ts = h1.sub(0.5).mul(SHIFT.thinTree).add(e.sub(0.5).mul(SHIFT.thinExpo));
  const thin = max(smoothstep(r2.w, r3.x, d.add(ts)), smoothstep(float(LATE[0]), float(LATE[1]), d));
  // (claude/foliageblob, rule crown-thin-by-leaf) the card's leaf level 0..3 (crownSeason.js cardLook): a third of its
  // leaves at a time; ?crownthin=old: the whole card at once
  const L3 = float(THIN_LEVELS);
  const level = select(thin.greaterThanEqual(1), L3, CROWN_FIELD ? thin.mul(L3).add(float(1).sub(k)).floor().min(L3) : select(k.greaterThanEqual(thin), float(0), L3));
  const leafy = level.lessThan(THIN_LEVELS - 0.5);
  const mAB = m.mul(1 - SHIFT.lean).add(h2.mul(SHIFT.lean));
  let G = mix(mix(r0.xyz, r1.xyz, mAB), r2.xyz, thin.mul(SHIFT.brownLate));
  const mined = r3.z.greaterThan(0).and(n.lessThan(r3.z.mul(smoothstep(float(CROWN_FIRST), float(245), d)).mul(float(1.25).sub(e))));
  G = select(mined, mix(G, r2.xyz, SHIFT.minerBrown), G);
  const t1 = select(mined, max(turn, float(SHIFT.minerBrown)), turn);
  // the species' own summer colour under the turn (the copper beech's purple, crownSeason.js OWN)
  const a = r4.w.mul(smoothstep(float(OWN[0]), float(OWN[1]), d)), tl = float(1).sub(float(1).sub(a).mul(float(1).sub(t1)));
  G = r4.xyz.mul(a.mul(float(1).sub(t1))).add(G.mul(t1)).div(max(tl, float(1e-6)));
  const tree = code.greaterThan(0.5);
  // t: the card's turn, -1 = twigs only; not a tree (code 0): 0 (unchanged)
  return { G, t: select(tree, select(leafy, tl, float(-1)), float(0)), tl: select(tree, tl, float(0)), thin, level: select(tree, level, float(0)) };
}
/** (claude/foliageblob, rule crown-look-field) crownSeason.js fieldHash / fieldNoise / fieldU in TSL: 4 channels of a
 *  smooth value noise at p (cells), each through the noise's CDF (FIELD_Q: uniform again) */
function fieldHashes(p) {
  const i = floor(p), f = fract(p), u = f.mul(f).mul(f.mul(-2).add(3));
  const K = vec4(43758.5453, 22578.1459, 19642.349, 47852.9127);
  const h = (o) => fract(sin(dot(i.add(vec3(...o)), vec3(127.1, 311.7, 74.7))).mul(K));
  const x00 = mix(h([0, 0, 0]), h([1, 0, 0]), u.x), x10 = mix(h([0, 1, 0]), h([1, 1, 0]), u.x);
  const x01 = mix(h([0, 0, 1]), h([1, 0, 1]), u.x), x11 = mix(h([0, 1, 1]), h([1, 1, 1]), u.x);
  const n = mix(mix(x00, x10, u.y), mix(x01, x11, u.y), u.z);
  // the CDF: piecewise linear through the 17 quantile knots (the same numbers as the JS twin)
  const cdf = (x) => {
    let r = float(0);
    for (let q = 0; q < 16; q++) {
      const a = FIELD_Q[q], b = FIELD_Q[q + 1];
      r = r.add(clamp(x.sub(a).div(Math.max(b - a, 1e-6)), 0, 1).mul(1 / 16));
    }
    return r;
  };
  return [cdf(n.x), cdf(n.y), cdf(n.z), cdf(n.w)];
}
const LUM = vec3(0.2126, 0.7152, 0.0722);
/** a summer crown colour node C through a look vec4(G, t) (crownSeason.js applyLook): the hue at C's own luminance by
 *  t, or the bare crowns' twigs (C x WINTER_F) at t = -1; twig = the twigs' extra factor (the light through: 0.5) */
export function applyCrownLook(C, look, twig = 1, level = null) {
  let turned = mix(C, look.xyz.mul(dot(C, LUM)), look.w.max(0));
  // (claude/foliageblob, crownSeason.js applyLook) a card with a part of its leaves gone: toward its twigs by its level
  if (level) turned = mix(turned, C.mul(W).mul(twig), level.div(THIN_LEVELS));
  return select(look.w.lessThan(-0.5), C.mul(W).mul(twig), turned);
}

/** the pool's per-card look: { gt: vertex-stage vec4(G, t) (t -1: twigs only), level: vertex-stage leaf level 0..3 (the
 *  mask channel the depth / shadow passes keep: .r, .b, .a, .g) } for code (the treeSlot's species code), foot (treePos),
 *  card (the vendor's `card` attribute: .z occlusion, .w height), cardPos (positionGeometry: the card's centre, the same
 *  in every LOD of the nested card set and in the shadow pass: the drop step k, one per card).
 *  (claude/foliageblob, rule crown-look-field) the turn / hue mix / leaf-miner hashes are the crown's patch field read at
 *  the VERTEX's world point (the card's corner as drawn, from the tree's foot), interpolated over the card: a card the
 *  LOD morph grows over its shrinking neighbours shows the colour their place had. ?crownthin=old: one hash per card. */
export function crownCardLook(code, foot, cardAttr, cardPos) {
  const own = [1, 2, 3, 4, 5].map((k) => hashV3(cardPos, k));
  let hs = own;
  if (CROWN_FIELD) {
    const { h1 } = treeHashes(foot), o = h1.mul(37);
    const [t, r, m, n] = fieldHashes(positionWorld.sub(foot).add(vec3(o, o.mul(0.7), o.negate())).div(FIELD_CELL));
    hs = [t, r, m, own[3], n];
  }
  const c = card(code, foot, cardAttr.w, cardAttr.z, hs);
  return { gt: vertexStage(vec4(c.G, c.t)), level: vertexStage(c.level) };
}

/** crownSeason.js bareShare in TSL (the leaf levels; ?crownthin=old: whole cards) */
function bareShareNode(thin) {
  const T = TWIG_COVER, L = THIN_LEVELS;
  if (!CROWN_FIELD) return thin.mul(T).div(max(float(1).sub(thin).add(thin.mul(T)), 1e-6));
  const x = thin.mul(L).min(L), l0 = x.floor().min(L), f = x.sub(l0);
  const c = (l) => select(l.greaterThanEqual(L - 0.5), float(T), l.div(L).oneMinus().mul(1 - T).add(T)), w = (l) => c(l).mul(l.min(L)).div(L);
  const l1 = l0.add(1);
  return f.oneMinus().mul(w(l0)).add(f.mul(w(l1))).div(max(f.oneMinus().mul(c(l0)).add(f.mul(c(l1))), 1e-6));
}
/** the impostor's per-tree look (crownSeason.js impostorLook): { look: vec4(G, t) of its leaves, tw: the twigs' share
 *  of what is drawn, alpha: its coverage share } in the vertex stage (code 0: unchanged) */
export function crownImpostorLook(code, foot) {
  let Gt = vec3(0, 0, 0), t = float(0), thin = float(0), bare = float(0);
  const n = IMP_SAMPLES.length;
  for (const [hA, ao, ct, r, m] of IMP_SAMPLES) {
    const c = card(code, foot, float(hA), float(ao), [ct, r, m, 1, m]);
    Gt = Gt.add(c.G.mul(c.tl).mul(1 / n)); t = t.add(c.tl.mul(1 / n)); thin = thin.add(c.thin.mul(1 / n));
    // (claude/foliageblob, crownSeason.js bareShare) the twigs' share of the colour the crown shows at its thinning
    bare = bare.add(bareShareNode(c.thin).mul(1 / n));
  }
  const tree = code.greaterThan(0.5), a = float(1).sub(thin).add(thin.mul(TWIG_COVER)), twc = bare.mul(a);
  return { look: vertexStage(vec4(Gt.div(max(t, float(1e-4))), select(tree, t, float(0)))), tw: vertexStage(select(tree, twc.div(max(a, float(1e-3))), float(0))), alpha: vertexStage(select(tree, a, float(1))) };
}
/** a summer impostor albedo through the impostor look (crownSeason.js applyImpostor) */
export function applyImpostorLook(C, L) {
  return mix(applyCrownLook(C, L.look), C.mul(W), L.tw);
}

/** the orthophoto's texel (linear rgb node) on the crowns' day (crownSeason.js orthoTint) */
export function orthoAutumn(c) {
  const gr = c.y.div(max(c.x, 1e-3)), gb = c.y.div(max(c.z, 1e-3)), l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  const w = smoothstep(1.06, 1.3, gr).mul(smoothstep(1.3, 2.0, gb)).mul(float(1).sub(smoothstep(0.07, 0.16, l)));
  return mix(c, applyImpostorLook(c, { look: crownU.city, tw: crownU.cityTw }), w);
}
/** the dev panel / shots: the crowns' day live (the mask mode, thinning or not, stays the boot's) */
export function setCrownDay(d) {
  crownU.day.value = d;
  setCity(d);
}
if (typeof window !== "undefined") window.__crowns = { crownU, setCrownDay, CROWNS };
/** a far tile's orthophoto material colour (map x colour) with the crowns' autumn tint (main.js loadLiteTile) */
export const orthoAutumnColor = () => vec4(orthoAutumn(materialColor.rgb), materialColor.a);
export { CROWNS };
