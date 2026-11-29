// Ground material for the terrain mesh.
//
// Land cover per tile is painted at load from the real OSM areas and paths of features.json into a
// 1 m/px RGBA mask (linear filtered, so edges blend over a metre or two):
//   R = woodland (wood, forest, scrub): leaf litter, moss, dark soil
//   G = paths (footway, path, cycleway, steps, pedestrian): gravel / stabilised sand, 1.6 m wide
//   B = sand (playground)                       A = water
// Everything else (gardens, verges, lawns, pitches and parks) is grass: three scales of value noise
// for patches of greener and drier grass, worn earth near the low end of slopes, clover-dark spots,
// and a fine bump. Steep ground turns to bare earth.
//
// TEXTURED GROUND (2026-11-13, docs/materials/GROUND.md; ?groundtex=0 = the procedural ground): one CC0 scan per
// cover (lawn, rough grass, dry / worn grass, beech leaf litter, pale dolomite gravel, bare soil, sand) in two texture
// arrays (viewer/materials/groundTex.js). Per pixel the cover weights (mask + slope + macro noise for the grass
// flavours) pick the TWO strongest layers (the third's weight subtracted, so a swap is continuous), blended by height
// (each scan's luminance over its mean: gravel shows through thin grass first). Anti-tiling: Mikkelsen hex-tiling (as
// the library's antitile.js) with free offsets, rotation and a +-6 % tone per hex, one grid shared by both layers;
// macro tone noise at 8 / 40 m. Far: blends to the tile's ORTHOPHOTO (the far-LOD tiles' look) over 250-550 m, so the
// full -> far hand-over has no colour jump. Texture reads (explicit gradients, branches): 2 per pixel for one cover
// near a hex centre, up to 12 in the blend zones between hex tiles and covers, none past the orthophoto hand-over.
import * as THREE from "three/webgpu";
import { Fn, If, float, int, vec2, vec3, vec4, color, mix, smoothstep, positionWorld, normalWorld, normalView, texture, uv, clamp, max, uniform, uniformArray,
  cameraPosition, cameraViewMatrix, length, floor, fract, dot, pow, cos, sin, select, normalize, fwidth } from "three/tsl";
import { hash22 } from "./materials/antitile.js";
import { SEASON } from "./seasons/seasonMode.js";
import { CROWNS_POOL } from "./leaves/crownSeason.js";
import { orthoAutumn } from "./leaves/crownLook.js";
import { addLampLight } from "./lampLight.js";
import { noise2D, bumpNormal } from "./tslkit.js";

import { landCoverData } from "./landcover.js";
import { houseCut, cutOpacity } from "./interior/cut.js";
import { wxMat } from "./weather/cityWeatherize.js";   // the weather (docs/WEATHER.md "City hookup"): gated, ?weather=old none
// (claude/sidewalk round 2; ?sidewalk=old = 0.9 / 0.72) bare earth only on banks steeper than ~35 degrees (normal.y
// 0.82 -> 0.74: soil from ~35, full at ~42 degrees): the street banks (31 degrees, viewer/roadBuild.js BANK_SLOPE) stay
// grass; before, soil began at 26 degrees and every cut bank read as brown earth
const SOIL = typeof location !== "undefined" && /[?&]sidewalk=old/.test(location.search) ? [0.9, 0.72] : [0.82, 0.74];

/** The mask as a texture; `pre` = landCoverData() already computed (e.g. by the tile worker). */
export function landCoverTexture(feats, bounds, pre) {
  const { data, W, H, areas, paths } = pre || landCoverData(feats, bounds);
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return { tex, areas, paths, sdf: (pre || {}).sdf || null };
}

/** THE COVER WEIGHTS from one mask sample `s` (vec4). The coverage mask (?groundsdf=old) as it is (bilinear 1 m
 *  coverage: stair-stepped diagonals). The distance-field mask (joins2, viewer/landcover.js coverSDF): metres to each
 *  edge, an edge band per cover shifted by noise (nA ~3 m cells, nB ~11 m: the wood edge wanders, paths wobble a
 *  little), anti-aliased by fwidth (never sharper than a pixel), then the textured ground's height blend breaks the
 *  band up. Returns { mk: vec4 weights (r wood, g path, b sand, a water), litter: the full leaf-litter share }. */
