// THE LEAF ATLAS (claude/leaves, docs/LEAVES.md): the six real leaf shapes of Uccle's trees drawn by a script (no hand
// work, no photo): textures/leaves/leaf_atlas.png, 4 x 2 tiles of 256 px (viewer/leaves/leafSpecies.js ATLAS):
//   0 London plane (5 lobes, a few big teeth)      1 maple / sycamore (5 pointed lobes, coarse teeth)
//   2 horse chestnut (7 obovate leaflets, double teeth)   3 oak (rounded lobes, auricles, short stalk)
//   4 beech (oval, wavy edge, 8 pairs of straight veins)  5 lime (heart-shaped, fine teeth, lopsided base)
//   6 plane, 3 lobes (an older, curled one)        7 chestnut leaflets (a broken-up fallen leaf)
// Channels (data, not colour: the leaf's colour comes from the species and the date in the shader):
//   R  the blade's light / dark detail (mottling, the areoles between the veins, lighter veins), ~0.75 mean
//   G  the browning order: 1 browns first (margins, the tip, leaf-miner / fungus blotches), 0 last (along the veins)
//   B  the veins (midribs and stalk 1, secondary veins ~0.7)
//   A  the shape, anti-aliased (4 x 4 samples a pixel)
// Leaf space per tile: x right, y up, the stalk at the bottom, the blade in [-0.95, 0.95].
//     node tools/leaves/makeLeafAtlas.mjs        (writes the PNG; deterministic: the same bytes every run)
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const T = 256, COLS = 4, ROWS = 2, W = T * COLS, H = T * ROWS;
const OUT = path.join(ROOT, "textures/leaves/leaf_atlas.png");

// ---------------------------------------------------------------- noise (deterministic value noise)
const hash = (x, y, s = 0) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const fade = (t) => t * t * (3 - 2 * t);
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = fade(x - xi), fy = fade(y - yi);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const fbm = (x, y, s, o = 4) => { let v = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { v += a * vnoise(x * f, y * f, s + i * 17); f *= 2.03; a *= 0.5; } return v / (1 - Math.pow(0.5, o)); };
/** cellular (F2 - F1) for the areoles between the small veins */
function cells(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y); let f1 = 9, f2 = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i + hash(xi + i, yi + j, s), cy = yi + j + hash(xi + i, yi + j, s + 1), d = Math.hypot(x - cx, y - cy);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return f2 - f1;
}
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- a lobe: one blade along an axis
// { ox, oy: where it starts, ang: deg from +y (positive = to the right), len, wid: half-width max / len, pw: where the
//   width peaks (0..1 along), tipE: < 1 pointed .. > 1 blunt, teeth, depth (share of the width a tooth cuts),
//   round: 0 saw teeth .. 1 rounded lobes (oak), veins: secondary vein pairs, vang: their angle to the midrib (deg) }
function lobe(o) { const a = (o.ang || 0) * Math.PI / 180; return { veins: 7, vang: 50, depth: 0.04, teeth: 12, round: 0, tipE: 1, pw: 0.45, baseE: 0.6, ...o, sx: Math.sin(a), cy: Math.cos(a) }; }
/** the lobe at a leaf-space point: { inside margin (m-ish, > 0 inside), t along, b across (signed), vein 0..1 } or null */
function atLobe(L, x, y) {
  const dx = x - L.ox, dy = y - L.oy;
  const along = dx * L.sx + dy * L.cy, across = dx * L.cy - dy * L.sx;
  const t = along / L.len;
  if (t < -0.02 || t > 1.02) return null;
  const tt = clamp01(t);
  // width profile: rises from the base (baseE), peaks at pw, closes to the tip (tipE)
  const k = Math.log(0.5) / Math.log(Math.max(0.05, Math.min(0.95, L.pw)));
  let f = Math.pow(Math.sin(Math.PI * Math.pow(tt, k)), tt < L.pw ? L.baseE : L.tipE);
  if (L.round > 0) {                                   // rounded lobes (oak): the width swings between deep sinuses
    // (each side its own phase and lobe sizes: an oak leaf is never mirror-symmetric)
    const side = across > 0 ? 1 : 0, ph = tt * (L.teeth + side * 0.35) * Math.PI + (L.phase || 0) + side * 0.55;
    const amp = L.round * (0.75 + 0.5 * vnoise(tt * L.teeth * 0.9, side * 7, 5));
    f *= 1 - amp * (1 - Math.pow(Math.abs(Math.sin(ph)), 0.55));
  } else {                                             // teeth pointing to the tip: a saw on the margin
    const u = tt * L.teeth + (across > 0 ? 0 : 0.37);
    const saw = Math.pow(1 - (u - Math.floor(u)), 1.6);
    const dbl = L.double ? 0.45 * Math.pow(1 - ((u * 2) - Math.floor(u * 2)), 1.6) : 0;
    f *= 1 - L.depth * (saw + dbl) * sstep(0.02, 0.15, tt) * (1 - sstep(0.9, 1, tt) * 0.6);
  }
  const w = L.wid * L.len * f;
  const margin = w - Math.abs(across);
  // veins: the midrib (thin toward the tip) and secondary pairs running out toward the tip at vang
  const ab = Math.abs(across);
  const mid = clamp01(1 - ab / (0.012 + 0.016 * (1 - tt))) * (tt < 0.98 ? 1 : 0);
  const cot = 1 / Math.tan(L.vang * Math.PI / 180);
  const c = (along - ab * cot) / (L.len / (L.veins + 0.5));
  const fc = c - Math.round(c);
  const sec = c > 0.3 && c < L.veins + 0.3 && ab < w * 0.93 ? clamp01(1 - Math.abs(fc) * L.len / (L.veins + 0.5) / (0.007 + 0.006 * (1 - ab / Math.max(w, 1e-3)))) * 0.75 : 0;
  return { margin, t: tt, across, len: L.len, w, vein: Math.max(mid, sec) };
}
/** a disc that fills the palm between palmate lobes */
const disc = (cx, cy, r) => ({ disc: true, cx, cy, r });
/** a V notch cut into the blade below (x, y), half-opening k per unit down (the lime's heart base) */
const notch = (x, y, k) => ({ notch: true, x, y, k });
/** a stalk from (x0, y0) down to (x1, y1), width wd */
const stalk = (x0, y0, x1, y1, wd) => ({ stalk: true, x0, y0, x1, y1, wd });

