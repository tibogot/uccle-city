// THE PEREGRINE LOOK (gate row `falconlook`, rule falcon-look, claude/falconB2): the player's falcon must read as a
// PEREGRINE, not a pigeon, and the look must not break the rig, the clips or the budget. On the shipped glb (meshopt +
// KTX2 decoded in Node, its skin evaluated: tools/falconV2pose.mjs loadV2; no three.js, no browser):
//   the rig      our bird rig's 55 names, the SAME joints in the same order as the approved v2 (the far LOD, the layers,
//                the held prey all bind by them); the 11 clips; the three material slots named as before
//   the budget   triangles and texture pixels / bytes within +20 % of the approved v2 (models/bird/v2/)
//   the plumage  (base colour sampled at every vertex's UV, sRGB 0-1, in the face's own frame: the eyes and the beak)
//                a BLACK crown, dark slate upperparts clearly lighter than the hood and darker than a pigeon's grey, a
//                dark MALAR beside white cheeks (both dark and white below the eye at the side), a white throat,
//                primaries darker than the back
//   the outline  perched: the tail's tip <= 3.5 cm past the folded wing tips (a long tail past them is not a falcon's);
//                gliding: the tail's tip half <= 24 cm wide (a wedge, not a fan) and the hand POINTED (the slits between
//                spread primaries, seen from below in the Glide and mid-beat, <= 20 cm2: no "fingers")
//   the wiring   gymBird.js loads models/bird/v2p/ unless ?falconlook=old (models/bird/v2/), ringsView.js the same
//   self-test    the approved v2 (?falconlook=old) FAILS the plumage and outline checks; a copy with a clip missing
//                FAILS the clip check
//   node tools/falconLookTest.mjs [glb] [--quiet] [--measure]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadV2, tailSet, tailTipWidth, holes, alphaSamplers, VIEWS } from "./falconV2pose.mjs";
import { decodeKTX2 } from "./ktx2Decode.mjs";

const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(here, "..");
const QUIET = process.argv.includes("--quiet"), MEASURE = process.argv.includes("--measure");
const NEW = process.argv[2] && !process.argv[2].startsWith("--") ? path.resolve(process.argv[2]) : path.join(ROOT, "models/bird/v2p/falcon_v2.glb");
const OLD = path.join(ROOT, "models/bird/v2/falcon_v2.glb");
const CLIPS = ["Flap", "Flare", "Glide", "Hop", "Idle", "Land", "Perch", "Stoop", "TakeOff", "Talons", "Walk"];
const RIG55 = ["root", "hips", "spine_0", "spine_1", "spine_2", "spine_3", "head", "mouth_upper", "mouth_upper_tip", "mouth_lower", "mouth_lower_tip",
  "tail_1", "tail_2", "tail_3", "tail_tip", ...["L", "R"].flatMap((S) => ["UpperLeg", "LowerLeg", "AnkleLeg", "Foot", "Toes", "Toes_tip", "wing_1", "wing_2", "wing_3", "wing_4", "wing_5",
    "wing_tip", "wing_feather_1_1", "wing_feather_1_2", "wing_feather_2_1", "wing_feather_2_2", "wing_feather_3_1", "wing_feather_3_2", "wing_feather_4_1", "wing_feather_4_2"].map((n) => `${n}_${S}`))];