export function coverWeights(cover, s, nA, nB) {
  if (!cover.sdf) return { mk: s, litter: smoothstep(0.9, 0.99, s.r) };
  const d = s.sub(0.5).mul(cover.sdf.range * 2);                                  // metres, + inside
  const aa = fwidth(d).mul(0.75);
  const off = vec4(nA.sub(0.5).mul(1.1).add(nB.sub(0.5).mul(0.9)), nA.sub(0.5).mul(0.22), nA.sub(0.5).mul(0.3), float(0));
  const hw = max(vec4(1.1, 0.28, 0.35, 0.22), aa);                                    // half edge band (m)
  const e = d.add(off);
  const mk = vec4(smoothstep(hw.x.negate(), hw.x, e.x), smoothstep(hw.y.negate(), hw.y, e.y), smoothstep(hw.z.negate(), hw.z, e.z), smoothstep(hw.w.negate(), hw.w, e.w));
  return { mk, litter: smoothstep(0.9, 2.6, e.x) };
}

/** The terrain material: grass by default, the mask's covers where OSM has them. Textured (CC0 scans per cover,
 *  groundTex.js) once setGroundTextures() has the arrays; ?groundtex=0 (or no textures) = the procedural ground. */
export function groundMaterial(cover, bounds, contour) {
  if (!GT) return proceduralGround(cover, bounds, contour);
  return GROUND_SHARE ? sharedGround(cover, bounds, contour) : texturedGround(cover, bounds, contour);
}

// (claude/perf5 round 2, rule docs/rules/shared-node-graph.md; ?groundshare=old: a new graph per tile, as before) ONE
// TERRAIN GRAPH FOR EVERY TILE. Each full tile built its textured ground from fresh nodes (its land-cover mask, its
// orthophoto and its bounds inside the graph), so three r187 (node builds keyed by node ids) built the same big shader
// again on the main thread the first time each tile drew: 18-26 ms in the frame a tile landed while driving
// (docs/perf/QUIET_2026-11-26.md). Now one template per (contour function, mask kind, house cut) and each tile's
// material is a clone of it (the same node objects: one build); the tile's mask, orthophoto, origin, 1 / size and the
// ortho switch are read per object from its material's userData (gCover / gOrtho / gOrigin / gInvSize / gOrthoOn) by
// object-update nodes. The template's stand-in textures carry the real ones' format, colour space and filters (the
// colour-space decode is built into the shader from the texture seen at build time).
const GROUND_SHARE = typeof location === "undefined" || new URLSearchParams(location.search).get("groundshare") !== "old";
const groundTemplates = new Map();              // contour fn (or null) -> Map(kind -> template)
const standMask = (() => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 0]), 1, 1, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; t.name = "ground template mask"; return t; })();
const standOrtho = (() => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; t.name = "ground template ortho"; return t; })();
function cloneShallow(t) {                       // three's clone with a SHALLOW userData copy (lodFade.js cloneMaterial)
  const ud = t.userData; t.userData = {};
  let c;
  try { c = t.clone(); } finally { t.userData = ud; }
  c.userData = { ...ud };
  return c;
}
function sharedGround(cover, bounds, contour) {
  const kind = `${cover.sdf ? `sdf${cover.sdf.range}` : "mask"}|${houseCut.enabled ? "cut" : ""}`;
  let byKind = groundTemplates.get(contour ?? null);
  if (!byKind) groundTemplates.set(contour ?? null, (byKind = new Map()));
  let tpl = byKind.get(kind);
  if (!tpl) {
    tpl = texturedGround({ tex: standMask, ortho: standOrtho, sdf: cover.sdf }, { x0: 0, z0: 0, x1: 1, z1: 1 }, contour, true);
    tpl.name = "ground:textured";
    byKind.set(kind, tpl);
  }
  const m = cloneShallow(tpl);
  const u = m.userData;
  u.sharedGraph = true;                           // (viewer/pinBuilds.js keeps its build + pipelines)
  u.gCover = cover.tex; u.gOrtho = cover.ortho || standOrtho; u.gOrthoOn = cover.ortho ? 1 : 0;
  u.gOrigin = new THREE.Vector2(bounds.x0, bounds.z0);
  u.gInvSize = new THREE.Vector2(1 / (bounds.x1 - bounds.x0), 1 / (bounds.z1 - bounds.z0));
  u.orthoOn = { value: u.gOrthoOn };
  return m;
}

