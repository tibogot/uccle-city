// gate row `xmas3` (claude/xmas3; ?xmas3=old restores both old paths)
// (1) rule rib-shoulders-reach-roof + snow-on-roof-details: the ridge / hip ribs (viewer/facadeGeom.js beam) stood on a
//     FIXED section (shoulders' lower edges 0.35 h = 4.9 cm under the crease): over any slope steeper than ~21 deg across
//     the crease they floated (a 50 deg roof's hip 3.5 cm, a 45 deg gable's ridge 8 cm), and the detail material took no
//     weather: on the snow days a dark rib half under the snow layer = the dark DASHED line along the hips (E4 west of the
//     parvis Saint-Pierre, Saint-Job; docs/CHRISTMAS.md "Three leftovers fixed", listed). Now each shoulder reaches 2 cm
//     into its own face (beamDrops) and the details are weatherized (facades.js wxMat(detailMat)).
//   S1  synthetic creases (gables 15-60 deg, hips of 30-60 deg roofs): every shoulder's lower edge >= 1 cm into its face
//       (new); the fixed section floats on the steeper ones (self-test: the old path shows the class)
//   R1  every rib the tiles E4 + I6 draw (analyseBuildings, _dbg.ribs): 0 floating shoulders now; the old section floats
//       on most of them (self-test)
//   W1  facades.js: the detail material weatherized unless ?xmas3=old, the shoulders' snow range reaching 0.2 up
// (2) rule market-stalls-shelter: the Christmas market's chalets were baked SOLID in the weather's overhead map: their
//     propped shutters (2.2 m up, 1.1 m out) read "under an eave" and the roofs' edges stopped the layer: bare cobbles
//     along every chalet front / foot on the snow days (Place Saint-Job, day 356). Now the chalet's body (wood, trim,
//     shutter, garland ...) is baked as shelter (furniture), its roof felt + fake snow stay solid (the layer on its roof).
//   M1  cityWeather.js STALL_RE on the instanced meshes' real names (xmasCity.js `xmas <piece> lod<k> <slot>[ fade]`):
//       every chalet body slot of the kit's chalet (christmasKit.py build_chalet) shelter, roof_felt / snow_fake not, no
//       other piece; furnOf uses it unless ?xmas3=old (self-test: without it no chalet slot is shelter)
//   node --import ./tools/road_audit/register.mjs tools/audit/xmas3Check.mjs [--quiet]
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyseBuildings, beamDrops, RIB_DROP_MAX, _dbg } from "../../viewer/facadeGeom.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const QUIET = process.argv.includes("--quiet");
const fails = [], lines = [];
const W = 0.26, H = 0.14, HW = W / 2;

/** the gap (m, > 0 = floating) of each shoulder's lower edge over its own face, at the beam's half-width */
function gaps(P, Q, faces, drops) {
  let dx = Q[0] - P[0], dy = Q[1] - P[1], dz = Q[2] - P[2];
  const L = Math.hypot(dx, dy, dz); dx /= L; dy /= L; dz /= L;
  let sx = -dz, sz = dx; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl;
  const ux = -sz * dy, uy = sz * dx - sx * dz, uz = sx * dy;
  const out = [];
  for (const [sg, d] of [[1, drops[0]], [-1, drops[1]]]) {
    const n = faces.find((f) => (f[0] * sx + f[2] * sz) * sg > 0);
    if (!n) continue;
    const ns = n[0] * sx + n[2] * sz, nu = n[0] * ux + n[1] * uy + n[2] * uz;
    if (nu <= 0.05 || Math.abs(ns / nu) * HW + 0.02 > RIB_DROP_MAX) continue;      // (a wall, not a roof face)
    out.push(d - -Math.abs(ns / nu) * HW);
  }
  return out;
}
const rad = (d) => (d * Math.PI) / 180;

