// REPLACE ONE PIECE OF THE PACKED CHRISTMAS KIT (claude/xmasfix): the piece's LOD nodes of a trial pack (one piece built
// alone: christmasKit.py --only <piece>, then christmas_pack.mjs --dry <dir>) swapped into models/christmas/christmas.glb
// without re-running the whole kit (the fir's needle cards, the AO of every other piece stay byte for byte as packed).
// The packed GLBs are EXT_meshopt_compression throughout: the compressed views are copied as they are (no decode), the
// fallback buffer's offsets re-laid. The piece as it was goes to its own GLB (--keep-old <file>: the ?xmasfix=old A/B,
// loaded only under that switch), its LOD table / audit rows in christmas.json are replaced by the trial pack's.
//   node tools/christmas/replacePiece.mjs --piece chalet --from <dir> [--keep-old models/christmas/chalet_v1.glb]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (k, d = null) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const PIECE = arg("--piece"), FROM = arg("--from"), KEEP = arg("--keep-old");
if (!PIECE || !FROM) { console.log("usage: --piece <name> --from <dry pack dir> [--keep-old <glb>]"); process.exit(2); }
const KIT = path.join(ROOT, "models/christmas/christmas.glb"), INFO = path.join(ROOT, "models/christmas/christmas.json");

export function readGlb(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file}: not a GLB`);
  let o = 12, G = null, bin = null;
  while (o < b.length) {
    const len = b.readUInt32LE(o), type = b.readUInt32LE(o + 4), chunk = b.subarray(o + 8, o + 8 + len);
    if (type === 0x4e4f534a) G = JSON.parse(chunk.toString("utf8")); else if (type === 0x004e4942) bin = chunk;
    o += 8 + len;
  }
  return { G, bin };
}

/** a GLB of the given nodes of several packed GLBs: [{ src: { G, bin }, nodes: [index], rename: (name) => name }] */
export function writeGlb(parts, generator) {
  const G = { asset: { version: "2.0", generator }, extensionsUsed: ["EXT_meshopt_compression", "KHR_mesh_quantization"],
    extensionsRequired: ["EXT_meshopt_compression", "KHR_mesh_quantization"], scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
  const chunks = []; let off = 0, rawBytes = 0;
  const mats = new Map();
  for (const { src, nodes, rename = (n) => n } of parts) {
    const S = src.G, acc = new Map();
    const copyAccessor = (ai) => {
      if (acc.has(ai)) return acc.get(ai);
      const a = S.accessors[ai], v = S.bufferViews[a.bufferView], e = v.extensions?.EXT_meshopt_compression;
      if (!e || S.buffers[e.buffer].extensions || e.buffer !== 0) throw new Error("a view that is not meshopt-compressed in the GLB's own buffer");
      const bytes = src.bin.subarray(e.byteOffset, e.byteOffset + e.byteLength);
      const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; }
      const ext = { ...e, buffer: 0, byteOffset: off };
      G.bufferViews.push({ ...v, buffer: 1, byteOffset: rawBytes, extensions: { EXT_meshopt_compression: ext } });
      rawBytes += v.byteLength; rawBytes += (4 - (rawBytes % 4)) % 4;
      chunks.push(Buffer.from(bytes)); off += bytes.length;
      G.accessors.push({ ...a, bufferView: G.bufferViews.length - 1 });
      acc.set(ai, G.accessors.length - 1);
      return G.accessors.length - 1;
    };
    const matOf = (mi) => {
      const m = S.materials[mi];
      if (!mats.has(m.name)) { mats.set(m.name, G.materials.length); G.materials.push(m); }
      return mats.get(m.name);
    };
    for (const ni of nodes) {
      const n = S.nodes[ni], me = S.meshes[n.mesh];
      const primitives = me.primitives.map((p) => ({ ...p, attributes: Object.fromEntries(Object.entries(p.attributes).map(([k, ai]) => [k, copyAccessor(ai)])),
        indices: copyAccessor(p.indices), material: matOf(p.material) }));
      G.meshes.push({ name: rename(me.name), primitives });
      G.nodes.push({ name: rename(n.name), mesh: G.meshes.length - 1 });
      G.scenes[0].nodes.push(G.nodes.length - 1);
    }
  }
  const binBuf = Buffer.concat(chunks), binPad = Buffer.alloc((4 - (binBuf.length % 4)) % 4);
  G.buffers.push({ byteLength: binBuf.length + binPad.length }, { byteLength: rawBytes, extensions: { EXT_meshopt_compression: { fallback: true } } });
  let js = Buffer.from(JSON.stringify(G)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + binBuf.length + binPad.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(binBuf.length + binPad.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, jh, js, bh, binBuf, binPad]);
}

const isPiece = (name) => new RegExp(`^${PIECE}_lod\\d$`).test(name);
const kit = readGlb(KIT), dry = readGlb(path.join(FROM, "christmas.glb"));
const order = (src, keep) => src.G.scenes[0].nodes.filter((ni) => keep(src.G.nodes[ni].name));
const others = order(kit, (n) => !isPiece(n)), oldPiece = order(kit, isPiece), newPiece = order(dry, isPiece);
if (newPiece.length !== 3) throw new Error(`the trial pack has ${newPiece.length} ${PIECE} LOD nodes (want 3)`);
const gen = "uccle-city christmas_pack.mjs + tools/christmas/replacePiece.mjs";
fs.writeFileSync(KIT, writeGlb([{ src: kit, nodes: others }, { src: dry, nodes: newPiece }], gen));
if (KEEP && oldPiece.length) fs.writeFileSync(path.resolve(ROOT, KEEP), writeGlb([{ src: kit, nodes: oldPiece }], gen));
// the LOD table, the audit rows, the piece's info and the bytes from the trial pack
const info = JSON.parse(fs.readFileSync(INFO, "utf8")), di = JSON.parse(fs.readFileSync(path.join(FROM, "christmas.json"), "utf8"));
if (KEEP && oldPiece.length) info[`${PIECE}_old`] = { glb: path.basename(KEEP), lods: info.lods[PIECE], note: "the piece before claude/xmasfix (?xmasfix=old)" };
info.lods[PIECE] = di.lods[PIECE];
for (const k of Object.keys(di.audit ?? {})) if (isPiece(k)) info.audit[k] = di.audit[k];
if (di.pieces?.[PIECE]) info.pieces[PIECE] = di.pieces[PIECE];
info.glb_bytes = fs.statSync(KIT).size;
fs.writeFileSync(INFO, JSON.stringify(info, null, 1));
for (const f of fs.existsSync(path.join(FROM, "audit")) ? fs.readdirSync(path.join(FROM, "audit")) : []) if (f.includes(`.${PIECE}_lod`)) fs.copyFileSync(path.join(FROM, "audit", f), path.join(ROOT, "models/christmas/audit", f));
console.log(`${PIECE}: ${oldPiece.length} old LOD nodes out${KEEP ? ` (kept in ${KEEP})` : ""}, ${newPiece.length} new in; ${path.relative(ROOT, KIT)} ${(info.glb_bytes / 1048576).toFixed(2)} MB; LODs ${info.lods[PIECE].lods.map((l) => l.triangles).join(" / ")} triangles`);
