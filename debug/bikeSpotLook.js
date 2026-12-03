// THE BMX SPOT'S LOOK (bike lab 2; viewer/bike/bikeSpot.js + bikeSpotMeshes.js): the city's lighting / sky / shadows /
// post chain (viewer/lighting.js owns the fixed light set: nothing here adds a light), and the spot's materials:
//   ground   ONE material for the fine + far grids: CC0 scans (the city's ground arrays: lawn / dry / soil / gravel;
//            the library's asphalt + paving concrete) blended by the vertex paint weights, the edges broken by noise and
//            by the textures' own height (no saw-tooth, no straight seam), worn grass round the dirt
//   wood     the ramps: planks across the run (seams, screws, grain, a plank's own tint), plywood sides, weathered
//   concrete cast skatepark concrete (3D noise: no stretch on the quarter pipe), saw-cut joints, dirt at the foot
//   graffiti the wall's concrete with invented tags painted in (a canvas on its faces: no decal planes, no z-fight)
//   houses   Brussels terraces: brick / render by seed, blue-stone plinths, windows + doors in the facade's material;
//            (round 3) stone cornices, brick chimneys with stone caps, zinc dormers (viewer/bike/bikeSpotMeshes.js houseDetails)
// Plus the city's grass blades on the grass and its stylised trees round the spot.
import * as THREE from "three/webgpu";
import { positionWorld, mx_noise_float, vec2, vec3, vec4, float, mix, smoothstep, fract, floor, abs, min, max, hash, color, normalWorld, attribute, texture, step, clamp, select, transformNormalToView, cameraPosition, length, sin, sqrt, fwidth, normalize, uniform } from "three/tsl";
import { puddleField, PUDDLE, PUDDLE_STATE } from "../viewer/bike/bikePuddles.js";
import { puddleLook } from "../viewer/weather/surfaceWeather.js";
import { Lighting } from "../viewer/lighting.js";
import { createPipeline } from "../viewer/post.js";
import { loadGroundTextures } from "../viewer/materials/groundTex.js";
import { loadScans, SCANS } from "../viewer/materials/scans.js";
import { noiseTex } from "../viewer/ground.js";
import { Grass } from "../viewer/grass/grass.js";
import { STREET, setTreeRenderer, setTreeLighting } from "../viewer/treesStylized.js";
import { lodEye } from "../viewer/lodFade.js";
import { wind } from "../viewer/foliage/wind.js";
import { SPOT, terrainH, spotPaint, solidAt, spotHeight, GRAFFITI, graffitiLayout, pieceWidth, labHouseAt, NEAR_TREES } from "../viewer/bike/bikeSpot.js";
// (claude/biketerrain, rule bike-terrain-one-field) the new ground's wild edges + the dressing (data there, drawn here)
import { TERRAIN_STATE, wildness, weedPlan, dressAt, YOUNG_TREES } from "../viewer/bike/bikeTerrain.js";
import { buildWeeds, tagAtlas, dressMaterials } from "./bikeDressLook.js";
import { buildSpotMeshes } from "../viewer/bike/bikeSpotMeshes.js";
// (claude/bikelight, rules shadow-fit-bounded / lab-time-of-day) the shadow fitted to the lab + its soft filter, the
// time of day on the city's own sun, the lab's lamps on the city's fixed lamp-light pool
import { pcssFilter, syncPCSS, PCSS, PCSS_STATE } from "../viewer/shadowPCSS.js";
import { labTimeFromUrl, applyLabTime } from "../viewer/bike/bikeTime.js";
import { SEASON } from "../viewer/seasons/seasonMode.js";
import { SPOT_LAMPS, labShadowArea } from "../viewer/bike/bikeSpot.js";
import { addLampHeads, lampHead, lampLightPool } from "../viewer/lamps.js";
import { loadLampModel } from "../viewer/lampModel.js";
import { addLamps, addLampLight } from "../viewer/lampLight.js";
// (claude/bikemat, rule textures-licensed) the shared CC0 PBR sets: the plaza's worn asphalt, the cast concrete, the
// ramps' plywood under the paint, the rails' scratched steel, the packed dirt (viewer/materials/pbrSets.js)
import { loadPbrSets, pbrSample, pbrTriplanar, pbrMacro, PBR, groundNormal, triplanarNormal } from "../viewer/materials/pbrSets.js";
const QL = new URLSearchParams(location.search);
/** ?bikemat=old: the lab's materials as before claude/bikemat (the texture factory's asphalt at ~0.07 linear under its
 *  tones: near-black at a low sun; procedural wood / concrete; a flat grey steel; the soil scan lifted for the dirt) */
export const LAB_MAT = { pbr: QL.get("bikemat") !== "old" };
/** the PBR sets the lab loads (new materials) */
export const LAB_PBR_SETS = ["asphalt_worn", "concrete_cast", "plywood", "steel_scratched", "dirt_packed"];
/** ?bikeshadow=old: the city's camera-following box (90 m half at the lab: 4.39 cm texels, 32 cm on the ground along a
 *  7.8 deg sun) and three's 5-tap PCF; ?biketime=old: the two presets on the city's date, no lamps */
export const LAB_LIGHT = { shadow: QL.get("bikeshadow") !== "old", time: QL.get("biketime") !== "old" };
/** the receivers the lab's sun shadow is fitted to (viewer/bike/bikeSpot.js labShadowArea) */
export const LAB_SHADOW_AREA = labShadowArea();

const P = positionWorld;
const n3 = (k, o = 0) => mx_noise_float(P.mul(k).add(o)).mul(0.5).add(0.5);          // 0..1
const aux = attribute("aux", "vec4");
const one = float(1);

/** the world normal bent by a tangent-space normal map (x, y in 0..1) on a near-horizontal surface: the texture frame
 *  is (x, -z) */
const bentNormal = (nrg, k = 1) => {
  const nx = nrg.x.mul(2).sub(1).mul(k), ny = nrg.y.mul(2).sub(1).mul(k);
  return transformNormalToView(normalWorld.add(vec3(nx, 0, ny.negate())).normalize());
};