// ---------------------------------------------------------------- the species
const SHAPES = [
  // 0 plane: 5 lobes from a broad palm, few big teeth, a truncate base, long stalk
  { parts: [disc(0, -0.28, 0.36),
    lobe({ ox: 0, oy: -0.36, ang: 0, len: 1.28, wid: 0.34, pw: 0.22, tipE: 0.75, baseE: 0.5, teeth: 3.2, depth: 0.22, veins: 5, vang: 48 }),
    lobe({ ox: 0, oy: -0.36, ang: 50, len: 1.08, wid: 0.33, pw: 0.24, tipE: 0.75, baseE: 0.5, teeth: 3, depth: 0.22, veins: 4, vang: 48 }),
    lobe({ ox: 0, oy: -0.36, ang: -50, len: 1.1, wid: 0.33, pw: 0.24, tipE: 0.75, baseE: 0.5, teeth: 3, depth: 0.22, veins: 4, vang: 48 }),
    lobe({ ox: 0, oy: -0.36, ang: 104, len: 0.5, wid: 0.36, pw: 0.3, tipE: 0.8, teeth: 1.6, depth: 0.2, veins: 2 }),
    lobe({ ox: 0, oy: -0.36, ang: -102, len: 0.48, wid: 0.36, pw: 0.3, tipE: 0.8, teeth: 1.6, depth: 0.2, veins: 2 }),
    stalk(0, -0.36, 0.03, -0.96, 0.028)], blotch: 0.35, edge: 0.6, seed: 11 },
  // 1 maple: 5 pointed lobes, coarse sharp teeth, deep sinuses
  { parts: [disc(0, -0.25, 0.27),
    lobe({ ox: 0, oy: -0.3, ang: 0, len: 1.2, wid: 0.3, pw: 0.42, tipE: 0.55, baseE: 0.7, teeth: 4, depth: 0.26, veins: 5, vang: 55 }),
    lobe({ ox: 0, oy: -0.3, ang: 54, len: 1.06, wid: 0.3, pw: 0.42, tipE: 0.55, baseE: 0.7, teeth: 3.6, depth: 0.26, veins: 4, vang: 55 }),
    lobe({ ox: 0, oy: -0.3, ang: -54, len: 1.06, wid: 0.3, pw: 0.42, tipE: 0.55, baseE: 0.7, teeth: 3.6, depth: 0.26, veins: 4, vang: 55 }),
    lobe({ ox: 0, oy: -0.3, ang: 112, len: 0.56, wid: 0.3, pw: 0.45, tipE: 0.6, teeth: 2, depth: 0.25, veins: 2 }),
    lobe({ ox: 0, oy: -0.3, ang: -112, len: 0.56, wid: 0.3, pw: 0.45, tipE: 0.6, teeth: 2, depth: 0.25, veins: 2 }),
    stalk(0, -0.3, -0.02, -0.97, 0.022)], blotch: 0.15, edge: 0.45, seed: 23 },
  // 2 horse chestnut: 7 obovate leaflets from one point (gaps between them), double teeth
  { parts: [
    ...[[0, 1.0], [33, 0.9], [-33, 0.9], [64, 0.68], [-64, 0.68], [96, 0.42], [-96, 0.42]].map(([a, l]) =>
      lobe({ ox: 0, oy: -0.55, ang: a, len: 1.42 * l, wid: 0.2, pw: 0.7, tipE: 1.25, baseE: 0.85, teeth: 22, depth: 0.05, double: true, veins: 12, vang: 60 })),
    stalk(0, -0.55, 0.02, -0.98, 0.03)], blotch: 0.75, edge: 0.7, seed: 37 },
  // 3 oak: oblong with 5 rounded lobes a side, two auricles at the base, a very short stalk
  { parts: [
    lobe({ ox: 0, oy: -0.72, ang: 0, len: 1.6, wid: 0.36, pw: 0.66, tipE: 1.3, baseE: 0.7, teeth: 5.2, round: 0.48, phase: 0.6, veins: 5, vang: 62 }),
    lobe({ ox: -0.02, oy: -0.7, ang: -70, len: 0.16, wid: 0.5, pw: 0.5, tipE: 1.4, teeth: 1, round: 0.01, veins: 1 }),
    lobe({ ox: 0.02, oy: -0.7, ang: 70, len: 0.15, wid: 0.5, pw: 0.5, tipE: 1.4, teeth: 1, round: 0.01, veins: 1 }),
    stalk(0, -0.72, 0, -0.86, 0.03)], blotch: 0.3, edge: 0.5, seed: 41 },
  // 4 beech: oval, a wavy edge with tiny teeth at the vein ends, 8 pairs of straight parallel veins
  { parts: [
    lobe({ ox: 0, oy: -0.7, ang: 0, len: 1.58, wid: 0.36, pw: 0.42, tipE: 0.8, baseE: 0.55, teeth: 8.5, depth: 0.05, veins: 8, vang: 40 }),
    stalk(0, -0.7, 0.01, -0.92, 0.024)], blotch: 0.2, edge: 0.55, seed: 53 },
  // 5 lime: heart-shaped (the blade runs below the stalk's joint in two rounded lobes, a notch between them, one side a
  //   little lower), a drawn-out tip, fine teeth
  { parts: [
    lobe({ ox: -0.01, oy: -0.86, ang: 2, len: 1.78, wid: 0.43, pw: 0.34, tipE: 0.6, baseE: 0.8, teeth: 34, depth: 0.03, veins: 6, vang: 45 }),
    notch(0, -0.5, 0.7),
    stalk(0, -0.5, 0.03, -0.95, 0.02)], blotch: 0.15, edge: 0.4, seed: 67 },
  // 6 plane, 3 lobes (another tree's form), more browned
  { parts: [disc(0, -0.25, 0.4),
    lobe({ ox: 0, oy: -0.32, ang: 0, len: 1.25, wid: 0.4, pw: 0.25, tipE: 0.8, baseE: 0.5, teeth: 3.4, depth: 0.2, veins: 5, vang: 48 }),
    lobe({ ox: 0, oy: -0.32, ang: 58, len: 1.0, wid: 0.38, pw: 0.25, tipE: 0.8, baseE: 0.5, teeth: 3, depth: 0.2, veins: 4, vang: 48 }),
    lobe({ ox: 0, oy: -0.32, ang: -56, len: 1.02, wid: 0.38, pw: 0.25, tipE: 0.8, baseE: 0.5, teeth: 3, depth: 0.2, veins: 4, vang: 48 }),
    stalk(0, -0.32, -0.04, -0.96, 0.028)], blotch: 0.55, edge: 0.75, seed: 71 },
  // 7 chestnut leaflets: three loose leaflets of a broken-up leaf, each with its own bit of stalk
  { parts: [
    lobe({ ox: -0.1, oy: -0.85, ang: -8, len: 1.7, wid: 0.2, pw: 0.7, tipE: 1.25, baseE: 0.85, teeth: 24, depth: 0.05, double: true, veins: 13, vang: 60 }),
    lobe({ ox: 0.12, oy: -0.7, ang: 28, len: 1.35, wid: 0.2, pw: 0.7, tipE: 1.25, baseE: 0.85, teeth: 20, depth: 0.05, double: true, veins: 11, vang: 60 }),
    lobe({ ox: -0.25, oy: -0.62, ang: -38, len: 1.0, wid: 0.2, pw: 0.7, tipE: 1.25, baseE: 0.85, teeth: 16, depth: 0.05, double: true, veins: 9, vang: 60 }),
    stalk(-0.1, -0.85, -0.12, -0.97, 0.026)], blotch: 0.85, edge: 0.75, seed: 83 },
];

