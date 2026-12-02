// THE BIKE LAB PROPS' GEOMETRY (claude/bikeprops; viewer/bike/bikeProps.js has the bodies, debug/bikeProps.js draws them).
// Geometry only (three, no TSL), every piece in its FOOT frame (the bottom centre at rest = PROP_SHAPES' origin; y up),
// its feet 3 mm under y = 0 (joins rule: on the ground, never floating), every part a closed solid with bevels:
//   cone     a PVC traffic cone: a black rubber base plate (rounded), the orange body (lathe, creased) with a proud white
//            retro-reflective band, a rounded tip
//   wheelie  a 240 l wheelie bin: a tapered rounded body (lofted rounded rectangles) with a rolled rim, a green lid with
//            its front grip, the back handle bar on two brackets, two rubber wheels with grey hubs on an axle, a front foot
//   ball     a football: the truncated icosahedron's 12 black pentagons + 20 white hexagons, each panel a domed patch on
//            the sphere with its seam 2.5 mm sunk (the stitched grooves), indexed
//   crate    a pine fruit crate: two end boards, four corner posts, three side slats a side, three bottom slats
//   bucket   a builder's bucket: a closed lathe (the wall, two stiffening ribs, the rolled rim, the inside, the floor), the
//            steel wire handle lying back on the rim with its plastic grip, two ears
//   block    a hollow breeze block (39 x 19 x 19 cm): two face shells and three webs (two open cores)
//   plank    two scaffold boards (the toe sawn flat to the ground) on two battens, galvanised bands at the top end
// Attributes: position, normal, color (vec3, linear), aux (vec4: roughness, metalness, pattern, wood-grain axis): the
// pattern picks the shader's detail in debug/bikeProps.js (0 plastic, 1 cone paint, 2 reflective band, 3 rubber, 4 wood,
// 5 concrete, 6 ball leather, 7 steel).
import * as THREE from "three/webgpu";
import { mergeGeometries, mergeVertices, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { BUILD } from "./bikeProps.js";

export const PAT = { plastic: 0, cone: 1, band: 2, rubber: 3, wood: 4, concrete: 5, leather: 6, steel: 7 };
const lin = (hex) => new THREE.Color(hex);      // (three's Color is linear: the hex is converted from sRGB)
const rnd = (k) => { const v = Math.sin(k * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** a geometry made uniform: non-indexed (unless keepIndex), position + normal + color + aux, transformed by m */
function paint(geo, col, aux, m = null, { crease = 0, keepIndex = false } = {}) {
  let g = geo.index && !keepIndex ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
  if (m) g.applyMatrix4(m);
  if (crease) g = toCreasedNormals(g, crease * Math.PI / 180);
  else if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count, C = new Float32Array(n * 3), A = new Float32Array(n * 4), p = g.attributes.position;
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const cc = typeof col === "function" ? col(p.getX(i), p.getY(i), p.getZ(i)) : col;
    c.copy(cc instanceof THREE.Color ? cc : lin(cc));
    C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
    const a = typeof aux === "function" ? aux(p.getX(i), p.getY(i), p.getZ(i)) : aux;
    A[i * 4] = a[0]; A[i * 4 + 1] = a[1]; A[i * 4 + 2] = a[2]; A[i * 4 + 3] = a[3] ?? 0;
  }
  g.setAttribute("color", new THREE.BufferAttribute(C, 3)); g.setAttribute("aux", new THREE.BufferAttribute(A, 4));
  return g;
}
const at = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), new THREE.Vector3(1, 1, 1));
/** a rounded box (w, h, d) centred at (x, y, z) */
function rbox(w, h, d, x, y, z, col, aux, r = 0.004, ry = 0, rx = 0, rz = 0, seg = 1) {
  return paint(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)), col, aux, at(x, y, z, ry, rx, rz));
}
/** a closed cylinder (axis y) of radius r, length L centred at (x, y, z), turned (rx, rz) */
function cyl(r, L, x, y, z, col, aux, seg = 16, rx = 0, rz = 0, r2 = r) {
  return paint(new THREE.CylinderGeometry(r2, r, L, seg, 1, false), col, aux, at(x, y, z, 0, rx, rz), { crease: 50 });
}
/** a closed lathe (the profile from the axis back to the axis) */
function lathe(pts, col, aux, seg = 28, crease = 40) {
  return paint(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg), col, aux, null, { crease });
}
/** the parts merged, then welded (identical position + normal + colour + aux: indexed, a third of the vertices) */
const merge = (list) => { const g = mergeGeometries(list, false); if (!g) throw new Error("bikePropsMeshes: merge failed"); return mergeVertices(g, 1e-5); };
/** a closed arc of a torus (radius R, tube r, angle arc from +x round +y): its two ends capped */
function torusArc(R, r, arc, radial = 6, tub = 28) {
  const pos = [], idx = [];
  for (let i = 0; i <= tub; i++) {
    const u = i / tub * arc, cx = Math.cos(u) * R, cy = Math.sin(u) * R;
    for (let j = 0; j < radial; j++) { const v = j / radial * Math.PI * 2, rr = R + r * Math.cos(v); pos.push(Math.cos(u) * rr, Math.sin(u) * rr, r * Math.sin(v)); }
    void cx; void cy;
  }
  for (let i = 0; i < tub; i++) for (let j = 0; j < radial; j++) { const a = i * radial + j, b = i * radial + (j + 1) % radial, c = a + radial, d = b + radial; idx.push(a, b, c, b, d, c); }
  const c0 = pos.length / 3; pos.push(R, 0, 0); for (let j = 0; j < radial; j++) idx.push(c0, (j + 1) % radial, j);
  const c1 = pos.length / 3; pos.push(Math.cos(arc) * R, Math.sin(arc) * R, 0); for (let j = 0; j < radial; j++) idx.push(c1, tub * radial + j, tub * radial + (j + 1) % radial);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

// ------------------------------------------------------------------------------------------------ the cone
const CONE = { h: 0.535, base: 0.38, plate: 0.035, r0: 0.165, r1: 0.024, band: [0.215, 0.33] };
function coneGeo() {
  const C = CONE, orange = lin(0xe8501a), white = lin(0xeeeeea);
  const plate = rbox(C.base, C.plate, C.base, 0, C.plate / 2 - 0.003, 0, 0x1c1c1c, [0.92, 0, PAT.rubber], 0.012, 0, 0, 0, 3);
  // the body: a straight taper from r0 (sunk 7 mm into the plate) to the rounded tip; the band 1.5 mm proud with its steps
  const r = (y) => C.r0 + (C.r1 - C.r0) * (y - 0.025) / (0.5 - 0.025), [b0, b1] = C.band, P = 0.0015;
  const prof = [[0, 0.025], [r(0.025), 0.025], [r(b0), b0], [r(b0) + P, b0], [r(b0 + 0.004) + P, b0 + 0.004], [r(b1 - 0.004) + P, b1 - 0.004], [r(b1) + P, b1], [r(b1), b1], [r(0.5), 0.5]];
  for (let k = 1; k <= 4; k++) { const a = k / 4 * Math.PI / 2; prof.push([C.r1 * Math.cos(a), 0.5 + (C.h - 0.5) * Math.sin(a)]); }
  const body = lathe(prof, (x, y, z) => (y > b0 - 1e-4 && y < b1 + 1e-4 && Math.hypot(x, z) > r(y) + P * 0.5 ? white : orange),
    (x, y, z) => (y > b0 - 1e-4 && y < b1 + 1e-4 && Math.hypot(x, z) > r(y) + P * 0.5 ? [0.32, 0, PAT.band] : [0.55, 0, PAT.cone]), 36, 30);
  return merge([plate, body]);
}

// ------------------------------------------------------------------------------------------------ the wheelie bin
/** a closed loft of rounded rectangles: rings [y, w, d, r, zc] from the bottom up, capped at both ends */
function loft(rings, col, aux, cs = 5) {
  const pos = [], idx = [];
  const ringPts = ([y, w, d, rr, zc = 0]) => {
    const out = [];
    for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI], [1, -1, Math.PI * 1.5]]) {
      const cx = sx * (w / 2 - rr), cz = zc + sz * (d / 2 - rr);
      for (let k = 0; k <= cs; k++) { const a = a0 + k / cs * Math.PI / 2; out.push([cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr]); }
    }
    return out;
  };
  const R = rings.map(ringPts), m = R[0].length;
  for (const ring of R) for (const p of ring) pos.push(...p);
  for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < m; i++) { const a = j * m + i, b = j * m + (i + 1) % m, c = a + m, d = b + m; idx.push(a, c, b, b, c, d); }
  // the caps: a centre vertex each
  const bc = pos.length / 3; pos.push(0, rings[0][0], rings[0][4] || 0);
  for (let i = 0; i < m; i++) idx.push(bc, i, (i + 1) % m);
  const tc = pos.length / 3, top = R.length - 1; pos.push(0, rings[top][0], rings[top][4] || 0);
  for (let i = 0; i < m; i++) idx.push(tc, top * m + (i + 1) % m, top * m + i);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return paint(g, col, aux, null, { crease: 35 });
}
function wheelieGeo() {
  const body = 0x34393d, lid = 0x2c5a38, rubber = 0x161616, hub = 0x8a8f94;
  const pl = [0.55, 0, PAT.plastic];
  // the body: 0.46 x 0.56 at the bottom (3 cm up: the bin stands on its wheels + its foot), 0.58 x 0.70 at the top, the
  // back straight (the wheels' side), a rolled rim
  const parts = [loft([[0.03, 0.44, 0.54, 0.05, 0.02], [0.06, 0.47, 0.57, 0.06, 0.015], [0.9, 0.575, 0.69, 0.07, -0.01], [0.93, 0.6, 0.715, 0.075, -0.01], [0.955, 0.6, 0.715, 0.075, -0.01], [0.965, 0.585, 0.70, 0.07, -0.01]], body, pl)];
  // the lid: a rounded slab over the rim (hinged at the back), its front grip lip
  parts.push(rbox(0.62, 0.04, 0.75, 0, 0.98, -0.005, lid, [0.5, 0, PAT.plastic], 0.015, 0, 0, 0, 3));
  parts.push(rbox(0.3, 0.05, 0.035, 0, 0.955, 0.36, lid, [0.5, 0, PAT.plastic], 0.012));
  // the handle bar at the back on two brackets (moulded into the body)
  parts.push(cyl(0.017, 0.52, 0, 0.915, -0.405, body, [0.45, 0, PAT.plastic], 14, 0, Math.PI / 2));
  for (const s of [-1, 1]) parts.push(rbox(0.04, 0.08, 0.07, s * 0.2, 0.915, -0.37, body, pl, 0.012));
  // the wheels: rubber tyres, grey hubs, the axle through the body's back foot
  for (const s of [-1, 1]) {
    parts.push(cyl(0.1, 0.055, s * 0.27, 0.097, -0.30, rubber, [0.9, 0, PAT.rubber], 24, 0, Math.PI / 2));
    parts.push(cyl(0.055, 0.062, s * 0.27, 0.097, -0.30, hub, [0.5, 0.1, PAT.plastic], 16, 0, Math.PI / 2));
  }
  parts.push(cyl(0.012, 0.6, 0, 0.097, -0.30, 0x6f7479, [0.4, 0.8, PAT.steel], 10, 0, Math.PI / 2));
  parts.push(rbox(0.44, 0.1, 0.09, 0, 0.1, -0.27, body, pl, 0.02));          // (the axle's housing)
  // the front foot (it stands on it with the wheels)
  parts.push(rbox(0.34, 0.036, 0.05, 0, 0.015, 0.25, body, pl, 0.01));
  return merge(parts);
}

