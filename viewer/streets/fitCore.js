// THE MEASURED STREET'S PURE PART (no three.js: the tile audits run it in node, tools/audit/): the class raster, the kerb
// lines, lamp and parked-car placement. viewer/streetFit.js re-exports it (and adds the bollards' mesh).
import { RAISE, SURF_CLASS } from "../surfaces.js";

export const CARRIAGE = new Set([SURF_CLASS.roadway, SURF_CLASS.tramRoad, SURF_CLASS.parking]);
const LAMP_RAMP_OLD = typeof location !== "undefined" && /[?&]lampramp=old(&|$)/.test(location.search);
const DRIVERAMP_OLD = typeof location !== "undefined" && /[?&]driveramp=old(&|$)/.test(location.search);

export function streetFit(data) {
  const g = data.grid;
  const classAt = (x, z) => {
    const i = Math.floor((x - g.x0) / g.step), j = Math.floor((z - g.z0) / g.step);
    return i >= 0 && j >= 0 && i < g.nx && j < g.nz ? g.data[j * g.nx + i] - 1 : -1;
  };
  const lift = (x, z) => { const c = classAt(x, z); return c >= 0 ? RAISE[c] : 0; };
  // kerb segments in an 8 m grid
  const segs = new Map(), key = (i, j) => (i + 4096) * 8192 + (j + 4096);
  for (const l of data.kerbs || []) for (let k = 1; k < l.length; k++) {
    const [ax, az] = l[k - 1], [bx, bz] = l[k];
    for (let i = Math.floor(Math.min(ax, bx) / 8); i <= Math.floor(Math.max(ax, bx) / 8); i++)
      for (let j = Math.floor(Math.min(az, bz) / 8); j <= Math.floor(Math.max(az, bz) / 8); j++) {
        const kk = key(i, j);
        if (!segs.has(kk)) segs.set(kk, []);
        segs.get(kk).push([ax, az, bx, bz]);
      }
  }
  /** nearest kerb point within r: { x, z, tx, tz (tangent), lx, lz (normal to the raised side), d } */
  const nearKerb = (x, z, r = 8) => {
    let best = null, bd = r * r;
    const i0 = Math.floor(x / 8), j0 = Math.floor(z / 8), n = Math.ceil(r / 8);
    for (let di = -n; di <= n; di++) for (let dj = -n; dj <= n; dj++) for (const [ax, az, bx, bz] of segs.get(key(i0 + di, j0 + dj)) || []) {
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-12, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const px = ax + dx * t, pz = az + dz * t, d2 = (x - px) ** 2 + (z - pz) ** 2;
      if (d2 < bd) { bd = d2; const L = Math.sqrt(l2); best = { x: px, z: pz, tx: dx / L, tz: dz / L, lx: -dz / L, lz: dx / L, d: Math.sqrt(d2) }; }
    }
    return best;
  };

  /** lamps.js site {x, z, yaw}: onto the sidewalk 0.5 m behind the nearest kerb, the arm (local -z) toward the
   *  road; null if there is no raised surface there */
  const placeLamp = (s) => {
    const k = nearKerb(s.x, s.z, 10);
    if (!k) return null;
    // (claude/kerbs, rule drive-drops-kerb: never on a dropped kerb (a drive's or a crossing's way in: a lamp there stood
    // in the drive, and 0.5 m off the kerb the moto test's Kauwberg line hit it); slid along the kerb clear of it, up to
    // 3 m, else no lamp; ?lampramp=old: as before)
    const ok = (c) => RAISE[c] > 0 && (LAMP_RAMP_OLD || c !== SURF_CLASS.ramp);
    for (const back of [0.5, 0.35, 0.7]) {
      const x = k.x + k.lx * back, z = k.z + k.lz * back;
      if (ok(classAt(x, z))) return { ...s, x, z, yaw: Math.atan2(k.lx, k.lz) };     // lamps.js: yaw = atan2(n) with n from the road to the lamp
    }
    if (RAISE[classAt(k.x + k.lx * 0.5, k.z + k.lz * 0.5)] > 0) for (const t of [1, -1, 2, -2, 3, -3]) {
      const k2 = nearKerb(k.x + k.tx * t, k.z + k.tz * t, 1.5); if (!k2) continue;
      const x = k2.x + k2.lx * 0.5, z = k2.z + k2.lz * 0.5;
      if (ok(classAt(x, z))) return { ...s, x, z, yaw: Math.atan2(k2.lx, k2.lz) };
    }
    return null;
  };

  /** cars.js candidate: against the nearest kerb (1.05 m out into the roadway, along the kerb, the way it was
   *  facing); null unless the whole car stands on carriageway */
  const placeCar = (x0, z0, yaw0) => {
    const k = nearKerb(x0, z0, 6);
    if (!k) return null;
    const x = k.x - k.lx * 1.05, z = k.z - k.lz * 1.05;
    // cars.js yaw: local +x along (cos yaw, -sin yaw)
    let fx = k.tx, fz = k.tz;
    if (fx * Math.cos(yaw0) + fz * -Math.sin(yaw0) < 0) { fx = -fx; fz = -fz; }
    for (const [a, b] of [[2.1, 0.85], [2.1, -0.85], [-2.1, 0.85], [-2.1, -0.85], [0, 0]]) {
      const px = x + fx * a + -fz * b, pz = z + fz * a + fx * b;
      if (!CARRIAGE.has(classAt(px, pz))) return null;
    }
    return { x, z, yaw: Math.atan2(-fz, fx) };
  };
  // a garden drive's dropped kerb (surfaceData.driveRamps, rings with bounding boxes): true when the class raster's
  // ramp CELL at (x, z) is one: the cell's centre (where the raster sampled it) inside a garden ramp or within
  // DR_TOL of its ring. (claude/kerbs round 5: the probe point itself was tested; a parking probe 1.2 m behind the kerb
  // in a ramp cell whose centre is inside the 1 m deep ramp fell just outside the polygon and read as an UrbIS
  // driveway: 10-37 parked cars per tile moved or went (E5 37, C8 25, E4 23) and the lanes, which keep clear of them,
  // re-fitted along whole streets. ?driveramp=old: the point as before)
  const DR_TOL = 0.25;
  const DR = (data.driveRamps || []).map((r) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { r, x0: x0 - DR_TOL, x1: x1 + DR_TOL, z0: z0 - DR_TOL, z1: z1 + DR_TOL }; });
  const inRamp = (d, x, z) => {
    if (x < d.x0 || x > d.x1 || z < d.z0 || z > d.z1) return false;
    let c = false, m = Infinity; const r = d.r;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, zi] = r[i], [xj, zj] = r[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
      const dx = xj - xi, dz = zj - zi, t = Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / (dx * dx + dz * dz || 1e-12)));
      m = Math.min(m, (x - xi - dx * t) ** 2 + (z - zi - dz * t) ** 2);
    }
    return c || (!DRIVERAMP_OLD && m <= DR_TOL * DR_TOL);
  };
  const gardenRamp = (x, z) => {
    if (!DR.length) return false;
    if (!DRIVERAMP_OLD && g) { x = g.x0 + (Math.floor((x - g.x0) / g.step) + 0.5) * g.step; z = g.z0 + (Math.floor((z - g.z0) / g.step) + 0.5) * g.step; }
    return DR.some((d) => inRamp(d, x, z));
  };
  return { classAt, lift, nearKerb, placeLamp, placeCar, gardenRamp };
}

