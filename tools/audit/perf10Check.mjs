// PERF10 GATE (claude/perf10, rule pool-chunk-place, docs/perf/AUDIT_2026-12-04.md row 3): a stream pool's refresh
// uploads only the multi-draw chunks that changed, the real modules in node (viewer/instanceStream.js Streamer /
// StreamPool, viewer/multiDraw.js MultiStreamPool / MultiDrawSet / mergeStreamPools) over three r187.
//   node --import ./tools/heap/register.mjs tools/audit/perf10Check.mjs [--quiet] [--self-test] [--refreshes N]
// WHY: the trees, roofs and merged street kits re-gather their LOD bands round the camera every 2-3 m moved and pack
// each band contiguously, so one instance entering a cell near the start shifts every instance after it. perf8's
// compare (writeDiff: one changed span, a float compare of the whole part) still sent ~75 % of the trees' buffers a
// refresh and spent ~0.3 ms comparing. Now a chunk made of the same source runs as last time keeps its place (its
// indirect record points at it), the others go up back to back in one free gap.
// Two worlds fed the same drive: A = the default (MD_PLACE), B = ?perf10=old (perf8's writeDiff, the gather's layout).
// Each has tree-like pools (MultiStreamPool, 3 LOD bands x 4 variants, 23 floats an instance) and kit-like pools
// (plain StreamPools merged by mergeStreamPools: the patched commit), 25 tiles, a camera driving a loop, tiles leaving
// and coming back, props patched (StreamPool.patch) on the way. Checks after every refresh:
//   1. the same picture: per set and part the same n, chunks (counts, boxes), groups, box; per chunk the same instances
//      bit for bit in every column (A at its place, B at the gather's); the indirect records the same but for
//      firstInstance = the chunk's place; the same sphere, visibility and view + shadow cull lists; the chunks of a
//      part inside its region and not overlapping;
//   2. the GPU copy: three r187's upload replayed on a mirror of every buffer (WebGPUAttributeUtils.updateAttribute:
//      no update range = the whole array, else each range; a new attribute = whole at its first draw): A's mirror
//      equals its CPU arrays (nothing changed is left out), every refresh;
//   3. the mechanism (bytes uploaded, writeBuffer calls; printed): A < 50 % of B's floats, calls <= 1.25 x B's, the
//      contiguous fall-back on < 10 % of the writes; a patch after a kept chunk lands where the chunk is;
//   4. wiring: MultiStreamPool.commit and the merged kits' commit pass the copy log; the features row; the switch.
// --self-test: runs 3 with B as the subject: it must FAIL there (so the check would have caught the old behaviour).
import * as THREE from "three/webgpu";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet"), SELF = process.argv.includes("--self-test");
const ai = process.argv.indexOf("--refreshes"), REFRESHES = ai > 0 ? +process.argv[ai + 1] : 260;
globalThis.window = globalThis;
globalThis.location = { search: "?indpool=old" };
const NEW = await import("../../viewer/multiDraw.js?new");
globalThis.location = { search: "?indpool=old&perf10=old" };
const OLD = await import("../../viewer/multiDraw.js?old");
const IS = await import("../../viewer/instanceStream.js");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else if (!QUIET) console.log("ok  ", m); return c; };
ok(NEW.MD_PLACE === true && OLD.MD_PLACE === false && OLD.MD_DIFF === true, "?perf10=old switches the chunk placement off (perf8's writeDiff stays)");
// (multi-draw needs WebGPU's indirect-first-instance: a stand-in renderer that has it, so mergeStreamPools merges)
const fakeR = { backend: { isWebGPUBackend: true, device: { features: new Set(["indirect-first-instance"]) } } };
NEW.setMultiDrawRenderer(fakeR); OLD.setMultiDrawRenderer(fakeR);

const TILE = 200, NT = 5, VAR = 4, KITS = 3;
const TREE_ATTRS = [["instanceMatrix", 16], ["treeXf", 3], ["treePos", 3], ["treeSlot", 1]];
const BANDS = [[0, 46], [46, 126], [126, 406]];
const tri = () => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3)); g.setIndex([0, 1, 2]); return g; };

