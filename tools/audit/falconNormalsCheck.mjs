// gate row `falconnormals` (claude/smallfix2 -> claude/falconnormals, rule normals-agree-with-faces): the dark-blue band
// across the falcon's back. The v2 falcon (models/bird/v2/ = ?falconlook=old, models/bird/v2p/ = the peregrine look: the
// same mesh) shipped body vertices whose normal pointed away from their own faces (a row across the back between the
// wing roots: lit by the sky only), carried from the download's custom split normals through falconV2b.py's bind bake.
// Fixed at the SOURCE (falconV2b.py step 5, fix_normals: the untrusted corners recomputed from the geometry); the load-
// time repair (viewer/falconGym/normalRepair.js, claude/smallfix2) is retired. This row reads the ASSETS themselves:
//   N1 the detector: a synthetic quad with one flipped normal is found, a smooth sphere and a 90 deg crease are not
//   N2 every shipped v2 glb (near + far, both looks): 0 vertices > 60 deg off the area-weighted normal of their own faces
//   N3 the back (the body's vertices whose own faces face up / back in the bind: what the chase camera sees): no band
//      vertex (faces within 60 deg of the camera's side, the normal turned away from it), the normals' angle to their
//      faces' smooth normal at p95 <= BACK_P95 and at most BACK_FRAC of them past BACK_SOFT deg (no faceting, no band;
//      the far LOD's big triangles get looser numbers)
//   N4 self-test: the glbs as shipped before the fix (git OLD_REF, near + far) fail N2 and N3 (144 / 149 body vertices)
//   N5 the repair is retired: viewer/falconGym/normalRepair.js gone, gymBird.js does not import it; falconV2b.py runs the fix
//   node tools/audit/falconNormalsCheck.mjs [--quiet] [--glb <file>]...   (--glb: that file's numbers only)
import { readFileSync, existsSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readGlb } from "../mesh_audit/glb.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const QUIET = process.argv.includes("--quiet");
const fails = [], lines = [];
const COS = 0.5;                         // 60 deg: a smooth normal on a 90 deg crease (the beak's edges) is 45 deg off: kept
const BACK_P95 = { near: 25, far: 45 }, BACK_SOFT = 25, BACK_FRAC = { near: 0.05, far: 0.2 };   // the far LOD's big triangles bend more
const OLD_REF = "24956a69";              // claude/foundation before claude/falconnormals: the glbs with the band

const getter = (A) => ({ n: A.length / 3, x: (i) => A[i * 3], y: (i) => A[i * 3 + 1], z: (i) => A[i * 3 + 2] });
/** per vertex: its own faces' area-weighted normal (own) and the welded smooth one (all faces at its position) */
function faceNormals(P, I) {
  const p = getter(P), V = p.n, key = new Map(), id = new Int32Array(V);
  for (let v = 0; v < V; v++) { const k = `${p.x(v).toFixed(5)},${p.y(v).toFixed(5)},${p.z(v).toFixed(5)}`; let g = key.get(k); if (g === undefined) key.set(k, (g = key.size)); id[v] = g; }
  const weld = new Float64Array(key.size * 3), own = new Float64Array(V * 3), area = new Float64Array(key.size);
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ux = p.x(b) - p.x(a), uy = p.y(b) - p.y(a), uz = p.z(b) - p.z(a), wx = p.x(c) - p.x(a), wy = p.y(c) - p.y(a), wz = p.z(c) - p.z(a);
    const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx, fa = Math.hypot(fx, fy, fz);
    for (const v of [a, b, c]) { own[v * 3] += fx; own[v * 3 + 1] += fy; own[v * 3 + 2] += fz; const g = id[v]; weld[g * 3] += fx; weld[g * 3 + 1] += fy; weld[g * 3 + 2] += fz; area[g] += fa; }
  }
  return { V, id, own, weld, area };
}
const unit = (A, i) => { const l = Math.hypot(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]); return l > 1e-14 ? [A[i * 3] / l, A[i * 3 + 1] / l, A[i * 3 + 2] / l, l] : null; };
const dotN = (N, v, u) => { const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1; return (N[v * 3] * u[0] + N[v * 3 + 1] * u[1] + N[v * 3 + 2] * u[2]) / l; };