{ // S1 synthetic: a gable ridge along x (faces pitched p each way) and a hip (a hipped roof's corner, both faces pitch p)
  let newWorst = -1, oldFloat = 0, n = 0;
  for (let p = 15; p <= 60; p += 5) {
    const s = Math.sin(rad(p)), c = Math.cos(rad(p));
    const cases = [
      { P: [0, 10, 0], Q: [8, 10, 0], F: [[0, c, s], [0, c, -s]] },                                   // ridge
    ];
    // hip: faces facing -z and -x of a square hipped roof, the hip from the corner (0, 0, 0) up toward (+x, +z)
    const t = Math.tan(rad(p)), run = 4;
    cases.push({ P: [0, 0, 0], Q: [run, run * t, run], F: [[0, c, -s], [-s, c, 0]] });
    for (const k of cases) {
      n++;
      const gNew = gaps(k.P, k.Q, k.F, beamDrops(k.P, k.Q, W, H, k.F)), gOld = gaps(k.P, k.Q, k.F, beamDrops(k.P, k.Q, W, H, null));
      newWorst = Math.max(newWorst, ...gNew);
      if (Math.max(...gOld) > 0.01) oldFloat++;
    }
  }
  lines.push(`S1 ${n} synthetic creases: worst shoulder gap new ${(newWorst * 100).toFixed(1)} cm (into the face < 0), old floating on ${oldFloat}`);
  if (newWorst > -0.009) fails.push(`S1 a shoulder not 1 cm into its face (${(newWorst * 100).toFixed(1)} cm)`);
  if (oldFloat < 6) fails.push(`S1 self-test: the fixed section floats on only ${oldFloat} steep creases`);
}

{ // R1 the real tiles
  for (const tile of ["E4", "I6"]) {
    const dir = path.join(ROOT, "data/tiles", tile);
    const doc = JSON.parse(readFileSync(path.join(dir, "buildings.json"), "utf8"));
    const b = readFileSync(path.join(dir, doc.bin || "buildings.bin"));
    const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    const roads = JSON.parse(readFileSync(path.join(dir, "roads.json"), "utf8")), feats = JSON.parse(readFileSync(path.join(dir, "features.json"), "utf8"));
    const run = (xmas3) => {
      _dbg.ribs = [];
      analyseBuildings(doc, buf, roads, feats, { xmas3 });
      const ribs = _dbg.ribs; _dbg.ribs = null;
      let m = 0, mFloat = 0, nFloat = 0;
      for (const r of ribs) {
        const L = Math.hypot(r.Q[0] - r.P[0], r.Q[1] - r.P[1], r.Q[2] - r.P[2]);
        const g = gaps(r.P, r.Q, r.F, r.drops);
        m += L;
        if (g.length && Math.max(...g) > 0.01) { mFloat += L; nFloat++; }
      }
      return { n: ribs.length, m, mFloat, nFloat };
    };
    const nw = run(true), od = run(false);
    lines.push(`R1 ${tile}: ${nw.n} ribs (${nw.m.toFixed(0)} m): floating shoulders new ${nw.nFloat} (${nw.mFloat.toFixed(0)} m), ?xmas3=old ${od.nFloat} (${od.mFloat.toFixed(0)} m)`);
    if (nw.nFloat > 0) fails.push(`R1 ${tile}: ${nw.nFloat} ribs still float over their faces (${nw.mFloat.toFixed(1)} m)`);
    if (od.mFloat < 0.5 * od.m) fails.push(`R1 ${tile} self-test: the old section floats on only ${od.mFloat.toFixed(0)} of ${od.m.toFixed(0)} m`);
  }
}