function groundMat(G) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const xz = vec2(P.x, P.z);
  const nA = texture(noiseTex, xz.div(23)), nB = texture(noiseTex, xz.div(5.3).add(0.37)), nC = texture(noiseTex, xz.div(97).add(0.71));
  const w = aux;
  // the paint's edges broken: the vertex weights (soft over ~0.5 m) + two octaves of noise, then sharpened
  const brk = nB.r.sub(0.5).mul(0.55).add(nA.g.sub(0.5).mul(0.35));
  const sharp = (x) => smoothstep(0.38, 0.62, x.add(brk));
  const wA = sharp(w.x), wC = smoothstep(0.45, 0.55, w.y), wD = sharp(w.z), wG = sharp(w.w);
  const L = Object.fromEntries(G.layers.map((l) => [l.cover, l]));
  const arr = (cover, scale = 1) => {
    const l = L[cover], uv = vec2(P.x, P.z.negate()).div(l.size_m * scale);
    return { a: texture(G.albedo, uv).depth(l.layer), n: texture(G.nra, uv).depth(l.layer) };
  };
  const scan = (name, scale = 1, rot = 0) => {
    const S = SCANS[name], sz = (S.meta?.size_m || 2) * scale;
    let uv = vec2(P.x, P.z.negate()).div(sz);
    if (rot) uv = vec2(uv.x.mul(Math.cos(rot)).sub(uv.y.mul(Math.sin(rot))), uv.x.mul(Math.sin(rot)).add(uv.y.mul(Math.cos(rot)))).add(0.37);
    return { a: texture(S.albedo, uv), n: texture(S.nra, uv) };
  };
  const lawn = arr("lawn"), dry = arr("dry"), soil = arr("soil"), grav = arr("gravel"), lawn2 = arr("lawn", 2.7);
  const NEW = LAB_MAT.pbr;
  const asph = NEW ? null : scan("asphalt"), asph2 = NEW ? null : scan("asphalt", 3.1, 0.9), conc = NEW ? null : scan("paving_concrete");
  // grass: lawn (two scales against tiling) <-> dry patches, worn near the dirt / the plaza (where feet and wheels go)
  const near = max(w.x, max(w.z, w.w));
  const dryW = smoothstep(0.55, 0.8, nC.r.mul(0.6).add(nA.b.mul(0.4))).add(smoothstep(0.05, 0.6, near).mul(0.55)).min(1);
  const lawnA = mix(lawn.a, lawn2.a, nA.r.mul(0.6).add(0.2));
  let gA = mix(lawnA.rgb, dry.a.rgb.mul(vec3(1.0, 0.97, 0.9)), dryW);
  let gN = mix(lawn.n, dry.n, dryW);
  const bare = smoothstep(0.62, 0.9, nB.g.mul(0.5).add(near.mul(0.7))).mul(0.85);
  gA = mix(gA, soil.a.rgb, bare); gN = mix(gN, soil.n, bare);
  gA = gA.mul(mix(float(0.86), float(1.1), nC.g));                                   // macro tone (~40 m)
  // asphalt: two scales, worn lighter where it is ridden, darker oil / damp patches
  let aA, aN, dA, dN, cA, cN;
  const st = vec2(P.x, P.z.negate());
  if (NEW) {
    // (claude/bikemat) the worn asphalt scan, one tap + its macro tone (hex cost +0.4 ms), calibrated to 0.13 linear (a worn road's
    // albedo; the old one sat at ~0.07): a mild sun-bleached / darker-patch tone, oil spots only a touch darker
    const s = pbrSample("asphalt_worn", st, { mode: "single", macro: 0.14, detail: 0.8 });
    aA = s.col.mul(mix(float(0.9), float(1.08), nC.b)).mul(mix(float(1.0), float(0.84), smoothstep(0.74, 0.92, nA.a)));
    aN = vec4(s.n.mul(0.5).add(0.5), s.rough, s.ao);
  } else {
    aA = mix(asph.a.rgb, asph2.a.rgb, nA.b.mul(0.7).add(0.15));
    aA = aA.mul(mix(float(0.82), float(1.12), nC.b)).mul(mix(float(1.0), float(0.7), smoothstep(0.72, 0.9, nA.a)));
    aN = mix(asph.n, asph2.n, 0.5);
  }
  // the dirt: packed soil, gravel scattered over it; the gravel pad: gravel over soil
  // (packed BMX dirt: the soil scan lifted to a dry mid brown and flattened toward it - ridden smooth; a few pebbles)
  if (NEW) {
    // (claude/bikemat) the packed-dirt scan (stones, ridden-smooth crust) calibrated to 0.16, one tap + its macro, the
    // soil scan's darker clods mixed in by noise (two unrelated textures: no shared repeat), damper where it collects
    const d = pbrSample("dirt_packed", st, { mode: "single", macro: 0.12 });
    const clod = smoothstep(0.55, 0.85, nB.b.mul(0.6).add(nC.r.mul(0.4))).mul(0.35);
    dA = mix(d.col, soil.a.rgb.mul(vec3(1.35, 1.15, 0.95)), clod).mul(mix(float(1), float(0.85), smoothstep(0.7, 0.95, nA.a)));
    dN = mix(vec4(d.n.mul(0.5).add(0.5), d.rough, d.ao), soil.n, clod);
    const c = pbrSample("concrete_cast", st, { mode: "single", macro: 0.1 });
    cA = c.col; cN = vec4(c.n.mul(0.5).add(0.5), c.rough, c.ao);
  } else {
    dA = mix(soil.a.rgb.mul(vec3(1.5, 1.25, 1.0)), color(0x8a6c4c), 0.45).mul(mix(float(0.88), float(1.08), nB.b)).mul(mix(float(1), float(0.85), smoothstep(0.7, 0.95, nA.a)));
    dN = mix(soil.n, vec4(0.5, 0.5, 0.85, 1), 0.5);
    cA = conc.a.rgb.mul(1.05); cN = conc.n;
  }
  // the layers by weight (grass under everything; the texture's luminance lets grass blades / pebbles poke through)
  let col = gA, nrm = gN;
  const lum = (c) => c.r.mul(0.3).add(c.g.mul(0.59)).add(c.b.mul(0.11));
  const hb = (wt, a) => clamp(wt.add(lum(a).sub(0.15).mul(wt.mul(one.sub(wt)).mul(3))), 0, 1);
  const kD = hb(wD, dA), kG = hb(wG, grav.a.rgb), kA = hb(wA, aA);
  col = mix(col, dA, kD); nrm = mix(nrm, dN, kD);
  col = mix(col, grav.a.rgb.mul(vec3(0.72, 0.68, 0.62)), kG); nrm = mix(nrm, grav.n, kG);
  col = mix(col, aA, kA); nrm = mix(nrm, aN, kA);
  col = mix(col, cA, wC); nrm = mix(nrm, cN, wC);
  // a dark line of dirt along the asphalt's edge (where the grass meets it) - soft, no stripe
  col = col.mul(one.sub(kA.mul(one.sub(kA)).mul(0.6)));
  let rough = nrm.b.mul(0.35).add(0.62), metal = float(0), nV = bentNormal(nrm, 0.9), ao = nrm.a.mul(0.6).add(0.4);
  // (claude/bikepuddles, rule bike-puddles) THE PUDDLES: the field of viewer/bike/bikePuddles.js (the physics' and the
  // fx' lookup is the same field) under the water level uPuddleLevel, the edge anti-aliased by the field's footprint
  // (the city's fwidth idea: soft, never a stair-step); the city's puddle look (surfaceWeather.js puddleLook: darker,
  // a mirror roughness, metalness for the SSR / the sky) + a damp rim; the mud puddles on the dirt line turbid brown;
  // the water's surface flat (the ground's normal map gone under it), no AO on the water
  if (PUDDLE_STATE.on) {
    const f = puddleField(P.x, P.z, TSL_KIT), lo = min(f.lowC, f.lowM).toVar(), L = uPuddleLevel;
    // (+ a few cm of the ground's own texture: the water's edge follows the grain, not only the smooth field)
    const lum = col.r.mul(0.3).add(col.g.mul(0.59)).add(col.b.mul(0.11));
    const low = lo.add(lum.sub(0.25).mul(0.1)).toVar();
    const e = fwidth(low).add(PUDDLE.edge);
    const on = L.greaterThan(0.001).select(1, 0);
    const water = smoothstep(L.add(e), L.sub(e), low).mul(on).toVar();
    const rim = smoothstep(L.add(PUDDLE.rim), L, low).mul(L.mul(4).min(1)).mul(on);
    const mudS = smoothstep(-0.05, 0.05, f.lowC.sub(f.lowM)).toVar(), mud = mudS.mul(water);
    const pl = puddleLook(col, rough, metal, water, rim);
    // mud water: turbid - the suspended clay's milky brown (lighter than the wet dirt under clear water), a softer, weaker
    // mirror (less SSR: the sky's blue no longer wins over the brown)
    col = mix(pl.col, MUD_WATER, mud.mul(0.85)); rough = mix(pl.rough, float(0.3), mud); metal = mix(pl.metal, float(0.06), mud);
    nV = normalize(mix(nV, transformNormalToView(vec3(0, 1, 0)), water));
    // (mud: the clay in suspension hides the sky - the specular occlusion of the AO holds the reflection back, the sun's
    // diffuse on the brown water stays)
    // (over the whole soft edge too - x 3: no bright ring where the edge's roughness is already low)
    ao = mix(mix(ao, one, water), float(0.5), mudS.mul(water.mul(3).min(1)));
  }
  m.colorNode = col;
  m.normalNode = nV;
  m.roughnessNode = rough;
  m.metalnessNode = metal;
  m.aoNode = ao;
  return m;
}
/** (claude/bikepuddles) the water level the shader reads (0 dry .. 1 full): debug/bikeSpot.js syncs it from PUDDLE_STATE */
export const uPuddleLevel = uniform(PUDDLE_STATE.level);
const MUD_WATER = vec3(0.34, 0.215, 0.105);
/** the TSL ops for bikePuddles.puddleField (the same field as the physics') */
const TSL_KIT = { add: (a, b) => float(a).add(b), sub: (a, b) => float(a).sub(b), mul: (a, b) => float(a).mul(b), sin: (a) => sin(a), sqrt: (a) => sqrt(a), min: (a, b) => min(a, b) };