/** one world on module M: the pools, their streamer, the tiles' source makers (seeded: both worlds equal) */
function makeWorld(M) {
  let seed = 9001;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const sets = BANDS.map((_, l) => {
    const s = new M.MultiDrawSet({ name: `t${l}`, parts: VAR, attrs: TREE_ATTRS, cap0: l === 2 ? 1024 : 256 });
    s.pad = 26;
    const v = s.addView({ geoms: Array.from({ length: VAR }, tri), material: new THREE.MeshBasicNodeMaterial(), castShadow: true });
    s.addView({ shareOf: v, material: new THREE.MeshBasicNodeMaterial(), renderOrder: -1 });
    return s;
  });
  const cols = TREE_ATTRS.map(([a, w]) => [a, a, w]);
  const trees = Array.from({ length: VAR }, (_, v) => new M.MultiStreamPool(`tree${v}`, BANDS.map(([l0, l1], l) => ({ set: sets[l], part: v, l0, l1, attrs: cols })), 0, 0));
  // kit-like: plain StreamPools, one InstancedMesh per LOD sharing a material per LOD, merged into sets (patchPool)
  const root = new THREE.Group(), kmat = [new THREE.MeshBasicNodeMaterial(), new THREE.MeshBasicNodeMaterial()];
  const kits = Array.from({ length: KITS }, (_, k) => new IS.StreamPool(`kit${k}`, [[0, 60], [60, 200]].map(([l0, l1], l) => {
    const mesh = new THREE.InstancedMesh(tri(), kmat[l], 1); mesh.name = `kit${k}-lod${l}`; root.add(mesh);
    return { mesh, l0, l1, attrs: [["instanceMatrix", "instanceMatrix", 16], ["iVar", "iVar", 4]] };
  }), 1, 6));
  const merged = M.mergeStreamPools(kits);
  const streamer = new IS.Streamer({ name: "perf10", pools: [...trees, ...kits], fades: new IS.FadeSlots(64), margin: 6, trigger: 2.5, budget: 1e9 });
  const kitSets = [...new Set(kits.flatMap((p) => p.meshes.map((m) => m.set)).filter(Boolean))];
  // a tile: trees along streets + a park; kit pieces along the streets
  const make = (tx, tz) => {
    const m4 = new THREE.Matrix4(), sc = new THREE.Vector3(), out = {};
    const by = Array.from({ length: VAR }, () => []), kb = Array.from({ length: KITS }, () => []);
    const N = 240 + Math.floor(rnd() * 80);
    for (let i = 0; i < N; i++) {
      let x, z;
      if (rnd() < 0.6) { const st = Math.floor(rnd() * 5); x = tx * TILE + rnd() * TILE; z = tz * TILE + st * 40 + 8 + rnd() * 2; if (rnd() < 0.5) [x, z] = [tx * TILE + (z - tz * TILE), tz * TILE + (x - tx * TILE)]; }
      else { x = tx * TILE + 50 + rnd() * 80; z = tz * TILE + 110 + rnd() * 70; }
      by[Math.floor(rnd() * VAR)].push([x, z, rnd() * 3, rnd() * 6.28, 0.8 + rnd() * 0.5]);
      if (rnd() < 0.5) kb[Math.floor(rnd() * KITS)].push([x + 3, z + 1, rnd() * 2, rnd() * 6.28]);
    }
    return (slot) => {
      by.forEach((list, v) => {
        const n = list.length; if (!n) return;
        const M16 = new Float32Array(n * 16), X = new Float32Array(n * 3), Q = new Float32Array(n * 3), S = new Float32Array(n), C = new Float32Array(n * 4);
        list.forEach(([x, z, y, rot, s], i) => { m4.makeRotationY(rot); m4.scale(sc.set(s, s, s)); m4.setPosition(x, y, z); M16.set(m4.elements, i * 16); X.set([Math.cos(rot), Math.sin(rot), s], i * 3); Q.set([x, y, z], i * 3); S[i] = slot + 1024 * (1 + (i % 8)); C.set([x, y, z, 0], i * 4); });
        out[`tree${v}`] = IS.buildSource(n, { instanceMatrix: [M16, 16], treeXf: [X, 3], treePos: [Q, 3], treeSlot: [S, 1] }, C);
      });
      kb.forEach((list, k) => {
        if (!list.length) return;
        const a = new Float32Array(list.length * 4);
        list.forEach((r, i) => a.set(r, i * 4));
        out[`kit${k}`] = IS.sourceFromYaw(a, 4, 1.2, { iVar: (o, t) => { t[0] = slot; t[1] = a[o + 3]; t[2] = o; t[3] = 1; } });
      });
      return out;
    };
  };
  const makers = new Map();
  for (let tx = 0; tx < NT; tx++) for (let tz = 0; tz < NT; tz++) makers.set(`${tx}_${tz}`, make(tx, tz));
  const groups = new Map();
  const add = (name) => { const g = groups.get(name) || new THREE.Group(); g.userData.fade = 1; groups.set(name, g); streamer.addTile(name, g, makers.get(name)); };
  for (const name of makers.keys()) add(name);
  return { M, sets: [...sets, ...kitSets], trees, kits, merged, streamer, add };
}
const A = makeWorld(NEW), B = makeWorld(OLD);
ok(A.merged === KITS * 2 && B.merged === KITS * 2 && A.kits.every((p) => p.meshes.every((m) => m.merged)), `the kit pools are merged into multi-draw sets on both (${A.merged} / ${B.merged} meshes: the patched commit is exercised)`);