{ // W1 the detail material's weather
  const src = readFileSync(path.join(ROOT, "viewer/facades.js"), "utf8");
  if (!/const XMAS3_OLD = [^\n]*xmas3=old/.test(src)) fails.push("W1 facades.js: no ?xmas3=old switch");
  const m = src.match(/if \(!XMAS3_OLD\) wxMat\(detailMat, \{[^}]*snowUp: \[([\d.]+), ([\d.]+)\][^}]*\}\);/);
  if (!m) fails.push("W1 facades.js: the detail material is not weatherized (wxMat(detailMat, ... snowUp) unless ?xmas3=old)");
  else if (!(+m[1] <= 0.2 && +m[2] <= 0.5)) fails.push(`W1 the details' snow range [${m[1]}, ${m[2]}] misses a skirted shoulder (~0.2-0.5 up)`);
  // self-test: the source with the call taken out (the old path) must fail the same test
  const mutated = src.replace(/\s*if \(!XMAS3_OLD\) wxMat\(detailMat[^\n]*/, "");
  if (mutated === src || /if \(!XMAS3_OLD\) wxMat\(detailMat, \{[^}]*snowUp/.test(mutated)) fails.push("W1 self-test: removing the details' wxMat is not seen");
  const at = src.indexOf("wxMat(detailMat"), mk = src.indexOf("MATS = { wall: wallMaterial()");
  if (at < 0 || mk < 0 || at > mk) fails.push("W1 the detail material weatherized after the shared set is made (it must be before MATS)");
}

{ // M1 the market stalls as shelter
  const cw = readFileSync(path.join(ROOT, "viewer/weather/cityWeather.js"), "utf8");
  const rm = cw.match(/export const STALL_RE = (\/.*\/);/);
  if (!rm) fails.push("M1 cityWeather.js: no STALL_RE");
  else {
    const STALL = new Function(`return ${rm[1]}`)();
    if (!/furnOf = \(o\) => \{[^\n]*\(!XMAS3_OLD && STALL_RE\.test\(p\.name\)\)/.test(cw)) fails.push("M1 cityWeather.js furnOf does not take STALL_RE (unless ?xmas3=old)");
    const xc = readFileSync(path.join(ROOT, "viewer/christmas/xmasCity.js"), "utf8");
    if (!xc.includes("im.name = `xmas ${name} lod${k} ${slot}${fade ? \" fade\" : \"\"}")) fails.push("M1 xmasCity.js instanced mesh names changed: re-check STALL_RE");
    // the chalet's slots, from its Blender recipe (build_chalet)
    const py = readFileSync(path.join(ROOT, "tools/blender/christmasKit.py"), "utf8");
    const a = py.indexOf("def build_chalet"), e = py.indexOf("\ndef ", a + 10);
    const slots = [...new Set([...py.slice(a, e < 0 ? undefined : e).matchAll(/"((?:chalet|roof|snow|sign|metal|wood|led|bulb|garland|fir|ribbon|gold|wire|chalet_)[a-z_]*)"/g)].map((q) => q[1]).filter((q) => q !== "chalet"))];
    if (!slots.includes("chalet_wood") || !slots.includes("roof_felt")) fails.push(`M1 build_chalet slots not found (${slots.join(", ")})`);
    let shelter = 0;
    for (const k of [0, 1, 2]) for (const fade of ["", " fade"]) for (const s of slots) {
      const nm = `xmas chalet lod${k} ${s}${fade}`, want = s !== "roof_felt" && s !== "snow_fake";
      if (STALL.test(nm) !== want) fails.push(`M1 ${nm}: ${want ? "not shelter" : "shelter (its roof must stay solid: the layer on it)"}`);
      if (STALL.test(nm)) shelter++;
    }
    for (const nm of ["xmas tree lod0 fir_needles", "xmas spans wires", "xmas pole garlands poles", "christmas"]) if (STALL.test(nm)) fails.push(`M1 ${nm} taken as a stall`);
    // self-test: the furniture list alone (?xmas3=old) takes no chalet slot as shelter
    const furn = cw.match(/const FURN_RE = [^\n]*\n\s*: (\/.*\/);/);
    const FURN = furn ? new Function(`return ${furn[1]}`)() : null;
    const oldShelter = FURN ? slots.filter((s) => FURN.test(`xmas chalet lod0 ${s}`)).length : -1;
    if (oldShelter !== 0) fails.push(`M1 self-test: the old furniture list ${FURN ? `takes ${oldShelter} chalet slots` : "not found"}`);
    lines.push(`M1 chalet slots ${slots.join(", ")}: ${shelter} instanced meshes baked as shelter (old path: ${oldShelter})`);
  }
}

if (!QUIET || fails.length) for (const l of lines) console.log(l);
if (fails.length) { for (const f of fails) console.log("FAIL " + f); process.exit(1); }
console.log(`xmas3: PASS (${lines.length} checks)`);
