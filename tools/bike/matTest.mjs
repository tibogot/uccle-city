// GATE ROW `bikemat` (claude/bikemat 2026-12-03; rule textures-licensed). The shared CC0 PBR sets and the bike lab's
// materials:
//   A  every shipped texture of viewer/materials/textures/pbr/ has its licence record in pbr.json (source URL on the
//      official site, licence CC0 1.0 + its licence page, authors, the download date, metres per repeat), its bytes
//      in the record = the file's, px <= 2048, both maps (albedo + nra) present, no stray file without a record;
//      every set's URL credited in CREDITS.md; the sets' total download <= the manifest's budget_mb (10 MB)
//   B  the calibration: gain x the scan's mean luminance = the target (realistic linear albedo ranges: worn asphalt
//      0.10-0.18, concrete 0.20-0.40, dirt 0.10-0.25, metal F0 0.3-0.7)
//   C  viewer/materials/materialUse.js lists every PBR set, every shipped library scan (scans.json) and every ground
//      cover (ground.json), each PBR set used by the bike lab
//   D  the shared module builds its node graphs in node (pbrSample hex / single, pbrTriplanar, pbrMaterial ground +
//      triplanar) on stand-in textures, and loads only from textures/pbr/
//   E  the bike lab: ?bikemat=old restores the old path (LAB_MAT, the library's asphalt / paving concrete loaded only
//      then, the old woodMat / concreteMat / flat steel kept), the new path loads exactly the lab's sets, each in pbr.json
//   F  the Material Lab's default is the catalogue (labs/material-catalog.js: the shared module, panelUI, no lil-gui,
//      the time of day from viewer/bike/bikeTime.js), the review lab still at ?review=1
//   S  SELF-TEST: the checker catches a missing licence, a non-CC0 licence, a stray texture, an over-budget set
//   node --import ./tools/heap/register.mjs tools/bike/matTest.mjs [--quiet]
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const QUIET = process.argv.includes("--quiet");
let fails = 0, oks = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else { oks++; if (!QUIET) console.log("ok  ", m); } return c; };
const rd = (p) => readFileSync(path.join(ROOT, p), "utf8");
const DIR = "viewer/materials/textures/pbr";

