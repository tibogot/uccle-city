// PERF11 GATE (claude/perf11, rule per-frame-scratch): the per-frame garbage of ours the perf audit
// (docs/perf/AUDIT_2026-12-04.md "Next 3 wins" #2) found on the police drive, new vs ?perf11=old, on the REAL modules in node:
//   node --expose-gc --preserve-symlinks --import ./tools/road_audit/register.mjs --import ./tools/characters/threeHook.mjs tools/audit/perf11Check.mjs [--quiet] [--self-test]
// Every part runs in a FRESH process per variant (the switches are read at import, and one part a process keeps the JIT
// of one part out of another's numbers); a child prints a digest of everything the part produced, frame by frame, and
// the JS it allocated a frame (v8 total_allocated_bytes after a warm-up, the lower of two runs):
//   tram     viewer/tramline.js makeTramPoser + makeYAlong (the rail profile) -> tramModel.js tramPose / tramPoseReuse on the
//            real T3000 layout (models/tram2/t3000.json), 12 trams along a curved synthetic line (+ 4 without a profile),
//            through viewer/tram2Model.js createTramFleet (begin / add / end: LODs, cross-fades, doors, the per-piece
//            instance buffers, the motion rows) for 400 frames: every pose field and every buffer the same bit for bit;
//   motion   viewer/instMotion.js InstancePrev.put over 1500 moving instances (yaw wraps, re-spawns, gaps), 400 frames;
//   fence    viewer/parkFence.js step() on the REAL plan (data/parkfence/parkfence.json, every tile through tile()), the
//            real Stage fills, the camera moving round the parks with tiles shown / hidden / re-landed: 600 frames;
//   cull     viewer/cellCull.js apply() hooks: 900 cells, 3 cameras a frame (view, sun with its reach, a lamp), 400
//            frames: the record lists the same;
//   ivy      viewer/plants/cityIvy.js ivyCols / ivyFarCols (a tile's leaf / stem / far columns): the same floats;
//   ring     viewer/character/boxRing.js (the walker's instance boxes, cityHook gather): the same rings and heights.
// --self-test: both children run the old path: the allocation checks must FAIL.
import v8 from "node:v8";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const argv = process.argv.slice(2);
const QUIET = argv.includes("--quiet"), SELF = argv.includes("--self-test");
const CHILD = argv.includes("--child") ? argv[argv.indexOf("--child") + 1] : null;
const PART = CHILD ? argv[argv.indexOf("--child") + 2] : null;
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else if (!QUIET) console.log("ok  ", m); return c; };
const imp = (p) => import(pathToFileURL(join(ROOT, p)).href);