/** the thresholds (rule falcon-look); measured: old v2 / the peregrine look in the comments */
export const LOOK = {
  crownMax: 0.20,        // crown luminance (old 0.55 / new ~0.09)
  backMin: 0.18, backMax: 0.45,   // the mantle's (old ~0.58: a feral pigeon's grey / new ~0.3)
  hoodContrast: 0.10,    // back - crown
  malarDark: 0.12, cheekLight: 0.12,   // shares of the side of the face below the eye: dark (< 0.2) and white (> 0.7)
  throatMin: 0.65,       // the throat's luminance
  tailPastMax: 0.035,    // m, perched: the tail's tip past the folded wing tips (old 5.6-6.6 cm)
  tailGlideMax: 0.24,    // m, gliding: the tail's tip half wide (old 26.9 cm)
  slitMax: 20,           // cm2, gliding / mid-beat from below: the slits between spread feathers (old 29-31 / new 12-17)
  budget: 1.20,          // x the approved v2's triangles / texture pixels / texture bytes
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return a.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lum = (r, g, b) => (0.30 * r + 0.59 * g + 0.11 * b) / 255;

/** the base colour of each primitive (KTX2 decoded), sampled at a UV; plumage "juvenile": the KTX2 files beside the glb
 *  named in asset.extras.variants for their material (gymBird.js setPlumage) */
async function baseColours(B, file, plumage = "adult") {
  const J = B.J, out = [], vars = Object.entries(J.asset?.extras?.variants || {}).filter(([k]) => k.startsWith(plumage));
  for (const p of B.prims) {
    const m = J.materials?.[p.material], ti = m?.pbrMetallicRoughness?.baseColorTexture?.index;
    if (ti == null) { out.push(null); continue; }
    const vr = vars.find(([, v]) => v.material === m.name);
    const src = J.textures[ti].extensions?.KHR_texture_basisu?.source ?? J.textures[ti].source, v = J.bufferViews[J.images[src].bufferView];
    const T = await decodeKTX2(vr ? fs.readFileSync(path.join(path.dirname(file), vr[1].file)) : B.BIN.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength));
    out.push((u, w) => { const x = Math.min(T.width - 1, Math.max(0, Math.floor((u - Math.floor(u)) * T.width))), y = Math.min(T.height - 1, Math.max(0, Math.floor((w - Math.floor(w)) * T.height))), i = (y * T.width + x) * 4; return lum(T.data[i], T.data[i + 1], T.data[i + 2]); });
  }
  return out;
}
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);

