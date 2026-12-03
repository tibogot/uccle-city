// VERTEX NORMALS THAT AGREE WITH THEIR FACES (claude/smallfix2, rule normals-agree-with-faces; ?smallfix2=old = as
// shipped). The v2 falcon's body (models/bird/v2 and v2p: one mesh, tools/blender/falconV2b.py on Hector Bonada's
// download) ships 144 of its 3,639 vertices with a normal more than 60 deg off the faces it belongs to (79 past 90 deg:
// pointing INTO the body), most in a row across the back between the wing roots (bind y ~0.13): under the sun those
// pixels get no direct light, only the blue sky, so the chase camera showed a dark-blue band across the falcon's back in
// both looks (worse in the glide, where the wing bones turn the row further). The cause is the asset: the download's
// custom split normals carried through the bind bake (falconV2b.py step 5, new_from_object(preserve_all_data_layers))
// onto a frame-48 pose they were not authored for. The planned root fix is in that Blender step (recompute those loops'
// normals from the geometry before the export, the falconV2.py Weighted Normal way); until it runs (no Blender while the
// owner works), the loader repairs them once per loaded geometry, here.
//
//   repairNormals(P, N, I, { cos })  P / N: { count, getX/Y/Z(i) } (+ N.setXYZ) or flat arrays; I: index array / getX
//   -> { bad, fixed }: every vertex whose normal is more than acos(cos) off the area-weighted normal of its OWN faces
//   gets the smooth normal of every face at its position (the split copies welded by position), facing its own side.

const getter = (A) => (A.getX ? { n: A.count, x: (i) => A.getX(i), y: (i) => A.getY(i), z: (i) => A.getZ(i) } : { n: A.length / 3, x: (i) => A[i * 3], y: (i) => A[i * 3 + 1], z: (i) => A[i * 3 + 2] });
const idx = (I) => (I.getX ? { n: I.count, at: (k) => I.getX(k) } : { n: I.length, at: (k) => I[k] });

export const REPAIR_COS = 0.5;   // 60 deg: a smooth normal on a 90 deg crease (the beak's edges) is 45 deg off; kept

/** the vertices whose normal is more than acos(cos) off their own faces (and their smooth replacement) */
export function badNormals(P, N, I, cos = REPAIR_COS) {
  const p = getter(P), nn = getter(N), ix = idx(I), V = p.n;
  const key = new Map(), id = new Int32Array(V);
  for (let v = 0; v < V; v++) { const k = `${p.x(v).toFixed(5)},${p.y(v).toFixed(5)},${p.z(v).toFixed(5)}`; let g = key.get(k); if (g === undefined) key.set(k, (g = key.size)); id[v] = g; }
  const weld = new Float64Array(key.size * 3), own = new Float64Array(V * 3);
  for (let t = 0; t + 2 < ix.n; t += 3) {
    const a = ix.at(t), b = ix.at(t + 1), c = ix.at(t + 2);
    const ux = p.x(b) - p.x(a), uy = p.y(b) - p.y(a), uz = p.z(b) - p.z(a), wx = p.x(c) - p.x(a), wy = p.y(c) - p.y(a), wz = p.z(c) - p.z(a);
    const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;   // (area-weighted)
    for (const v of [a, b, c]) { own[v * 3] += fx; own[v * 3 + 1] += fy; own[v * 3 + 2] += fz; weld[id[v] * 3] += fx; weld[id[v] * 3 + 1] += fy; weld[id[v] * 3 + 2] += fz; }
  }
  const out = [];
  for (let v = 0; v < V; v++) {
    const ox = own[v * 3], oy = own[v * 3 + 1], oz = own[v * 3 + 2], lo = Math.hypot(ox, oy, oz);
    if (lo < 1e-14) continue;
    const nx = nn.x(v), ny = nn.y(v), nz = nn.z(v), ln = Math.hypot(nx, ny, nz) || 1;
    const c = (ox * nx + oy * ny + oz * nz) / lo / ln;
    if (c >= cos) continue;
    const wx = weld[id[v] * 3], wy = weld[id[v] * 3 + 1], wz = weld[id[v] * 3 + 2], lw = Math.hypot(wx, wy, wz);
    // the welded smooth normal when it is within acos(cos) of the vertex's own faces (else its own faces' normal)
    const s = lw > 1e-14 && (wx * ox + wy * oy + wz * oz) / lw / lo >= cos ? [wx / lw, wy / lw, wz / lw] : [ox / lo, oy / lo, oz / lo];
    out.push({ v, cos: c, n: s });
  }
  return out;
}

/** repair in place (a three BufferAttribute: setXYZ + needsUpdate; or a flat array) */
export function repairNormals(P, N, I, { cos = REPAIR_COS } = {}) {
  const bad = badNormals(P, N, I, cos);
  for (const { v, n } of bad) {
    if (N.setXYZ) N.setXYZ(v, n[0], n[1], n[2]); else { N[v * 3] = n[0]; N[v * 3 + 1] = n[1]; N[v * 3 + 2] = n[2]; }
  }
  if (bad.length && N.setXYZ) N.needsUpdate = true;
  return { bad: bad.length, past90: bad.filter((b) => b.cos < 0).length };
}

/** a three geometry (its position / normal / index), once: marked so a shared geometry is not walked twice */
export function repairGeometry(g) {
  if (!g || g.userData?.normalsRepaired !== undefined) return g?.userData?.normalsRepaired ?? null;
  const P = g.attributes.position, N = g.attributes.normal, I = g.index;
  const r = P && N && I ? repairNormals(P, N, I) : { bad: 0, past90: 0 };
  g.userData.normalsRepaired = r;
  return r;
}
