// THE FALCON FLIGHT'S WORKER (the city's fly mode, viewer/falconFlight/cityStream.js): the work that would make a long
// task on the main thread, off it.
//   ridges  the pigeons' roof-ridge roosts round a square: the city's buildings.json + buildings.bin of the tiles
//           there (the same files the tile worker reads), the roof-part edges whose two ends are at the building's top,
//           a point every 1.1 m (as cityWorld.js roosts() in the lab), 1.5 m off the ridge's ends (the chimneys stand
//           there) -> Float32Array [x, y, z, yaw] per point
//   raster  a landmark's height proxy from its own drawn mesh (world-space triangles of its NEAR LOD, round 6; its drawn meshes only): the highest
//           surface per cell (1 m): cell centres inside each triangle (interpolated height) + every triangle edge
//           sampled each half cell (walls, railings, spires: the thin parts), -1e9 where nothing is; with `under`
//           also the LOWEST surface per cell (a bridge's arch: the underside the falcon can fly beneath)
//   trees   a tile's tree crowns as the flight's obstacles: per tree (the city's own placements: viewer/treesStylized.js
//           variant, turn and scale of each LiDAR tree) the crown's ellipsoid (centre, horizontal / vertical radius,
//           from the drawn variant's leaf cards) and the trunk, bucketed on an 8 m grid (each crown in every cell its
//           box touches) -> { T: Float32Array [cx, cz, cy, Rh, Rv, tx, tz, tr] per tree, start, idx, x0, z0, nx, nz, cell }
// No imports: plain module worker.
const near = (x, z, P, R) => Math.hypot(x - P.x, z - P.z) < R;

import { ridgePoints } from "./ridgeScan.js";

async function ridges({ tiles, place, R, lift = 0.02 }) {
  const out = [];
  for (const t of tiles) {
    const [doc, buf] = await Promise.all([fetch(t.json).then((r) => r.json()), fetch(t.bin).then((r) => r.arrayBuffer())]);
    const dv = new DataView(buf), V = dv.getUint32(0, true), T = dv.getUint32(4, true);
    const P = new Float32Array(buf, 8, V * 3), I = new Uint32Array(buf, 8 + V * 12, T * 3);
    ridgePoints(doc, P, I, place, R, new Set(t.hide || []), lift, out);     // (ridgeScan.js: shared with the node checks)
  }
  return new Float32Array(out);
}

