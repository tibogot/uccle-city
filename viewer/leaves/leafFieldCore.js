// THE LEAF FIELD (claude/leaves, docs/LEAVES.md; pure JS: the field worker, the bike lab and the gate's check run it):
// where fallen leaves lie, from what the ground looks like from above. Input: a camera-centred height grid (the city: the
// overhead map's topmost-solid heights H, its carriageway cells and the terrain under them; the lab: its test ground),
// the crowns near the window (x, z, radius, species) and the scripted pile spots. Output (an RGBA8 texture, half the
// input's resolution, bilinear-read by the leaves' compute pass) + the piles:
//   R density 0..1     how many of a cell's candidate leaves lie there
//   G species          the nearest crown's leaf species (viewer/leaves/leafSpecies.js index x 32)
//   B shelter          under a crown 1 (the litter is fresher there)
//   A gutter weight    1 at a step's foot (kerb face, wall, step, trunk): leaves pile up and overlap there
// The rules (owner 2026-11-17 / 24): more in gutters, along kerbs, against walls and under trees; fewer on the
// carriageway (swept, blown off by the traffic); none on roofs, cars, copings or indoors (only cells at the terrain's
// level are ground: the overhead map sees roofs, not the rooms under them); fewer far from any tree.
// No saw-tooth (rule no-saw-tooth-terrain): the gutter band comes from an EXACT distance to the step cells (not a raster
// mask), the result is box-filtered and blurred, and the leaves' pass reads it bilinear: no cell edge shows.

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const hash2 = (x, y, s) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** exact squared Euclidean distance (cells^2) to the nearest seed cell (Felzenszwalb + Huttenlocher, separable) */
export function edt2(seed, N) {
  const INF = 1e12, f = new Float64Array(N), d = new Float64Array(N), v = new Int32Array(N), zz = new Float64Array(N + 1);
  const g = new Float64Array(N * N);
  for (let o = 0; o < N * N; o++) g[o] = seed[o] ? 0 : INF;
  const pass = (base, stride) => {
    for (let q = 0; q < N; q++) f[q] = g[base + q * stride];
    let k = 0; v[0] = 0; zz[0] = -INF; zz[1] = INF;
    for (let q = 1; q < N; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= zz[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; zz[k] = s; zz[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < N; q++) { while (zz[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
    for (let q = 0; q < N; q++) g[base + q * stride] = d[q];
  };
  for (let i = 0; i < N; i++) pass(i, N);
  for (let j = 0; j < N; j++) pass(j * N, 1);
  return g;
}

/** [1 4 6 4 1] / 16 separable blur, `it` times, in place (clamped edges) */
function blur5(a, N, it) {
  const t = new Float32Array(N * N), W = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16];
  for (let k = 0; k < it; k++) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0; for (let d = -2; d <= 2; d++) s += W[d + 2] * a[j * N + Math.min(N - 1, Math.max(0, i + d))]; t[j * N + i] = s; }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0; for (let d = -2; d <= 2; d++) s += W[d + 2] * t[Math.min(N - 1, Math.max(0, j + d)) * N + i]; a[j * N + i] = s; }
  }
}

export const FIELD = {
  gutter: 0.36,          // m: the gutter / wall-foot band's e-folding width
  step: 0.07,            // m: a neighbour this much higher makes a step's foot (kerbs are 0.10-0.15)
  groundTol: 0.75,       // m: a cell within this of the terrain is ground (sidewalks, steps, setts), higher = roof / car / coping
  open: 0.4,             // density on open paving / lawn near trees
  road: 0.035,           // density on the carriageway away from its kerbs (swept)
  crown: 0.7,           // + under a crown
  treeReach: 30,         // m: past this from the nearest crown's edge the litter thins to `far`
  far: 0.16,
  pileGrid: 7,           // m: one pile candidate per cell of this world grid
  pileShare: 0.5,        // the share of good candidates that hold a pile
  maxPiles: 16,
  blurE: 2,              // the gutter weight blur passes (0: the raster distance, stair-steps: the sawtooth row's --old)
  patch: 1,              // the drifts' noise (0: none, the sawtooth row's straight kerb)
};

/**
 * job = { N (input cells a side), cell (m), origin: [x0, z0], H: Float32Array N*N (top solid y; < -1e3 none),
 *   road: Uint8Array | null, terrain: { n, cell, data: Float32Array } | null (null: every cell is ground: the lab),
 *   trees: Float32Array [x, z, r, species, ...], spots: [[x, z, r, h], ...] scripted piles }
 * -> { res, data: Uint8Array res*res*4 (res = N / 2), piles: [[x, z, r, h, species], ...], ms }
 */
export function computeLeafField(job) {
  const t0 = Date.now();
  const { N, cell, origin: [x0, z0], H, road = null, terrain = null, trees = new Float32Array(0), spots = [] } = job;
  const F = { ...FIELD, ...(job.params || {}) };
  const ground = new Uint8Array(N * N), foot = new Uint8Array(N * N);
  const T = terrain ? (x, z) => {
    const n = terrain.n, u = Math.min(n - 1.001, Math.max(0, (x - x0) / terrain.cell)), v = Math.min(n - 1.001, Math.max(0, (z - z0) / terrain.cell));
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, d = terrain.data;
    return (d[j * n + i] * (1 - fu) + d[j * n + i + 1] * fu) * (1 - fv) + (d[(j + 1) * n + i] * (1 - fu) + d[(j + 1) * n + i + 1] * fu) * fv;
  } : null;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i, h = H[o];
    if (!(h > -1e3)) continue;
    if (T) { const t = T(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell); if (Math.abs(h - t) > F.groundTol) continue; }
    ground[o] = 1;
  }
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const o = j * N + i; if (!ground[o]) continue;
    const h = H[o] + F.step;
    if (H[o - 1] > h || H[o + 1] > h || H[o - N] > h || H[o + N] > h) foot[o] = 1;
  }
  const dF = edt2(foot, N);
  // the crowns: distance to the nearest crown's edge and its species, on a coarse grid (1 m), bilinear for density
  const CG = Math.max(8, Math.round(N * cell)), cgc = (N * cell) / CG;
  const tD = new Float32Array(CG * CG).fill(1e4), tS = new Int8Array(CG * CG).fill(-1);
  for (let j = 0; j < CG; j++) for (let i = 0; i < CG; i++) {
    const x = x0 + (i + 0.5) * cgc, z = z0 + (j + 0.5) * cgc;
    let best = 1e4, bs = -1, bestRaw = 1e4;
    for (let k = 0; k < trees.length; k += 4) {
      const d = Math.hypot(x - trees[k], z - trees[k + 1]) - trees[k + 2];
      if (d < best) best = d;
      // the species: the nearest crown by its edge, the labelled-nothing crowns (species -1, a conifer) drop none
      const ds = d / Math.max(1, trees[k + 2] * 0.5);
      if (trees[k + 3] >= 0 && ds < bestRaw) { bestRaw = ds; bs = trees[k + 3]; }
    }
    tD[j * CG + i] = best; tS[j * CG + i] = bs;
  }
  const crownAt = (x, z) => {
    const u = Math.min(CG - 1.001, Math.max(0, (x - x0) / cgc - 0.5)), v = Math.min(CG - 1.001, Math.max(0, (z - z0) / cgc - 0.5));
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    return (tD[j * CG + i] * (1 - fu) + tD[j * CG + i + 1] * fu) * (1 - fv) + (tD[(j + 1) * CG + i] * (1 - fu) + tD[(j + 1) * CG + i + 1] * fu) * fv;
  };
  const dens = new Float32Array(N * N), gut = new Float32Array(N * N), shel = new Float32Array(N * N);
  // the gutter weight from the exact distance, blurred [1 4 6 4 1] x 2 (~1.4 cells): the foot cells are a raster
  // staircase along a diagonal kerb; the blur leaves its straight line (the sawtooth row measures it)
  const eg = new Float32Array(N * N);
  for (let o = 0; o < N * N; o++) eg[o] = Math.exp(-Math.max(0, Math.sqrt(dF[o]) * cell - 0.03) / F.gutter);
  blur5(eg, N, F.blurE);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i; if (!ground[o]) continue;
    const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
    const e = eg[o];
    const dc = crownAt(x, z), under = sstep(1.5, -1.0, dc);
    const near = F.far + (1 - F.far) * sstep(F.treeReach, 4, dc);
    const isRoad = road && road[o];
    let b = isRoad ? F.road + 0.95 * e : F.open + 0.8 * e;
    b += under * (isRoad ? 0.08 : F.crown);
    // patches: leaves blow into drifts (world-anchored: the same where the window moves)
    const patch = 1 + F.patch * (-0.38 + 0.65 * vnoise(x / 3.1, z / 3.1, 7) + 0.25 * (vnoise(x / 0.9, z / 0.9, 9) - 0.5));
    // steep ground (a bank, a ramp: > ~30 deg) sheds its leaves: the slope from the neighbours that are not across a step
    let slope = 0;
    if (i > 0 && j > 0 && i < N - 1 && j < N - 1) {
      const g = (a, c) => (Math.abs(a - c) < 0.25 + 2 * cell ? (a - c) / (2 * cell) : 0);
      slope = Math.hypot(g(H[o + 1], H[o - 1]), g(H[o + N], H[o - N]));
    }
    dens[o] = clamp01(b * near * patch) * sstep(0.85, 0.5, slope);
    gut[o] = e; shel[o] = under;
  }
  // box 2 x 2 -> res, then a [1 2 1] blur (no cell edge reaches the leaves)
  const R = N >> 1, out = new Uint8Array(R * R * 4), tmp = new Float32Array(R * R * 3);
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
    const a = (2 * j) * N + 2 * i, q = (j * R + i) * 3;
    tmp[q] = (dens[a] + dens[a + 1] + dens[a + N] + dens[a + N + 1]) / 4;
    tmp[q + 1] = (shel[a] + shel[a + 1] + shel[a + N] + shel[a + N + 1]) / 4;
    tmp[q + 2] = (gut[a] + gut[a + 1] + gut[a + N] + gut[a + N + 1]) / 4;
  }
  const blur = new Float32Array(R * R * 3), Wk = [0.25, 0.5, 0.25];
  for (let pass = 0; pass < 2; pass++) {
    const src = pass === 0 ? tmp : blur, dst = pass === 0 ? blur : tmp;
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let d = -1; d <= 1; d++) {
        const ii = pass === 0 ? Math.min(R - 1, Math.max(0, i + d)) : i, jj = pass === 0 ? j : Math.min(R - 1, Math.max(0, j + d));
        s += Wk[d + 1] * src[(jj * R + ii) * 3 + c];
      }
      dst[(j * R + i) * 3 + c] = s;
    }
  }
  const rc = cell * 2;
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
    const q = (j * R + i) * 3, o = (j * R + i) * 4;
    const x = x0 + (i + 0.5) * rc, z = z0 + (j + 0.5) * rc;
    const ci = Math.min(CG - 1, Math.max(0, Math.floor((x - x0) / cgc))), cj = Math.min(CG - 1, Math.max(0, Math.floor((z - z0) / cgc)));
    out[o] = Math.round(clamp01(tmp[q]) * 255);
    out[o + 1] = Math.max(0, tS[cj * CG + ci]) * 32;
    out[o + 2] = Math.round(clamp01(tmp[q + 1]) * 255);
    out[o + 3] = Math.round(clamp01(tmp[q + 2]) * 255);
  }
  // ---- piles: a candidate per world grid cell, kept where leaves gather (a gutter, a wall foot or under a crown, on
  // ground, not mid-carriageway); stable (world-anchored hashes: the same piles whenever the window comes back)
  const piles = [];
  const G = F.pileGrid, gi0 = Math.floor(x0 / G), gi1 = Math.floor((x0 + N * cell) / G), gj0 = Math.floor(z0 / G), gj1 = Math.floor((z0 + N * cell) / G);
  const at = (x, z) => { const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell); return i < 2 || j < 2 || i >= N - 2 || j >= N - 2 ? -1 : j * N + i; };
  for (let gj = gj0; gj <= gj1; gj++) for (let gi = gi0; gi <= gi1; gi++) {
    // the best of 24 hashed spots in the grid cell: where the wind leaves them (a gutter, a wall foot, under a crown)
    let x = 0, z = 0, score = 0;
    for (let s = 0; s < 24; s++) {
      const cx = (gi + 0.1 + 0.8 * hash2(gi, gj, 31 + s * 2)) * G, cz = (gj + 0.1 + 0.8 * hash2(gi, gj, 32 + s * 2)) * G;
      const o = at(cx, cz); if (o < 0 || !ground[o]) continue;
      const isRoad = road && road[o];
      if (isRoad && gut[o] < 0.55) continue;                     // not in the traffic's path
      const sc = Math.max(gut[o] * 0.9, shel[o] * 0.8) * (F.far + (1 - F.far) * sstep(F.treeReach * 0.6, 3, crownAt(cx, cz)));
      if (sc > score) { score = sc; x = cx; z = cz; }
    }
    if (score < 0.35 || hash2(gi, gj, 41) > F.pileShare * score / 0.9) continue;
    // the pile's foot clear of the step: not on a kerb top / against a wall on the high side (the cell itself is a foot or
    // near one: ok); its radius / height by a hash
    const r = 0.5 + 0.55 * hash2(gi, gj, 43), h = 0.12 + 0.16 * hash2(gi, gj, 47);
    const ci = Math.min(CG - 1, Math.max(0, Math.floor((x - x0) / cgc))), cj = Math.min(CG - 1, Math.max(0, Math.floor((z - z0) / cgc)));
    piles.push([+x.toFixed(2), +z.toFixed(2), +r.toFixed(2), +h.toFixed(2), Math.max(0, tS[cj * CG + ci])]);
  }
  // the scripted spots (data/leaves/piles.json: the parks' raked piles, tools/leaves/buildPiles.mjs) lie where leaves lie
  // too (claude/leafz, rule park-leaf-piles): on ground (no roof / car top / bench), off the carriageway, not on a bank
  // the field sheds (its slope weight), as the field's own piles. job.spotsAsIs (?leafz=old's field): unchecked
  for (const s of spots) {
    const o = at(s[0], s[1]); if (o < 0) continue;
    if (!job.spotsAsIs) {
      if (!ground[o] || (road && road[o])) continue;
      const i = o % N, j = (o - i) / N, g = (a, c) => (Math.abs(a - c) < 0.25 + 2 * cell ? (a - c) / (2 * cell) : 0);
      if (Math.hypot(g(H[o + 1], H[o - 1]), g(H[o + N], H[o - N])) > 0.7 || !(i > 1 && j > 1)) continue;   // > 35 deg
    }
    const ci = Math.min(CG - 1, Math.max(0, Math.floor((s[0] - x0) / cgc))), cj = Math.min(CG - 1, Math.max(0, Math.floor((s[1] - z0) / cgc)));
    piles.push([s[0], s[1], s[2], s[3], s[4] ?? Math.max(0, tS[cj * CG + ci]), 1]);
  }
  const cx = x0 + N * cell / 2, cz = z0 + N * cell / 2;
  // scripted spots first, then the nearest
  piles.sort((a, b) => (b[5] ?? 0) - (a[5] ?? 0) || Math.hypot(a[0] - cx, a[1] - cz) - Math.hypot(b[0] - cx, b[1] - cz));
  return { res: R, data: out, piles: piles.slice(0, F.maxPiles).map((p) => p.slice(0, 5)), ms: Date.now() - t0 };
}