// ------------------------------------------------------------------ the GPU mirror (three r187's upload replayed)
function mirror(W, mir, stat) {
  const sync = (a, key) => {
    let m = mir.get(key);
    const src = new Uint32Array(a.array.buffer, a.array.byteOffset, a.array.length);
    if (!m || m.src !== a || m.arr.length !== src.length) { m = { arr: Uint32Array.from(src), ver: a.version, src: a }; mir.set(key, m); stat.calls++; stat.floats += src.length; a.clearUpdateRanges(); return; }
    if (a.version === m.ver) return;
    m.ver = a.version;
    if (!a.updateRanges.length) { m.arr.set(src); stat.calls++; stat.floats += src.length; }
    else for (const r of a.updateRanges) { m.arr.set(src.subarray(r.start, r.start + r.count), r.start); stat.calls++; stat.floats += r.count; }
    a.clearUpdateRanges();
  };
  W.sets.forEach((s, i) => {
    for (const [nm] of s.attrs) sync(s.buf[nm], `${i}:${nm}`);
    s.views.forEach((v, j) => { if (!v.shared) sync(v.indirect, `${i}:ind${j}`); });
  });
}
const eqMirror = (W, mir) => W.sets.every((s, i) => s.attrs.every(([nm]) => { const a = s.buf[nm].array, m = mir.get(`${i}:${nm}`).arr; const u = new Uint32Array(a.buffer, a.byteOffset, a.length); for (let q = 0; q < u.length; q++) if (u[q] !== m[q]) return false; return true; })
  && s.views.every((v, j) => { if (v.shared) return true; const a = v.indirect.array, m = mir.get(`${i}:ind${j}`).arr; for (let q = 0; q < a.length; q++) if (a[q] !== m[q]) return false; return true; }));
const mirA = new Map(), mirB = new Map(), stA = { calls: 0, floats: 0 }, stB = { calls: 0, floats: 0 };

// ------------------------------------------------------------------ the same picture
const u32 = (f) => new Uint32Array(f.buffer, f.byteOffset, f.length);
const eqArr = (x, y, n) => { for (let i = 0; i < n; i++) if (x[i] !== y[i]) return false; return true; };
const cams = [new THREE.PerspectiveCamera(60, 1.6, 0.5, 2000), new THREE.OrthographicCamera(-300, 300, 300, -300, 1, 3000)];
let why = "";
function samePicture(f) {
  for (let si = 0; si < A.sets.length; si++) {
    const sa = A.sets[si], sb = B.sets[si];
    if (sa.parts.length !== sb.parts.length) { why = `set ${si}: parts`; return false; }
    for (let k = 0; k < sa.parts.length; k++) {
      const a = sa.parts[k], b = sb.parts[k];
      if (a.n !== b.n || a.nch !== b.nch || a.ng !== b.ng || !eqArr(a.box, b.box, 6) || !eqArr(a.chBox, b.chBox, a.nch * 6) || !eqArr(a.gBox, b.gBox, a.ng * 6) || !eqArr(a.gEnd, b.gEnd, a.ng)) { why = `set ${si} part ${k}: n / chunks / boxes`; return false; }
      // the chunks of A's part: inside the region, not overlapping
      const iv = [];
      for (let c = 0; c < a.nch; c++) { const s = a.ch[c * 2], m = a.ch[c * 2 + 1]; if (s < 0 || s + m > a.cap) { why = `set ${si} part ${k}: chunk ${c} outside its region`; return false; } iv.push([s, s + m]); }
      iv.sort((p, q) => p[0] - q[0]);
      for (let i = 1; i < iv.length; i++) if (iv[i][0] < iv[i - 1][1]) { why = `set ${si} part ${k}: chunks overlap`; return false; }
      for (let c = 0; c < a.nch; c++) {
        const m = a.ch[c * 2 + 1];
        if (m !== b.ch[c * 2 + 1]) { why = `set ${si} part ${k} chunk ${c}: count`; return false; }
        for (const [nm, w] of sa.attrs) {
          const X = u32(sa.buf[nm].array), Y = u32(sb.buf[nm].array), xa = (a.off + a.ch[c * 2]) * w, yb = (b.off + b.ch[c * 2]) * w;
          for (let i = 0; i < m * w; i++) if (X[xa + i] !== Y[yb + i]) { why = `set ${si} part ${k} chunk ${c}: ${nm} differs`; return false; }
        }
      }
      // the records: the same but firstInstance (= the chunk's place)
      for (let j = 0; j < sa.views.length; j++) {
        const va = sa.views[j], vb = sb.views[j];
        if (va.shared || !va.ranges[k]) continue;
        const RA = va.indirect.array, RB = vb.indirect.array;
        for (let c = 0; c < a.nch; c++) {
          const oa = (va.base + k * sa.chMax + c) * 5, ob = (vb.base + k * sb.chMax + c) * 5;
          if (RA[oa] !== RB[ob] || RA[oa + 1] !== RB[ob + 1] || RA[oa + 2] !== RB[ob + 2] || RA[oa + 3] !== RB[ob + 3] || RA[oa + 4] !== a.off + a.ch[c * 2] || RB[ob + 4] !== b.off + b.ch[c * 2]) { why = `set ${si} part ${k} chunk ${c}: record`; return false; }
        }
      }
    }
    if (!sa.sphere.center.equals(sb.sphere.center) || sa.sphere.radius !== sb.sphere.radius) { why = `set ${si}: sphere`; return false; }
    for (let j = 0; j < sa.views.length; j++) {
      if (sa.views[j].mesh.visible !== sb.views[j].mesh.visible) { why = `set ${si} view ${j}: visibility`; return false; }
      for (const cam of cams) { const la = sa.cull(cam, f, sa.views[j]), lb = sb.cull(cam, f, sb.views[j]); if (la.length !== lb.length || !eqArr(la, lb, la.length)) { why = `set ${si} view ${j}: cull list`; return false; } }
    }
  }
  return true;
}