/** the licence / size checks on a manifest + a file listing -> [problems] (pure: the self-test feeds it broken copies) */
export function checkPbr(man, files) {
  const bad = [];
  const sets = man?.sets || {};
  const known = new Set();
  let total = 0;
  for (const [name, e] of Object.entries(sets)) {
    for (const role of ["albedo", "nra"]) {
      const f = `${name}_${role}.ktx2`; known.add(f);
      if (!(f in files)) bad.push(`${name}: ${f} missing`);
      else if (e[`${role}_ktx2_bytes`] !== files[f]) bad.push(`${name}: ${role}_ktx2_bytes ${e[`${role}_ktx2_bytes`]} != the file's ${files[f]}`);
      total += files[f] || 0;
    }
    if (!/^https:\/\/(polyhaven\.com\/a\/|ambientcg\.com\/view\?id=)/.test(e.url || "")) bad.push(`${name}: no official source URL (${e.url})`);
    if (e.licence !== "CC0 1.0") bad.push(`${name}: licence "${e.licence}" (CC0 1.0 only on the public site)`);
    if (!/^https:\/\//.test(e.licence_url || "")) bad.push(`${name}: no licence page`);
    if (!Array.isArray(e.authors)) bad.push(`${name}: no authors list`);
    if (!e.downloaded) bad.push(`${name}: no download date`);
    if (!(e.size_m > 0)) bad.push(`${name}: no metres per repeat`);
    if (!(e.px > 0 && e.px <= 2048)) bad.push(`${name}: ${e.px} px (1K / 2K max)`);
  }
  for (const f of Object.keys(files)) if (/\.(ktx2|webp|png|jpe?g|avif)$/i.test(f) && !known.has(f)) bad.push(`${f}: a texture with no licence record`);
  if (total > (man?.budget_mb ?? 0) * 1048576) bad.push(`total ${(total / 1048576).toFixed(2)} MB over the budget ${man?.budget_mb} MB`);
  return bad;
}

const man = JSON.parse(rd(`${DIR}/pbr.json`));
const files = Object.fromEntries(readdirSync(path.join(ROOT, DIR)).filter((f) => f !== "pbr.json").map((f) => [f, statSync(path.join(ROOT, DIR, f)).size]));
const names = Object.keys(man.sets);
// ---------------------------------------------------------------- A
{
  const bad = checkPbr(man, files);
  const total = Object.values(files).reduce((a, b) => a + b, 0);
  ok(!bad.length, `A every PBR texture has its licence record (CC0 1.0, official URL, authors, date, size), bytes match, <= 2K, ${names.length} sets, ${(total / 1048576).toFixed(2)} MB <= ${man.budget_mb} MB${bad.length ? `: ${bad.join("; ")}` : ""}`);
  const credits = rd("CREDITS.md");
  const miss = names.filter((n) => !credits.includes(man.sets[n].url));
  ok(!miss.length, `A every set credited in CREDITS.md with its URL${miss.length ? `: missing ${miss.join(", ")}` : ""}`);
}
// ---------------------------------------------------------------- B
{
  const RANGE = { asphalt_worn: [0.10, 0.18], concrete_cast: [0.20, 0.40], dirt_packed: [0.10, 0.25], steel_scratched: [0.3, 0.7] };
  const bad = [];
  for (const [n, e] of Object.entries(man.sets)) {
    const g = e.gain_rgb || [e.gain, e.gain, e.gain], m = e.mean_albedo_linear;
    const eff = 0.2126 * g[0] * m[0] + 0.7152 * g[1] * m[1] + 0.0722 * g[2] * m[2];
    if (e.target_lum != null && Math.abs(eff - e.target_lum) > 0.004) bad.push(`${n}: gain x mean ${eff.toFixed(3)} != target ${e.target_lum}`);
    const r = RANGE[n]; if (r && !(eff >= r[0] && eff <= r[1])) bad.push(`${n}: albedo ${eff.toFixed(3)} outside ${r}`);
  }
  const rb = (n) => { const g = man.sets[n].gain_rgb, m = man.sets[n].mean_albedo_linear; return (g[0] * m[0]) / (g[2] * m[2]); };
  if (!(rb("asphalt_worn") < 1.2)) bad.push(`asphalt R/B ${rb("asphalt_worn").toFixed(2)} (a near-neutral grey road: < 1.2)`);
  ok(!bad.length, `B calibrated albedos (asphalt ${man.sets.asphalt_worn.target_lum} R/B ${rb("asphalt_worn").toFixed(2)}, concrete ${man.sets.concrete_cast.target_lum}, dirt ${man.sets.dirt_packed.target_lum}; the old lab asphalt ~0.07, R/B of the raw scan ${(man.sets.asphalt_worn.mean_albedo_linear[0] / man.sets.asphalt_worn.mean_albedo_linear[2]).toFixed(2)})${bad.length ? `: ${bad.join("; ")}` : ""}`);
}
// ---------------------------------------------------------------- C
const { MATERIAL_USE } = await import(pathToFileURL(path.join(ROOT, "viewer/materials/materialUse.js")).href);
{
  const scans = Object.keys(JSON.parse(rd("viewer/materials/textures/scans.json")));
  const ground = JSON.parse(rd("viewer/materials/textures/ground/ground.json")).layers.map((l) => l.cover);
  const want = [...names.map((n) => `pbr:${n}`), ...scans.map((n) => `scan:${n}`), ...ground.map((n) => `ground:${n}`)];
  const miss = want.filter((k) => !MATERIAL_USE[k]);
  const stray = Object.keys(MATERIAL_USE).filter((k) => !want.includes(k));
  const unused = names.filter((n) => !MATERIAL_USE[`pbr:${n}`]?.bike);
  ok(!miss.length && !stray.length && !unused.length, `C materialUse.js lists ${want.length} sets (PBR ${names.length}, scans ${scans.length}, ground ${ground.length}), every PBR set used by the bike lab${miss.length ? `; missing ${miss.join(", ")}` : ""}${stray.length ? `; stray ${stray.join(", ")}` : ""}${unused.length ? `; unused ${unused.join(", ")}` : ""}`);
}
// ---------------------------------------------------------------- D
{
  globalThis.location ??= { search: "", href: "http://localhost/" };
  const THREE = await import("three/webgpu");
  const { vec2, positionWorld } = await import("three/tsl");
  const S = await import(pathToFileURL(path.join(ROOT, "viewer/materials/pbrSets.js")).href);
  let err = "";
  try {
    for (const n of names) {
      const t = () => { const x = new THREE.Texture(); x.wrapS = x.wrapT = THREE.RepeatWrapping; return x; };
      S.PBR[n] = { albedo: t(), nra: t(), meta: man.sets[n], bytesGPU: 0, bytesFile: 0, u: { gain: { value: 1 }, rough: { value: 1 }, normal: { value: 1 } } };
      const { uniform } = await import("three/tsl");
      S.PBR[n].u = { gain: uniform(1), rough: uniform(1), normal: uniform(1) };
      const { vec3 } = await import("three/tsl"); S.PBR[n].cal = vec3(...man.sets[n].gain_rgb);
      const a = S.pbrSample(n, vec2(positionWorld.x, positionWorld.z), { mode: "hex" }), b = S.pbrSample(n, vec2(positionWorld.x, positionWorld.z), { mode: "single" });
      const c = S.pbrTriplanar(n);
      if (!a.col || !a.n || !b.rough || !c.dN || !c.ao) throw new Error(`${n}: a sample lacks an output`);
      for (const mp of ["ground", "triplanar"]) { const m = S.pbrMaterial(n, { mapping: mp }); if (!m.colorNode || !m.normalNode || !m.roughnessNode) throw new Error(`${n} ${mp}: material nodes missing`); }
    }
  } catch (e) { err = e.message; }
  ok(!err, `D the shared module builds hex / single / triplanar samples and both material mappings for every set${err ? `: ${err}` : ""}`);
  const src = rd("viewer/materials/pbrSets.js");
  ok(/new URL\("\.\/textures\/pbr\/", import\.meta\.url\)/.test(src) && /ktxLoader/.test(src) && !/DynamicDrawUsage/.test(src), "D pbrSets.js loads KTX2 from textures/pbr/ through the library's one KTX2 loader");
}
// ---------------------------------------------------------------- E
{
  const L = rd("debug/bikeSpotLook.js");
  const flag = /LAB_MAT = \{ pbr: QL\.get\("bikemat"\) !== "old" \}/.test(L);
  const needOld = /\[\.\.\.\(LAB_MAT\.pbr \? \[\] : \["asphalt", "paving_concrete"\]\)/.test(L);
  const oldMats = /NEW \? plywoodMat\(\) : woodMat\(\)/.test(L) && /NEW \? concretePbrMat\(\) : concreteMat\(\)/.test(L) && /NEW \? steelPbrMat\(\) : new THREE\.MeshStandardNodeMaterial\(\{ color: 0x9aa1a8/.test(L) && /function woodMat\(\)/.test(L) && /function concreteMat\(/.test(L);
  const oldGround = /scan\("asphalt"\)/.test(L) && /scan\("paving_concrete"\)/.test(L) && /if \(LAB_MAT\.pbr\) await loadPbrSets\(renderer, LAB_PBR_SETS\)/.test(L);
  ok(flag && needOld && oldMats && oldGround, `E ?bikemat=old: the old ground scans, woodMat / concreteMat / the flat steel, the library asphalt + paving concrete loaded only then (flag ${flag}, loads ${needOld}, mats ${oldMats}, ground ${oldGround})`);
  const m = /LAB_PBR_SETS = (\[[^\]]+\])/.exec(L);
  const sets = m ? JSON.parse(m[1]) : [];
  ok(sets.length === names.length && sets.every((s) => man.sets[s]), `E the new path loads the lab's ${sets.length} sets, each in pbr.json: ${sets.join(", ")}`);
  const feat = rd("viewer/features.js");
  ok(/^ {2}old\("bikemat", /m.test(feat), "E viewer/features.js has the ?bikemat=old row");
}
// ---------------------------------------------------------------- F
{
  const H = rd("labs/material-lab.html"), C = rd("labs/material-catalog.js");
  ok(/else import\("\.\/material-catalog\.js"\)/.test(H) && /get\("review"\) === "1"\) import\("\.\/material-review\.js"\)/.test(H), "F labs/material-lab.html: the catalogue by default, the review lab at ?review=1, the first lab at ?old=1");
  ok(/from "\.\.\/viewer\/materials\/pbrSets\.js"/.test(C) && /from "\.\.\/viewer\/panelUI\.js"/.test(C) && !/(from|import\()\s*["'][^"']*lil-gui/.test(C) && /from "\.\.\/viewer\/bike\/bikeTime\.js"/.test(C) && /MATERIAL_USE/.test(C), "F the catalogue reads the shared module + materialUse.js, the city's time of day (bikeTime.js), own panelUI (no lil-gui)");
}
// ---------------------------------------------------------------- S
{
  const clone = () => JSON.parse(JSON.stringify(man));
  const a = clone(); delete a.sets[names[0]].licence;
  const b = clone(); b.sets[names[1]].licence = "Fab Standard License";
  const c = clone(); c.budget_mb = 1;
  const d = { ...files, "megascan_albedo.ktx2": 1000 };
  const e = clone(); e.sets[names[2]].url = "https://example.com/x";
  ok(checkPbr(a, files).some((x) => /licence/.test(x)) && checkPbr(b, files).some((x) => /CC0 1\.0 only/.test(x)) && checkPbr(c, files).some((x) => /over the budget/.test(x))
    && checkPbr(man, d).some((x) => /no licence record/.test(x)) && checkPbr(e, files).some((x) => /official source/.test(x)) && !checkPbr(man, files).length,
  "S self-test: a missing licence, a non-CC0 licence, an over-budget set, a stray texture and a non-official URL are each caught; the real manifest passes");
}
console.log(`${fails ? "FAIL" : "PASS"} bikemat: ${oks} ok, ${fails} failed`);
process.exit(fails ? 1 : 0);
void existsSync;
