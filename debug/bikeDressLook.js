// THE BIKE LAB'S DRESSING LOOK (claude/biketerrain 2026-12-03, rule bike-terrain-one-field): the overgrown edges' weed
// clumps (tall uncut grass, nettles, brambles) as ONE instanced draw, the DIY kickers' tags (our own invented 90s tags,
// no real crew, no brand) and the materials of the new dressing pieces (rubber, the litter's cans + the trolley's handle).
// The placement is pure data (viewer/bike/bikeTerrain.js weedPlan / wildness): this file only draws it.
//   weeds   3 crossed cards per clump (6 triangles), a canvas atlas (3 cells: the blades, the nettle stems, the bramble
//           canes with leaves and berries), alpha-tested with alpha-to-coverage (MSAA: no crawling edge), lit with a
//           soft up-normal like the city's grass, swaying a little from the base up (uv.y^2), its foot 4 cm into the
//           ground (the joins rule). No LOD: the lab is small, every clump is drawn (no pop); no shadow cast.
import * as THREE from "three/webgpu";
import { texture, uv, attribute, mix, vec3, float, sin, time, positionLocal, transformNormalToView, smoothstep, color, normalWorld, step, abs, fract, floor, hash, max, select, vec2 } from "three/tsl";

const rng = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

/** the weed atlas: 3 cells of 256 x 256 (tall grass, nettles, brambles); RGB colour, A the mask */
function weedAtlas() {
  const W = 256, cv = document.createElement("canvas"); cv.width = W * 3; cv.height = W;
  const g = cv.getContext("2d"), R = rng(4242);
  g.clearRect(0, 0, cv.width, cv.height);
  g.lineCap = "round";
  // (1) tall uncut grass: arching blades, straw and green, a few seed heads
  for (let i = 0; i < 70; i++) {
    const x0 = W * 0.15 + R() * W * 0.7, h = W * (0.55 + R() * 0.43), lean = (R() - 0.5) * W * 0.45, dry = R();
    g.strokeStyle = dry > 0.6 ? `rgb(${150 + R() * 40},${140 + R() * 30},${80 + R() * 25})` : `rgb(${60 + R() * 40},${95 + R() * 45},${35 + R() * 20})`;
    g.lineWidth = 2 + R() * 3;
    g.beginPath(); g.moveTo(x0, W); g.quadraticCurveTo(x0 + lean * 0.2, W - h * 0.6, x0 + lean, W - h); g.stroke();
    if (R() < 0.18) { g.fillStyle = "rgb(170,150,95)"; g.beginPath(); g.ellipse(x0 + lean, W - h + 8, 3, 12, lean * 0.004, 0, 7); g.fill(); }
  }
  // (2) nettles: upright stems, opposite serrated leaves (dark green), drooping flower strings
  for (let i = 0; i < 7; i++) {
    const x0 = W + W * (0.18 + R() * 0.64), h = W * (0.6 + R() * 0.35);
    g.strokeStyle = "rgb(58,78,38)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, W); g.lineTo(x0 + (R() - 0.5) * 12, W - h); g.stroke();
    for (let k = 0; k < 6; k++) {
      const y = W - h * (0.2 + k * 0.14), sz = 14 + (5 - k) * 3;
      for (const sd of [-1, 1]) {
        g.save(); g.translate(x0 + sd * sz * 0.7, y); g.rotate(sd * (0.6 + R() * 0.3));
        g.fillStyle = `rgb(${38 + R() * 20},${70 + R() * 25},${30 + R() * 12})`;
        g.beginPath(); for (let a = 0; a <= 16; a++) { const t = a / 16 * Math.PI * 2, r = (a % 2 ? 0.86 : 1); g.lineTo(Math.cos(t) * sz * 0.55 * r, Math.sin(t) * sz * r); } g.fill();
        g.restore();
      }
    }
  }
  // (3) brambles: arching canes (purple-brown), trifoliate leaves, a few berries (red / black)
  for (let i = 0; i < 6; i++) {
    const x0 = 2 * W + W * (0.1 + R() * 0.8), h = W * (0.45 + R() * 0.35), dir = R() < 0.5 ? -1 : 1, x1 = x0 + dir * W * (0.25 + R() * 0.3);
    g.strokeStyle = "rgb(92,48,52)"; g.lineWidth = 4; g.beginPath(); g.moveTo(x0, W); g.quadraticCurveTo((x0 + x1) / 2, W - h * 1.3, x1, W - h * 0.35); g.stroke();
    for (let k = 1; k < 7; k++) {
      const t = k / 7, bx = (1 - t) * (1 - t) * x0 + 2 * t * (1 - t) * (x0 + x1) / 2 + t * t * x1, by = (1 - t) * (1 - t) * W + 2 * t * (1 - t) * (W - h * 1.3) + t * t * (W - h * 0.35);
      for (const a of [-0.9, 0, 0.9]) {
        g.save(); g.translate(bx, by); g.rotate(a + (R() - 0.5) * 0.5 - Math.PI / 2);
        g.fillStyle = `rgb(${45 + R() * 20},${78 + R() * 25},${34 + R() * 12})`;
        g.beginPath(); g.ellipse(0, -13, 7, 13, 0, 0, 7); g.fill(); g.restore();
      }
      if (R() < 0.4) { g.fillStyle = R() < 0.5 ? "rgb(30,18,32)" : "rgb(150,30,40)"; g.beginPath(); g.arc(bx + 6, by + 6, 4, 0, 7); g.fill(); }
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** the weed clumps: plan [[x, z, kind, scale, yaw]], height(x, z) -> one InstancedMesh (null when the plan is empty) */
export function buildWeeds(plan, height) {
  if (!plan.length) return null;
  // 3 cards crossing at 60 deg, base at y 0, 1 m wide x 1 m high, uv (cell u, 0 at the base)
  const pos = [], uvs = [], nrm = [], idx = [];
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI / 3, c = Math.cos(a) * 0.5, s = Math.sin(a) * 0.5, b = pos.length / 3;
    pos.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 1, -s);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (let i = 0; i < 4; i++) nrm.push(0, 1, 0);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  geo.setIndex(idx);
  const kinds = new Float32Array(plan.length);
  const SIZE = [[0.75, 0.95], [0.6, 0.85], [1.15, 0.75]];        // [width, height] per kind (m, x the clump's scale)
  const mesh = new THREE.InstancedMesh(geo, null, plan.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  plan.forEach(([x, z, kind, sc, yaw], i) => {
    const [w, h] = SIZE[kind];
    M.compose(new THREE.Vector3(x, height(x, z) - 0.04, z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(w * sc, h * sc, w * sc));
    mesh.setMatrixAt(i, M); kinds[i] = kind;
  });
  geo.setAttribute("wkind", new THREE.InstancedBufferAttribute(kinds, 1));
  const atlas = weedAtlas();
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.45, roughness: 0.85 });
  m.alphaToCoverage = true;
  const kind = attribute("wkind", "float"), u = uv();
  const tx = texture(atlas, vec2(u.x.add(kind).div(3), u.y));
  m.colorNode = tx.rgb.mul(mix(float(0.55), float(1.0), u.y));       // (darker at the foot: the clump's own shade)
  m.opacityNode = tx.a;
  m.normalNode = transformNormalToView(vec3(0, 1, 0));
  m.positionNode = positionLocal.add(vec3(sin(time.mul(1.3).add(positionLocal.x.mul(0.7))).mul(0.035), 0, sin(time.mul(1.1).add(positionLocal.z.mul(0.6))).mul(0.025)).mul(u.y.mul(u.y)));
  mesh.material = m;
  mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.name = "spot-weeds";
  mesh.computeBoundingSphere();
  return mesh;
}

/** the DIY kickers' tags (2 cells: paint id 1, 2), our own invented 90s tags */
export function tagAtlas() {
  const W = 256, cv = document.createElement("canvas"); cv.width = W * 2; cv.height = W;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, cv.width, cv.height);
  const tag = (cx, text, fill, line, rot) => {
    g.save(); g.translate(cx, W / 2); g.rotate(rot);
    g.font = "900 92px Impact, 'Arial Black', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineJoin = "round"; g.lineWidth = 16; g.strokeStyle = line; g.strokeText(text, 0, 0);
    g.fillStyle = fill; g.fillText(text, 0, 0);
    // drips + an underline swoosh with an arrow (a 90s tag's flourish)
    g.fillStyle = fill; for (let k = 0; k < 4; k++) { const x = -70 + k * 45 + (k % 2) * 9, l = 18 + ((k * 37) % 30); g.fillRect(x, 30, 5, l); g.beginPath(); g.arc(x + 2.5, 30 + l, 4, 0, 7); g.fill(); }
    g.strokeStyle = line; g.lineWidth = 7; g.beginPath(); g.moveTo(-95, 62); g.quadraticCurveTo(0, 92, 98, 52); g.stroke();
    g.beginPath(); g.moveTo(98, 52); g.lineTo(80, 46); g.moveTo(98, 52); g.lineTo(88, 68); g.stroke();
    g.restore();
  };
  tag(W * 0.5, "KAUW", "#f4f1ea", "#1b1b1b", -0.12);
  tag(W * 1.5, "BMX 93", "#ff5a1f", "#20164a", 0.08);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** the dressing's own materials: rubber (tyres, castors), litter (cans by aux.x colour, aux.y along the can; 5 = the
 *  trolley's plastic handle) */
export function dressMaterials(aux) {
  const rubber = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0 });
  // (worn black rubber, a little dust settled on the upper faces)
  rubber.colorNode = mix(color(0x18181a), color(0x4a4036), smoothstep(0.55, 0.95, normalWorld.y).mul(0.35));
  const litter = new THREE.MeshStandardNodeMaterial({ roughness: 0.4 });
  const id = aux.x, a = aux.y;
  const pick = (k) => abs(id.sub(k)).lessThan(0.5);
  const body = select(pick(0), color(0xb3262a), select(pick(1), color(0x9db3c8), select(pick(2), color(0x2f7a3a), select(pick(3), color(0xe0b52c), select(pick(4), color(0xf0ece2), color(0xc8462a))))));
  const band = smoothstep(0.38, 0.4, a).mul(smoothstep(0.62, 0.6, a));
  const end = step(a, 0.07).add(step(0.93, a)).min(1);
  const isCan = id.lessThan(4.5);
  const can = mix(mix(body, color(0xf2f2f2), band.mul(0.85)), color(0xb8bcc0), end);
  litter.colorNode = select(isCan, can, body);
  litter.metalnessNode = select(isCan, mix(float(0.35), float(0.85), end), float(0));
  litter.roughnessNode = select(isCan, float(0.38), float(0.6));
  void fract; void floor; void hash; void max;
  return { rubber, litter };
}
