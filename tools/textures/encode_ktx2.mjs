// KTX2 (Basis UASTC + Zstandard, mipmaps) for the material library's scans: reads the raw RGBA that
// process_textures.py wrote to data/raw/textures/_work/, writes viewer/materials/textures/<mat>_{albedo,nra}.ktx2 and
// records the sizes in scans.json. UASTC (not ETC1S): it holds the close-up brick / sett detail and the packed
// normal + roughness + AO without block noise; GPU side it transcodes to BC7 (desktop) / ASTC (mobile), 1 byte/texel.
//   cd tools/textures && npm install && node encode_ktx2.mjs [material ...]
import { encodeToKTX2 } from "ktx2-encoder";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, "..", "..");
const WORK = path.join(ROOT, "data", "raw", "textures", "_work");
const OUT = path.join(ROOT, "viewer", "materials", "textures");
const manifestPath = path.join(OUT, "scans.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const args = process.argv.slice(2);
const cand = args.includes("--cand");
const only = args.filter((a) => a !== "--cand");

// --cand: every candidate tools/textures/candidates.py processed (data/raw/textures/_work/cand_<id>_<role>.rgba ->
// viewer/materials/textures/cand/<id>_<role>.ktx2); the sizes go to viewer/materials/candidates.json
if (cand) {
  const cpath = path.join(ROOT, "viewer", "materials", "candidates.json");
  const cman = JSON.parse(fs.readFileSync(cpath, "utf8"));
  const byId = {};
  for (const list of Object.values(cman.materials)) for (const c of list) (byId[c.id] ??= []).push(c);   // one candidate may serve two materials
  for (const f of fs.readdirSync(WORK).filter((f) => f.startsWith("cand_") && f.endsWith(".rgba"))) {
    const m = f.match(/^cand_(.+)_(albedo|nra)\.rgba$/); if (!m) continue;
    const [, id, role] = m;
    if (only.length && !only.includes(id)) continue;
    const info = JSON.parse(fs.readFileSync(path.join(WORK, f + ".json"), "utf8"));
    if (fs.existsSync(info.out) && fs.statSync(info.out).mtimeMs > fs.statSync(path.join(WORK, f)).mtimeMs) {
      for (const c of byId[id] ?? []) c[`${role}_ktx2_bytes`] = fs.statSync(info.out).size;
      continue;
    }
    const data = new Uint8Array(fs.readFileSync(path.join(WORK, f)));
    const t0 = Date.now();
    // review candidates: fast UASTC (level 1, no RDO: ~10x quicker, ~20 % bigger files); the owner's picks are
    // re-encoded with RDO when promoted (node encode_ktx2.mjs <material>)
    const ktx = await encodeToKTX2(data, {
      isUASTC: true, uastcLDRQualityLevel: 1, needSupercompression: true, enableRDO: false,
      generateMipmap: true, isKTX2File: true, isPerceptual: role === "albedo", isSetKTX2SRGBTransferFunc: role === "albedo",
      imageDecoder: async () => ({ width: info.width, height: info.height, data }),
    });
    fs.mkdirSync(path.dirname(info.out), { recursive: true });
    fs.writeFileSync(info.out, ktx);
    for (const c of byId[id] ?? []) c[`${role}_ktx2_bytes`] = ktx.length;
    console.log(`${id}_${role}.ktx2  ${(ktx.length / 1024).toFixed(0)} KB  ${Date.now() - t0} ms`);
  }
  fs.writeFileSync(cpath, JSON.stringify(cman, null, 1));
  process.exit(0);
}

// --pbr: the shared PBR sets (claude/bikemat, tools/textures/pbr_sets.py process: tools/textures/_raw/_work/
// pbr_<set>_<role>.rgba -> viewer/materials/textures/pbr/<set>_<role>.ktx2, sizes into pbr/pbr.json); shipped, so
// UASTC + RDO as the ground sets. (Its work folder is inside tools/textures/_raw, git-ignored: no data/raw write.)
if (args.includes("--pbr")) {
  const PW = path.join(here, "_raw", "_work");
  const ppath = path.join(OUT, "pbr", "pbr.json");
  const pman = JSON.parse(fs.readFileSync(ppath, "utf8"));
  const pick = only.filter((a) => a !== "--pbr");
  for (const [name, e] of Object.entries(pman.sets)) {
    if (pick.length && !pick.includes(name)) continue;
    for (const role of ["albedo", "nra"]) {
      const raw = path.join(PW, `pbr_${name}_${role}.rgba`);
      const { width, height } = JSON.parse(fs.readFileSync(raw + ".json", "utf8"));
      const data = new Uint8Array(fs.readFileSync(raw));
      const t0 = Date.now();
      const ktx = await encodeToKTX2(data, {
        isUASTC: true, uastcLDRQualityLevel: 2, needSupercompression: true, enableRDO: true, rdoQualityLevel: role === "albedo" ? 1.0 : 0.5,
        generateMipmap: true, isKTX2File: true, isPerceptual: role === "albedo", isSetKTX2SRGBTransferFunc: role === "albedo",
        imageDecoder: async () => ({ width, height, data }),
      });
      fs.writeFileSync(path.join(OUT, "pbr", `${name}_${role}.ktx2`), ktx);
      e[`${role}_ktx2_bytes`] = ktx.length;
      console.log(`pbr/${name}_${role}.ktx2  ${(ktx.length / 1024).toFixed(0)} KB  ${Date.now() - t0} ms`);
    }
  }
  fs.writeFileSync(ppath, JSON.stringify(pman, null, 1) + "\n");
  process.exit(0);
}

// --ground: the terrain's cover textures (tools/textures/ground_textures.py build: _work/ground_<cover>_<role>.rgba ->
// viewer/materials/textures/ground/<cover>_<role>.ktx2, sizes into ground/ground.json); shipped, so UASTC + RDO
if (args.includes("--ground")) {
  const gpath = path.join(OUT, "ground", "ground.json");
  const gman = JSON.parse(fs.readFileSync(gpath, "utf8"));
  for (const l of gman.layers) {
    for (const role of ["albedo", "nra"]) {
      const raw = path.join(WORK, `ground_${l.cover}_${role}.rgba`);
      const { width, height } = JSON.parse(fs.readFileSync(raw + ".json", "utf8"));
      const data = new Uint8Array(fs.readFileSync(raw));
      const t0 = Date.now();
      const ktx = await encodeToKTX2(data, {
        isUASTC: true, uastcLDRQualityLevel: 2, needSupercompression: true, enableRDO: true, rdoQualityLevel: role === "albedo" ? 1.0 : 0.5,
        generateMipmap: true, isKTX2File: true, isPerceptual: role === "albedo", isSetKTX2SRGBTransferFunc: role === "albedo",
        imageDecoder: async () => ({ width, height, data }),
      });
      fs.writeFileSync(path.join(OUT, "ground", `${l.cover}_${role}.ktx2`), ktx);
      l[`${role}_ktx2_bytes`] = ktx.length;
      console.log(`ground/${l.cover}_${role}.ktx2  ${(ktx.length / 1024).toFixed(0)} KB  ${Date.now() - t0} ms`);
    }
  }
  fs.writeFileSync(gpath, JSON.stringify(gman, null, 1));
  process.exit(0);
}

for (const mat of Object.keys(manifest)) {
  if (only.length && !only.includes(mat)) continue;
  for (const role of ["albedo", "nra"]) {
    const raw = path.join(WORK, `${mat}_${role}.rgba`);
    const { width, height } = JSON.parse(fs.readFileSync(raw + ".json", "utf8"));
    const data = new Uint8Array(fs.readFileSync(raw));
    const t0 = Date.now();
    const ktx = await encodeToKTX2(data, {
      isUASTC: true, uastcLDRQualityLevel: 2, needSupercompression: true, enableRDO: true, rdoQualityLevel: role === "albedo" ? 1.0 : 0.5,
      generateMipmap: true, isKTX2File: true,
      isPerceptual: role === "albedo", isSetKTX2SRGBTransferFunc: role === "albedo",
      imageDecoder: async () => ({ width, height, data }),
    });
    const dst = path.join(OUT, `${mat}_${role}.ktx2`);
    fs.writeFileSync(dst, ktx);
    manifest[mat][`${role}_ktx2_bytes`] = ktx.length;
    console.log(`${mat}_${role}.ktx2  ${(ktx.length / 1024).toFixed(0)} KB  ${Date.now() - t0} ms`);
  }
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