// ------------------------------------------------------------------ the drive
let sameAll = true, mirOK = true, full = 0, patched = 0, patchLive = 0;
mirror(A, mirA, stA); mirror(B, mirB, stB); stA.calls = stA.floats = stB.calls = stB.floats = 0;
const cam = { position: new THREE.Vector3() };
const t0 = performance.now();
let wA = 0, wB = 0;
for (let f = 0; f < REFRESHES; f++) {
  const a = f * 2.5 / 320;
  cam.position.set(500 + 320 * Math.cos(a) + 40 * Math.sin(f / 23), 2, 500 + 320 * Math.sin(a));
  // a tile leaves and comes back (new sources, its fade slot quarantined) now and then
  if (f % 37 === 20) { const nm = `${f % NT}_${(f * 3) % NT}`; for (const W of [A, B]) { W.streamer.removeTile(nm); W.add(nm); } }
  let ta = performance.now(); A.streamer.flush(cam); wA += performance.now() - ta;
  ta = performance.now(); B.streamer.flush(cam); wB += performance.now() - ta;
  // a prop knocked over: one instance's matrix patched in a tile near the camera (live where the pool holds it)
  if (f % 11 === 5) {
    const nm = `${Math.min(NT - 1, Math.max(0, Math.floor(cam.position.x / TILE)))}_${Math.min(NT - 1, Math.max(0, Math.floor(cam.position.z / TILE)))}`;
    const vals = new Float32Array(16).map((_, i) => (i % 5 === 0 ? 0 : 0.001 * (f + i)));
    for (const key of ["tree1", "kit0"]) {
      const src = A.streamer.tiles.get(nm)?.srcs?.[key];
      if (!src) continue;
      const i = f % src.n, j = src.inv[i];
      const pool = A.streamer.pools.find((p) => p.key === key);
      const live = pool.meshes.filter((m) => pool.slotOf(m.log || [], src, j) >= 0).length;
      A.streamer.patch(nm, key, i, "instanceMatrix", vals); B.streamer.patch(nm, key, i, "instanceMatrix", vals);
      patched++; patchLive += live;
    }
  }
  for (const s of B.sets) for (const p of s.parts) full += p.n * s.attrs.reduce((q, [, w]) => q + w, 0);
  mirror(A, mirA, stA); mirror(B, mirB, stB);
  mirOK &&= eqMirror(A, mirA) && eqMirror(B, mirB);
  const same = samePicture(f);
  if (!same && sameAll) console.log(`  (first difference at refresh ${f}: ${why})`);
  sameAll &&= same;
}
const ms = performance.now() - t0;
ok(sameAll, `the same picture over ${REFRESHES} refreshes: n, chunks, boxes, groups, every chunk's instances bit for bit, records (firstInstance = the chunk's place), sphere, visibility, view + shadow cull lists; chunks inside their region, not overlapping`);
ok(mirOK, "the GPU copy (three r187's range upload replayed) equals the CPU buffers after every refresh, on both paths");
ok(patched > 10 && patchLive > 0, `props patched on the way (${patched}, ${patchLive} of them live in a band): still the same picture`);
const ps = A.sets.map((s) => s.placeStats).filter(Boolean).reduce((o, p) => { for (const k in p) o[k] = (o[k] || 0) + p[k]; return o; }, {});
const KB = (fl) => (fl * 4 / REFRESHES / 1024).toFixed(1);
if (!QUIET) console.log(`  per refresh: new ${KB(stA.floats)} KB in ${(stA.calls / REFRESHES).toFixed(1)} writeBuffer, ?perf10=old ${KB(stB.floats)} KB in ${(stB.calls / REFRESHES).toFixed(1)}, every live instance ${KB(full)} KB (the path before perf8); chunks kept ${ps.kept} / moved ${ps.moved} (instances ${ps.keptInst} / ${ps.movedInst}), contiguous ${ps.compact} of ${ps.writes} writes, grows ${ps.grows}; refresh + commit ${(wA / REFRESHES).toFixed(2)} vs ${(wB / REFRESHES).toFixed(2)} ms`);
// the mechanism (--self-test: on the old path, where it must fail)
const mech = (st, ref, label, p) => {
  let f = 0;
  const t = (c, m) => { if (!c) f++; if (!SELF) ok(c, m); else if (!QUIET) console.log(c ? "ok  " : "FAIL", m); };
  t(st.floats < ref.floats * 0.5, `[${label}] uploads under half of ?perf10=old's floats (${st.floats} vs ${ref.floats})`);
  t(st.calls <= ref.calls * 1.25, `[${label}] writeBuffer calls at most 1.25 x ?perf10=old's (${st.calls} vs ${ref.calls})`);
  t(!!p && p.writes > 0 && p.compact < p.writes * 0.1 && p.keptInst > p.movedInst, `[${label}] chunks kept in place: the contiguous fall-back on < 10 % of the writes (${p ? `${p.compact} of ${p.writes}` : "none"}), more instances kept than moved`);
  return f;
};
mech(stA, stB, "new", ps);
if (SELF) {
  const pb = B.sets.map((s) => s.placeStats).find(Boolean) || null;
  const fo = mech(stB, stB, "old", pb);
  ok(fo > 0, `self-test: the mechanism checks FAIL on ?perf10=old (${fo} failed)`);
}
// wiring
// (rule source-checks-eol: the main checkout has core.autocrlf on, so a file the merge writes there is CRLF while a
// worktree's is LF: the wiring regexes below match a bare LF, so the text is normalised first; the merge of 2026-12-05
// failed this row in the main checkout only)
const eol = (t) => t.replace(/\r\n/g, "\n");
const src = (f) => eol(readFileSync(path.join(ROOT, f), "utf8"));
const md = src("viewer/multiDraw.js"), feat = src("viewer/features.js");
{ const crlf = md.replace(/\n/g, "\r\n"), RX = /\}\n    if \(MD_DIFF\)/;
  ok(RX.test(md) && !RX.test(crlf) && RX.test(eol(crlf)), "source-checks-eol: the wiring checks read CRLF text as LF (a CRLF copy fails raw, passes normalised)"); }
