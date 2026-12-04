// PERF8 GATE (claude/perf8, rule multidraw-write-diff, docs/perf/AUDIT_2026-12-04.md item 1): viewer/multiDraw.js
// MultiDrawSet.write with the diff path (default) against the old path (?perf8=old), the real class in node.
//   node --import ./tools/heap/register.mjs tools/audit/perf8Check.mjs [--quiet] [--self-test]      exit 1 on a failure
// WHY: the parked fleet (viewer/carFleet.js update) writes ~70 multi-draw parts EVERY frame the camera moves; each write
// re-uploaded the part's whole range of every column + its indirect records (one queue.writeBuffer per range in r187),
// dropped every camera's cull cache (new entry, Float64Array, Int32Array, 2 Maps a camera, re-made by the next pass) and
// ran refresh() with a new array + closure. Most parts hold the same cars as the frame before.
// Checks, on a synthetic fleet of sets x parts over 400 frames (cars entering / leaving / fading, parts emptying, grows
// in place and with a new buffer), new and old fed the same writes:
//   1. same result: the instance buffers bit for bit, the indirect records, every part's n / chunks / groups / box, the
//      set sphere, the views' visibility, and the cull offset lists of a view and a shadow camera, after every frame;
//   2. the GPU copy: three r187's upload (WebGPUAttributeUtils: no range = the whole buffer, else each range) replayed
//      on a mirror of each buffer: the new path's mirror equals its CPU array (nothing missed), every frame;
//   3. the mechanism: the new path uploads 0 floats for a part whose instances did not change and no indirect record
//      when its chunks did not move, keeps the cull entries (no new one after the first frame), and refreshes a set
//      once per begin() / end(); fewer uploaded floats and writeBuffer calls than old (printed);
//   4. wiring: carFleet.update brackets its writes with begin() / end(); MultiStreamPool.commit too; the switch row.
// --self-test: runs 3 on the OLD path and must FAIL there (so the check would have caught the old behaviour).
import * as THREE from "three/webgpu";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet"), SELF = process.argv.includes("--self-test");
globalThis.window = globalThis;
globalThis.location = { search: "?indpool=old" };
const NEW = await import("../../viewer/multiDraw.js?new");
globalThis.location = { search: "?indpool=old&perf8=old" };
const OLD = await import("../../viewer/multiDraw.js?old");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else if (!QUIET) console.log("ok  ", m); return c; };
ok(NEW.MD_DIFF === true && OLD.MD_DIFF === false, "?perf8=old switches the diff path off");

let seed = 4242;
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const ATTRS = [["instanceMatrix", 16], ["paint", 3], ["lodFade", 1]];
const PARTS = 9, CAP = 2400;
const geo = () => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9 * 3), 3)); g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]); return g; };

/** a set with a plain view and a second (glass-like) view drawing only some parts, on one module */
function makeSet(M) {
  const set = new M.MultiDrawSet({ name: "fleet", parts: PARTS, attrs: ATTRS, cap0: 16 });
  set.pad = 3;
  const views = [set.addView({ geoms: Array.from({ length: PARTS }, geo), material: new THREE.MeshBasicNodeMaterial(), castShadow: true }),
    set.addView({ geoms: Array.from({ length: PARTS }, (_, k) => (k % 3 ? geo() : null)), material: new THREE.MeshBasicNodeMaterial() })];
  return { set, views };
}
const A = makeSet(NEW), B = makeSet(OLD);

// the GPU mirror: three's upload replayed (version bumped -> no range: whole buffer, else each range), ranges cleared
function mirror(S, mir, stat) {
  const sync = (a, key) => {
    let m = mir.get(key);
    if (!m || m.arr.length !== a.array.length || m.src !== a) { m = { arr: new Uint32Array(a.array.length), ver: -1, src: a }; mir.set(key, m); m.arr.set(new Uint32Array(a.array.buffer, a.array.byteOffset, a.array.length)); m.ver = a.version; return; }   // (a new attribute uploads whole at its first draw)
    if (a.version === m.ver) return;
    m.ver = a.version;
    const src = new Uint32Array(a.array.buffer, a.array.byteOffset, a.array.length);
    if (!a.updateRanges.length) { m.arr.set(src); stat.calls++; stat.floats += src.length; }
    else for (const r of a.updateRanges) { m.arr.set(src.subarray(r.start, r.start + r.count), r.start); stat.calls++; stat.floats += r.count; }
    a.clearUpdateRanges();
  };
  for (const [name] of ATTRS) sync(S.set.buf[name], name);
  S.views.forEach((v, i) => sync(v.indirect, "ind" + i));
}
const mirA = new Map(), mirB = new Map(), stA = { calls: 0, floats: 0 }, stB = { calls: 0, floats: 0 };
mirror(A, mirA, stA); mirror(B, mirB, stB); stA.calls = stA.floats = stB.calls = stB.floats = 0;

