// THE SHARED PBR SETS (claude/bikemat, docs/MATERIALS.md "PBR sets", rule textures-licensed): scan-based CC0 surfaces
// (Poly Haven, ambientCG) in the library's scan format - <set>_albedo (sRGB) + <set>_nra (normal x,y + roughness + AO,
// linear), KTX2 UASTC (BC7 / ASTC on the GPU, 1 byte per texel), mipmapped, anisotropic 8 - with their licence record
// in textures/pbr/pbr.json (source URL, licence, authors, metres per repeat, the calibrated albedo). Not lab-only: the
// bike lab uses them today (debug/bikeSpotLook.js), the Material Lab shows them (labs/material-catalog.js), and each
// set names its city candidate (pbr.json `city`); the city's surfaces are NOT switched to them here.
//
//   await loadPbrSets(renderer, ["asphalt_worn", ...])   -> PBR[name] = { albedo, nra, meta, bytesGPU, bytesFile, u }
//   const s = pbrSample("asphalt_worn", vec2(P.x, P.z.negate()), { mode: "hex" })   -> { col, n, rough, ao }
//   const t = pbrTriplanar("concrete_cast", positionWorld, normalWorld)              -> { col, dN, rough, ao }
//   const m = pbrMaterial("concrete_cast", { mapping: "triplanar" })                  a ready MeshStandardNodeMaterial
//
// Realism: a scan's brightness is its capture's exposure, not the surface's albedo. Every set is calibrated to a
// measured-style linear luminance (pbr.json target_lum: worn asphalt 0.13, cast concrete 0.33, packed dirt 0.16, the
// steel's F0 0.45): col = scan x gain_rgb (target / the scan's mean, and the capture's colour cast pulled `wb` of the
// way to neutral: asphalt_01 is R/B 1.6 under its capture light, a Brussels road is near-neutral). The old lab asphalt (the texture factory's,
// 0.083 x a 0.7-1.1 tone) sat at ~0.07: near-black under a low sun.
// Repetition: "hex" = Mikkelsen hex-tiling (materials/antitile.js, 6 taps); "single" = one tap (2) for small parts;
// both get a MACRO tone from the same albedo's tiny mip far coarser than the repeat (1 tap of a 16 px level: free).
import * as THREE from "three/webgpu";
import { texture, vec2, vec3, float, mix, smoothstep, abs, pow, normalize, dot, uniform, transformNormalToView, normalWorld, positionWorld, max } from "three/tsl";
import { ktxLoader } from "./scans.js";
import { hexSample } from "./antitile.js";

const BASE = new URL("./textures/pbr/", import.meta.url).href;
/** name -> { albedo, nra, meta, bytesGPU, bytesFile, cal (the calibration: per-channel gain_rgb), u: { gain, rough, normal }
 *  (live multipliers: the Material Lab tunes them) } */
export const PBR = {};
let man = null;
const pending = {};

/** textures/pbr/pbr.json: { about, budget_mb, sets: { name: record } } */
export function pbrManifest() {
  return (man ??= fetch(BASE + "pbr.json").then((r) => { if (!r.ok) throw new Error(`pbr.json HTTP ${r.status}`); return r.json(); }));
}