/** the measures of one glb */
export async function lookMeasures(file) {
  const B = loadV2(file), M = { file, clips: Object.keys(B.clips), tris: B.IDX.length / 3, matName: B.matName };
  const skin = B.J.skins[B.J.nodes.find((n) => n.skin != null && n.mesh != null).skin];
  M.joints = skin.joints.map((j) => B.J.nodes[j].name);
  M.names = Object.keys(B.byName);
  // the textures: every image's pixels and bytes (the KTX2 in the glb + the plumage files beside it)
  M.texPx = 0; M.texBytes = 0;
  for (const im of B.J.images || []) {
    const v = B.J.bufferViews[im.bufferView], buf = B.BIN.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
    M.texBytes += buf.length; if (im.mimeType === "image/ktx2") { const T = await decodeKTX2(buf); M.texPx += T.width * T.height; }
  }
  for (const v of Object.values(B.J.asset?.extras?.variants || {})) { const f = path.join(path.dirname(file), v.file); if (fs.existsSync(f)) M.texBytes += fs.statSync(f).size; }
  if (CLIPS.some((c) => !B.clips[c])) return { B, M };
  const col = await baseColours(B, file), C = (v) => { const s = col[B.PRIM[v]]; return s ? s(B.UV[v * 2], B.UV[v * 2 + 1]) : NaN; };
  const jcol = await baseColours(B, file, "juvenile"), CJ = (v) => { const s = jcol[B.PRIM[v]]; return s ? s(B.UV[v * 2], B.UV[v * 2 + 1]) : NaN; };
  const isEye = (v) => /eye/i.test(B.matName[B.PRIM[v]]), isCard = (v) => /feather/i.test(B.matName[B.PRIM[v]]);
  // THE FACE'S FRAME on the Perch (its first frame: the head straight over the body; the bind's head is turned, which
  // skews the cheeks): the eyes (the eye primitive's two clusters), forward to the beak's base
  const R = B.pose("Perch", 0), X = R.X, P = (v) => [X[v * 3], X[v * 3 + 1], X[v * 3 + 2]];
  const eyes = []; for (let v = 0; v < B.NV; v++) if (isEye(v)) eyes.push(P(v));
  let far = [eyes[0], eyes[0], -1]; for (const a of eyes) for (const b of eyes) { const d = len(sub(a, b)); if (d > far[2]) far = [a, b, d]; }
  const ax = unit(sub(far[0], far[1])), m0 = eyes.reduce((s, e) => s.map((x, i) => x + e[i] / eyes.length), [0, 0, 0]);
  const c1 = [], c2 = []; for (const e of eyes) (dot(sub(e, m0), ax) > 0 ? c1 : c2).push(e);
  const cen = (L) => L.reduce((s, e) => s.map((x, i) => x + e[i] / L.length), [0, 0, 0]);
  const e1 = cen(c1), e2 = cen(c2), mid = e1.map((x, i) => (x + e2[i]) / 2), Lx = unit(sub(e1, e2)), half = len(sub(e1, e2)) / 2;
  let F = sub(R.at("mouth_upper"), mid); F = unit(sub(F, Lx.map((x) => x * dot(F, Lx))));
  let U = cross(F, Lx); if (dot(sub(R.at("spine_2"), mid), U) > 0) U = U.map((x) => -x);
  const r = mean([c1, c2].map((L, k) => Math.max(...L.map((e) => Math.abs(dot(sub(e, k ? e2 : e1), U))))));
  const near = (n) => /^(head|spine_[23]|mouth|b_Jaw)/.test(n);
  const crown = [], side = [], throat = [], jcrown = [], jside = [], sides = [[], []];
  // (one sample per POSITION: a vertex split for its normals or UVs (claude/falconnormals: the back's and the cheeks'
  // recomputed normals split ~700 more) counted twice and tipped one cheek's shares)
  const seen = new Set();
  for (let v = 0; v < B.NV; v++) {
    if (isEye(v) || isCard(v) || !near(B.main[v])) continue;
    const pk = `${B.PRIM[v]}:${B.UV[v * 2].toFixed(4)},${B.UV[v * 2 + 1].toFixed(4)}:${P(v).map((x) => x.toFixed(5))}`; if (seen.has(pk)) continue; seen.add(pk);
    const d = sub(P(v), mid), A = dot(d, F) / r, V = dot(d, U) / r, S = Math.abs(dot(d, Lx)) / r, c = C(v);
    if (V > 1.2 && A < 1.5 && A > -2.5) { crown.push(c); jcrown.push(CJ(v)); }
    if (V < -1.3 && V > -3.2 && S > 0.6 * half / r && A > -2.5 && A < 1.5) { side.push(c); jside.push(CJ(v)); sides[dot(d, Lx) > 0 ? 0 : 1].push(c); }
    if (V < -1.8 && V > -4.5 && S < 0.35 * half / r && A > -1.0) throat.push(c);
  }
  M.face = { eyesApart: half * 2, r, n: [crown.length, side.length, throat.length] };
  M.crown = mean(crown); M.throat = mean(throat);
  M.juv = { crown: mean(jcrown), malarDark: jside.filter((c) => c < 0.2).length / Math.max(1, jside.length), cheekLight: jside.filter((c) => c > 0.5).length / Math.max(1, jside.length) };
  M.malarSides = sides.map((L) => L.filter((c) => c < 0.2).length / Math.max(1, L.length));
  M.cheekSides = sides.map((L) => L.filter((c) => c > 0.7).length / Math.max(1, L.length));
  M.malarDark = side.filter((c) => c < 0.2).length / Math.max(1, side.length); M.cheekLight = side.filter((c) => c > 0.7).length / Math.max(1, side.length);
  // the mantle (the Glide: the body's top, near its midline, between the shoulders and the rump) and the primaries
  const G = B.pose("Glide"), GX = G.X, gh = G.at("hips"), gs = G.at("spine_2");
  const back = [], prim = [];
  for (let v = 0; v < B.NV; v++) {
    const p = [GX[v * 3], GX[v * 3 + 1], GX[v * 3 + 2]];
    if (!isCard(v) && /^(hips|spine_[01]|b_Spine2|spine_2)$/.test(B.main[v]) && Math.abs(p[0]) < 0.035 && p[1] > gh[1] + 0.01 && p[2] > gh[2] && p[2] < gs[2]) back.push(C(v));
    if (isCard(v) && /^wing_(4|5|tip|feather_[34])/.test(B.main[v])) prim.push(C(v));
  }
  M.back = mean(back); M.prim = mean(prim); M.nBack = back.length;
  // the outline
  M.tailPast = tailSet(B, B.pose("Perch")).past;
  M.tailGlide = tailTipWidth(B, G);
  // the FINGERS: the see-through slits between the spread primaries (and the tail's feathers) seen from below, the
  // cut-out alpha honoured (falconV2pose.mjs holes(): gaps under 12 mm a 6 mm closing fills), in the Glide and mid-beat
  const alpha = await alphaSamplers(B);
  M.slits = Math.max(...[["Glide", null], ["Flap", 0.15]].map(([c, t]) => holes(B, B.pose(c, t).X, VIEWS.below, alpha, 0.002).slit));
  return { B, M };
}

