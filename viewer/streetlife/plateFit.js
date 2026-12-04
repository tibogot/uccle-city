// STREET-NAME PLATES ON THEIR MOUNT, ALONG THEIR STREET (claude/nodefix 2026-12-04, rule plate-on-mount-along-street).
// Shared by the bake pass (tools/streetlife/plateFit.mjs), the census (tools/audit/census/plates.mjs) and the viewer
// (?nodefix=old: plateOld puts every plate and post back where the builders left them).
//
// A street-name plate is read from the street it NAMES: its face is parallel to that street's axis where the plate is
// (not to the first piece of the arm at the junction node), and a wall plate looks at it. The builders aimed each plate
// along the arm's first centre-line piece at the junction node (tools/streetlife/build_streetlife.py), and the road pass
// (tools/streetkit/snapProps.mjs) moved post plates out of the lanes without turning them to the street at their new spot.

/** a roads.json doc (data/tiles/<T>/roads.json) -> the named centre-line pieces [{ name, ax, az, bx, bz }] */
export function namedSegments(rd) {
  const N = new Map((rd?.nodes || []).map((n) => [n.id, n]));
  const out = [];
  for (const r of rd?.roads || []) {
    if (!r.meta?.name) continue;
    const pts = [N.get(r.a), ...(r.pts || []), N.get(r.b)].filter(Boolean);
    for (let i = 1; i < pts.length; i++) out.push({ name: r.meta.name, hw: r.meta.highway, ax: pts[i - 1].x, az: pts[i - 1].z, bx: pts[i].x, bz: pts[i].z });
  }
  return out;
}

/** the axis of the street `name` nearest (x, z) within reach: { ux, uz (unit), cx, cz (the nearest centre-line point), d } */
export function streetAxisAt(segs, name, x, z, reach = 40) {
  let best = null;
  for (const g of segs) {
    if (g.name !== name) continue;
    const dx = g.bx - g.ax, dz = g.bz - g.az, L2 = dx * dx + dz * dz;
    if (L2 < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((x - g.ax) * dx + (z - g.az) * dz) / L2));
    const cx = g.ax + dx * t, cz = g.az + dz * t, d = Math.hypot(x - cx, z - cz);
    if (d <= reach && (!best || d < best.d)) { const L = Math.sqrt(L2); best = { ux: dx / L, uz: dz / L, cx, cz, d }; }
  }
  return best;
}

/** the plate's face normal parallel to the street axis a, looking at its centre line from (x, z) (unit; [nx, nz]) */
export function faceToStreet(a, x, z, fallback = null) {
  let nx = -a.uz, nz = a.ux;
  const s = (a.cx - x) * nx + (a.cz - z) * nz;
  if (Math.abs(s) < 1e-6 && fallback) { if (nx * fallback[0] + nz * fallback[1] < 0) { nx = -nx; nz = -nz; } return [nx, nz]; }
  if (s < 0) { nx = -nx; nz = -nz; }
  return [nx, nz];
}

/** ?nodefix=old: the street-life plates and the kit's plate posts as the builders left them. Each item the pass changed
 *  keeps its state before it under `fit0` (plates [x, y, z, nx, nz, mount], posts [x, y, z, yaw]); a plate it dropped
 *  stays in place with `drop: true` (the indices other passes use do not move); a post it added has fit0 = null */
export function plateOld(sl, sk) {
  if (sl?.plates) for (const p of sl.plates) {
    if (p.fit0) { const [x, y, z, nx, nz, mount] = p.fit0; Object.assign(p, { x, y, z, nx, nz, mount }); if (mount === "post") { p.tx = r4(nz); p.tz = r4(-nx); } else { delete p.tx; delete p.tz; } }
    delete p.fit0; delete p.drop;
  }
  if (sk?.posts) {
    sk.posts = sk.posts.filter((q) => q.fit0 !== null);
    for (const q of sk.posts) if (q.fit0) { [q.x, q.y, q.z, q.yaw] = q.fit0; delete q.fit0; }
  }
  return { sl, sk };
}
const r4 = (v) => Math.round(v * 1e4) / 1e4;

/** the plates the city draws (a plate the pass dropped is not; ?nodefix=old: plateOld first) */
export const drawnPlates = (plates) => (plates || []).filter((p) => !p.drop);