// ------------------------------------------------------------------------------------------------ the football
function ballGeo(R = 0.11, seam = 0.0025) {
  // the icosahedron's 12 vertices, its 20 faces
  const t = (1 + Math.sqrt(5)) / 2;
  const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => new THREE.Vector3(...v).normalize());
  const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const third = (a, b) => V[a].clone().multiplyScalar(2 / 3).add(V[b].clone().multiplyScalar(1 / 3));
  const polys = [];
  // the hexagons (one per face): the edge thirds in order
  for (const [a, b, c] of F) polys.push({ pts: [third(a, b), third(b, a), third(b, c), third(c, b), third(c, a), third(a, c)], black: false });
  // the pentagons (one per vertex): its neighbours' thirds, sorted round it
  for (let a = 0; a < 12; a++) {
    const nb = []; for (const f of F) if (f.includes(a)) for (const b of f) if (b !== a && !nb.includes(b)) nb.push(b);
    const n = V[a], u = new THREE.Vector3().crossVectors(n, Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize(), w = new THREE.Vector3().crossVectors(n, u);
    const pts = nb.map((b) => third(a, b)).sort((p, q) => Math.atan2(p.dot(w), p.dot(u)) - Math.atan2(q.dot(w), q.dot(u)));
    polys.push({ pts, black: true });
  }
  const pos = [], idx = [], nrm = [], col = [], aux = [];
  const white = lin(0xf1f0ea), black = lin(0x141414);
  const RINGS = [0, 0.45, 0.8, 0.93, 1], SEG = 3;
  for (const P of polys) {
    const c = P.pts.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / P.pts.length);
    // keep the winding outward
    const nrmP = new THREE.Vector3().crossVectors(P.pts[1].clone().sub(P.pts[0]), P.pts[2].clone().sub(P.pts[0]));
    if (nrmP.dot(c) < 0) P.pts.reverse();
    const ring = [], E = P.pts.length * SEG;
    for (let ri = 0; ri < RINGS.length; ri++) {
      const tt = RINGS[ri], row = [];
      // radius: the panel domed out to R, the last ring (the seam) sunk, the one before it rolling down to it
      const rr = ri === RINGS.length - 1 ? R - seam : ri === RINGS.length - 2 ? R - seam * 0.35 : R;
      const n = ri === 0 ? 1 : E;
      for (let e = 0; e < n; e++) {
        let p;
        if (ri === 0) p = c.clone();
        else { const k = Math.floor(e / SEG), f = (e % SEG) / SEG, a = P.pts[k], b = P.pts[(k + 1) % P.pts.length]; p = a.clone().lerp(b, f).sub(c).multiplyScalar(tt).add(c); }
        p.normalize();
        row.push(pos.length / 3);
        pos.push(p.x * rr, p.y * rr, p.z * rr);
        // (the normal: the sphere's, bent toward the seam on the last two rings: the groove's sides)
        const q = p.clone();
        if (ri >= RINGS.length - 2) { const toC = c.clone().normalize().sub(p).normalize(); q.addScaledVector(toC, ri === RINGS.length - 1 ? -0.55 : 0.18).normalize(); }
        nrm.push(q.x, q.y, q.z);
        const cc = P.black ? black : white;
        col.push(cc.r, cc.g, cc.b); aux.push(0.42, 0, PAT.leather, P.black ? 1 : 0);
      }
      ring.push(row);
    }
    for (let e = 0; e < E; e++) idx.push(ring[0][0], ring[1][e], ring[1][(e + 1) % E]);
    for (let ri = 1; ri + 1 < RINGS.length; ri++) for (let e = 0; e < E; e++) {
      const a = ring[ri][e], b = ring[ri][(e + 1) % E], cc = ring[ri + 1][e], d = ring[ri + 1][(e + 1) % E];
      idx.push(a, cc, b, b, cc, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setAttribute("aux", new THREE.Float32BufferAttribute(aux, 4));
  g.setIndex(idx);
  // the foot frame: the ball's bottom on y = 0 (its centre at R; the seams' 2.5 mm hollows are its only gaps)
  g.translate(0, R, 0);
  return g;
}

// ------------------------------------------------------------------------------------------------ the crate
function crateGeo() {
  const parts = [], W = 0.5, H = 0.28, D = 0.31;
  const wood = (k) => lin(0xd6b48a).multiplyScalar(0.86 + rnd(k) * 0.22);
  let k = 0;
  // the end boards (grain up), the corner posts inside them
  for (const s of [-1, 1]) parts.push(rbox(0.012, H, D, s * (W / 2 - 0.006), H / 2 - 0.003, 0, wood(k++), [0.82, 0, PAT.wood, 1], 0.003));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(rbox(0.024, H - 0.012, 0.024, sx * (W / 2 - 0.024), H / 2 - 0.004, sz * (D / 2 - 0.018), wood(k++), [0.85, 0, PAT.wood, 1], 0.003));
  // the side slats (grain along x): three a side, gaps between
  for (const sz of [-1, 1]) for (const y of [0.045, 0.14, 0.232]) parts.push(rbox(W - 0.006, 0.07, 0.006, 0, y, sz * (D / 2 - 0.003), wood(k++), [0.8, 0, PAT.wood, 0], 0.0025));
  // the bottom slats (on the ground: 3 mm in)
  for (const z of [-0.105, 0, 0.105]) parts.push(rbox(W - 0.03, 0.008, 0.075, 0, 0.001, z, wood(k++), [0.85, 0, PAT.wood, 0], 0.002));
  return merge(parts);
}

// ------------------------------------------------------------------------------------------------ the bucket
function bucketGeo() {
  const black = 0x222322;
  // the closed profile: the floor's underside, the wall with two ribs, the rolled rim, the inside wall, the inner floor
  const prof = [[0, -0.003], [0.112, -0.003], [0.118, 0.004], [0.12, 0.012], [0.1285, 0.09], [0.1305, 0.092], [0.1305, 0.1], [0.129, 0.102],
    [0.137, 0.18], [0.139, 0.182], [0.139, 0.19], [0.1375, 0.192], [0.146, 0.27], [0.153, 0.274], [0.157, 0.282], [0.154, 0.29], [0.147, 0.292], [0.142, 0.286],
    [0.141, 0.27], [0.116, 0.02], [0.11, 0.014], [0, 0.014]];
  const parts = [lathe(prof, black, [0.7, 0, PAT.plastic], 40, 35)];
  // the ears, the wire handle lying back over the rim (a half torus from ear to ear tipped 72 deg), its grip
  for (const s of [-1, 1]) parts.push(rbox(0.012, 0.03, 0.02, s * 0.147, 0.262, 0, black, [0.7, 0, PAT.plastic], 0.004));
  const handle = paint(torusArc(0.152, 0.0035, Math.PI), 0x8c9196, [0.35, 0.9, PAT.steel], at(0, 0.262, 0, 0, -72 * Math.PI / 180, 0), { crease: 80 });
  parts.push(handle);
  parts.push(cyl(0.011, 0.1, 0, 0.262 + 0.152 * Math.cos(72 * Math.PI / 180), -0.152 * Math.sin(72 * Math.PI / 180), 0x1a1a1a, [0.6, 0, PAT.plastic], 12, 0, Math.PI / 2));
  return merge(parts);
}

// ------------------------------------------------------------------------------------------------ the breeze block
function blockGeo() {
  const [L, W, H] = BUILD.block, c = 0x9c9a94, a = [0.95, 0, PAT.concrete], sh = 0.032, web = 0.03;
  const parts = [];
  // the two face shells (the long sides), sunk 3 mm into the ground at the foot
  for (const s of [-1, 1]) parts.push(rbox(L, H, sh, 0, H / 2 - 0.003, s * (W / 2 - sh / 2), c, a, 0.004));
  // three webs between them (1 mm lower / higher than the shells: no coplanar top / bottom), into the shells 2.5 mm
  for (const x of [-(L / 2 - web / 2), 0, L / 2 - web / 2]) parts.push(rbox(web, H - 0.002, W - 2 * sh + 0.005, x, H / 2 - 0.003, 0, c, a, 0.003));
  return merge(parts);
}

// ------------------------------------------------------------------------------------------------ the plank
function plankGeo() {
  const L = BUILD.plankL, t = BUILD.boardT, cB = BUILD.chamfer, bt = BUILD.batten, bw = (BUILD.plankW - 0.02) / 2;
  const parts = [];
  for (const s of [-1, 1]) {
    // the board's side profile (z along it from the toe, y up): the toe sawn flat (4 mm at the tip)
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(L, 0); sh.lineTo(L, t); sh.lineTo(cB, t); sh.lineTo(0, 0.004); sh.lineTo(0, 0);
    const B = 0.0015;
    const g = new THREE.ExtrudeGeometry(sh, { depth: bw - 2 * B, steps: 1, bevelEnabled: true, bevelThickness: B, bevelSize: B, bevelOffset: -B, bevelSegments: 1, curveSegments: 1 });
    // shape (x, y) -> (z = x - L / 2, y + batten); extrude z -> x across
    // (x = -shapeZ + tx keeps the determinant +1: the faces stay outward)
    const tx = s > 0 ? bw - B + 0.01 : -B - 0.01;
    const m = new THREE.Matrix4().set(0, 0, -1, tx, 0, 1, 0, bt, 1, 0, 0, -L / 2, 0, 0, 0, 1);
    const tint = lin(0xcdb184).multiplyScalar(s < 0 ? 0.95 : 1.04);
    parts.push(paint(g, tint, [0.85, 0, PAT.wood, 2], m, { crease: 30 }));
    // the galvanised band round the board's top end
    parts.push(rbox(bw + 0.003, t + 0.003, 0.025, s * (0.01 + bw / 2), bt + t / 2, L / 2 - 0.03, 0x9aa0a4, [0.4, 0.75, PAT.steel], 0.0015));
  }
  // two battens under the boards (1 mm into them), along x
  for (const z of [0.9, 1.7]) parts.push(rbox(BUILD.plankW - 0.01, bt + 0.001, 0.05, 0, bt / 2 + 0.0005, z - L / 2, lin(0xb08d60), [0.85, 0, PAT.wood, 0], 0.004));
  return merge(parts);
}

/** every kind's geometry (foot frame), made once */
let CACHE = null;
export function propGeometries() {
  if (CACHE) return CACHE;
  CACHE = { cone: coneGeo(), wheelie: wheelieGeo(), ball: ballGeo(), crate: crateGeo(), bucket: bucketGeo(), block: blockGeo(), plank: plankGeo() };
  return CACHE;
}

/** a closed-edge report of a geometry (every edge shared by exactly two triangles, by quantised end points) */
export function openEdges(geo) {
  const p = geo.attributes.position, idx = geo.index, n = idx ? idx.count : p.count, q = (i) => `${Math.round(p.getX(i) * 4000)},${Math.round(p.getY(i) * 4000)},${Math.round(p.getZ(i) * 4000)}`;
  const E = new Map();
  for (let t = 0; t < n; t += 3) {
    const a = q(idx ? idx.getX(t) : t), b = q(idx ? idx.getX(t + 1) : t + 1), c = q(idx ? idx.getX(t + 2) : t + 2);
    if (a === b || b === c || a === c) continue;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) { const k = u < v ? `${u}|${v}` : `${v}|${u}`; E.set(k, (E.get(k) || 0) + 1); }
  }
  let open = 0; for (const c of E.values()) if (c === 1) open++;
  return open;
}