/** one leaf-space sample: { a coverage 0/1, margin (normalised), vein } */
function sample(S, x, y) {
  let best = -1e9, vein = 0, inLen = 1, any = false;
  for (const p of S.parts) if (p.notch && y < p.y && Math.abs(x - p.x) < (p.y - y) * p.k + 0.004) return stalkOnly(S, x, y);
  for (const p of S.parts) {
    if (p.disc) { const m = p.r - Math.hypot(x - p.cx, y - p.cy); if (m > 0) { any = true; best = Math.max(best, m * 0.5); } continue; }
    if (p.stalk) {
      const vx = p.x1 - p.x0, vy = p.y1 - p.y0, L2 = vx * vx + vy * vy, t = clamp01(((x - p.x0) * vx + (y - p.y0) * vy) / L2);
      const d = Math.hypot(x - p.x0 - vx * t, y - p.y0 - vy * t), wd = p.wd * (1 - 0.35 * t);
      if (d < wd) { any = true; vein = Math.max(vein, 1); best = Math.max(best, 0.02); }
      continue;
    }
    const r = atLobe(p, x, y);
    if (r && r.margin > 0) { any = true; if (r.margin / r.len > best) { best = r.margin / r.len; inLen = r.len; } vein = Math.max(vein, r.vein); }
  }
  return { a: any ? 1 : 0, margin: best, vein, len: inLen };
}