/** The procedural ground (before 2026-11-13; ?groundtex=0): value noise + flat colours. */
export function proceduralGround(cover, bounds, contour) {
  const P = positionWorld;
  // tile bounds as uniforms, not constants: constants end up in the WGSL text, so each tile would compile
  // its own copy of this shader (a ~450 ms freeze per streamed tile on Windows/DXC)
  const uOrigin = uniform(new THREE.Vector2(bounds.x0, bounds.z0));
  const uInvSize = uniform(new THREE.Vector2(1 / (bounds.x1 - bounds.x0), 1 / (bounds.z1 - bounds.z0)));
  const muv = vec2(P.x, P.z).sub(uOrigin).mul(uInvSize);
  const xz = vec2(P.x, P.z);
  const nzE = texture(noiseTex, xz.div(51).add(0.71)), nzF = texture(noiseTex, xz.div(176).add(0.37));
  const mk = coverWeights(cover, texture(cover.tex, muv), nzE.g, nzF.a).mk;
  const n1 = noise2D(xz.mul(0.035)), n2 = noise2D(xz.mul(0.21).add(17.3)), n3 = noise2D(xz.mul(1.7).add(5.1));
  const fine = noise2D(xz.mul(9.0));
  // grass: lush to dry, darker clover patches, a little earth showing where worn
  let grass = mix(color(0x4a6a2a), color(0x6f8236), n1);
  grass = mix(grass, color(0x8c8a4a), smoothstep(0.62, 0.85, n2).mul(0.55));        // dry patches
  grass = mix(grass, color(0x3a5524), smoothstep(0.55, 0.8, n3).mul(0.35));         // clover / lush
  grass = grass.mul(fine.mul(0.22).add(0.89));
  const worn = smoothstep(0.78, 0.92, noise2D(xz.mul(0.09).add(3.3))).mul(0.6);
  grass = mix(grass, color(0x6b5a40), worn.mul(smoothstep(0.5, 0.75, n3)));
  // woodland floor: leaf litter, moss
  let wood = mix(color(0x3b3020), color(0x5a4a2c), n2);
  wood = mix(wood, color(0x3c5426), smoothstep(0.6, 0.85, n3).mul(0.6)).mul(fine.mul(0.3).add(0.85));
  // gravel paths, sand, water
  const gravel = mix(color(0x9a8c74), color(0xb8ab92), n3).mul(fine.mul(0.35).add(0.82));
  const sand = mix(color(0xc4ad84), color(0xd8c49c), n2).mul(fine.mul(0.2).add(0.9));
  const water = color(0x1c2a2c);
  let col = grass;
  col = mix(col, wood, mk.r);
  col = mix(col, sand, mk.b);
  col = mix(col, gravel, mk.g);
  // steep banks: bare earth
  const slope = smoothstep(float(SOIL[0]), float(SOIL[1]), normalWorld.y);
  col = mix(col, mix(color(0x6d5a40), color(0x7d6a4f), n2), slope.mul(float(1).sub(mk.g)).mul(float(1).sub(mk.r.mul(0.95))));   // (wooded banks stay green-brown)
  col = mix(col, water, mk.a);
  col = contour ? contour(col) : col;
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  m.colorNode = col;
  // grass blades / gravel grain as bump; water flat and glossy
  const relief = fine.mul(0.012).add(n3.mul(0.02)).mul(float(1).sub(mk.a));
  m.normalNode = bumpNormal(relief);
  m.roughnessNode = mix(mix(float(0.92), float(0.85), mk.g), float(0.08), mk.a);
  m.metalnessNode = mk.a.mul(0.5);
  // an interior cell is loaded (?interior=1): no terrain inside its house (viewer/interior/cut.js)
  if (houseCut.enabled) m.maskNode = cutOpacity(float(1), -0.08).greaterThan(0.5);
  wxMat(m, { porosity: mix(float(0.85), float(0), mk.a), frost: true, map: true });   // the weather (procedural ground)
  return addLampLight(m);
}