/** wooden ramps: aux = (s along the run, across, 0, 1) */
function woodMat() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8 });
  const W = 0.145, u = aux.x.div(W), v = aux.y;
  const plank = floor(u), f = fract(u);
  const seam = smoothstep(0.0, 0.05, f).mul(smoothstep(1.0, 0.95, f));
  const tint = hash(plank.add(17.3)).mul(0.2).add(0.88);
  const grain = mx_noise_float(vec3(v.mul(0.9), plank.mul(3.1), f.mul(7))).mul(0.5).add(0.5);
  const fine = mx_noise_float(vec3(v.mul(14), plank.mul(5.3), f.mul(30))).mul(0.5).add(0.5);
  const sv = fract(v.div(0.6)), screw = smoothstep(0.012, 0.004, abs(sv.sub(0.5)).mul(0.6)).mul(smoothstep(0.03, 0.01, abs(f.sub(0.2)).min(abs(f.sub(0.8))).mul(W)));
  // weathered: sun-greyed planks, a darker wheel track down the middle, damp + dirt at the foot
  const weather = n3(0.6, 4);
  let base = mix(color(0xb08a5e), color(0x8a6a48), grain.mul(0.55).add(fine.mul(0.2))).mul(tint);
  base = mix(base, color(0x9a948a), weather.mul(0.35));
  const track = smoothstep(0.55, 0.0, abs(v.sub(0.8)).min(abs(v.sub(1.2)))).mul(0.12);
  let top = mix(base.mul(0.5), base, seam).mul(one.sub(screw.mul(0.6))).add(color(0x8a9096).mul(screw.mul(0.5))).mul(one.sub(track));
  // the plywood sides (faces across the width): pale layers along the height
  const side = smoothstep(0.6, 0.8, one.sub(abs(normalWorld.y)));        // (the sides and the back: plywood)
  const ply = mix(color(0xc4a57a), color(0x9a7a52), smoothstep(0.4, 0.6, fract(P.y.mul(55)))).mul(mix(float(0.88), float(1.05), n3(3, 9)));
  let c = mix(top, mix(base, ply, 0.45), side);
  c = c.mul(mix(float(0.7), one, smoothstep(0.02, 0.18, P.y)));                     // damp at the foot
  m.colorNode = c;
  m.metalnessNode = screw.mul(0.6).mul(one.sub(side));
  m.roughnessNode = mix(float(0.82), float(0.7), track.mul(5));
  return m;
}
/** skatepark concrete (3D noise: the quarter pipe's face unstretched), saw-cut joints every 2 m, wear, dirt at the foot */
function concreteMat({ joints = true, tint = 0xc2beb5 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial();
  const jx = abs(fract(P.x.div(2)).sub(0.5)), jz = abs(fract(P.z.div(2)).sub(0.5));
  const joint = joints ? smoothstep(0.4965, 0.4995, max(jx, jz)).mul(smoothstep(0.5, 0.9, normalWorld.y)) : float(0);
  const mott = n3(0.9), fine = n3(9, 3), grit = smoothstep(0.7, 0.9, n3(40, 5)), wear = smoothstep(0.55, 0.85, n3(0.35, 7));
  let c = mix(color(tint), color(0x99958b), mott.mul(0.5).add(fine.mul(0.25))).mul(one.sub(wear.mul(0.14))).mul(one.sub(joint.mul(0.5))).mul(one.sub(grit.mul(0.08)));
  // rain streaks down the vertical faces, dirt splash at the foot
  const vert = one.sub(abs(normalWorld.y));
  const streak = smoothstep(0.55, 0.85, mx_noise_float(vec3(P.x.mul(3), P.y.mul(0.25), P.z.mul(3))).mul(0.5).add(0.5)).mul(vert).mul(0.18);
  c = c.mul(one.sub(streak)).mul(mix(float(0.72), one, smoothstep(0.0, 0.25, P.y)));
  m.colorNode = c;
  m.roughnessNode = mix(float(0.9), float(0.6), wear.mul(normalWorld.y.max(0)));
  return m;
}
let tagTex = null;
const TAGS = () => (tagTex ??= tagAtlas());
/** (claude/bikemat) THE RAMPS: painted plywood (the plywood scan under a deck paint), aux = (s along the run, across).
 *  Sheets 1.22 x 2.44 m (a seam + a screw row along each sheet edge), the paint (a weathered grey-green deck paint)
 *  worn through to the plywood down the two wheel tracks, at the lip / the foot and the sheet edges (the scan's own
 *  grain decides where the wear frays), grime in the seams, damp at the foot; the sides raw plywood (edge plies). */
function plywoodMat() {
  const m = new THREE.MeshStandardNodeMaterial();
  const s = aux.x, v = aux.y;
  const side = smoothstep(0.6, 0.8, one.sub(abs(normalWorld.y)));
  // the top: plywood frame (across, along) in metres; the sides: world (x or z, y)
  const ax = abs(normalWorld.x).greaterThan(abs(normalWorld.z));
  const stTop = vec2(v, s), stSide = select(ax, vec2(P.z, P.y), vec2(P.x, P.y));
  const ply = pbrSample("plywood", mix(stTop, stSide, step(0.5, side)), { mode: "single", macro: 0.08 });
  // sheets: 1.22 m across, 2.44 m along the run (offset rows)
  const su = fract(v.div(1.22)), sv = fract(s.div(2.44).add(step(0.5, fract(v.div(2.44))).mul(0.5)));
  const fwS = fwidth(s).add(fwidth(v)).mul(0.7).add(0.002);
  const dEdge = min(min(su, one.sub(su)).mul(1.22), min(sv, one.sub(sv)).mul(2.44));
  const seam = smoothstep(fwS.add(0.003), fwS.mul(0.5), dEdge).mul(one.sub(side));
  // screws: a row 2.5 cm in from each sheet edge, every 20 cm
  const along = fract(s.div(0.2)), acr = fract(v.div(0.2));
  const nearE = smoothstep(0.035, 0.02, dEdge).mul(smoothstep(0.012, 0.022, dEdge));
  const screw = smoothstep(0.08, 0.04, min(abs(along.sub(0.5)), abs(acr.sub(0.5)))).mul(nearE).mul(one.sub(side));
  // the paint and its wear (wheel tracks ~0.8 / 1.2 m across, the sheet edges, the low foot), frayed by the grain
  const grain = ply.col.r.div(0.35).clamp(0, 1.6);
  const track = smoothstep(0.32, 0.0, abs(v.sub(0.8)).min(abs(v.sub(1.2))));
  const edgeW = smoothstep(0.035, 0.0, dEdge).mul(0.3);
  // (patches, not stripes: the tracks only raise the odds; two noise scales + the grain decide the shape)
  // (claude/biketerrain) the DIY kickers: aux.z = 1 / 2 (declared before the wear: they wear through further)
  const diy = aux.z.greaterThan(0.5).select(float(1), float(0)), diyId = aux.z;
  const wearRaw = track.mul(0.4).add(edgeW).add(n3(1.3, 21).sub(0.5).mul(0.7)).add(n3(5.5, 4).sub(0.5).mul(0.35)).add(grain.sub(0.8).mul(0.35));
  const worn = smoothstep(0.5, 0.7, wearRaw.add(diy.mul(0.16))).mul(one.sub(side.mul(0.7)));
  // (a thin deck paint: the plywood's grain and figure still read through it, matte; a little dirt in its low spots)
  let paintC = mix(color(0x4f6470), color(0x5d7079), n3(0.8, 5)).mul(mix(float(0.92), float(1.06), n3(6, 2))).mul(grain.mul(0.22).add(0.82));
  // (claude/biketerrain) the DIY kickers (aux.z = 1 / 2): the kids' own leftover paint - a faded red / an ochre yellow,
  // worn through much further (the rain, the sun, every landing), their tag sprayed on the deck (tagAtlas: our own)
  const diyPaint = mix(color(0x8c3a2e), color(0xb08d38), step(1.5, diyId)).mul(mix(float(0.85), float(1.1), n3(2.2, 9))).mul(grain.mul(0.2).add(0.82));
  paintC = mix(paintC, diyPaint, diy);
  const plyC = mix(ply.col, vec3(ply.col.g.mul(1.1)), 0.25).mul(vec3(1.0, 0.97, 0.92));     // (sun-greyed under the paint)
  let c = mix(paintC, plyC.mul(0.92), worn);
  // the sides: raw plywood with the edge plies (pale / dark layers along the height) where the face is cut
  const plies = mix(float(0.86), float(1.08), smoothstep(0.4, 0.6, fract(P.y.mul(55))));
  c = mix(c, mix(plyC.mul(plies), paintC, 0.35), side);
  // the DIY tag: one cell of the atlas (by paint id) over the deck's first metre (s 0.2..1.25 along, v 0.1..1.15 across),
  // flaked where the paint wore through
  {
    const tu = v.sub(0.1).div(1.05), tv = s.sub(0.2).div(1.05);
    const inT = step(0, tu).mul(step(tu, 1)).mul(step(0, tv)).mul(step(tv, 1)).mul(diy).mul(one.sub(side));
    const tg = texture(TAGS(), vec2(tu.clamp(0.002, 0.998).add(step(1.5, diyId)).mul(0.5), tv.clamp(0.002, 0.998)));
    c = mix(c, tg.rgb.mul(grain.mul(0.15).add(0.85)), tg.a.mul(inT).mul(one.sub(worn.mul(0.75))));
  }
  c = c.mul(one.sub(seam.mul(0.55))).mul(one.sub(screw.mul(0.5)));
  c = mix(c, color(0x8a8f94).mul(0.6), screw.mul(0.6));
  c = c.mul(mix(float(0.72), one, smoothstep(0.02, 0.2, P.y)));                // damp + grime at the foot
  m.colorNode = c;
  m.roughnessNode = mix(mix(float(0.78), ply.rough.mul(0.9).add(0.08), worn), float(0.45), screw).clamp(0.3, 1);
  m.metalnessNode = screw.mul(0.7);
  m.normalNode = transformNormalToView(normalize(normalWorld.add(select(step(0.5, side).greaterThan(0.5), vec3(0, 0, 0), vec3(ply.n.x, 0, ply.n.y.negate()).mul(mix(float(0.25), float(1), worn))))));
  m.aoNode = mix(one, ply.ao, worn.mul(0.6)).mul(one.sub(seam.mul(0.3)));
  return m;
}
/** (claude/bikemat) cast skatepark concrete: the cast-concrete scan, triplanar (the quarter pipe's transition has no
 *  stretch), calibrated to 0.33; saw-cut joints every 2 m on the flats, rain streaks down the faces, dirt at the foot */
function concretePbrMat({ joints = true, tint = 1 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial();
  const t = pbrTriplanar("concrete_cast", P, normalWorld, { macro: 0.1 });
  const jx = abs(fract(P.x.div(2)).sub(0.5)), jz = abs(fract(P.z.div(2)).sub(0.5));
  const joint = joints ? smoothstep(0.4965, 0.4995, max(jx, jz)).mul(smoothstep(0.5, 0.9, normalWorld.y)) : float(0);
  const vert = one.sub(abs(normalWorld.y));
  const streak = smoothstep(1.05, 1.35, pbrMacro("concrete_cast", vec2(P.x.add(P.z).mul(1.7), P.y.mul(0.12)), 0.5)).mul(vert).mul(0.16);
  let c = t.col.mul(tint).mul(one.sub(joint.mul(0.5))).mul(one.sub(streak));
  c = c.mul(mix(float(0.74), one, smoothstep(0.0, 0.25, P.y)));
  m.colorNode = c;
  m.roughnessNode = t.rough.mul(0.9).add(0.06);
  m.normalNode = triplanarNormal(t.dN.mul(0.8));
  m.aoNode = t.ao.mul(0.5).add(0.5).mul(one.sub(joint.mul(0.4)));
  return m;
}
/** (claude/bikemat) the rails, the coping, the posts: scratched steel (metal, F0 0.45), polished bright along the top
 *  where pegs and tyres grind it, duller + darker underneath (oxide, grime) */
function steelPbrMat() {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 1 });
  const t = pbrTriplanar("steel_scratched", P, normalWorld, { macro: 0.15, sharp: 4 });
  const top = smoothstep(0.55, 0.9, normalWorld.y);
  const under = smoothstep(-0.2, -0.8, normalWorld.y);
  m.colorNode = t.col.mul(mix(float(1), float(1.25), top)).mul(mix(float(1), float(0.55), under)).min(0.95);
  m.roughnessNode = mix(t.rough.mul(1.1).add(0.12), t.rough.mul(0.5).add(0.08), top).mul(mix(float(1), float(1.4), under)).clamp(0.08, 0.95);
  m.normalNode = triplanarNormal(t.dN.mul(0.6));
  return m;
}
/** the bench / pallet / scaffold-board wood: aux.z 0 the bench's stained slats, 1 the same + the kids' stickers
 *  (claude/biketerrain: square stickers on a 14 cm 3-D cell grid, a white rim, four colours, peeled at the corners),
 *  2 pale sun-greyed pallet / scaffold-board wood */