ok(/m\.set\.write\(m\.part, m\.n, m\.back, m\.box, m\.runs, m\.logB\); \}\n    if \(MD_DIFF\) for \(const m of this\.meshes\) m\.set\.end\(\);/.test(md), "MultiStreamPool.commit passes the gather's copy log");
ok(/if \(m\.merged\) \{ m\.mesh\.count = m\.n; m\.mesh\.visible = m\.n > 0; m\.set\.write\(m\.part, m\.n, m\.back, m\.box, m\.runs, m\.logB\); \}/.test(md), "the merged kits' commit (patchPool) passes the copy log");
ok(/if \(MD_PLACE && log\) return this\.writePlaced\(/.test(md) && /export const MD_PLACE = MD_DIFF && qs\.get\("perf10"\) !== "old";/.test(md), "MultiDrawSet.write places a stream pool's chunks (MD_PLACE, ?perf10=old: writeDiff)");
ok(/old\("perf10", "perf"/.test(feat), "features row perf10 (?perf10=old)");
ok(!/DynamicDrawUsage/.test(md.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")), "no DynamicDrawUsage in multiDraw.js");
if (!QUIET) console.log(`  (${(ms / 1000).toFixed(1)} s)`);
console.log(fails ? `${fails} perf10 check(s) FAILED` : "perf10 checks pass");
process.exit(fails ? 1 : 0);