function allocPer(step, frames) {
  const run = (n) => { for (let f = 0; f < n; f++) step(); };
  run(frames);                                           // warm-up (the JIT)
  let best = Infinity;
  for (let r = 0; r < 2; r++) {
    globalThis.gc?.();
    const a = v8.getHeapStatistics().total_allocated_bytes;
    run(frames);
    best = Math.min(best, (v8.getHeapStatistics().total_allocated_bytes - a) / frames);
  }
  return best;
}
let seed = 1;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// ================================================================================================ the child: one part
if (CHILD) {
  globalThis.location = { search: CHILD === "old" ? "?perf11=old" : "", href: "http://localhost/", origin: "http://localhost" };
  globalThis.self ??= globalThis;
  globalThis.requestAnimationFrame ??= (f) => setTimeout(() => f(performance.now()), 0);
  const el = () => ({ style: { setProperty() {} }, append() {}, appendChild() {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, getContext: () => null });
  if (!globalThis.document?.body) globalThis.document = { ...(globalThis.document || {}), createElement: el, body: el(), head: el(), addEventListener() {}, getElementById: () => null };
  const THREE = await import("three/webgpu");
  const H = createHash("sha256");
  const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
  const num = (x) => { if (typeof x !== "number") { H.update(String(x) + ";"); return; } f64[0] = x; H.update(u32[0] + "." + u32[1] + ";"); };
  const arr = (a, n = a.length) => { H.update(Buffer.from(a.buffer, a.byteOffset, n * a.BYTES_PER_ELEMENT)); H.update("|"); };
  const r = { flag: null, frames: 0 };

  if (PART === "tram") {
    const TL = await imp("viewer/tramline.js"), TS = await imp("viewer/tramSched.js"), T1 = await imp("viewer/tramModel.js"), T2 = await imp("viewer/tram2Model.js"), IM = await imp("viewer/instMotion.js");
    r.flag = [TL.P11, T2.P11, IM.P11];
    const layout = JSON.parse(readFileSync(join(ROOT, "models/tram2/t3000.json"), "utf8"));
    // a 3 km line with curves both ways and a tight one (the bellows' angles), densified as the city does
    const line = [];
    for (let k = 0; k <= 300; k++) { const s = k * 10; line.push([1000 + s * 0.8 + 40 * Math.sin(s / 180), 500 + 120 * Math.sin(s / 400) + (s > 1500 && s < 1700 ? (s - 1500) * 0.6 : s >= 1700 ? 120 : 0)]); }
    const shape = TS.densifyShapes({ shapes: { a: line } }).a;
    const railY = (x, z, h) => 60 + 3 * Math.sin(x * 0.01) + 2 * Math.cos(z * 0.013) + 0.05 * Math.sin(h);
    const ground = (x, z) => 60 + 3 * Math.sin(x * 0.01) + 2 * Math.cos(z * 0.013) - 0.02;
    const yAlong = TL.makeYAlong(railY);
    const poser = TL.makeTramPoser({ layout, tramPose: T2.tramPose, tramPoseReuse: T2.tramPoseReuse, yAlong });
    const poserFlat = TL.makeTramPoser({ layout, tramPose: T1.tramPose, tramPoseReuse: T1.tramPoseReuse, yAlong: null });
    const geo = () => new THREE.BoxGeometry(1, 1, 1);
    const lods = [0, 1, 2].map(() => Object.fromEntries(T2.PIECES.map((p) => [p, geo()])));
    const model = { lods, material: new THREE.MeshStandardNodeMaterial() };
    const parent = new THREE.Group();
    const fleet = T2.createTramFleet(model, parent, 40);
    const cam = new THREE.PerspectiveCamera(60, 1.6, 0.5, 3000);
    const trips = Array.from({ length: 16 }, (_, i) => ({ id: i, head: i % 3 }));
    const pose = [], poseF = [], doorsLR = [0, 0], addOpts = { sign: 0, doors: doorsLR, brake: 0, key: null };
    let frame = 0;
    const step = (hash) => {
      const t = frame++;
      // the camera rides along the line (trams near, in the LOD bands, behind it)
      const c = TS.shapeAt(shape, 400 + (t % 2000) * 1.2);
      cam.position.set(c[0] + 6, ground(c[0], c[1]) + 3, c[1] + 4); cam.lookAt(c[0] + 30 * Math.cos(c[2]), 62, c[1] - 30 * Math.sin(c[2])); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      fleet.begin(cam, cam.position);
      for (let i = 0; i < trips.length; i++) {
        const tr = trips[i], d = 60 + ((i * 197 + t * (4 + (i % 5))) % 2800), flat = i >= 12;
        const P = flat ? poseF : pose;
        (flat ? poserFlat : poser)(shape, d, P);
        doorsLR[0] = doorsLR[1] = 0;
        if ((t + i * 13) % 90 < 20) doorsLR[(i & 1)] = ((t + i * 13) % 90) / 20;
        const brake = (t + i) % 37 < 9 ? 1 : 0;
        if (TL.P11) { addOpts.sign = tr.head; addOpts.brake = brake; addOpts.key = tr; fleet.add(P, ground, addOpts); addOpts.key = null; }
        else fleet.add(P, ground, { sign: tr.head, doors: doorsLR, brake, key: tr });
        if (hash) for (let k = 0; k < P.length; k++) { const p = P[k]; H.update(Object.keys(p).join(",")); for (const key in p) num(p[key]); }
      }
      fleet.end();
      if (hash) {
        for (const row of fleet.meshes) for (const q of Object.values(row)) { num(q.n); num(q.mesh.count); arr(q.mesh.instanceMatrix.array, q.n * 16); arr(q.inst.array, q.n * 4); arr(q.inst2.array, q.n * 4); }
        num(fleet.stats.trams); num(fleet.stats.culled); fleet.stats.perLod.forEach(num);
      }
    };
    for (let f = 0; f < 400; f++) step(true);
    r.frames = 400;
    r.alloc = allocPer(() => step(false), 300);
  }

  if (PART === "motion") {
    const IM = await imp("viewer/instMotion.js");
    r.flag = [IM.P11];
    const N = 1500, P = new IM.InstancePrev(N + 8, "gate");
    r.on = P.on;
    if (!P.on) throw new Error("instMotion is off in node (?upscale)");
    const mesh = { name: "m", userData: {} };
    P.register(mesh, N);
    const cam = { x: 0, y: 0, z: 0 };
    const x = new Float64Array(N), z = new Float64Array(N), yaw = new Float64Array(N), gen = new Int32Array(N);
    seed = 5;
    for (let i = 0; i < N; i++) { x[i] = 1000 + rnd() * 600; z[i] = 300 + rnd() * 600; yaw[i] = rnd() * 6.28 - 3.14; }
    let frame = 0;
    const step = (hash) => {
      const t = frame++;
      cam.x = 1200 + t * 0.7; cam.y = 70.3; cam.z = 500 + Math.sin(t / 50) * 30;
      P.begin(cam);
      for (let i = 0; i < N; i++) {
        if ((i * 7 + t) % 53 === 0) continue;                       // not drawn this frame
        if ((i * 11 + t) % 401 === 0) gen[i]++;                      // re-spawned
        const v = 0.05 + (i % 9) * 0.03;
        yaw[i] += (i % 3 - 1) * 0.04; if (yaw[i] > Math.PI) yaw[i] -= 2 * Math.PI; else if (yaw[i] < -Math.PI) yaw[i] += 2 * Math.PI;
        x[i] += Math.cos(yaw[i]) * v; z[i] -= Math.sin(yaw[i]) * v;
        P.put(mesh, i, i, gen[i], x[i], 60 + (i % 5) * 0.1, z[i], yaw[i]);
      }
      P.end();
      if (hash) { arr(P.arr, N * 4); num(P.bytes); }
    };
    for (let f = 0; f < 400; f++) step(true);
    r.frames = 400;
    r.alloc = allocPer(() => step(false), 300);
  }

  if (PART === "fence") {
    const PF = await imp("viewer/parkFence.js"), PL = await imp("viewer/parkFenceLayout.js");
    const pf = PF.parkFence;
    r.flag = [PF.P11];
    const doc = await pf.loadDoc(pathToFileURL(ROOT + "/").href);
    if (!doc) throw new Error("data/parkfence/parkfence.json not read");
    const names = [...new Set(Object.values(PL.docTiles(doc)).flat())].sort();
    const g = (x, z) => 60 + 2 * Math.sin(x * 0.01) + Math.cos(z * 0.02);
    for (const T of names) await pf.tile(T, g);
    // the real stages (bands as start() makes them), on small stand-in geometries
    const group = new THREE.Group(), mat = new THREE.MeshBasicNodeMaterial(), box = new THREE.BoxGeometry(1, 1, 1);
    const cap = Object.fromEntries(PL.PIECES.map((p) => [p, 8]));
    for (const per of pf.tiles.values()) for (const rr of Object.values(per)) for (const p of PL.PIECES) cap[p] += rr.inst[p].length;
    const stages = {};
    for (const p of PL.PIECES) stages[p] = [[0, 25], [20, 90], [80, 420]].map(([lo, hi], k) => new PF.Stage(`g-${p}-${k}`, box, mat, cap[p], lo, hi, k < 2, group));
    pf.stages = stages; pf.roots = new Map(); pf.last = new THREE.Vector3(1e9, 0, 0); pf.frame = 0; pf.shownKey = ""; pf.dirty = true;
    // the camera round every item's bounding box
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, ni = 0;
    for (const per of pf.tiles.values()) for (const rr of Object.values(per)) for (const p of PL.PIECES) for (const it of rr.inst[p]) { x0 = Math.min(x0, it.c[0]); x1 = Math.max(x1, it.c[0]); z0 = Math.min(z0, it.c[2]); z1 = Math.max(z1, it.c[2]); ni++; }
    r.items = ni; r.tiles = names.length;
    // the band test itself (P11's inBand) against the old hypot test, on spheres placed right at the band's edges (the
    // radius picked so d - r or d + r lands on hi / lo, then nudged by 0-3 ulps-ish both ways) and at random
    if (PF.inBand) {
      seed = 21;
      let bad = 0, edge = 0;
      const it = { c: [0, 0, 0], r: 0 };
      for (let k = 0; k < 200000; k++) {
        const ex = 1000 + rnd() * 900, ey = 55 + rnd() * 15, ez = 300 + rnd() * 900, lo = [0, 20, 80, 22, 18][k % 5], hi = [25, 90, 420, 240, 75][k % 5];
        it.c[0] = ex + (rnd() - 0.5) * 900; it.c[1] = ey + (rnd() - 0.5) * 30; it.c[2] = ez + (rnd() - 0.5) * 900;
        const d = Math.hypot(it.c[0] - ex, it.c[1] - ey, it.c[2] - ez), m = k % 4;
        it.r = m === 0 ? rnd() * 3 : m === 1 ? d - hi : m === 2 ? lo - d : Math.abs(d - hi) + 1e-13;
        if (m && k % 3) it.r += (k % 7 - 3) * 1e-14 * Math.max(1, d);
        const old = !(d - it.r > hi || d + it.r < lo), neu = PF.inBand(it, ex, ey, ez, lo, hi);
        if (old !== neu) bad++;
        const s2 = Math.sqrt((it.c[0] - ex) ** 2 + (it.c[1] - ey) ** 2 + (it.c[2] - ez) ** 2);
        if (Math.abs(s2 - it.r - hi) <= 1e-6 || Math.abs(s2 + it.r - lo) <= 1e-6) edge++;
      }
      r.bandBad = bad; r.bandEdge = edge;
    }
    const world = pf.world = { tiles: names.map((name) => ({ name })) };
    const cam = new THREE.Vector3();
    let frame = 0;
    const step = (hash, land) => {
      const t = frame++;
      // shown tiles change now and then (a tile leaves, comes back); a tile lands again (its share re-made)
      if (t % 97 === 0) world.tiles = names.filter((n, i) => (i + (t / 97 | 0)) % 4 !== 0).map((name) => ({ name }));
      if (land && t % 151 === 75) pf.tile(names[(t / 151 | 0) % names.length], g);
      const a = t * 0.004, R = 0.35 + 0.25 * Math.sin(t / 130);
      cam.set((x0 + x1) / 2 + (x1 - x0) * R * Math.cos(a), 62 + (t % 40 < 30 ? 0 : 0.3), (z0 + z1) / 2 + (z1 - z0) * R * Math.sin(a));
      if (t % 5 === 4) cam.copy(pf.last).addScalar(0.2);             // a still frame now and then (no refill)
      pf.step(cam);
      if (hash) {
        for (const p of PL.PIECES) for (const s of stages[p]) { num(s.mesh.count); arr(s.mesh.instanceMatrix.array, s.mesh.count * 16); arr(s.var.array, s.mesh.count * 4); }
        const st = pf.stats; num(st.instances); num(st.draws); num(st.tris); num(st.tiles);
      }
    };
    for (let f = 0; f < 600; f++) { step(true, true); if (f % 151 === 75) await new Promise((res) => setTimeout(res, 0)); }
    r.frames = 600;
    r.alloc = allocPer(() => step(false, false), 400);
  }

  if (PART === "cull") {
    const CC = await imp("viewer/cellCull.js");
    r.flag = [CC.P11];
    seed = 9;
    const n = 900, rec = new Uint32Array(n * 5), boxes = new Float32Array(n * 6);
    for (let k = 0; k < n; k++) {
      const x = 1000 + (k % 30) * 40, z = 300 + ((k / 30) | 0) * 40, h = 4 + rnd() * 20;
      boxes.set([x, 60, z, x + 40, 60 + h, z + 40], k * 6); rec[k * 5] = 3 * (100 + ((rnd() * 2000) | 0));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial());
    mesh.userData.cellCull = { cells: 0, tris: 3, culls: [], state: "sorting" };
    CC.apply(mesh, { I: new Uint32Array(3), rec, boxes, n }, 140);
    const view = new THREE.PerspectiveCamera(60, 1.6, 0.5, 2000), lamp = new THREE.PerspectiveCamera(90, 1, 0.1, 40);
    const sun = new THREE.OrthographicCamera(-150, 150, 150, -150, 1, 2000);
    const eye = { value: new THREE.Vector3() };
    CC.setCellCullSun(sun, eye);
    const renderer = { info: { frame: 0 } };
    let frame = 0;
    const step = (hash) => {
      const t = frame++;
      renderer.info.frame = t;
      view.position.set(1100 + t * 1.3 % 1100, 64, 350 + 400 * Math.sin(t / 90)); view.rotation.set(0, t * 0.01, 0); view.updateMatrixWorld(); view.matrixWorldInverse.copy(view.matrixWorld).invert();
      eye.value.copy(view.position);
      sun.position.set(view.position.x + 300, 600, view.position.z + 200); sun.lookAt(view.position); sun.updateMatrixWorld(); sun.matrixWorldInverse.copy(sun.matrixWorld).invert();
      lamp.position.set(view.position.x + 10, 66, view.position.z); lamp.rotation.set(-Math.PI / 2, 0, t * 0.02); lamp.updateMatrixWorld(); lamp.matrixWorldInverse.copy(lamp.matrixWorld).invert();
      for (const c of [view, sun, lamp, view]) {
        mesh.onBeforeRender(renderer, null, c, g);
        if (hash) { const L = g.indirectOffset; num(L.length); for (let i = 0; i < L.length; i++) num(L[i]); }
        mesh.onAfterRender(renderer, null, c, g);
      }
      if (hash) for (const e of mesh.userData.cellCull.culls) num(e.tris);
    };
    const cams = [view, sun, lamp, view];
    for (let f = 0; f < 400; f++) step(true);
    r.frames = 400;
    // the allocation step without the hash's array literal
    const step2 = () => {
      const t = frame++;
      renderer.info.frame = t;
      view.position.set(1100 + t * 1.3 % 1100, 64, 350 + 400 * Math.sin(t / 90)); view.rotation.set(0, t * 0.01, 0); view.updateMatrixWorld(); view.matrixWorldInverse.copy(view.matrixWorld).invert();
      eye.value.copy(view.position);
      for (let i = 0; i < cams.length; i++) { mesh.onBeforeRender(renderer, null, cams[i], g); mesh.onAfterRender(renderer, null, cams[i], g); }
    };
    r.alloc = allocPer(step2, 300);
  }

  if (PART === "ivy") {
    const IV = await imp("viewer/plants/cityIvy.js");
    r.flag = [IV.P11];
    seed = 13;
    const n = 4000, M = new Float32Array(n * 16), K = new Float32Array(n * 4);
    for (let i = 0; i < M.length; i++) M[i] = rnd() * 400 - 200;
    for (let i = 0; i < K.length; i++) K[i] = rnd();
    const nf = 300, W = new Float32Array(nf * 15);
    for (let i = 0; i < W.length; i++) W[i] = rnd() * 50;
    const F = { n: nf, W };
    const hashCols = (o) => { for (const [k, [a, w]] of Object.entries(o.cols)) { H.update(k + w); arr(a); } arr(o.C); };
    for (let s = 0; s < 3; s++) { hashCols(IV.ivyCols(M, K, n, 22, s)); hashCols(IV.ivyCols(M, null, n, 12, s)); hashCols(IV.ivyFarCols(F, 512 * s, 1024, s)); }
    r.frames = 3;
    // per landing (its output columns, the same both ways, are counted on both sides)
    r.alloc = allocPer(() => { IV.ivyCols(M, K, n, 22, 1); IV.ivyFarCols(F, 512, 1024, 1); }, 30);
  }

  if (PART === "ring") {
    const BR = await imp("viewer/character/boxRing.js");
    r.flag = [BR.P11];
    seed = 17;
    const bb = new THREE.Box3(new THREE.Vector3(-0.4, 0, -1.2), new THREE.Vector3(0.4, 1.6, 1.3)), W = new THREE.Matrix4(), v = new THREE.Vector3();
    const q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
    const mats = Array.from({ length: 500 }, () => new THREE.Matrix4().compose(pos.set(rnd() * 400, 60 + rnd() * 5, rnd() * 400), q.setFromEuler(e.set(rnd() * 0.1, rnd() * 6.3, rnd() * 0.1)), sc.set(0.8 + rnd() * 0.5, 1, 0.8 + rnd() * 0.5)));
    for (const m of mats) { const ring = [], y = BR.boxRing(bb, m, v, ring); for (const c of ring) { num(c[0]); num(c[1]); } num(y[0]); num(y[1]); }
    r.frames = 1;
    // per instance (the ring itself, 5 arrays, counted on both sides)
    const RING = [];
    r.alloc = allocPer(() => { for (let i = 0; i < mats.length; i++) { RING.length = 0; BR.boxRing(bb, mats[i], v, RING); } }, 200) / mats.length;
  }
  r.digest = H.digest("hex");
  console.log("@@" + JSON.stringify(r));
  process.exit(0);
}

// ================================================================================================ the parent
const PARTS = [
  // part, what, the minimum saving a frame (bytes) that counts as the mechanism working
  ["tram", "16 trams: pose + fleet (KB a frame)", 2048],
  ["motion", "1500 moving instances' motion rows (KB a frame)", 2048],
  ["fence", "the park fence's step (KB a frame, moving)", 1024],
  ["cull", "a cell-culled mesh, 4 passes (KB a frame)", 256],
  ["ivy", "a tile's ivy columns, 4000 leaves + 300 far quads (KB a landing, its columns included)", 16384],
  ["ring", "one walker box (KB an instance, its ring included)", 64],
];
const kid = (v, part) => {
  const c = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), "--child", v, part], { cwd: ROOT, encoding: "utf8", timeout: 300e3 });
  const line = (c.stdout || "").split(String.fromCharCode(10)).map((l) => l.trim()).find((l) => l.startsWith("@@"));
  if (!line) { ok(false, `the ${v} ${part} child ran (exit ${c.status}: ${(c.stderr || c.stdout || "").slice(-600)})`); return null; }
  return JSON.parse(line.slice(2));
};
const rows = [];
for (const [part, what, minSave] of PARTS) {
  const O = kid("old", part), N = kid(SELF ? "old" : "new", part);
  if (!O || !N) continue;
  ok(O.flag.every((f) => f === false), `${part}: ?perf11=old gives the old path (${O.flag})`);
  if (!SELF) ok(N.flag.every((f) => f === true), `${part}: the default gives the new path (${N.flag})`);
  ok(O.digest === N.digest, `${part}: the same results bit for bit, new vs old, over ${N.frames} frame(s) (${N.digest.slice(0, 12)})`);
  const save = O.alloc - N.alloc;
  ok(save >= minSave, `${part}: ${what}: new ${(N.alloc / 1024).toFixed(2)} vs old ${(O.alloc / 1024).toFixed(2)} (saves ${(save / 1024).toFixed(2)}, needs >= ${(minSave / 1024).toFixed(2)})`);
  if (part === "fence") {
    ok(O.items > 100 && O.tiles > 1, `fence: the real plan read (${O.items} items on ${O.tiles} tiles)`);
    ok(N.bandBad === 0 && N.bandEdge > 10000, `fence: inBand = the old hypot test at 200000 spheres (${N.bandBad} differ; ${N.bandEdge} within 1 µm of an edge: decided by hypot itself)`);
  }
  rows.push(`${part} ${(N.alloc / 1024).toFixed(2)} vs ${(O.alloc / 1024).toFixed(2)}`);
}
console.log(`perf11 allocations (JS KB, new vs old, each part in its own process): ${rows.join("; ")}`);
if (SELF) {
  console.log(fails ? `perf11 self-test: the old path FAILS as it must (${fails} checks)` : "perf11 self-test: the old path passed: the checks do not see the change");
  process.exit(fails ? 0 : 1);
}
console.log(fails ? `perf11: ${fails} FAIL` : "perf11: all pass");
process.exit(fails ? 1 : 0);