function benchWoodMat() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 });
  const fib = mx_noise_float(vec3(P.x.mul(20), P.y.mul(2), P.z.mul(20))).mul(0.5).add(0.5);
  let c = mix(color(0x7a4a2a), color(0x9a6238), n3(4, 2)).mul(mix(float(0.85), one, fib));
  if (TERRAIN_STATE.on) {
    const pale = mix(color(0x9c9078), color(0x7c705e), n3(3, 5)).mul(mix(float(0.8), one, fib));
    const cell = floor(P.mul(7)), f = fract(P.mul(7)).sub(0.5).abs();
    const h = hash(cell.x.add(cell.y.mul(57.3)).add(cell.z.mul(113.7))), h2 = hash(cell.x.mul(3.1).add(cell.z.mul(7.7)).add(cell.y.mul(17.1)).add(4.2));
    const d = max(max(f.x, f.y), f.z);
    const on = step(0.8, h).mul(step(1.5, aux.z).oneMinus()).mul(step(0.5, aux.z));
    const stick = step(d, 0.34).mul(on), inner = step(d, 0.27);
    const sc = mix(mix(color(0xd8342c), color(0xf2c12e), step(0.25, h2)), mix(color(0x2e7dd6), color(0x1d1d1d), step(0.75, h2)), step(0.5, h2));
    c = mix(c, mix(color(0xf2f0ea), sc, inner), stick);
    c = mix(c, pale, step(1.5, aux.z));
  }
  m.colorNode = c;
  return m;
}
/** THE PIECE (owner 2026-11-28: "K51"): 90s bubble letters - a spray cloud behind, a deep 3-D block, a fat black
 *  outline, a two-tone fade fill, white shines, sparkles; drawn at the canvas' 0.5 x squeeze so it reads true */
