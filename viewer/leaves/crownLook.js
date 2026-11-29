// THE AUTUMN CROWNS' SHADER NODES (claude/autumncrowns, docs/LEAVES.md "Autumn crowns", rule autumn-crowns): the TSL twin
// of crownSeason.js cardLook / impostorLook / orthoTint, read by
//   the city tree pool (treesStylized.js makeTreePool: every LOD's leaf colour + depth + shadow masks): per CARD
//   the far impostors (impostorKit/types.js treeShade + material.js alphaScale): per TREE, the 8-sample mean
//   the orthophoto (main.js far tiles, ground.js far blend): the city's mean crown factor on canopy texels
// No new draw, pass, texture or light: a table of uniforms (4 vec4 a species), one day uniform, the species code in
// the instances' existing treeSlot (pool) / ikTint.y (impostor kit). Everything per card / tree is evaluated in the
// VERTEX stage (constant over a card: no per-pixel hash noise) and handed over as one vec4 varying.
import * as THREE from "three/webgpu";
import { uniform, uniformArray, vec2, vec3, vec4, float, fract, sin, dot, clamp, smoothstep, mix, max, select, vertexStage, materialColor } from "three/tsl";
import { CROWNS, crownRows, cityLook, SHIFT, WINTER_F, TWIG_COVER, LATE, CROWN_FIRST, IMP_SAMPLES, OWN } from "./crownSeason.js";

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
  const leafy = k.greaterThanEqual(thin).and(thin.lessThan(1));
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
  return { G, t: select(tree, select(leafy, tl, float(-1)), float(0)), tl: select(tree, tl, float(0)), thin };
}
const LUM = vec3(0.2126, 0.7152, 0.0722);
/** a summer crown colour node C through a look vec4(G, t) (crownSeason.js applyLook): the hue at C's own luminance by
 *  t, or the bare crowns' twigs (C x WINTER_F) at t = -1; twig = the twigs' extra factor (the light through: 0.5) */
export function applyCrownLook(C, look, twig = 1) {
  const turned = mix(C, look.xyz.mul(dot(C, LUM)), look.w.max(0));
  return select(look.w.lessThan(-0.5), C.mul(W).mul(twig), turned);
}

/** the pool's per-card look as ONE vertex-stage varying vec4(G, t) (t -1: twigs only): code (the treeSlot's species code), foot
 *  (treePos), card (the vendor's `card` attribute: .z occlusion, .w height), cardPos (positionGeometry: the card's
 *  centre in the tree's space, the same in every LOD of the nested card set and in the shadow pass) */
export function crownCardLook(code, foot, cardAttr, cardPos) {
  const hs = [1, 2, 3, 4, 5].map((k) => hashV3(cardPos, k));
  const c = card(code, foot, cardAttr.w, cardAttr.z, hs);
  return vertexStage(vec4(c.G, c.t));
}

/** the impostor's per-tree look (crownSeason.js impostorLook): { look: vec4(G, t) of its leaves, tw: the twigs' share
 *  of what is drawn, alpha: its coverage share } in the vertex stage (code 0: unchanged) */
export function crownImpostorLook(code, foot) {
  let Gt = vec3(0, 0, 0), t = float(0), thin = float(0);
  const n = IMP_SAMPLES.length;
  for (const [hA, ao, ct, r, m] of IMP_SAMPLES) {
    const c = card(code, foot, float(hA), float(ao), [ct, r, m, 1, m]);
    Gt = Gt.add(c.G.mul(c.tl).mul(1 / n)); t = t.add(c.tl.mul(1 / n)); thin = thin.add(c.thin.mul(1 / n));
  }
  const tree = code.greaterThan(0.5), leaf = float(1).sub(thin), twc = thin.mul(TWIG_COVER), a = leaf.add(twc);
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