// the fleet: per part a list of cars (id -> matrix / paint), a fade per car; most frames most parts unchanged
const parts = Array.from({ length: PARTS }, (_, k) => ({ cars: [], k }));
let carId = 0;
const newCar = (k) => ({ id: carId++, m: Array.from({ length: 16 }, (_, i) => (i % 5 === 0 ? 1 : 0)).map((v, i) => (i >= 12 && i < 15 ? 100 + rnd() * 800 : v)), p: [rnd(), rnd(), rnd()], f: k % 2 ? rnd() : 0 });
const cols = { instanceMatrix: new Float32Array(CAP * 16), paint: new Float32Array(CAP * 3), lodFade: new Float32Array(CAP) };
const eqU = (x, y) => { if (x.length !== y.length) return false; const a = new Uint32Array(x.buffer, x.byteOffset, x.length), b = new Uint32Array(y.buffer, y.byteOffset, y.length); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const cams = [new THREE.PerspectiveCamera(60, 1.6, 0.5, 2000), new THREE.OrthographicCamera(-300, 300, 300, -300, 1, 3000)];
cams[0].position.set(500, 30, 500); cams[0].lookAt(600, 10, 650);
cams[1].position.set(450, 600, 450); cams[1].lookAt(500, 0, 520);
for (const c of cams) { c.updateMatrixWorld(); c.updateProjectionMatrix(); }
const refreshes = { A: 0, B: 0 };
for (const [S, key] of [[A, "A"], [B, "B"]]) { const r0 = S.set.refresh.bind(S.set); S.set.refresh = () => { refreshes[key]++; return r0(); }; }
let unchangedUp = 0, unchangedRec = 0, cullEntriesNew = 0, sameRes = true, mirOK = true, writes = 0, unchangedWrites = 0;
const FRAMES = 400;
for (let f = 0; f < FRAMES; f++) {
  // the frame's changes: ~1 part in 4 changes (a car in / out, a fade moving), a part empties now and then, a burst grows
  for (const P of parts) {
    const r = rnd();
    if (r < 0.06 && P.cars.length) P.cars.splice(Math.floor(rnd() * P.cars.length), 1);
    else if (r < 0.12) P.cars.push(newCar(P.k));
    else if (r < 0.2) for (const c of P.cars) if (c.f) c.f = Math.min(1.99, c.f + 0.01);
    else if (r < 0.21) P.cars.length = 0;
    if (f === 150 && P.k === 2) for (let i = 0; i < 60; i++) P.cars.push(newCar(P.k));     // grow in place
    if (f === 260 && P.k === 5) for (let i = 0; i < 1500; i++) P.cars.push(newCar(P.k));    // grow with new buffers
  }
  const camX = 500 + f * 0.7, box = new Float64Array([camX - 400, -1000, 500 - 400, camX + 400, 5000, 500 + 400]);
  A.set.begin(); B.set.begin();
  for (const P of parts) {
    const n = P.cars.length;
    for (let i = 0; i < n; i++) { const c = P.cars[i]; cols.instanceMatrix.set(c.m, i * 16); cols.paint.set(c.p, i * 3); cols.lodFade[i] = c.f; }
    const sig = P.cars.map((c) => `${c.id}:${c.f}`).join(",");
    const unchanged = sig === P.sig && n > 0; P.sig = sig;
    const rangesBefore = ATTRS.map(([nm]) => A.set.buf[nm].updateRanges.length), recBefore = A.views.map((v) => v.indirect.updateRanges.length);
    A.set.write(P.k, n, cols, box); B.set.write(P.k, n, cols, box); writes++;
    if (unchanged) {
      unchangedWrites++;
      ATTRS.forEach(([nm], t) => { if (A.set.buf[nm].updateRanges.length !== rangesBefore[t]) unchangedUp++; });
      A.views.forEach((v, i) => { if (v.indirect.updateRanges.length !== recBefore[i]) unchangedRec++; });
    }
  }
  A.set.end(); B.set.end();
  // the passes: each camera culls each view (as onBeforeRender does), frame number f
  const lists = (S) => S.views.map((v) => cams.map((c) => [...S.set.cull(c, f, v)]));
  const la = lists(A), lb = lists(B);
  if (f > 0 && A.set.culls.length > 2) cullEntriesNew++;
  // same result
  let same = JSON.stringify(la) === JSON.stringify(lb);
  for (const [nm] of ATTRS) same &&= eqU(A.set.buf[nm].array, B.set.buf[nm].array);
  A.views.forEach((v, i) => { same &&= eqU(v.indirect.array, B.views[i].indirect.array) && v.mesh.visible === B.views[i].mesh.visible; });
  for (let k = 0; k < PARTS; k++) {
    const a = A.set.parts[k], b = B.set.parts[k];
    same &&= a.n === b.n && a.nch === b.nch && a.ng === b.ng && a.off === b.off && eqU(new Float32Array(a.box), new Float32Array(b.box)) && a.ch.slice(0, a.nch * 2).join() === b.ch.slice(0, b.nch * 2).join() && eqU(a.chBox.subarray(0, a.nch * 6), b.chBox.subarray(0, b.nch * 6)) && eqU(a.gBox.subarray(0, a.ng * 6), b.gBox.subarray(0, b.ng * 6));
  }
  same &&= A.set.sphere.center.equals(B.set.sphere.center) && A.set.sphere.radius === B.set.sphere.radius;
  if (!same && sameRes) console.log(`  (first difference at frame ${f})`);
  sameRes &&= same;
  // the uploads replayed; the new path's GPU copy equals its CPU arrays
  mirror(A, mirA, stA); mirror(B, mirB, stB);
  for (const [nm] of ATTRS) mirOK &&= eqU(mirA.get(nm).arr, A.set.buf[nm].array);
  A.views.forEach((v, i) => { mirOK &&= eqU(mirA.get("ind" + i).arr, v.indirect.array); });
}
ok(sameRes, `same result old vs new over ${FRAMES} frames (buffers bit for bit, records, chunks / groups / boxes, sphere, visibility, view + shadow cull lists)`);
ok(mirOK, "the GPU copy (three r187's range upload replayed) equals the CPU buffers every frame: nothing changed is left out");
ok(A.set.grows > 0 && A.set.reallocs > 0, `grows in place and with new buffers exercised (${A.set.grows} / ${A.set.reallocs})`);
// the mechanism (the self-test runs these on the old path: they must fail there)
const mech = (S, st, ref, uUp, uRec, cNew, label) => {
  let f = 0;
  const t = (c, m) => { if (!c) f++; if (!SELF) ok(c, m); else if (!QUIET) console.log(c ? "ok  " : "FAIL", m); };
  t(uUp === 0, `[${label}] a part whose cars did not change uploads 0 floats (${uUp} uploads in ${unchangedWrites} unchanged writes)`);
  t(uRec === 0, `[${label}] and writes no indirect record (${uRec})`);
  t(cNew === 0, `[${label}] the cull entries are kept (new entries after frame 0: ${cNew})`);
  t(ref <= FRAMES + 4, `[${label}] one refresh per set per frame (${ref} in ${FRAMES} frames, ${writes} writes)`);
  return f;
};
if (!QUIET) console.log(`  uploads: new ${stA.calls} writeBuffer / ${stA.floats} floats, old ${stB.calls} / ${stB.floats} (${writes} writes, ${unchangedWrites} unchanged)`);
ok(stA.floats < stB.floats * 0.6 && stA.calls < stB.calls, `new path uploads fewer floats (${stA.floats} vs ${stB.floats}) and fewer writeBuffer calls (${stA.calls} vs ${stB.calls})`);
mech(A, stA, refreshes.A, unchangedUp, unchangedRec, cullEntriesNew, "new");
if (SELF) {
  // the old path on the same frames: count what the mechanism asserts (re-run with the old set's numbers)
  let oldUp = 0, oldRec = 0;
  const S = makeSet(OLD); S.set.begin?.();
  const c2 = { instanceMatrix: new Float32Array(16 * 4), paint: new Float32Array(12), lodFade: new Float32Array(4) };
  const bx = new Float64Array([0, 0, 0, 10, 10, 10]);
  S.set.write(0, 4, c2, bx); for (const [nm] of ATTRS) S.set.buf[nm].clearUpdateRanges(); S.views.forEach((v) => v.indirect.clearUpdateRanges());
  const e0 = S.set.culls.length; S.set.cull(cams[0], 0, S.views[0]); const e1 = S.set.culls;
  S.set.write(0, 4, c2, bx);                                  // the same cars again
  for (const [nm] of ATTRS) oldUp += S.set.buf[nm].updateRanges.length;
  S.views.forEach((v) => { oldRec += v.indirect.updateRanges.length; });
  const kept = S.set.culls.length && S.set.culls === e1 && S.set.culls.length > e0;
  const fo = mech(S, null, refreshes.B, oldUp, oldRec, kept ? 0 : 1, "old");
  ok(fo > 0, `self-test: the mechanism checks FAIL on the old path (${fo} failed: uploads ${oldUp}, records ${oldRec}, culls dropped ${!kept})`);
}
// ------------------------------------------------------------------ item 2: one scene walk a pass tree (nestedWalk.js)
// a stand-in renderer with three r187's walk (Renderer.render: `if (scene.matrixWorldAutoUpdate === true)
// scene.updateMatrixWorld()`) whose scene pass draws two shadow passes of the same scene inside it, as the sun cache does
const src = (f) => readFileSync(path.join(ROOT, f), "utf8");
{
  const three = src("tools/worker/node_modules/three/src/renderers/common/Renderer.js");
  ok(three.includes("if ( scene.matrixWorldAutoUpdate === true ) scene.updateMatrixWorld();"), "three's render() still walks the scene when matrixWorldAutoUpdate (the premise)");
  const run = async (q) => {
    globalThis.location = { search: q };
    const NW = await import(`../../viewer/nestedWalk.js?${q}`);
    const scene = new THREE.Scene(), other = new THREE.Scene();
    const objs = []; for (let i = 0; i < 50; i++) { const o = new THREE.Object3D(); o.position.set(i, i * 0.5, -i); o.rotation.y = i * 0.1; (i % 3 ? scene : objs[i - 1] || scene).add(o); objs.push(o); }
    let walks = 0; const w0 = scene.updateMatrixWorld.bind(scene); scene.updateMatrixWorld = (f) => { walks++; return w0(f); };
    const mats = [];
    const R = { render(s, cam) { if (s.matrixWorldAutoUpdate === true) s.updateMatrixWorld(); mats.push(objs.map((o) => o.matrixWorld.elements.join()).join("|")); if (s === scene && !this.inner) { this.inner = true; this.render(scene, cam); this.render(scene, cam); this.render(other, cam); this.inner = false; } } };
    NW.installNestedWalk(R, scene);
    const cam = new THREE.PerspectiveCamera();
    for (let f = 0; f < 3; f++) { objs[5].position.x += 1; objs[7].rotation.z += 0.2; R.render(scene, cam); }
    return { walks, mats, auto: scene.matrixWorldAutoUpdate, stats: NW.nestedWalkStats(), on: NW.NESTED_WALK };
  };
  const N = await run("perf8=new"), O = await run("perf8=old");
  ok(N.on && !O.on, "?perf8=old leaves render() as three's");
  ok(N.mats.join("#") === O.mats.join("#"), `every pass sees the same world matrices with and without the nested walks (${N.mats.length} passes over 3 frames, objects moved between frames)`);
  ok(N.auto === true, "matrixWorldAutoUpdate restored after the nested passes");
  const mechOK = N.walks === 3, oldMech = O.walks === 3;
  ok(mechOK, `one walk of the city scene a frame (new ${N.walks}, old ${O.walks} in 3 frames; skipped ${N.stats.skipped})`);
  if (SELF) ok(!oldMech, `self-test: the one-walk check FAILS on the old path (${O.walks} walks)`);
  // no hook of ours moves an object during a render (the premise): the onBeforeRender assignments are the known ones
  const { readdirSync } = await import("node:fs");
  const hooks = [];
  for (const f of readdirSync(path.join(ROOT, "viewer"), { recursive: true })) {
    if (!String(f).endsWith(".js")) continue;
    const rel = "viewer/" + String(f).split(path.sep).join("/");
    for (const _ of src(rel).matchAll(/onBeforeRender *= /g)) hooks.push(rel);
  }
  hooks.sort();
  const known = ["viewer/cellCull.js", "viewer/cellCull.js", "viewer/drive/tyreMarks.js", "viewer/multiDraw.js"];
  ok(JSON.stringify(hooks) === JSON.stringify(known), `the viewer's onBeforeRender hooks are the reviewed ones (none moves an object: rule nested-render-walk): ${hooks.join(", ")}`);
  ok(/installNestedWalk\(renderer, scene\);/.test(src("viewer/main.js")), "main.js installs the nested walk on the city scene");
}
// wiring
const fleet = src("viewer/carFleet.js"), md = src("viewer/multiDraw.js"), feat = src("viewer/features.js");
ok(/if \(MD_DIFF\) for \(let i = 0; i < all\.length; i\+\+\) all\[i\]\.set\?\.begin\(\);/.test(fleet) && /if \(MD_DIFF\) for \(let i = 0; i < all\.length; i\+\+\) all\[i\]\.set\?\.end\(\);/.test(fleet), "carFleet.update brackets its set writes with begin() / end()");
ok(/if \(MD_DIFF\) for \(const m of this\.meshes\) m\.set\.begin\(\);/.test(md) && /if \(MD_DIFF\) for \(const m of this\.meshes\) m\.set\.end\(\);/.test(md), "MultiStreamPool.commit brackets its writes");
ok(/old\("perf8", "perf"/.test(feat), "features row perf8 (?perf8=old)");
ok(!/DynamicDrawUsage/.test(md.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")), "no DynamicDrawUsage in multiDraw.js");
console.log(fails ? `${fails} perf8 check(s) FAILED` : "perf8 checks pass");
process.exit(fails ? 1 : 0);