/** inside a notch only the stalk is drawn */
function stalkOnly(S, x, y) {
  for (const p of S.parts) if (p.stalk) {
    const vx = p.x1 - p.x0, vy = p.y1 - p.y0, L2 = vx * vx + vy * vy, t = clamp01(((x - p.x0) * vx + (y - p.y0) * vy) / L2);
    if (Math.hypot(x - p.x0 - vx * t, y - p.y0 - vy * t) < p.wd * (1 - 0.35 * t)) return { a: 1, margin: 0.02, vein: 1, len: 1 };
  }
  return { a: 0, margin: -1, vein: 0, len: 1 };
}
const px = new Uint8Array(W * H * 4);
for (let tile = 0; tile < SHAPES.length; tile++) {
  const S = SHAPES[tile], ox = (tile % COLS) * T, oy = Math.floor(tile / COLS) * T;
  for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
    // coverage: 4 x 4 samples
    let cov = 0;
    for (let sj = 0; sj < 4; sj++) for (let si = 0; si < 4; si++) {
      const x = ((i + (si + 0.5) / 4) / T) * 2 - 1, y = 1 - ((j + (sj + 0.5) / 4) / T) * 2;
      cov += sample(S, x, y).a;
    }
    cov /= 16;
    const x = ((i + 0.5) / T) * 2 - 1, y = 1 - ((j + 0.5) / T) * 2;
    const c = sample(S, x, y);
    // detail: fine mottling, the areoles (small cells between the veins), lighter veins, a darker rim
    const n1 = fbm(x * 9 + tile * 5, y * 9, S.seed, 4), n2 = cells(x * 34, y * 34, S.seed + 3);
    const edge = 1 - sstep(0, 0.09, c.margin);
    let R = 0.74 + 0.16 * (n1 - 0.5) + 0.07 * (sstep(0.0, 0.25, n2) - 0.6) + 0.16 * c.vein - 0.06 * edge;
    // browning order: the margin first, the tip, then blotches (leaf miner, fungus spots), the veins last
    const bl = sstep(0.55, 0.8, fbm(x * 4.2 + 3.1 * tile, y * 4.2 - 1.7, S.seed + 9, 3)) * S.blotch;
    const spots = sstep(0.82, 0.92, fbm(x * 16, y * 16, S.seed + 21, 2)) * 0.5;
    let G = 0.18 + S.edge * edge * 0.6 + bl * 0.7 + spots * 0.3 + 0.18 * (n1 - 0.5) + 0.15 * sstep(0.3, 1, y) - 0.25 * c.vein;
    const B = c.vein;
    // outside the shape: a neutral colour (no dark / bright fringe when the GPU filters the edge)
    if (c.a === 0 && cov === 0) { R = 0.74; G = 0.4; }
    const o = ((oy + j) * W + ox + i) * 4;
    px[o] = Math.round(clamp01(R) * 255); px[o + 1] = Math.round(clamp01(G) * 255); px[o + 2] = Math.round(clamp01(B) * 255); px[o + 3] = Math.round(cov * 255);
  }
}