// ------------------------------------------------------------------------------------------------ textured ground
let GT = null;                    // groundTex.js result: { albedo, nra, layers }
let shared = null;                // nodes shared by every tile's material (same values: one shader)
/** hand the loaded cover textures to the ground (before the first tile; null = procedural) */
export function setGroundTextures(G) {
  GT = G;
  if (!G) { shared = null; return; }
  const L = G.layers;
  const lumOf = (l) => 0.2126 * l.mean_albedo_linear[0] + 0.7152 * l.mean_albedo_linear[1] + 0.0722 * l.mean_albedo_linear[2];
  shared = {
    G,
    invSize: uniformArray(L.map((l) => 1 / l.size_m)),
    invLum: uniformArray(L.map((l) => 0.5 / Math.max(0.02, lumOf(l)))),
    idx: Object.fromEntries(L.map((l) => [l.cover, l.layer])),
    // per-cover tone over the scan (set on screen against Brussels: the sunlit beech litter read orange, 2026-11-13)
    tone: uniformArray(L.map((l) => new THREE.Vector3(...toneOf(l.cover))), "vec3"),
    // live tuning (viewer.groundLook()): ortho blend band (m), normal strength, macro tone, grass flavour shares
    uOrthoNear: uniform(250), uOrthoFar: uniform(550), uNormal: uniform(1.0), uMacro: uniform(1.0), uRough: uniform(0.5), uDry: uniform(SEASON.winter ? 0.45 : 0.3),
  };
}
export const groundLook = () => shared;

const TONE = { forest: [0.52, 0.6, 0.62], dry: [0.92, 0.95, 0.95], gravel: [0.92, 0.92, 0.92] };
// (claude/xmasreview, rule season-from-date) the WINTER ground of the Christmas season: lawns duller and olive (less
// green, a little warmer: Brussels lawns stay green-ish in a mild wet winter, they do not go straw), more of the dull
// dry / worn patches (uDry 0.3 -> 0.45). A per-cover tone x this; ?season=summer: as before
const TONE_WINTER = { lawn: [1.0, 0.86, 0.8], rough: [0.98, 0.84, 0.78], dry: [1.0, 0.9, 0.84] };
const toneOf = (cover) => { const t = TONE[cover] || [1, 1, 1], w = SEASON.winter ? TONE_WINTER[cover] : null; return w ? t.map((v, i) => v * w[i]) : t; };
const SQ3x2 = 2 * Math.sqrt(3);
const HEX = 1.3;                  // m: hex tile size of the anti-tiling grid (about one lawn repeat)
// the cover weights' and the macro tone's noise as ONE small texture (3 taps instead of 6 value noises of sin hashes:
// cheaper per pixel): 256 x 256, four independent tileable value noises (16 cells per period), mipmapped
export const noiseTex = (() => {
  const N = 256, C = 16, d = new Uint8Array(N * N * 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let ch = 0; ch < 4; ch++) {
    const lat = Array.from({ length: C * C }, rnd);
    const at = (i, j) => lat[((j + C) % C) * C + ((i + C) % C)];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x / N) * C, fy = (y / N) * C, ix = Math.floor(fx), iy = Math.floor(fy);
      let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * u, b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * u;
      d[(y * N + x) * 4 + ch] = Math.round((a + (b - a) * v) * 255);
    }
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
})();
const placeholder = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
placeholder.needsUpdate = true;