function raster({ pos, step = 1, under = false, flat = false, layers = false, extra = null }) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]); top = Math.max(top, pos[i + 1]);
  }
  // (collide3) a layered proxy's solid-only triangles (a collision mesh) widen the raster too
  if (layers && extra) for (let i = 0; i < extra.length; i += 3) { x0 = Math.min(x0, extra[i]); x1 = Math.max(x1, extra[i]); z0 = Math.min(z0, extra[i + 2]); z1 = Math.max(z1, extra[i + 2]); }
  x0 = Math.floor(x0 / step) * step - step; z0 = Math.floor(z0 / step) * step - step;
  const nx = Math.ceil((x1 - x0) / step) + 2, nz = Math.ceil((z1 - z0) / step) + 2;
  const data = new Float32Array(nx * nz).fill(-1e9);
  const low = under ? new Float32Array(nx * nz).fill(1e9) : null;
  const put = (x, z, y) => {
    const i = Math.floor((x - x0) / step), j = Math.floor((z - z0) / step);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return;
    const k = j * nx + i;
    if (data[k] < y) data[k] = y;
    if (low && low[k] > y) low[k] = y;
  };
  for (let t = 0; t + 8 < pos.length; t += 9) {
    const ax = pos[t], ay = pos[t + 1], az = pos[t + 2], bx = pos[t + 3], by = pos[t + 4], bz = pos[t + 5], cx = pos[t + 6], cy = pos[t + 7], cz = pos[t + 8];
    // the edges, every half cell
    for (const [px, py, pz, qx, qy, qz] of [[ax, ay, az, bx, by, bz], [bx, by, bz, cx, cy, cz], [cx, cy, cz, ax, ay, az]]) {
      const n = Math.max(1, Math.ceil(Math.hypot(qx - px, qz - pz) / (step * 0.5)));
      for (let k = 0; k <= n; k++) { const s = k / n; put(px + (qx - px) * s, pz + (qz - pz) * s, py + (qy - py) * s); }    }
    // the inside: cell centres, the plane's height there
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-6) continue;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / step)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / step));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / step)), j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / step));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = x0 + (i + 0.5) * step, pz = z0 + (j + 0.5) * step;
      const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / det, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / det, l3 = 1 - l1 - l2;
      if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
      const y = l1 * ay + l2 * by + l3 * cy, k = j * nx + i;
      if (data[k] < y) data[k] = y;
      if (low && low[k] > y) low[k] = y;
    }
  }
  // (round 6, `flat`) where a landing is true: the drawn top at 5 points of each cell (its centre and 4 at 0.2 / 0.8 of
  // it), the highest triangle over each; a cell is FLAT when all 5 have a top within 3 cm of each other and of the cell's
  // highest point (no edge, spire or railing in it); LAND = a flat cell whose 4 neighbours are flat at its height (no
  // edge within a cell: the falcon's feet ON the drawn top within 3 cm wherever it touches down there)
  let land = null;
  if (flat) {
    const SUB = [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]], sub = new Float32Array(nx * nz * 5).fill(-1e9);
    for (let t = 0; t + 8 < pos.length; t += 9) {
      const ax = pos[t], ay = pos[t + 1], az = pos[t + 2], bx = pos[t + 3], by = pos[t + 4], bz = pos[t + 5], cx = pos[t + 6], cy = pos[t + 7], cz = pos[t + 8];
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-6) continue;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / step)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / step));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / step)), j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / step));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let q = 0; q < 5; q++) {
        const px = x0 + (i + SUB[q][0]) * step, pz = z0 + (j + SUB[q][1]) * step;
        const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / det, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / det, l3 = 1 - l1 - l2;
        if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
        const y = l1 * ay + l2 * by + l3 * cy, k = (j * nx + i) * 5 + q;
        if (sub[k] < y) sub[k] = y;
      }
    }
    const fl = new Uint8Array(nx * nz);
    for (let k = 0; k < nx * nz; k++) {
      let lo = Infinity, hi = -Infinity;
      for (let q = 0; q < 5; q++) { const v = sub[k * 5 + q]; if (v < lo) lo = v; if (v > hi) hi = v; }
      fl[k] = lo > -1e8 && hi - lo < 0.03 && data[k] - hi < 0.03 ? 1 : 0;
    }
    land = new Uint8Array(nx * nz);
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (!fl[k]) continue;
      let ok = 1;
      for (const n of [k - 1, k + 1, k - nx, k + nx]) if (!fl[n] || Math.abs(data[n] - data[k]) > 0.03) ok = 0;
      land[k] = ok;
    }
  }
  // the footprint, dilated by `grow` cells (where the city's roof grid gives way to the model)
  const grow = 2, cover = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (data[j * nx + i] < -1e8) continue;
    for (let dj = -grow; dj <= grow; dj++) for (let di = -grow; di <= grow; di++) {
      const ii = i + di, jj = j + dj;
      if (ii >= 0 && jj >= 0 && ii < nx && jj < nz) cover[jj * nx + ii] = 1;
    }
  }
  // the model's highest cell (the replaced UrbIS envelope's top is read from the roof grid there)
  let hi = 0; for (let k = 1; k < data.length; k++) if (data[k] > data[hi]) hi = k;
  // (claude/collide3, rule falcon-passages-open) `layers`: the SOLID INTERVALS of every cell, so a model with a drawn way
  // in (Stalle's open west door and its nave, the Calevoet underpass's stair wells and corridor) is open where it is
  // drawn open: { start, lo, hi, land } (cityStream.js column() reads them instead of the cell's highest point)
  const lay = layers ? layerCells(pos, extra, x0, z0, nx, nz, step) : null;
  if (lay && extra) for (let k = 1; k < extra.length; k += 3) if (extra[k] > top) top = extra[k];
  return { x0, z0, nx, nz, step, data, cover, low, land, top, lay, hx: x0 + ((hi % nx) + 0.5) * step, hz: z0 + (Math.floor(hi / nx) + 0.5) * step };
}