function paintPiece(g, pc) {
  const cap = pc.cap, w = pieceWidth(pc);
  g.save(); g.translate(pc.cx, pc.cy); g.rotate(-0.05); g.scale(0.5, 1);
  const W2 = w * 2;                                       // (the box's width in the squeezed space)
  // the cloud: overlapping puffs (outline first, then the fill), a soft mist round it
  const puffs = [];
  for (let k = 0; k <= 9; k++) { const t = k / 9; puffs.push([(t - 0.5) * W2 * 1.02, (k % 2 ? -0.42 : 0.38) * cap + Math.sin(k * 2.3) * 18, cap * (0.36 + 0.08 * Math.sin(k * 1.7))]); }
  puffs.push([0, 0, cap * 0.62], [-W2 * 0.3, 0, cap * 0.55], [W2 * 0.3, 0, cap * 0.55]);
  g.fillStyle = "rgba(95,208,255,0.35)"; for (const [x, y, r] of puffs) { g.beginPath(); g.arc(x, y, r + 26, 0, 7); g.fill(); }
  g.fillStyle = pc.line; for (const [x, y, r] of puffs) { g.beginPath(); g.arc(x, y, r + 7, 0, 7); g.fill(); }
  g.fillStyle = pc.cloud; for (const [x, y, r] of puffs) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  g.font = `900 ${cap}px "Arial Black", Impact, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  const tx = 0, ty = cap * 0.04;
  // the 3-D block (down-right), outlined
  g.lineWidth = cap * 0.2; g.strokeStyle = pc.line;
  for (let k = 22; k >= 1; k -= 3) g.strokeText(pc.text, tx + k * 1.6, ty + k * 1.1);
  g.fillStyle = pc.block; for (let k = 22; k >= 1; k--) g.fillText(pc.text, tx + k * 1.6, ty + k * 1.1);
  // the face: the fat outline, the fade, a 2nd thin colour line inside
  g.lineWidth = cap * 0.16; g.strokeStyle = pc.line; g.strokeText(pc.text, tx, ty);
  const grad = g.createLinearGradient(0, ty - cap * 0.45, 0, ty + cap * 0.45);
  grad.addColorStop(0, pc.fill[0]); grad.addColorStop(0.55, pc.fill[0]); grad.addColorStop(0.62, pc.fill[1]); grad.addColorStop(1, pc.fill[1]);
  g.fillStyle = grad; g.fillText(pc.text, tx, ty);
  g.lineWidth = cap * 0.025; g.strokeStyle = "rgba(255,255,255,0.9)"; g.strokeText(pc.text, tx - cap * 0.015, ty - cap * 0.02);
  // the shines: short white strokes on the letters' top-left, sparkles round the piece
  g.strokeStyle = "#ffffff"; g.lineCap = "round"; g.lineWidth = cap * 0.035;
  const n = pc.text.length, lw = W2 * 0.86 / n;
  for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * lw - lw * 0.22, y = ty - cap * 0.28; g.beginPath(); g.moveTo(x, y + cap * 0.1); g.lineTo(x + cap * 0.02, y); g.lineTo(x + cap * 0.1, y - cap * 0.02); g.stroke(); }
  const star = (x, y, r) => { g.beginPath(); g.moveTo(x, y - r); g.quadraticCurveTo(x, y, x + r, y); g.quadraticCurveTo(x, y, x, y + r); g.quadraticCurveTo(x, y, x - r, y); g.quadraticCurveTo(x, y, x, y - r); g.fill(); };
  g.fillStyle = "#ffffff"; star(-W2 * 0.52, -cap * 0.44, 34); star(W2 * 0.5, cap * 0.4, 26); star(W2 * 0.36, -cap * 0.52, 18);
  g.fillStyle = pc.glow; star(-W2 * 0.44, cap * 0.5, 20);
  // a little crew line under it, in marker
  g.fillStyle = pc.line; g.font = `italic 700 ${Math.round(cap * 0.13)}px "Comic Sans MS", cursive`; g.fillText("crew  BXL 92", W2 * 0.28, cap * 0.66);
  g.restore();
}
/** the graffiti wall: concrete + the tags (a canvas: the +z face the top half, the -z face the bottom half) */
function graffitiMat(x0, x1, h) {
  const m = LAB_MAT.pbr ? concretePbrMat({ joints: false, tint: 0.95 }) : concreteMat({ joints: false, tint: 0xb9b5ab });
  const cv = document.createElement("canvas"); cv.width = 2048; cv.height = 1024;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, cv.width, cv.height);
  // (claude/bikegrind) the layout is pure JS (viewer/bike/bikeSpot.js graffitiLayout: spotTest checks it), the tags keep
  // the K51 piece's box free on the face the riders see
  for (const t of graffitiLayout()) {
    // (the canvas maps 2048 px to the wall's 16 m and 512 px to its 2.3 m: letters squeezed 0.5 across to read true)
    g.save(); g.translate(t.x, t.y); g.rotate(t.rot); g.scale(0.5, 1);
    g.font = `900 ${t.size}px "Arial Black", Impact, sans-serif`; g.lineJoin = "round";
    g.lineWidth = t.size * 0.16; g.strokeStyle = t.line; g.strokeText(t.text, 0, 0);
    g.fillStyle = t.fill; g.fillText(t.text, 0, 0);
    g.lineWidth = t.size * 0.03; g.strokeStyle = "rgba(255,255,255,.65)"; g.strokeText(t.text, t.size * 0.02, -t.size * 0.03);
    g.restore();
  }
  // drips and a few marker tags
  g.fillStyle = "rgba(20,20,20,.85)"; g.font = `italic 700 48px "Comic Sans MS", cursive`;
  for (const [yBase, seed] of [[0, 0], [512, 3]]) { g.save(); g.scale(0.5, 1); g.fillText("jo + mel", (1700 - seed * 90) * 2, yBase + 470); g.fillText("BXL", (180 + seed * 260) * 2, yBase + 110); g.restore(); }
  paintPiece(g, GRAFFITI.piece);
  const tex = new THREE.CanvasTexture(cv); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.needsUpdate = true;
  const u = P.x.sub(x0).div(x1 - x0), v = P.y.div(h).clamp(0, 1);
  // (checked on screen: each face reads its tags left to right, upright)
  const front = step(0.5, normalWorld.z), backF = step(0.5, normalWorld.z.negate());
  const tf = texture(tex, vec2(u, one.sub(v).mul(0.5))), tb = texture(tex, vec2(one.sub(u), one.sub(v).mul(0.5).add(0.5)));
  const a = tf.a.mul(front).add(tb.a.mul(backF)).mul(smoothstep(0.02, 0.12, v)).mul(0.92).mul(mix(float(0.75), one, n3(2.2, 13)));     // worn paint
  const rgb = tf.rgb.mul(front).add(tb.rgb.mul(backF));
  m.colorNode = mix(m.colorNode, rgb, a);
  return m;
}
function houseMat() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 });
  const u = aux.x, v = aux.y, seed = aux.z, kind = aux.w, H = kind.sub(1).max(0);
  const fac = step(0.5, kind);
  const sz = (n) => SCANS[n]?.meta?.size_m || 1.6;
  const uvW = vec2(u, v);
  const brick = texture(SCANS.brick_red_brussels.albedo, uvW.div(sz("brick_red_brussels"))).rgb;
  const render = texture(SCANS.render_white.albedo, uvW.div(sz("render_white"))).rgb;
  const yellow = brick.mul(vec3(1.5, 1.25, 0.85)).add(0.04);
  const tintR = mix(vec3(1, 1, 1), vec3(0.93, 0.88, 0.78), step(0.85, seed));
  let wall = select(seed.lessThan(0.45), brick, select(seed.lessThan(0.62), yellow, render.mul(tintR)));
  // the party walls / the back: plainer brick
  wall = mix(brick.mul(0.85), wall, fac);
  // the blue-stone plinth
  wall = mix(color(0x4d5257).mul(n3(3, 2).mul(0.25).add(0.85)), wall, smoothstep(0.42, 0.46, v));
  // windows: a column every 1.7 m, a floor every 3 m from 0.6 m; frames white, glass dark with a sky sheen; a door
  const cu = fract(u.div(1.7)), fl = v.sub(0.6).div(3), cv = fract(fl);
  const inWin = smoothstep(0.18, 0.2, cu).mul(smoothstep(0.82, 0.8, cu)).mul(smoothstep(0.22, 0.24, cv)).mul(smoothstep(0.78, 0.76, cv)).mul(step(0.0, fl)).mul(step(v, H.sub(0.6))).mul(fac);
  const inGlass = smoothstep(0.215, 0.225, cu).mul(smoothstep(0.785, 0.775, cu)).mul(smoothstep(0.245, 0.255, cv)).mul(smoothstep(0.755, 0.745, cv));
  const bar = smoothstep(0.012, 0.004, abs(cu.sub(0.5))).max(smoothstep(0.012, 0.004, abs(cv.sub(0.58))));
  const glass = mix(color(0x1a222c), color(0x6d7f92), smoothstep(0.2, 0.9, fract(cv.mul(1.3).add(cu.mul(0.4))))).mul(0.9);
  const lintel = smoothstep(0.76, 0.77, cv).mul(smoothstep(0.82, 0.81, cv)).mul(smoothstep(0.16, 0.18, cu)).mul(smoothstep(0.84, 0.82, cu)).mul(step(0.0, fl)).mul(step(v, H.sub(0.6))).mul(fac);
  const door = step(u, 1.5).mul(step(0.35, u)).mul(step(v, 2.6)).mul(step(0.45, v)).mul(fac).mul(step(0.5, hash(floor(seed.mul(97))).add(0.3)));
  const winC = mix(color(0xe9e5dc), glass, inGlass.mul(one.sub(bar)));
  // (round 2, a bit of detail) a stone cornice under the roof, a sill under each window, a stone band at each floor
  const cornice = smoothstep(H.sub(0.5), H.sub(0.45), v).mul(fac);
  const sill = smoothstep(0.17, 0.18, cu).mul(smoothstep(0.83, 0.82, cu)).mul(smoothstep(0.19, 0.2, cv)).mul(smoothstep(0.235, 0.225, cv)).mul(step(0.0, fl)).mul(step(v, H.sub(0.6))).mul(fac);
  const band = smoothstep(0.955, 0.96, cv).mul(smoothstep(0.995, 0.99, cv)).mul(step(1.0, fl)).mul(fac).mul(step(0.45, seed));
  wall = mix(wall, color(0xd8d2c4).mul(n3(4, 8).mul(0.15).add(0.85)), max(cornice, band.mul(0.8)));
  let c = mix(wall, winC, inWin.mul(one.sub(door)));
  c = mix(c, color(0xcfc8b8), sill);
  c = mix(c, color(0x50565c), lintel.mul(one.sub(inWin)));
  c = mix(c, mix(color(0x3a2a1e), color(0x5a4030), n3(6, 1)), door);
  m.colorNode = c;
  m.roughnessNode = mix(float(0.9), float(0.15), inWin.mul(inGlass).mul(one.sub(bar)).mul(one.sub(door)));
  return m;
}
function roofMat() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.75 });
  const seed = aux.y, uv = vec2(P.x.add(P.z), P.y.mul(1.4));
  const red = texture(SCANS.roof_tiles_red.albedo, uv.div(SCANS.roof_tiles_red.meta?.size_m || 2.9)).rgb;
  const slate = texture(SCANS.slate.albedo, uv.div(SCANS.slate.meta?.size_m || 2.1)).rgb;
  m.colorNode = select(seed.lessThan(0.55), slate.mul(1.25), red).mul(mix(float(0.85), float(1.05), n3(0.5, 3)));
  return m;
}
function fenceMat() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 });
  const t = P.x.add(P.z), b = floor(t.div(0.125)), f = fract(t.div(0.125));
  const groove = smoothstep(0.0, 0.08, f).mul(smoothstep(1.0, 0.92, f));
  const grain = mx_noise_float(vec3(b.mul(3.7), P.y.mul(1.3), f.mul(5))).mul(0.5).add(0.5);
  const base = mix(color(0x6e5a44), color(0x8b7860), grain.mul(0.6)).mul(hash(b).mul(0.22).add(0.86));
  m.colorNode = mix(base.mul(0.45), base, groove).mul(mix(float(0.65), one, smoothstep(0.0, 0.5, P.y.sub(terrainLo))));
  return m;
}
const terrainLo = float(0);

/**
 * Build the look. -> { lighting, pipe, ground, render(), update(dt, focus, s), grass, trees, setTime(id), meshes }
 */
export async function buildSpotLook({ renderer, scene, camera, quality = "high", time = "golden" }) {
  const t0 = performance.now();
  camera.far = Math.max(camera.far, 6000); camera.updateProjectionMatrix();
  const T0 = LAB_LIGHT.time ? labTimeFromUrl(QL, SEASON.day) : null;
  const lighting = new Lighting(scene, renderer, T0 ? T0.base : time);
  if (LAB_LIGHT.shadow) { lighting.shadowFit = LAB_SHADOW_AREA; lighting.sun.shadow.filterNode = pcssFilter; }   // (before any material compiles)
  // the lamps' light: the city's pool of 6 point lights, in the scene from now to the end (0 by day): the light count
  // never changes, whatever the time of day
  const lampLights = LAB_LIGHT.time ? lampLightPool(scene) : null;
  if (T0) { lighting.urlHour = null; applyLabTime(lighting, null, T0); }
  await lighting.attach(camera);
  const pipe = createPipeline(renderer, scene, camera);
  pipe.setExposureScale(lighting.exposureScale); pipe.look(T0 ? T0.base : time);
  const hazeHook = (rt, d, size) => lighting.hazeHook(rt, d, size);

  // (claude/bikemat) the new materials take the shared PBR sets; the library's asphalt / paving concrete only on ?bikemat=old
  const need = [...(LAB_MAT.pbr ? [] : ["asphalt", "paving_concrete"]), "brick_red_brussels", "render_white", "roof_tiles_red", "slate"];
  if (LAB_MAT.pbr) await loadPbrSets(renderer, LAB_PBR_SETS);
  const man = await fetch("../viewer/materials/textures/scans.json").then((r) => r.json());
  await loadScans(renderer, undefined, { skip: Object.keys(man).filter((k) => !need.includes(k)) });
  for (const k of need) if (SCANS[k] && !SCANS[k].meta) SCANS[k].meta = man[k];
  const G = await loadGroundTextures(renderer);
  if (!G) throw new Error("the ground textures failed");

  const M = buildSpotMeshes({ keepPieces: false });
  const NEW = LAB_MAT.pbr;
  const steel = NEW ? steelPbrMat() : new THREE.MeshStandardNodeMaterial({ color: 0x9aa1a8, roughness: 0.34, metalness: 0.55 });
  const mats = {
    wood: NEW ? plywoodMat() : woodMat(), concrete: NEW ? concretePbrMat() : concreteMat(), steel,
    // (claude/bikepolish) the lab houses' garden paths: concrete slabs on a 0.6 m grid, a touch darker
    paving: NEW ? concretePbrMat({ tint: 0.9 }) : concreteMat({ tint: 0xb3aea4 }), graffiti: graffitiMat(SPOT.wall.x0, SPOT.wall.x1, SPOT.wall.h),
    benchwood: benchWoodMat(),
    darksteel: new THREE.MeshStandardNodeMaterial({ color: 0x24382e, roughness: 0.5, metalness: 0.35 }),
    bin: (() => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.2 }); m.colorNode = mix(color(0x2b4a38), color(0x3c6b4e), smoothstep(0.84, 0.86, aux.x)).mul(mix(float(0.8), one, n3(5, 1))); return m; })(),
    cone: (() => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 }); const band = smoothstep(0.21, 0.215, aux.x).mul(smoothstep(0.33, 0.325, aux.x)); m.colorNode = mix(mix(color(0xe0531c), color(0x2a2a2a), step(aux.x, 0.035)), color(0xf0f0ea), band).mul(mix(float(0.78), one, n3(6, 4))); return m; })(),
    fence: fenceMat(),
    fencepost: new THREE.MeshStandardNodeMaterial({ color: 0x4e3e2e, roughness: 0.9 }),
    house: houseMat(), roof: roofMat(),
    // (round 3: the houses' details - cornices, chimney caps (a light stone), zinc dormers and their windows)
    stone: (() => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 }); m.colorNode = color(0xd6d0c2).mul(mix(float(0.82), one, n3(3, 7))); return m; })(),
    zinc: (() => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.45 }); m.colorNode = color(0x7d858c).mul(mix(float(0.85), one, n3(2, 5))); return m; })(),
    glass: new THREE.MeshStandardNodeMaterial({ color: 0x27313b, roughness: 0.12, metalness: 0.2 }),
    // (claude/bikegrind) the street corner: Belgian bluestone (petit granit: blue-grey, fine fossil grain, honed), the
    // Brussels red brick (the CC0 scan, world-mapped by the face's axis), planter soil, a clipped box shrub, cast iron,
    // the shelter's lit advert
    bluestone: (() => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.62 }); m.colorNode = mix(color(0x4f565d), color(0x6b737a), n3(1.2, 3).mul(0.6).add(n3(14, 8).mul(0.4))).mul(mix(float(0.86), one, smoothstep(0.65, 0.9, n3(30, 11)))); m.roughnessNode = mix(float(0.7), float(0.45), normalWorld.y.max(0)); return m; })(),
    brick: (() => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.88 }); const sz = SCANS.brick_red_brussels?.meta?.size_m || 1.6; const ax = abs(normalWorld.x).greaterThan(0.5); m.colorNode = texture(SCANS.brick_red_brussels.albedo, select(ax, vec2(P.z, P.y), vec2(P.x, P.y)).div(sz)).rgb.mul(0.95); return m; })(),
    soil: (() => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 1 }); m.colorNode = mix(color(0x2e2117), color(0x4a3726), n3(8, 2)); return m; })(),
    shrub: (() => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8 }); m.colorNode = mix(color(0x23401d), color(0x3f6a2c), n3(12, 6)).mul(mix(float(0.7), one, smoothstep(0.2, 0.6, n3(40, 3)))); return m; })(),
    bollard: (() => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.48, metalness: 0.5 }); m.colorNode = mix(color(0x2a2c2e), color(0x8a2a22), smoothstep(0.37, 0.375, aux.x).mul(smoothstep(0.44, 0.435, aux.x))); return m; })(),
    // (claude/biketerrain) the dressing: tyres / castors, the cans + the trolley's handle (debug/bikeDressLook.js)
    ...(TERRAIN_STATE.on ? dressMaterials(aux) : {}),
    advert: (() => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.3 }); m.colorNode = color(0xdfe6ea); m.emissiveNode = mix(color(0x2c5f8f), color(0xf2c12e), smoothstep(0.4, 0.6, fract(P.y.mul(0.45).add(P.z.mul(0.2))))).mul(0.35); return m; })(),
  };
  const gm = groundMat(G);
  // (claude/bikelight) the lamps' pools on the ground: the city's lamp light map (viewer/lampLight.js: painted once,
  // one texture read, x night): the ground, the ramps and the concrete take it as the city's ground does
  if (SPOT_LAMPS.length) {
    addLamps("bike-spot", SPOT_LAMPS.map((l) => lampHead(l.x, 0, l.z, l.yaw)));
    for (const m of [gm, mats.wood, mats.concrete, mats.paving]) addLampLight(m);
  }
  const fine = new THREE.Mesh(M.ground.fine.geo, gm), far = new THREE.Mesh(M.ground.far.geo, gm);
  fine.receiveShadow = far.receiveShadow = true; fine.castShadow = true; fine.name = "spot-ground"; far.name = "spot-far";
  scene.add(fine, far);
  const meshes = [];
  for (const p of M.parts) {
    const mesh = new THREE.Mesh(p.geo, mats[p.mat] || mats.concrete);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = `spot-${p.mat}`;
    scene.add(mesh); meshes.push(mesh);
  }

  // ---- the lab's street lamps (the city's Brussels lamp model: iron + glass, one instanced draw each)
  let lamps = null;
  if (SPOT_LAMPS.length) {
    const LM = await loadLampModel();
    if (LM) {
      const lod = LM.lods[0], iron = new THREE.InstancedMesh(lod.iron, LM.iron, SPOT_LAMPS.length), glass = new THREE.InstancedMesh(lod.glass, LM.glass, SPOT_LAMPS.length);
      const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one3 = new THREE.Vector3(1, 1, 1), heads = [];
      SPOT_LAMPS.forEach((l, i) => {
        const y = terrainH(l.x, l.z) - 0.05;                       // (5 cm into the ground: joins rule)
        M4.compose(new THREE.Vector3(l.x, y, l.z), q.setFromAxisAngle(up, l.yaw), one3);
        iron.setMatrixAt(i, M4); glass.setMatrixAt(i, M4);
        heads.push(lampHead(l.x, y, l.z, l.yaw));
      });
      iron.castShadow = iron.receiveShadow = true; glass.castShadow = false;
      iron.name = "spot-lamps"; glass.name = "spot-lamps-glass";
      iron.computeBoundingSphere(); glass.computeBoundingSphere();
      scene.add(iron, glass);
      addLampHeads("bike-spot", heads);
      lamps = { iron, glass, heads };
    }
  }

  // ---- grass blades on the grass (1 m raster over the fine area: R density, G length, B dry, A flowers)
  let grass = null;
  try {
    if (Grass.supported?.(renderer) !== false) {
      grass = new Grass(renderer, { preset: quality, lights: [lighting.sun, lighting.hemi].filter(Boolean) });
      grass.groundAt = (x, z) => terrainH(x, z);
      const F = SPOT.fine, GW = F.x1 - F.x0, GH = F.z1 - F.z0, data = new Uint8Array(GW * GH * 4), w = [0, 0, 0, 0];
      const clear = (x, z) => { for (const [dx, dz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) if (solidAt(x + dx, z + dz)) return false; if (SPOT_LAMPS.some((l) => Math.abs(l.x - x) < 0.8 && Math.abs(l.z - z) < 0.8)) return false; if (TERRAIN_STATE.on && dressAt(x, z, 0.3)) return false; return !labHouseAt(x, z, 0.5); };
      for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
        const x = F.x0 + i + 0.5, z = F.z0 + j + 0.5;
        spotPaint(x, z, w);
        const paint = w[0] + w[1] + w[2] + w[3];
        if (paint > 0.25 || !clear(x, z) || spotHeight(x, z) - terrainH(x, z) > 0.01) continue;
        const k = (j * GW + i) * 4, v = 0.5 + 0.5 * Math.sin(x * 0.13 + Math.sin(z * 0.07) * 2), worn = Math.min(1, paint * 3);
        // (the blades thin out over the raster's last 10 m: no straight edge where the field ends)
        const edge = Math.min(x - F.x0, F.x1 - x, z - F.z0, F.z1 - z), fade = Math.max(0, Math.min(1, (edge - 1) / 9)) ** 1.5;
        data[k] = Math.round(200 * (1 - worn * 0.7) * fade); data[k + 1] = Math.round((70 + 90 * v) * (1 - worn * 0.5)); data[k + 2] = Math.round(30 + 60 * (1 - v) + 80 * worn); data[k + 3] = v > 0.8 ? 40 : 0;
        // (claude/biketerrain) the wild edges: uncut grass - longer, thicker, drier, flowering (wildness: the banks, the
        // fences' feet, the bowl's outer rim, round the young trees; soft over metres, the raster bilinear: no step)
        if (TERRAIN_STATE.on) { const wl = wildness(x, z) * (1 - worn); if (wl > 0) { data[k] = Math.min(255, Math.round(data[k] * (1 + 0.25 * wl))); data[k + 1] = Math.round(data[k + 1] + (250 - data[k + 1]) * wl); data[k + 2] = Math.round(data[k + 2] + (150 - data[k + 2]) * wl * 0.6); data[k + 3] = Math.max(data[k + 3], Math.round(70 * Math.max(0, wl - 0.5) * 2)); } }
      }
      const coverTex = new THREE.DataTexture(new Uint8Array(16), 2, 2, THREE.RGBAFormat); coverTex.needsUpdate = true;
      scene.add(grass.group);
      grass.field.addTile("spot", { terrain: fine, solids: [], trunks: [], cover: coverTex, types: { data, W: GW, H: GH }, bounds: { x0: F.x0, x1: F.x1, z0: F.z0, z1: F.z1 } });
    }
  } catch (e) { console.warn("[bike spot] grass failed:", e); grass = null; }
  // ---- (claude/biketerrain) the weed clumps on the wild edges: one instanced draw, off every line
  let weeds = null;
  if (TERRAIN_STATE.on) {
    const trunks = [...NEAR_TREES, ...YOUNG_TREES];
    const keep = (x, z) => {
      const w = spotPaint(x, z, [0, 0, 0, 0]);
      if (w[0] + w[1] + w[2] + w[3] > 0.12) return false;
      for (const [dx, dz] of [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) if (solidAt(x + dx, z + dz)) return false;
      if (dressAt(x, z, 0.5) || labHouseAt(x, z, 0.6)) return false;
      if (trunks.some(([tx, tz]) => (tx - x) ** 2 + (tz - z) ** 2 < 0.5) || SPOT_LAMPS.some((l) => (l.x - x) ** 2 + (l.z - z) ** 2 < 0.8)) return false;
      return true;
    };
    weeds = buildWeeds(weedPlan(keep), terrainH);
    if (weeds) scene.add(weeds);
  }
  // ---- trees (the city's stylised ones, one instanced field)
  let trees = null;
  try {
    setTreeRenderer(renderer); setTreeLighting(lighting);
    trees = STREET.buildField(M.trees, (x, z) => terrainH(x, z), () => true, { variantOf: (i) => i % 6 });
    scene.add(trees.group);
  } catch (e) { console.warn("[bike spot] trees failed:", e); trees = null; }

  console.log(`[bike spot look] ${(performance.now() - t0).toFixed(0)} ms: ground ${M.ground.fine.count} + ${M.ground.far.count} verts, ${M.parts.length} merged parts, ${M.houses.length} houses, ${M.trees.length} trees, grass ${!!grass}`);
  return {
    lighting, pipe, ground: fine, far, meshes, grass, trees, M, lamps, weeds, time: T0, PCSS, PCSS_STATE, mats, pbr: LAB_MAT.pbr ? PBR : null,
    setTime(id) { lighting.apply(id); pipe.look(id); },
    /** (claude/bikelight) a lab time { base, hour, day } (viewer/bike/bikeTime.js): uniforms + sky only, no light added */
    setLabTime(t) { applyLabTime(lighting, pipe, t); this.time = t; },
    update(dt, focus, s) {
      lighting.update(camera.position.y, terrainH(camera.position.x, camera.position.z), focus, 60, dt);
      if (LAB_LIGHT.shadow) syncPCSS(lighting.fit);
      lampLights?.(camera.position);
      lodEye.value.copy(camera.position);
      trees?.update?.(camera.position);
      if (grass) {
        wind.update?.(dt);
        if (s && s.wheelPos) for (let i = 0; i < 2; i++) { const x = s.wheelPos[i * 2], z = s.wheelPos[i * 2 + 1]; grass.push.set(i, { x, y: s.wheelBot[i], z, radius: 0.25, strength: 1, vx: s.vx, vz: s.vz, ground: terrainH(x, z) }); }
        grass.update(camera, dt);
      }
    },
    render() { pipe.render(hazeHook); pipe.setExposureFactor(lighting.adapt(1 / 60)); },
  };
}
void vec4; void min; void cameraPosition; void length;
