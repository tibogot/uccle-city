// gate row `falconnormals` (claude/smallfix2, rule normals-agree-with-faces): the dark-blue band across the falcon's
// back. The v2 falcon (models/bird/v2/ = ?falconlook=old, models/bird/v2p/ = the peregrine look: the same mesh) ships
// body vertices whose normal points away from their own faces (a row across the back between the wing roots: lit by
// the sky only); viewer/falconGym/normalRepair.js repairs them at load (gymBird.js, unless ?smallfix2=old).
//   N1 the detector: a synthetic quad with one flipped normal is found, a smooth sphere and a 90 deg crease are not
//   N2 every shipped v2 glb (near + far, both looks): the repaired normals leave 0 vertices > 60 deg off their faces
//   N3 the shipped near bodies still carry the class (>= 40 bad vertices: the asset fix in falconV2b.py has not run;
//      when it has, this line says so and the repair is a no-op: retire the repair then)
//   N4 gymBird.js runs the repair on the loaded v2 (+ its far LOD) unless ?smallfix2=old
//   node tools/audit/falconNormalsCheck.mjs [--quiet]
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readGlb } from "../mesh_audit/glb.mjs";
import { badNormals, repairNormals } from "../../viewer/falconGym/normalRepair.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const QUIET = process.argv.includes("--quiet");
const fails = [], lines = [];

{ // N1
  const P = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], I = [0, 1, 2, 0, 2, 3], N = [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 1];
  const b = badNormals(P, N, I);
  if (b.length !== 1 || b[0].v !== 2) fails.push(`N1 the flipped normal of a quad not found alone (${b.map((x) => x.v)})`);
  const r = repairNormals(P, N.slice(), I); if (r.bad !== 1) fails.push("N1 repair count");
  // a sphere (lat-long, smooth normals) and a cube corner with split normals (90 deg crease): nothing found
  const SP = [], SN = [], SI = [], R = 12;
  for (let i = 0; i <= R; i++) for (let j = 0; j <= R; j++) { const th = Math.PI * i / R, ph = 2 * Math.PI * j / R; const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; SP.push(...n); SN.push(...n); }
  for (let i = 0; i < R; i++) for (let j = 0; j < R; j++) { const a = i * (R + 1) + j, b2 = a + R + 1; SI.push(a, a + 1, b2, a + 1, b2 + 1, b2); }
  const sb = badNormals(SP, SN, SI).length;
  const CP = [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 0], CN = [0, -1, 0, 0, -1, 0, 0, -1, 0, 0, 0, -1, 0, 0, -1, 0, 0, -1], CI = [0, 1, 2, 3, 4, 5];
  const cb = badNormals(CP, CN, CI).length;
  if (sb || cb) fails.push(`N1 false hits: sphere ${sb}, split crease ${cb}`);
}
const GLBS = ["models/bird/v2/falcon_v2.glb", "models/bird/v2/falcon_v2_far.glb", "models/bird/v2p/falcon_v2.glb", "models/bird/v2p/falcon_v2_far.glb"];
const shipped = {};
for (const f of GLBS) {
  const file = path.join(ROOT, f);
  if (!existsSync(file)) { fails.push(`N2 ${f} missing`); continue; }
  const { parts } = await readGlb(file);
  let before = 0, past90 = 0, after = 0, body = 0;
  for (const p of parts) {
    if (!p.normals || !p.index) continue;
    const N = Float64Array.from(p.normals);
    const r = repairNormals(p.positions, N, p.index);
    before += r.bad; past90 += r.past90; if (/M_Falcon\./.test(p.slot || "") || /M_Falcon\./.test(p.name || "")) body += r.bad;
    after += badNormals(p.positions, N, p.index).length;
  }
  shipped[f] = { before, past90, body, after };
  lines.push(`${f.replace("models/bird/", "")}: ${before} bad (${past90} past 90 deg, body ${body}) -> ${after}`);
  if (after) fails.push(`N2 ${f}: ${after} vertices still > 60 deg off their faces after the repair`);
}
for (const f of [GLBS[0], GLBS[2]]) {
  const s = shipped[f]; if (!s) continue;
  if (s.before < 40) lines.push(`N3 ${f}: the asset carries ${s.before} bad normals only: the falconV2b.py fix has run? retire the repair (rule normals-agree-with-faces)`);
}
{ // N4
  const src = readFileSync(path.join(ROOT, "viewer/falconGym/gymBird.js"), "utf8").replace(/\r\n/g, "\n");
  if (!/import \{ repairGeometry \} from "\.\/normalRepair\.js"/.test(src)) fails.push("N4 gymBird.js does not import repairGeometry");
  if (!/if \(QS\.get\("smallfix2"\) !== "old"\) for \(const s of \[g\.scene, gFar\?\.scene\]\)[^\n]*repairGeometry\(o\.geometry\)/.test(src)) fails.push("N4 gymBird.js does not repair the loaded v2 and its far LOD (unless ?smallfix2=old)");
}
console.log(`${fails.length ? "FAIL" : "PASS"} falconnormals: ${lines.join("; ")}${fails.length ? ": " + fails.join("; ") : ""}`);
if (!QUIET) for (const f of fails) console.log("  " + f);
process.exit(fails.length ? 1 : 0);