/** the gap under which two solid pieces of one cell count as one (a slit the bird's 0.35 m radius cannot pass anyway) */
export const LAYER_GAP = 0.3;
/**
 * (claude/collide3) the solid intervals per cell: every triangle is CLIPPED to each cell's column (Sutherland-Hodgman on
 * the 3D triangle against the cell's four side planes: exact, walls included), its clip's lowest / highest point is one
 * piece [lo, hi]; a cell's pieces sorted by lo and merged where the next starts within LAYER_GAP of the current's top.
 * pos: the DRAWN triangles; extra: solid-only triangles (a collision mesh: never a landing). An interval is a landing
 * (land 1) when its top is a DRAWN level piece (its own height range within 3 cm) and each of the 4 neighbour cells has
 * an interval topped within 3 cm of it (no edge in the cell: rule falcon-land-drawn).
 */
function layerCells(pos, extra, x0, z0, nx, nz, step) {
  const N = nx * nz, cells = new Array(N);
  const P = new Float64Array(30), Q = new Float64Array(30);
  const clip = (src, n, ax, sgn, c, dst) => {        // keep sgn * (p[ax] - c) >= 0
    let m = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ai = i * 3, aj = j * 3;
      const di = sgn * (src[ai + ax] - c), dj = sgn * (src[aj + ax] - c);
      if (di >= 0) { dst[m * 3] = src[ai]; dst[m * 3 + 1] = src[ai + 1]; dst[m * 3 + 2] = src[ai + 2]; m++; }
      if ((di >= 0) !== (dj >= 0)) { const t = di / (di - dj); for (let a = 0; a < 3; a++) dst[m * 3 + a] = src[ai + a] + (src[aj + a] - src[ai + a]) * t; m++; }
    }
    return m;
  };
  const add = (arr, drawn) => {
    for (let t = 0; t + 8 < arr.length; t += 9) {
      const ax = arr[t], az = arr[t + 2], bx = arr[t + 3], bz = arr[t + 5], cx = arr[t + 6], cz = arr[t + 8];
      const level = Math.max(arr[t + 1], arr[t + 4], arr[t + 7]) - Math.min(arr[t + 1], arr[t + 4], arr[t + 7]) < 0.03;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / step)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / step));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / step)), j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / step));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        for (let a = 0; a < 9; a++) P[a] = arr[t + a];
        const xa = x0 + i * step, za = z0 + j * step;
        let n = clip(P, 3, 0, 1, xa, Q); if (n < 3) continue;
        n = clip(Q, n, 0, -1, xa + step, P); if (n < 3) continue;
        n = clip(P, n, 2, 1, za, Q); if (n < 3) continue;
        n = clip(Q, n, 2, -1, za + step, P); if (n < 3) continue;
        let lo = Infinity, hi = -Infinity;
        for (let v = 0; v < n; v++) { const y = P[v * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
        (cells[j * nx + i] ??= []).push(lo, hi, drawn && level ? 1 : 0);
      }
    }
  };
  add(pos, true);
  if (extra?.length) add(extra, false);
  const start = new Uint32Array(N + 1), LO = [], HI = [], FLAT = [];
  for (let k = 0; k < N; k++) {
    start[k] = LO.length;
    const c = cells[k]; if (!c) continue;
    const ord = []; for (let q = 0; q < c.length; q += 3) ord.push(q);
    ord.sort((a, b) => c[a] - c[b]);
    let lo = c[ord[0]], hi = c[ord[0] + 1], flat = c[ord[0] + 2];
    for (let s = 1; s <= ord.length; s++) {
      const q = ord[s];
      if (s < ord.length && c[q] <= hi + LAYER_GAP) {
        if (c[q + 1] > hi + 0.03) { hi = c[q + 1]; flat = c[q + 2]; }
        else if (c[q + 1] > hi - 0.03) { if (!c[q + 2]) flat = 0; else if (c[q + 1] > hi) hi = c[q + 1]; }   // a steep / undrawn piece at the top: no landing
        continue;
      }
      LO.push(lo); HI.push(hi); FLAT.push(flat);
      if (s < ord.length) { lo = c[q]; hi = c[q + 1]; flat = c[q + 2]; }
    }
  }
  start[N] = LO.length;
  const lo = Float32Array.from(LO), hi = Float32Array.from(HI), land = new Uint8Array(LO.length);
  const topNear = (k, y) => { for (let q = start[k]; q < start[k + 1]; q++) if (Math.abs(hi[q] - y) < 0.03) return true; return false; };
  for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const k = j * nx + i;
    for (let q = start[k]; q < start[k + 1]; q++) if (FLAT[q] && topNear(k - 1, hi[q]) && topNear(k + 1, hi[q]) && topNear(k - nx, hi[q]) && topNear(k + nx, hi[q])) land[q] = 1;
  }
  return { start, lo, hi, land };
}

