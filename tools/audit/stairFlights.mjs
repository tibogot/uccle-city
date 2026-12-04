// THE DRAWN STAIR FLIGHTS OF A TRIANGLE SOUP (claude/collide3, rule stairs-climbable; used by tools/audit/walkPassCheck.mjs).
// A tread = a flat, up-facing, rectangular piece (its triangles joined through shared corners within 3 cm of height):
// 0.2-3 m deep (a box's whole top where a flight is built of stacked boxes: the porch steps of Augustin), 0.6-15 m long.
// Two treads are one flight's neighbours when the upper one is 0.08-0.30 m higher, parallel (cos >= 0.97), its middle
// 0.1-0.65 m further along the flight and not off to the side. A flight = a chain of >= 3 treads, or 2 whose lower one is
// within 0.35 m of the ground (a door's two steps). No three.js.

/** the treads of a soup (9 floats a triangle, city frame): { y, cx, cz, dx, dz (the long axis, dx >= 0), len, dep, area } */
export function treads(pos) {
  const T = [];
  for (let t = 0; t < pos.length; t += 9) {
    const ax = pos[t + 3] - pos[t], ay = pos[t + 4] - pos[t + 1], az = pos[t + 5] - pos[t + 2], bx = pos[t + 6] - pos[t], by = pos[t + 7] - pos[t + 1], bz = pos[t + 8] - pos[t + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, L = Math.hypot(nx, ny, nz);
    if (L < 1e-9 || ny / L < 0.97) continue;
    if (Math.max(pos[t + 1], pos[t + 4], pos[t + 7]) - Math.min(pos[t + 1], pos[t + 4], pos[t + 7]) > 0.01) continue;
    T.push(t);
  }
  const P = T.map((_, i) => i), find = (i) => { while (P[i] !== i) i = P[i] = P[P[i]]; return i; };
  const by = new Map(), key = (v) => `${Math.round(pos[v] * 1000)},${Math.round(pos[v + 2] * 1000)}`;
  T.forEach((t, i) => {
    for (const v of [t, t + 3, t + 6]) {
      const k = key(v), L = by.get(k);
      if (!L) { by.set(k, [i]); continue; }
      for (const j of L) if (Math.abs(pos[T[j] + 1] - pos[t + 1]) < 0.03) P[find(i)] = find(j);
      L.push(i);
    }
  });
  const C = new Map();
  T.forEach((t, i) => { const r = find(i); if (!C.has(r)) C.set(r, []); C.get(r).push(t); });
  const out = [];
  for (const tris of C.values()) {
    const xs = [], zs = []; let y = 0, area = 0;
    for (const t of tris) {
      for (const v of [t, t + 3, t + 6]) { xs.push(pos[v]); zs.push(pos[v + 2]); }
      y += pos[t + 1];
      area += Math.abs((pos[t + 3] - pos[t]) * (pos[t + 8] - pos[t + 2]) - (pos[t + 5] - pos[t + 2]) * (pos[t + 6] - pos[t])) / 2;
    }
    y /= tris.length;
    let best = null;                     // the oriented box of least area over the triangles' edge directions
    for (const t of tris) for (const [a, b] of [[0, 3], [3, 6], [6, 0]]) {
      let dx = pos[t + b] - pos[t + a], dz = pos[t + b + 2] - pos[t + a + 2]; const l = Math.hypot(dx, dz);
      if (l < 0.05) continue;
      dx /= l; dz /= l; if (dx < -1e-6 || (Math.abs(dx) <= 1e-6 && dz < 0)) { dx = -dx; dz = -dz; }
      let u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
      for (let i = 0; i < xs.length; i++) { const u = xs[i] * dx + zs[i] * dz, w = -xs[i] * dz + zs[i] * dx; u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, w); w1 = Math.max(w1, w); }
      const len = u1 - u0, dep = w1 - w0;
      if (len >= dep && (!best || len * dep < best.len * best.dep - 1e-6)) best = { dx, dz, len, dep, cu: (u0 + u1) / 2, cw: (w0 + w1) / 2 };
    }
    if (!best || area < 0.8 * best.len * best.dep) continue;          // a rectangle, not an L or a ring
    out.push({ y, cx: best.cu * best.dx - best.cw * best.dz, cz: best.cu * best.dz + best.cw * best.dx, dx: best.dx, dz: best.dz, len: best.len, dep: best.dep, area });
  }
  return out;
}

/** the flights: { treads (bottom to top), ux, uz (the way UP, horizontal unit) }; ground(x, z) -> m */
export function flights(tr, ground) {
  const c = tr.filter((t) => t.dep >= 0.2 && t.dep <= 3 && t.len >= 0.6 && t.len <= 15);
  const link = c.map(() => []), into = new Set();
  for (let i = 0; i < c.length; i++) for (let j = 0; j < c.length; j++) {
    const a = c[i], b = c[j], dy = b.y - a.y;
    if (dy < 0.08 || dy > 0.30 || Math.abs(a.dx * b.dx + a.dz * b.dz) < 0.97) continue;
    const ox = b.cx - a.cx, oz = b.cz - a.cz, along = Math.abs(ox * a.dx + oz * a.dz), across = -ox * a.dz + oz * a.dx;
    if (along > 0.35 * Math.min(a.len, b.len) + 0.05 || Math.abs(across) < 0.1 || Math.abs(across) > 0.65) continue;
    link[i].push([j, Math.sign(across)]); into.add(j);
  }
  const F = [];
  for (let i = 0; i < c.length; i++) {
    if (into.has(i)) continue;                                   // a bottom tread: none below it
    for (const [j0, s] of link[i]) {
      const chain = [i, j0];
      for (let k = j0; ;) { const n = link[k].find(([j, s2]) => s2 === s && !chain.includes(j)); if (!n) break; chain.push(n[0]); k = n[0]; }
      const low = c[i].y - ground(c[i].cx, c[i].cz);
      if (chain.length >= 3 || low < 0.35) { F.push({ treads: chain.map((q) => c[q]), ux: -c[i].dz * s, uz: c[i].dx * s }); break; }
    }
  }
  return F;
}