/** the checks: [ok, what, value][] (base: the approved v2's measures, for the rig / budget comparisons) */
export function lookChecks(M, base, { rig = true, look = true } = {}) {
  const out = [], ok = (c, w, v) => out.push([!!c, w, v]), f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : "-"), cm = (x) => (x * 100).toFixed(1);
  if (rig) {
    const miss = RIG55.filter((n) => !M.names.includes(n));
    ok(!miss.length, "falcon look: our bird rig's 55 bone names", miss.length ? `missing ${miss.join(" ")}` : `${M.names.length} nodes`);
    ok(!base || M.joints.join() === base.joints.join(), "falcon look: the approved v2's joints, in the same order (the far LOD, the layers and the held prey bind by them)", `${M.joints.length} joints`);
    const mc = CLIPS.filter((c) => !M.clips.includes(c));
    ok(!mc.length, `falcon look: the clips ${CLIPS.join(" ")}`, mc.length ? `missing ${mc.join(" ")}` : M.clips.join(" "));
    ok(!base || M.matName.join() === base.matName.join(), "falcon look: the material slots named as the approved v2's (body, eyes, flight feathers; the far LOD and the plumages bind by name)", M.matName.join(", "));
    if (base) {
      ok(M.tris <= LOOK.budget * base.tris, `falcon look: triangles within +${Math.round((LOOK.budget - 1) * 100)} % of the approved v2`, `${M.tris} (v2 ${base.tris})`);
      ok(M.texPx <= LOOK.budget * base.texPx && M.texBytes <= LOOK.budget * base.texBytes, `falcon look: texture pixels and bytes (KTX2 in the glb + the plumage files) within +${Math.round((LOOK.budget - 1) * 100)} %`, `${(M.texPx / 1e6).toFixed(2)} Mpx, ${(M.texBytes / 1e6).toFixed(2)} MB (v2 ${(base.texPx / 1e6).toFixed(2)} Mpx, ${(base.texBytes / 1e6).toFixed(2)} MB)`);
    }
  }
  if (look && M.crown != null) {
    ok(M.crown < LOOK.crownMax, `falcon look: a BLACK hood (the crown's luminance < ${LOOK.crownMax})`, f2(M.crown));
    ok(M.back > LOOK.backMin && M.back < LOOK.backMax && M.back - M.crown > LOOK.hoodContrast, `falcon look: dark SLATE upperparts (the mantle ${LOOK.backMin}-${LOOK.backMax}: not a pigeon's light grey) lighter than the hood by > ${LOOK.hoodContrast}`, `mantle ${f2(M.back)} (${M.nBack} vertices), crown ${f2(M.crown)}`);
    ok(M.malarDark > LOOK.malarDark && M.cheekLight > LOOK.cheekLight, "falcon look: the MALAR stripe beside white cheeks (the side of the face below the eye both dark and white)", `dark ${(M.malarDark * 100).toFixed(0)} %, white ${(M.cheekLight * 100).toFixed(0)} %`);
    ok(Math.min(...M.malarSides) > LOOK.malarDark && Math.abs(M.malarSides[0] - M.malarSides[1]) < 0.06 && Math.abs(M.cheekSides[0] - M.cheekSides[1]) < 0.10, "falcon look: the malar on BOTH cheeks, alike (dark and white shares within 6 / 10 points; read on the perch: painted on the bind, its turned head gave one cheek a broad dark patch, no stripe)", `dark ${M.malarSides.map((x) => (x * 100).toFixed(0) + " %").join(" / ")}, white ${M.cheekSides.map((x) => (x * 100).toFixed(0) + " %").join(" / ")}`);
    ok(M.throat > LOOK.throatMin, `falcon look: a white throat (> ${LOOK.throatMin})`, f2(M.throat));
    ok(M.juv.crown < 0.25 && M.juv.malarDark > LOOK.malarDark && M.juv.cheekLight > LOOK.cheekLight, "falcon look: the juvenile (the young falcons) the same face: a dark brown hood, the malar beside buff cheeks", `crown ${f2(M.juv.crown)}, below the eye dark ${(M.juv.malarDark * 100).toFixed(0)} %, buff ${(M.juv.cheekLight * 100).toFixed(0)} %`);
    ok(M.prim < M.back, "falcon look: the primaries darker than the back", `primaries ${f2(M.prim)}, mantle ${f2(M.back)}`);
    ok(M.tailPast <= LOOK.tailPastMax, `falcon look: perched, the folded wing tips reach near the tail's tip (it is <= ${cm(LOOK.tailPastMax)} cm past them)`, `${cm(M.tailPast)} cm`);
    ok(M.tailGlide <= LOOK.tailGlideMax, `falcon look: gliding, the tail a wedge, not a fan (its tip half <= ${cm(LOOK.tailGlideMax)} cm wide)`, `${cm(M.tailGlide)} cm`);
    ok(M.slits <= LOOK.slitMax, `falcon look: in flight the hand POINTED, its primaries together (the slits between spread feathers from below, Glide and mid-beat, <= ${LOOK.slitMax} cm2: no "fingers")`, `${M.slits.toFixed(1)} cm2`);
  }
  return out;
}