// the vendor's variant per tree index (vendor/stylized-trees: rng(i * 7919 + 13) -> floor(x * variants))
const variantOf = (i, n) => { let s = (i * 7919 + 13) >>> 0; s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); };
// viewer/treesStylized.js's turn per tree (hash(z, x, 2) * 2 pi)
const hash = (x, z, k) => { const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };

/** pts: [x, z, ground, height] per tree (the tile's drawn order); V: [cx, cz, cy, Rh, Rv, trunkR] per variant at scale 1
 *  (crown centre relative to the trunk foot, unturned); H: the species' natural height (scale = clamp(h / H, 0.3, 1.8)) */
function trees({ pts, V, nVar, H, cell = 8, x0, z0, x1, z1 }) {
  const n = pts.length / 4, T = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) {
    const x = pts[i * 4], z = pts[i * 4 + 1], gy = pts[i * 4 + 2] - 0.25, h = Math.max(3, pts[i * 4 + 3]);
    const v = variantOf(i, nVar) * 6, s = Math.min(1.8, Math.max(0.3, h / H)), rot = hash(z, x, 2) * Math.PI * 2;
    const c = Math.cos(rot), sn = Math.sin(rot), lx = V[v] * s, lz = V[v + 1] * s;
    // makeRotationY(rot): local (x, z) -> (x cos + z sin, -x sin + z cos)
    T.set([x + lx * c + lz * sn, z - lx * sn + lz * c, gy + V[v + 2] * s, V[v + 3] * s, V[v + 4] * s, x, z, V[v + 5] * s], i * 8);
  }
  const nx = Math.max(1, Math.ceil((x1 - x0) / cell) + 2), nz = Math.max(1, Math.ceil((z1 - z0) / cell) + 2), gx0 = x0 - cell, gz0 = z0 - cell;
  const cnt = new Uint32Array(nx * nz + 1);
  const each = (i, fn) => {
    const cx = T[i * 8], cz = T[i * 8 + 1], R = T[i * 8 + 3];
    const i0 = Math.max(0, Math.floor((Math.min(cx - R, T[i * 8 + 5]) - gx0) / cell)), i1 = Math.min(nx - 1, Math.floor((Math.max(cx + R, T[i * 8 + 5]) - gx0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(cz - R, T[i * 8 + 6]) - gz0) / cell)), j1 = Math.min(nz - 1, Math.floor((Math.max(cz + R, T[i * 8 + 6]) - gz0) / cell));
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) fn(j * nx + k);
  };
  for (let i = 0; i < n; i++) each(i, (q) => cnt[q + 1]++);
  for (let q = 0; q < nx * nz; q++) cnt[q + 1] += cnt[q];
  const idx = new Uint32Array(cnt[nx * nz]), fill = cnt.slice(0, nx * nz);
  for (let i = 0; i < n; i++) each(i, (q) => { idx[fill[q]++] = i; });
  return { T, start: cnt, idx, x0: gx0, z0: gz0, nx, nz, cell, n };
}

self.onmessage = async (e) => {
  const { id, kind } = e.data;
  try {
    if (kind === "ridges") { const r = await ridges(e.data); self.postMessage({ id, r }, [r.buffer]); }
    else if (kind === "raster") { const r = raster(e.data); self.postMessage({ id, r }, [r.data.buffer, r.cover.buffer, ...(r.low ? [r.low.buffer] : []), ...(r.land ? [r.land.buffer] : []), ...(r.lay ? [r.lay.start.buffer, r.lay.lo.buffer, r.lay.hi.buffer, r.lay.land.buffer] : [])]); }
    else if (kind === "trees") { const r = trees(e.data); self.postMessage({ id, r }, [r.T.buffer, r.start.buffer, r.idx.buffer]); }
    else throw new Error(`unknown job ${kind}`);
  } catch (err) { self.postMessage({ id, error: err.message }); }
};

// (the node checks use the same jobs: tools/falconRingsTest.mjs)
export { trees, raster };