async function loadSet(renderer, name, meta) {
  const L = ktxLoader(renderer);
  const load = async (role) => {
    const t = await L.loadAsync(`${BASE}${name}_${role}.ktx2`);
    t.colorSpace = role === "albedo" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  const [albedo, nra] = await Promise.all([load("albedo"), load("nra")]);
  const gpu = (t) => (t.mipmaps || []).reduce((s, m) => s + (m.data?.byteLength || 0), 0);
  return {
    albedo, nra, meta, bytesGPU: gpu(albedo) + gpu(nra), bytesFile: (meta.albedo_ktx2_bytes || 0) + (meta.nra_ktx2_bytes || 0),
    // (gain: a live multiplier on top of the calibration gain_rgb; 1 = as calibrated)
    u: { gain: uniform(1), rough: uniform(1), normal: uniform(1) }, cal: vec3(...(meta.gain_rgb || [meta.gain ?? 1, meta.gain ?? 1, meta.gain ?? 1])),
  };
}

/** load sets once (names: a list, or all when omitted) -> PBR */
export async function loadPbrSets(renderer, names = null) {
  const M = await pbrManifest();
  const list = names ?? Object.keys(M.sets);
  await Promise.all(list.map((n) => {
    if (!M.sets[n]) throw new Error(`[pbr] no set ${n}`);
    return (pending[n] ??= loadSet(renderer, n, M.sets[n]).then((s) => (PBR[n] = s)));
  }));
  return PBR;
}

const LW = vec3(0.2126, 0.7152, 0.0722);
const rot2 = (st, a) => vec2(st.x.mul(Math.cos(a)).sub(st.y.mul(Math.sin(a))), st.x.mul(Math.sin(a)).add(st.y.mul(Math.cos(a))));

/** the macro tone: the set's own albedo at a 16 px mip, 11.3 repeats across (rotated): a soft +-12 % patchiness far
 *  coarser than the repeat, so the repeat's period never reads as a grid. 1 tap. */
export function pbrMacro(name, st, amount = 0.12) {
  const S = PBR[name];
  const ml = S.meta.mean_lum || 0.1;
  const lo = dot(texture(S.albedo, rot2(st, 0.61).div(11.3).add(0.31)).level(6).rgb, LW).div(ml);
  return mix(float(1 - amount), float(1 + amount), smoothstep(0.85, 1.15, lo));
}

/**
 * Sample a set at `st` (metres, in the surface's own frame) -> { col (vec3 linear, calibrated), n (vec2 tangent
 * normal x,y -1..1, x the normal strength), rough, ao }.
 * opts: mode "hex" (anti-tiled, 6 taps) | "single" (2 taps); scale (x the repeat size); macro (amount, 0 = off);
 *       rotate (hex: 0 for grained sets, default by the set's kind); tone (hex per-tile tone); detail (> 0: the
 *       scan's own luminance contrast raised, col x (lum / mean)^detail: a road's chips read at 5-15 m, where the
 *       mips have averaged them toward grey)
 */
export function pbrSample(name, st, opts = {}) {
  const S = PBR[name];
  if (!S) throw new Error(`[pbr] ${name} not loaded`);
  const { mode = "hex", scale = 1, macro = 0.12, tone = 0.05, detail = 0 } = opts;
  const rotate = opts.rotate ?? (S.meta.kind === "grain" ? 0 : 1);
  const uv = st.div(S.meta.size_m * scale);
  let A, R, n;
  if (mode === "hex") {
    const h = hexSample(S.albedo, S.nra, uv, { rotate, tone, contrast: 0.5 });
    A = h.A.rgb; R = h.R; n = h.n;
  } else {
    const a = texture(S.albedo, uv), r = texture(S.nra, uv);
    A = a.rgb; R = r; n = vec2(r.r.mul(2).sub(1), r.g.mul(2).sub(1));
  }
  let col = A.mul(S.cal ?? 1).mul(S.u.gain);
  if (detail) col = col.mul(pow(dot(A, LW).div(S.meta.mean_lum || 0.1).max(0.05), float(detail)));
  if (macro) col = col.mul(pbrMacro(name, st.div(S.meta.size_m * scale), macro));
  return { col, n: n.mul(S.u.normal), rough: R.b.mul(S.u.rough).clamp(0.02, 1), ao: R.a };
}

/**
 * Triplanar (world-mapped, for curved / boxy pieces: the quarter pipe's transition, ledges, rails) -> { col, dN (a
 * world-space normal offset: normalize(N + dN)), rough, ao }. 3 projections x 2 taps, weights |N|^sharp.
 */
export function pbrTriplanar(name, P = positionWorld, N = normalWorld, opts = {}) {
  const S = PBR[name];
  if (!S) throw new Error(`[pbr] ${name} not loaded`);
  const { scale = 1, sharp = 6, macro = 0.1 } = opts;
  const sz = S.meta.size_m * scale;
  const aN = abs(N), w0 = pow(aN, vec3(sharp)), w = w0.div(w0.x.add(w0.y).add(w0.z).max(1e-5));
  const tap = (st) => { const a = texture(S.albedo, st), r = texture(S.nra, st); return { a: a.rgb, r, n: vec2(r.r.mul(2).sub(1), r.g.mul(2).sub(1)) }; };
  const X = tap(vec2(P.z, P.y).div(sz).add(0.13)), Y = tap(rot2(vec2(P.x, P.z.negate()), 0.4).div(sz)), Z = tap(vec2(P.x, P.y).div(sz).add(0.57));
  let col = X.a.mul(w.x).add(Y.a.mul(w.y)).add(Z.a.mul(w.z)).mul(S.cal ?? 1).mul(S.u.gain);
  if (macro) col = col.mul(pbrMacro(name, vec2(P.x.add(P.y.mul(0.7)), P.z.sub(P.y.mul(0.3))).div(sz), macro));
  const k = S.u.normal;
  const dN = vec3(0, X.n.y, X.n.x).mul(w.x).add(vec3(Y.n.x, 0, Y.n.y.negate()).mul(w.y)).add(vec3(Z.n.x, Z.n.y, 0).mul(w.z)).mul(k);
  const rough = X.r.b.mul(w.x).add(Y.r.b.mul(w.y)).add(Z.r.b.mul(w.z)).mul(S.u.rough).clamp(0.02, 1);
  const ao = X.r.a.mul(w.x).add(Y.r.a.mul(w.y)).add(Z.r.a.mul(w.z));
  return { col, dN, rough, ao };
}

/** the view normal of a ground-mapped sample (st = (x, -z)): the world normal bent by the tangent normal */
export const groundNormal = (n, k = 1) => transformNormalToView(normalize(normalWorld.add(vec3(n.x.mul(k), 0, n.y.mul(k).negate()))));
/** the view normal of a triplanar sample */
export const triplanarNormal = (dN) => transformNormalToView(normalize(normalWorld.add(dN)));

/**
 * A plain material of one set (the Material Lab's tiles; a city candidate's first look). mapping: "ground" (world x/z,
 * hex-tiled) | "triplanar". Metal sets: metalness 1 (their albedo = F0).
 */
export function pbrMaterial(name, { mapping = "triplanar", scale = 1, macro } = {}) {
  const S = PBR[name];
  const m = new THREE.MeshStandardNodeMaterial({ metalness: S.meta.metal ? 1 : 0 });
  if (mapping === "ground") {
    const s = pbrSample(name, vec2(positionWorld.x, positionWorld.z.negate()), { scale, macro });
    m.colorNode = s.col; m.roughnessNode = s.rough; m.normalNode = groundNormal(s.n); m.aoNode = s.ao.mul(0.6).add(0.4);
  } else {
    const s = pbrTriplanar(name, positionWorld, normalWorld, { scale, macro });
    m.colorNode = s.col; m.roughnessNode = s.rough; m.normalNode = triplanarNormal(s.dN); m.aoNode = s.ao.mul(0.6).add(0.4);
  }
  m.name = `pbr ${name}`;
  return m;
}

/** GPU / download bytes of the loaded sets (the Material Lab's readout) */
export const pbrBytes = () => Object.values(PBR).reduce((a, s) => ({ gpu: a.gpu + s.bytesGPU, file: a.file + s.bytesFile }), { gpu: 0, file: 0 });
void max;