/** the vertices whose normal is more than acos(cos) off their own faces */
export function badNormals(P, N, I, cos = COS) {
  const F = faceNormals(P, I), out = [];
  for (let v = 0; v < F.V; v++) { const o = unit(F.own, v); if (!o) continue; const c = dotN(N, v, o); if (c < cos) out.push({ v, cos: c }); }
  return out;
}
/** the back (glTF: up +Y, the nose +Z; the bind = the perched idle): the body's vertices whose own faces face up / back
 *  (what the chase camera sees): their normals' angles to those faces (deg), and the band's vertices (the normal turned
 *  away from the camera's side while the faces look at it: lit by the sky only) */
const BACK_DIR = [0, 0.5, -Math.sqrt(0.75)];
export function backAngles(P, N, I) {
  const F = faceNormals(P, I), out = [];
  let band = 0;
  for (let v = 0; v < F.V; v++) {
    const o = unit(F.own, v); if (!o) continue;
    if (o[0] * BACK_DIR[0] + o[1] * BACK_DIR[1] + o[2] * BACK_DIR[2] < 0.3) continue;
    out.push(Math.acos(Math.max(-1, Math.min(1, dotN(N, v, o)))) * 180 / Math.PI);
    if (o[0] * BACK_DIR[0] + o[1] * BACK_DIR[1] + o[2] * BACK_DIR[2] > 0.5 && dotN(N, v, BACK_DIR) < 0) band++;
  }
  out.band = band;
  return out;
}