// ---------------------------------------------------------------- PNG (RGBA 8, no filter; zlib from node)
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const t = Buffer.from(type, "ascii"), len = Buffer.alloc(4), cr = Buffer.alloc(4);
  len.writeUInt32BE(data.length); cr.writeUInt32BE(crc(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, cr]);
}
const raw = Buffer.alloc((W * 4 + 1) * H);
for (let j = 0; j < H; j++) { raw[j * (W * 4 + 1)] = 0; Buffer.from(px.buffer, j * W * 4, W * 4).copy(raw, j * (W * 4 + 1) + 1); }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, png);
// coverage per tile (the atlas check: every leaf fills a fair part of its tile, none spills over the border)
const stats = [];
for (let tile = 0; tile < SHAPES.length; tile++) {
  const ox = (tile % COLS) * T, oy = Math.floor(tile / COLS) * T; let s = 0, border = 0;
  for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const a = px[((oy + j) * W + ox + i) * 4 + 3]; s += a / 255; if ((i < 2 || j < 2 || i > T - 3 || j > T - 3) && a > 0) border++; }
  stats.push({ tile, cover: +(s / (T * T)).toFixed(3), border });
}
if (!process.argv.includes("--quiet")) console.log(`leaf atlas ${W} x ${H}: ${OUT} (${(png.length / 1024).toFixed(0)} KB)`, JSON.stringify(stats));
export { stats };

// --preview <file.png>: the atlas tinted as the shader does (mid-autumn: turnA / turnB per leaf half, browning at age
// 0.5, lighter veins) on a grey ground, for a look (docs/leaves/)
const pi = process.argv.indexOf("--preview");
if (pi > 0) {
  const { SPECIES, lin } = await import("../../viewer/leaves/leafSpecies.js");
  const tileSp = [0, 1, 2, 3, 4, 5, 0, 2], ages = [0.15, 0.55];
  const PW = W, PH = H * 2, pv = new Uint8Array(PW * PH * 4);
  const toS = (v) => Math.round(255 * clamp01(v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  for (let row = 0; row < 2; row++) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const o = (j * W + i) * 4, tile = Math.floor(i / T) + Math.floor(j / T) * COLS, sp = SPECIES[tileSp[tile]];
    const R = px[o] / 255, G = px[o + 1] / 255, B = px[o + 2] / 255, A = px[o + 3] / 255;
    const k = ((i % T) / T) < 0.5 ? 0.3 : 0.8, age = ages[row];
    const a = lin(sp.turnA), b = lin(sp.turnB), g = lin(sp.green), d = lin(sp.dead);
    let c = a.map((v, n) => v + (b[n] - v) * k);
    c = c.map((v, n) => v + (g[n] - v) * 0.12 * (1 - age));
    const br = sstep(1 - age - 0.08, 1 - age + 0.08, G);
    c = c.map((v, n) => v + (d[n] - v) * br);
    c = c.map((v, n) => (v + (Math.min(1, v * 1.35 + 0.02) - v) * B * 0.5) * R * 1.32);
    const bg = 0.18, q = ((row * H + j) * PW + i) * 4;
    for (let n = 0; n < 3; n++) pv[q + n] = toS(bg + (c[n] * 0.9 - bg) * A);
    pv[q + 3] = 255;
  }
  const rw = Buffer.alloc((PW * 4 + 1) * PH);
  for (let j = 0; j < PH; j++) { rw[j * (PW * 4 + 1)] = 0; Buffer.from(pv.buffer, j * PW * 4, PW * 4).copy(rw, j * (PW * 4 + 1) + 1); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(PW, 0); ih.writeUInt32BE(PH, 4); ih[8] = 8; ih[9] = 6;
  writeFileSync(process.argv[pi + 1], Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(rw)), chunk("IEND", Buffer.alloc(0))]));
}