/** the wiring: gymBird.js / ringsView.js pick models/bird/v2p/ unless ?falconlook=old */
function wiring() {
  const out = [], ok = (c, w, v = "") => out.push([!!c, w, v]);
  const gb = fs.readFileSync(path.join(ROOT, "viewer/falconGym/gymBird.js"), "utf8"), rv = fs.readFileSync(path.join(ROOT, "viewer/falconGame/ringsView.js"), "utf8");
  ok(/FALCON_LOOK\s*=\s*QS\.get\("falconlook"\)\s*===\s*"old"\s*\?\s*"old"\s*:\s*"peregrine"/.test(gb) && /FALCON_LOOK === "old" \? "\.\.\/\.\.\/models\/bird\/v2\/" : "\.\.\/\.\.\/models\/bird\/v2p\/"/.test(gb), "falcon look: gymBird.js loads models/bird/v2p/, ?falconlook=old models/bird/v2/");
  ok(/falconlook=old[\s\S]{0,120}models\/bird\/v2\/falcon_v2_far\.glb"\s*:\s*"\.\.\/\.\.\/models\/bird\/v2p\/falcon_v2_far\.glb"/.test(rv), "falcon look: ringsView.js's ghost the same far LOD");
  for (const f of ["falcon_v2.glb", "falcon_v2_far.glb", "falcon_v2_juvenile.ktx2", "falcon_v2_juvenile_1.ktx2"]) ok(fs.existsSync(path.join(ROOT, "models/bird/v2p", f)) && fs.existsSync(path.join(ROOT, "models/bird/v2", f)), `falcon look: models/bird/v2p/${f} (and the approved v2's, for ?falconlook=old)`);
  return out;
}

const res = [];
const { M } = await lookMeasures(NEW);
const base = fs.existsSync(OLD) ? (await lookMeasures(OLD)).M : null;
if (MEASURE) { console.log(JSON.stringify({ new: { ...M, joints: undefined, names: undefined }, old: base && { ...base, joints: undefined, names: undefined } }, null, 1)); }
res.push(...lookChecks(M, base), ...wiring());
// SELF-TEST: the approved v2 fails the look; a copy without a clip fails the clip check
if (base) {
  const st = lookChecks(base, null, { rig: false });
  const failed = st.filter(([o]) => !o).map(([, w]) => w.replace("falcon look: ", "").split(" (")[0]);
  res.push([failed.length >= 5, "self-test: the approved v2 (?falconlook=old) fails the look checks (hood, mantle, malar, tail, hand...)", `${failed.length} of ${st.length} fail: ${failed.join("; ")}`]);
}
{
  const drop = { ...M, clips: M.clips.filter((c) => c !== "Stoop") };
  const st = lookChecks(drop, null, { look: false }).find(([, w]) => w.includes("the clips"));
  res.push([st && !st[0], "self-test: a glb without its Stoop clip fails the clip check", st ? st[2] : "no clip check"]);
}
const fails = res.filter(([o]) => !o);
if (!QUIET || fails.length) for (const [o, w, v] of res) console.log(`${o ? "ok  " : "FAIL"} ${w}${v ? ": " + v : ""}`);
console.log(`falconlook: ${res.length - fails.length}/${res.length} ok`);
process.exit(fails.length ? 1 : 0);