{ // N1
  const P = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], I = [0, 1, 2, 0, 2, 3], N = [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 1];
  const b = badNormals(P, N, I);
  if (b.length !== 1 || b[0].v !== 2) fails.push(`N1 the flipped normal of a quad not found alone (${b.map((x) => x.v)})`);
  const SP = [], SN = [], SI = [], R = 12;
  for (let i = 0; i <= R; i++) for (let j = 0; j <= R; j++) { const th = Math.PI * i / R, ph = 2 * Math.PI * j / R; const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; SP.push(...n); SN.push(...n); }
  for (let i = 0; i < R; i++) for (let j = 0; j < R; j++) { const a = i * (R + 1) + j, b2 = a + R + 1; SI.push(a, a + 1, b2, a + 1, b2 + 1, b2); }
  const sb = badNormals(SP, SN, SI).length;
  const CP = [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 0], CN = [0, -1, 0, 0, -1, 0, 0, -1, 0, 0, 0, -1, 0, 0, -1, 0, 0, -1], CI = [0, 1, 2, 3, 4, 5];
  const cb = badNormals(CP, CN, CI).length;
  if (sb || cb) fails.push(`N1 false hits: sphere ${sb}, split crease ${cb}`);
}
const GLBS = ["models/bird/v2/falcon_v2.glb", "models/bird/v2/falcon_v2_far.glb", "models/bird/v2p/falcon_v2.glb", "models/bird/v2p/falcon_v2_far.glb"];
const isBody = (p) => /M_Falcon\./.test(p.slot || "") || /M_Falcon\./.test(p.name || "");
async function judge(file) {
  const { parts } = await readGlb(file);
  let bad = 0, past90 = 0, body = 0, band = 0; const back = [];
  for (const p of parts) {
    if (!p.normals || !p.index) continue;
    const b = badNormals(p.positions, p.normals, p.index);
    bad += b.length; past90 += b.filter((x) => x.cos < 0).length;
    if (isBody(p)) { body += b.length; const a = backAngles(p.positions, p.normals, p.index); band += a.band; back.push(...a); }
  }
  back.sort((a, b) => a - b);
  const max = back.length ? back[back.length - 1] : 0, soft = back.filter((a) => a > BACK_SOFT).length / Math.max(1, back.length);
  const p95 = back.length ? back[Math.floor(0.95 * (back.length - 1))] : 0;
  return { bad, past90, body, band, n: back.length, max, soft, p95 };
}
const verdict = (s, k) => [s.bad ? `${s.bad} vertices > 60 deg off their faces` : "", s.band ? `back: ${s.band} band vertices (normal turned away, faces toward the camera)` : "", s.p95 > BACK_P95[k] ? `back p95 ${s.p95.toFixed(1)} deg > ${BACK_P95[k]}` : "", s.soft > BACK_FRAC[k] ? `back ${(100 * s.soft).toFixed(1)} % past ${BACK_SOFT} deg > ${100 * BACK_FRAC[k]} %` : ""].filter(Boolean);
const fmt = (s) => `${s.bad} bad (${s.past90} past 90 deg, body ${s.body}), back ${s.n} vertices: band ${s.band}, max ${s.max.toFixed(1)} deg, p95 ${s.p95.toFixed(1)}, ${(100 * s.soft).toFixed(2)} % past ${BACK_SOFT}`;
if (process.argv.includes("--glb")) { // a glb of one's own (a trial build): its numbers, no verdict
  for (let i = 0; i < process.argv.length; i++) if (process.argv[i] === "--glb") { const f = process.argv[i + 1], s = await judge(f); console.log(`${f}: ${fmt(s)}; ${verdict(s, /_far/.test(f) ? "far" : "near").join(", ") || "passes"}`); }
  process.exit(0);
}
for (const f of GLBS) { // N2 + N3
  const file = path.join(ROOT, f);
  if (!existsSync(file)) { fails.push(`N2 ${f} missing`); continue; }
  const s = await judge(file), v = verdict(s, /_far/.test(f) ? "far" : "near");
  lines.push(`${f.replace("models/bird/", "")}: ${fmt(s)}`);
  if (v.length) fails.push(`N2/N3 ${f}: ${v.join(", ")}`);
}
{ // N4 the self-test: the glbs before the fix (from git) fail
  let tmp = null;
  try {
    tmp = mkdtempSync(path.join(os.tmpdir(), "falconnormals-"));
    for (const f of GLBS) {
      const buf = execFileSync("git", ["-C", ROOT, "show", `${OLD_REF}:${f}`], { maxBuffer: 64 << 20 });
      const t = path.join(tmp, f.replace(/\//g, "_")); writeFileSync(t, buf);
      const k = /_far/.test(f) ? "far" : "near", s = await judge(t), v = verdict(s, k);
      lines.push(`N4 ${OLD_REF} ${f.replace("models/bird/", "")}: ${fmt(s)}`);
      if (s.body < 40 || !v.some((x) => /^back/.test(x)) || v.length < 2) fails.push(`N4 self-test: ${OLD_REF}'s ${f} not caught (body ${s.body} bad, ${v.join(", ") || "passes"})`);
    }
  } catch (e) { fails.push(`N4 self-test: the glbs at ${OLD_REF} not read (${String(e.message || e).split("\n")[0]})`); }
  finally { if (tmp) rmSync(tmp, { recursive: true, force: true }); }
}
{ // N5 the load-time repair retired
  if (existsSync(path.join(ROOT, "viewer/falconGym/normalRepair.js"))) fails.push("N5 viewer/falconGym/normalRepair.js still there (the assets are fixed: retire it)");
  const src = readFileSync(path.join(ROOT, "viewer/falconGym/gymBird.js"), "utf8");
  if (/normalRepair|repairGeometry/.test(src)) fails.push("N5 gymBird.js still runs the load-time repair");
  const py = readFileSync(path.join(ROOT, "tools/blender/falconV2b.py"), "utf8");
  if (!/if NORMALS == "fix": fix_normals\(me\)/.test(py)) fails.push("N5 falconV2b.py does not run fix_normals on the bind mesh");
}
console.log(`${fails.length ? "FAIL" : "PASS"} falconnormals: ${lines.join("; ")}${fails.length ? ": " + fails.join("; ") : ""}`);
if (!QUIET) for (const f of fails) console.log("  " + f);
process.exit(fails.length ? 1 : 0);