function texturedGround(cover, bounds, contour, perObject = false) {
  const S = shared, I = S.idx;
  const P = positionWorld;
  // (perObject: GROUND_SHARE's template, the drawn tile's values read from its material per object)
  const uOrigin = uniform(new THREE.Vector2(bounds.x0, bounds.z0)), uInvSize = uniform(new THREE.Vector2(1 / (bounds.x1 - bounds.x0), 1 / (bounds.z1 - bounds.z0)));
  const uOrtho = uniform(cover.ortho ? 1 : 0);
  const made = {};                // (the per-object texture nodes, made when the graph builds)
  const texAt = (tex, at, key) => (perObject ? (made[key] = texture(tex, at).onObjectUpdate(({ material }) => material.userData[key])) : texture(tex, at));
  if (perObject) {
    uOrigin.onObjectUpdate(({ material }) => material.userData.gOrigin);
    uInvSize.onObjectUpdate(({ material }) => material.userData.gInvSize);
    uOrtho.onObjectUpdate(({ material }) => material.userData.gOrthoOn);
  }
  const muv = vec2(P.x, P.z).sub(uOrigin).mul(uInvSize);
  const one = float(1);
  const dist = length(cameraPosition.sub(P));
  // outputs of the textured part (only computed nearer than the orthophoto hand-over)
  const litV = float(0).toVar("gLitter"), mkV = vec4(0).toVar("gMask"), farV = float(0).toVar("gFar"), colV = vec3(0.2).toVar("gCol"), nrmV = vec2(0).toVar("gNrm"), raV = vec2(0.8, 1).toVar("gRA");
  const ground = Fn(() => {
    // everything with implicit derivatives FIRST, in uniform control flow (WGSL): the mask, the uv gradients
    const nzA = vec4(0).toVar(), nzB = vec4(0).toVar(), nzC = vec4(0).toVar();
    const xz0 = vec2(P.x, P.z);
    nzA.assign(texture(noiseTex, xz0.div(640))); nzB.assign(texture(noiseTex, xz0.div(176).add(0.37))); nzC.assign(texture(noiseTex, xz0.div(51).add(0.71)));
    const coverTex = texAt(cover.tex, muv, "gCover");
    const cw = coverWeights(cover, coverTex, nzC.g, nzB.a);
    mkV.assign(cw.mk); litV.assign(cw.litter);
    colV.assign(vec3(0.2)); nrmV.assign(vec2(0)); raV.assign(vec2(0.8, 1));     // declared HERE, not inside the If
    // (a node used in two blocks must be assigned BEFORE the blocks: TSL emits its assignment in the first block that
    // uses it, so the other block would read it unassigned)
    const xz = vec2(0).toVar(), st = vec2(0).toVar(), dx = vec2(0).toVar(), dy = vec2(0).toVar();
    xz.assign(vec2(P.x, P.z));
    st.assign(vec2(P.x, P.z.negate()));                      // the texture frame (x, -z): the OpenGL normal's +y = north
    dx.assign(st.dFdx()); dy.assign(st.dFdy());
    // noise at ~40 m (R n1, G macro), ~11 m (R n2, G worn, B macro), ~3 m (R n3): periods 640 / 176 / 51 m
    const mk = mkV;
    // ---- far: the tile's orthophoto (the far-LOD tiles' colour), no relief
    const orthoTex = texAt(cover.ortho || placeholder, vec2(muv.x, one.sub(muv.y)), "gOrtho");
    farV.assign(smoothstep(S.uOrthoNear, S.uOrthoFar, dist).mul(uOrtho).mul(one.sub(mk.a)));
    const far = farV;
    If(far.lessThan(0.999), () => {
      // ---- cover weights (the procedural ground's mixing order: grass < wood < sand < path; steep -> soil; water last)
      const n1 = nzA.r, n2 = nzB.r, n3 = nzC.r;
      const wood = mk.r, path = mk.g, sand = mk.b;
      const grassW = one.sub(wood).mul(one.sub(sand)).mul(one.sub(path));
      const slope = smoothstep(float(SOIL[0]), float(SOIL[1]), normalWorld.y).mul(one.sub(path)).mul(one.sub(wood.mul(0.95)));
      // grass flavours: rough (darker, denser: unmown park corners, long verges) in ~40 m patches; dry / worn (thin grass
      // over soil) in ~10 m patches; a few bare worn spots
      const rough = smoothstep(0.45, 0.8, n1).mul(S.uRough.mul(2).min(1));
      const dry = smoothstep(0.6, 0.95, n2.mul(0.7).add(n3.mul(0.3))).mul(S.uDry.mul(2).min(1));
      const worn = smoothstep(0.8, 0.95, nzB.g).mul(smoothstep(0.55, 0.8, n3)).mul(0.5);
      const flat = one.sub(slope);
      // the mask's partial woodland (scrub 0.67, the railway's verges 0.88, the soft edge of a wood) is rough grass under
      // the litter: brambles and long grass at wood edges and on the cuttings, full litter only inside a real wood
      const litter = litV;
      const woodW = wood.mul(one.sub(sand)).mul(one.sub(path)).mul(flat);
      const w = [];
      w[I.lawn] = grassW.mul(one.sub(rough)).mul(one.sub(dry)).mul(one.sub(worn)).mul(flat);
      w[I.rough] = grassW.mul(rough).mul(one.sub(dry)).mul(one.sub(worn)).mul(flat).add(woodW.mul(one.sub(litter)));
      w[I.dry] = grassW.mul(dry).mul(one.sub(worn)).mul(flat);
      w[I.forest] = woodW.mul(litter);
      w[I.sand] = sand.mul(one.sub(path)).mul(flat);
      w[I.gravel] = path;
      w[I.soil] = grassW.mul(worn).mul(flat).add(slope);
      // ---- the two strongest layers (the third's weight subtracted: no jump where the 2nd and 3rd swap)
      const N = w.length;
      let b1 = w[0], i1 = float(0);
      for (let j = 1; j < N; j++) { i1 = select(w[j].greaterThan(b1), float(j), i1); b1 = max(b1, w[j]); }
      i1 = i1.toVar(); b1 = b1.toVar();
      const not1 = w.map((x, j) => select(i1.equal(float(j)), float(-1), x));
      let b2 = not1[0], i2 = float(0);
      for (let j = 1; j < N; j++) { i2 = select(not1[j].greaterThan(b2), float(j), i2); b2 = max(b2, not1[j]); }
      i2 = i2.toVar(); b2 = b2.toVar();
      let b3 = float(0);
      for (let j = 0; j < N; j++) b3 = max(b3, select(i1.equal(float(j)).or(i2.equal(float(j))), float(0), w[j]));
      const kMix = float(0).toVar(), L1 = int(0).toVar(), L2 = int(0).toVar();
      kMix.assign(b2.sub(b3).max(0).div(b1.sub(b3).add(b2.sub(b3)).max(1e-4)));
      L1.assign(int(i1)); L2.assign(int(i2));
      const inv1 = float(0).toVar(), inv2 = float(0).toVar(), il1 = float(0).toVar(), il2 = float(0).toVar();
      inv1.assign(S.invSize.element(L1)); inv2.assign(S.invSize.element(L2));
      il1.assign(S.invLum.element(L1)); il2.assign(S.invLum.element(L2));

      // ---- hex tiling (Mikkelsen 2022, as antitile.js): texture frame (x, -z), so the OpenGL normal's +y = north
      const g = st.mul(SQ3x2 / HEX);
      const sk = vec2(g.x.sub(g.y.mul(0.57735027)), g.y.mul(1.15470054));
      const base = floor(sk), f = fract(sk);
      const tz = one.sub(f.x).sub(f.y);
      const s = max(float(0), tz.negate()).ceil().min(1);
      const s2 = s.mul(2).sub(1);
      const wt = [tz.negate().mul(s2), s.sub(f.y.mul(s2)), s.sub(f.x.mul(s2))];
      const verts = [vec2(0).toVar(), vec2(0).toVar(), vec2(0).toVar()];
      verts[0].assign(base.add(vec2(s, s))); verts[1].assign(base.add(vec2(s, one.sub(s)))); verts[2].assign(base.add(vec2(one.sub(s), s)));
      const lw = vec3(0.299, 0.587, 0.114);
      const tone = vec3(1).toVar();
      tone.assign(mix(S.tone.element(L1), S.tone.element(L2), kMix));
      // one hex tile's sample of the two covers (the second only where it has a share)
      const tapAt = (v) => {
        const cen = vec2(v.x.add(v.y.mul(0.5)), v.y.mul(1 / 1.15470054)).mul(HEX / SQ3x2);
        const h = hash22(v), h2 = hash22(v.add(vec2(71, 113)));
        const a = h2.x.sub(0.5).mul(2 * Math.PI), cs = cos(a), sn = sin(a);
        const rot = (u) => vec2(u.x.mul(cs).sub(u.y.mul(sn)), u.x.mul(sn).add(u.y.mul(cs)));
        const pr = rot(st.sub(cen)).add(cen), gx = rot(dx), gy = rot(dy);
        const samp = (L, inv) => {
          const q = pr.mul(inv).add(h), ga = gx.mul(inv), gb = gy.mul(inv);
          return [texture(GT.albedo, q).depth(L).grad(ga, gb), texture(GT.nra, q).depth(L).grad(ga, gb)];
        };
        const [a1, r1] = samp(L1, inv1);
        const A1 = vec4(0).toVar(), R1 = vec4(0).toVar(), A2 = vec4(0).toVar(), R2 = vec4(0).toVar();
        A1.assign(a1); R1.assign(r1); A2.assign(A1); R2.assign(R1);
        If(kMix.greaterThan(0.002), () => { const [a2, r2] = samp(L2, inv2); A2.assign(a2); R2.assign(r2); });
        // height blend of the two covers: the brighter (relative to its own mean) shows through first
        const hgt1 = dot(A1.rgb, lw).mul(il1), hgt2 = dot(A2.rgb, lw).mul(il2);
        const k = clamp(kMix.add(hgt2.sub(hgt1).mul(kMix.mul(one.sub(kMix)).mul(2.4))), 0, 1);
        const A = mix(A1, A2, k), R = mix(R1, R2, k);
        // the normal was sampled in the rotated frame: rotate x,y back
        const nx = R.r.mul(2).sub(1), ny = R.g.mul(2).sub(1);
        const n = vec2(nx.mul(cs).add(ny.mul(sn)), ny.mul(cs).sub(nx.mul(sn)));
        const t = h2.y.sub(0.5).mul(0.12).add(1);
        return { A, R, n, t };
      };
      const put = (col, n, ra) => { colV.assign(col.mul(tone)); nrmV.assign(n); raV.assign(ra); };
      // the sharpened hex weights decide first: near a hex centre ONE tile owns the pixel (most pixels): one tap per
      // map; only the blend zones between tiles take all three (Mikkelsen's luminance-weighted blend)
      const gw = [float(0).toVar(), float(0).toVar(), float(0).toVar()];
      wt.forEach((x, i) => gw[i].assign(pow(clamp(x, 0, 1), float(7))));
      const gs = gw[0].add(gw[1]).add(gw[2]).max(1e-6);
      const g0 = gw[0].div(gs), g1 = gw[1].div(gs), g2 = gw[2].div(gs);
      const gmax = max(g0, max(g1, g2));
      const thr = mix(float(0.96), float(0.3), smoothstep(0.03, 0.07, max(length(dx), length(dy))));
      If(gmax.greaterThan(thr), () => {
        const vSel = select(g0.greaterThanEqual(gmax), verts[0], select(g1.greaterThanEqual(gmax), verts[1], verts[2]));
        const tp = tapAt(vSel);
        put(tp.A.rgb.mul(tp.t), tp.n, vec2(tp.R.b, tp.R.a));
      }).Else(() => {
        const taps = verts.map(tapAt);
        const W = taps.map((tp, i) => mix(one, dot(tp.A.rgb, lw), 0.6).mul(gw[i]));
        const sum = W[0].add(W[1]).add(W[2]).max(1e-6);
        const kk = W.map((x) => x.div(sum));
        const blend = (fn) => taps.map((tp, i) => fn(tp).mul(kk[i])).reduce((a, b) => a.add(b));
        put(blend((tp) => tp.A.rgb.mul(tp.t)), blend((tp) => tp.n), blend((tp) => vec2(tp.R.b, tp.R.a)));
      });
    });
    // ---- macro tone (what the mips can't carry: garden-scale variation, read from a car and from the air)
    const m1 = nzB.b, m2 = nzA.g;
    const macro = m1.sub(0.5).mul(0.16).add(m2.sub(0.5).mul(0.22)).mul(S.uMacro);
    let col = colV.mul(macro.add(1));
    col = mix(col, color(0x1c2a2c), mk.a);                    // water (the ponds' own surface draws over it)

    // (claude/autumncrowns) the orthophoto's canopy with the crowns' autumn tint, as the far tiles' (crownLook.js)
    col = mix(col, CROWNS_POOL ? orthoAutumn(orthoTex.rgb) : orthoTex.rgb, far);
    return col;
  });
  const mk = mkV, far = farV, nrm = nrmV, ra = raV;
  let col = ground();
  col = contour ? contour(col) : col;

  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  m.colorNode = col;
  // scan roughness maps are photo-derived, not physical for grass (Grass004 reads 0.26): kept as variation over a matte floor
  const rgh = mix(ra.x.mul(0.35).add(0.62), float(0.95), far);
  m.roughnessNode = mix(rgh, float(0.08), mk.a);
  m.metalnessNode = mk.a.mul(0.5);
  m.aoNode = mix(ra.y, one, far);
  const toView = (v) => cameraViewMatrix.mul(vec4(v, 0)).xyz;
  const nAmt = S.uNormal.mul(one.sub(far)).mul(one.sub(mk.a));
  m.normalNode = normalize(normalView.add(toView(vec3(nrm.x, 0, nrm.y.negate()).mul(nAmt))));
  if (houseCut.enabled) m.maskNode = cutOpacity(float(1), -0.08).greaterThan(0.5);
  m.name = "ground:textured";
  wxMat(m, { porosity: mix(float(0.85), float(0), mk.a), frost: true, map: true, snowMask: one.sub(mk.a) });   // the weather: wet grass / earth, snow, frost
  m.userData.orthoOn = uOrtho;
  if (perObject) m.userData.groundNodes = { textures: made, origin: uOrigin, invSize: uInvSize, orthoOn: uOrtho };   // (tools/audit/sharedGraphCheck.mjs)
  return addLampLight(m);
}
