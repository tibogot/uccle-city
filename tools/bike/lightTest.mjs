// GATE ROW `bikelight` (claude/bikelight 2026-12-03; rules shadow-fit-bounded + lab-time-of-day). The bike lab's light:
//   - THE SHADOW FITTED TO THE LAB (viewer/shadowFit.js, lighting.js updateFitted, viewer/shadowPCSS.js): the map's
//     texel over the riding area at every sun of a summer and a winter day (>= 5 deg) <= 4 cm across / <= 9 cm on the
//     ground along the sun (the old camera-following 90 m box: 4.39 cm / 32 cm at the winter golden sun); the receivers'
//     box inside the light's box; the box a function of the (stepped) sun only (no camera, no focus: refits are
//     bit-identical, a sub-step sun change keeps the step); the bias <= 5 cm + <= 3 cm (old: 24 cm + 5 cm: the ramp
//     feet's peter-panning); the filter adds no render pass, no render target, a bounded tap count
//   - THE TIME OF DAY (viewer/bike/bikeTime.js): every preset = a city Lighting preset + an hour on a day, the sun the
//     city's own function (firmamentCelestial sunDirection, Brussels) - the lab's sun for an hour/day equals the city's;
//     the URL (?time= / ?hour= / ?day= / ?season=); applying a time adds no light (no scene.add / new *Light in the
//     time path; the lamps' 6 pool lights created once at boot); the twilight lift (viewer/twilightEV.js) 0 at every
//     tour preset's sun, smooth, <= 1.4 EV
//   - THE LAMPS: 6 posts off every line (>= 2 m from every obstacle, spot, challenge step), colliders, one instanced
//     draw each for iron and glass
//   - the switches ?bikeshadow=old / ?biketime=old / ?bikesky=old restore the old paths (and fail the checks above)
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { Vector3 } from "three";
import { fitShadowBox, fitBias, lightBasis, toLight } from "../../viewer/shadowFit.js";
import { SunStepper } from "../../viewer/sunStep.js";
import { LAB_TIMES, LAB_DAY, labTimeFromUrl, applyLabTime } from "../../viewer/bike/bikeTime.js";
import { twilightLiftEV, LIFT_EV } from "../../viewer/twilightEV.js";
import { sunDirection } from "../../vendor/firmament/firmamentCelestial.js";
import { sunInfo } from "../../viewer/seasons/season.js";
import { presetHour, SUMMER_DAY } from "../../viewer/seasons/seasonMode.js";
import { SPOT, SPOT_SPOTS, SOLIDS, SPOT_LAMPS, CONES, BINS, labShadowArea, spotColliders } from "../../viewer/bike/bikeSpot.js";
import { CORNER } from "../../viewer/bike/bikeCorner.js";
import { CHALLENGES } from "../../viewer/bike/bikeChallenge.js";
import { KIND } from "../../viewer/drive/colliders.js";

const quiet = process.argv.includes("--quiet");
const rows = [];
let failed = 0;
const check = (name, ok, got, want) => { rows.push([name, ok ? "PASS" : "FAIL", got, want]); if (!ok) failed++; };
const cm = (m) => `${(m * 100).toFixed(2)} cm`;
const T0 = performance.now();
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const LAT = 50.8, MAP = 4096;
const A = labShadowArea();
// the city's preset hours (viewer/lighting.js FIRM_TIMES, summer) - the lab's text check below keeps them in step
const FIRM_HOURS = { golden: 18.7, midday: 13.0, overcast: 13.0, twilight: 20.45, night: 23.4, misty: 7.6 };
const sun = (hours, day) => { const v = sunDirection({ hours, dayOfYear: day, latitude: LAT }, new Vector3()); return { x: v.x, y: v.y, z: v.z }; };
const elev = (d) => Math.asin(d.y) * 180 / Math.PI;

// ---------------------------------------------------------------- 1. the texel over the lab, every sun of two days
/** the old path's numbers for the lab: lighting.update(.., half 60) -> want 63.2 -> the 90 m level of shadowFade.levels */
const OLD_BOX = 90, oldTexel = (2 * OLD_BOX) / MAP;
const oldAlong = (d) => oldTexel / Math.max(1e-3, d.y);
let worst = { across: 0, along: 0 }, worstOld = 0, nSun = 0, inside = true, insideWhy = "";
for (const day of [SUMMER_DAY, 337]) for (let h = 4; h <= 21; h += 0.25) {
  const d = sun(h, day);
  if (elev(d) < 5) continue;
  nSun++;
  const f = fitShadowBox(d, A, MAP);
  worst.across = Math.max(worst.across, f.texelX); worst.along = Math.max(worst.along, f.alongGround, f.texelY);
  worstOld = Math.max(worstOld, oldAlong(d));
  // every receiver corner inside the box (|u| <= hx, |v| <= hy) and inside the depth range
  for (let i = 0; i < 8; i++) {
    const p = { x: i & 1 ? A.x1 : A.x0, y: i & 2 ? A.y1 : A.y0, z: i & 4 ? A.z1 : A.z0 }, l = toLight(f, p);
    const depth = f.dist - l.w;                                  // from the shadow camera
    if (Math.abs(l.u) > f.hx + 1e-6 || Math.abs(l.v) > f.hy + 1e-6 || depth < f.near || depth > f.far) { inside = false; insideWhy = `day ${day} ${h} h corner ${i}: u ${l.u.toFixed(2)}/${f.hx} v ${l.v.toFixed(2)}/${f.hy} depth ${depth.toFixed(1)} [${f.near}, ${f.far.toFixed(1)}]`; }
  }
  // a 30 m caster's top up-sun of the area's far corner is inside the depth range
  const reachD = f.dist - (Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => toLight(f, { x: i & 1 ? A.x1 : A.x0, y: i & 2 ? A.y1 : A.y0, z: i & 4 ? A.z1 : A.z0 }).w)) + 30 / Math.max(0.05, d.y));
  if (reachD < f.near) { inside = false; insideWhy = `day ${day} ${h} h: a 30 m caster past the near plane`; }
}
const dW = sun(presetHour("golden", 18.7, sunInfo(337), sunInfo(SUMMER_DAY)), 337), fW = fitShadowBox(dW, A, MAP);
check("the lab's sun shadow is fitted to the lab: the map's texel over the riding area, every sun >= 5 deg of a summer and a winter day, <= 4 cm across and <= 9 cm on the ground along the sun",
  worst.across <= 0.04 && worst.along <= 0.09 && nSun > 80,
  `${nSun} suns: worst ${cm(worst.across)} across, ${cm(worst.along)} along the ground; winter golden (${elev(dW).toFixed(1)} deg) ${cm(fW.texelX)} x ${cm(fW.texelY)}, ${cm(fW.alongGround)} on the ground (old box 90 m: ${cm(oldTexel)}, ${cm(oldAlong(dW))}; old worst ${cm(worstOld)})`,
  "<= 4 / 9 cm");
check("the light's box holds every receiver of the lab (the 8 corners of the area inside x / y / depth) and a 30 m caster up-sun of it", inside, insideWhy || `area x ${A.x0}..${A.x1}, z ${A.z0}..${A.z1}, y ${A.y0.toFixed(1)}..${A.y1.toFixed(1)}`, "inside");

// ---------------------------------------------------------------- 2. static: the box is the sun's alone
{
  const d = sun(16.3, LAB_DAY), a = fitShadowBox(d, A, MAP), b = fitShadowBox({ ...d }, { ...A }, MAP);
  const same = ["hx", "hy", "cx", "cy", "cz", "near", "far", "dist"].every((k) => a[k] === b[k]);
  // a camera / bike moving does not enter: updateFitted reads no focus, no camera, no cameraY / groundY
  const L = read("viewer/lighting.js");
  const body = L.slice(L.indexOf("  updateFitted() {"), L.indexOf("\n  }\n", L.indexOf("  updateFitted() {")));
  const noCam = body.length > 200 && !/focus|this\.camera|cameraY|groundY|controls/.test(body);
  const called = /if \(this\.shadowFit\) \{ this\.updateFitted\(\); return; \}/.test(L);
  // the centre lies on whole texels across the light (snapped), whole metres in depth
  const B = lightBasis(d), u = a.cx * B.x.x + a.cy * B.x.y + a.cz * B.x.z, v = a.cx * B.y.x + a.cy * B.y.y + a.cz * B.y.z;
  const snapped = Math.abs(u / a.texelX - Math.round(u / a.texelX)) < 1e-6 && Math.abs(v / a.texelY - Math.round(v / a.texelY)) < 1e-6;
  // the stepped sun: a live sun that moves less than a step keeps the shadow's direction (no redraw, no change)
  const S = new SunStepper(); S.update(d, a.texelX); const id0 = S.id;
  const d2 = { x: d.x + 1e-6, y: d.y, z: d.z - 1e-6 }, n2 = Math.hypot(d2.x, d2.y, d2.z); d2.x /= n2; d2.y /= n2; d2.z /= n2;
  S.update(d2, a.texelX);
  check("the fitted box is the (stepped) sun's alone: refits are bit-identical, the centre on whole texels, updateFitted reads no camera / focus (a camera or bike move cannot move the map: no shimmer, no swim), a sub-step sun keeps the step",
    same && noCam && called && snapped && S.id === id0, `identical ${same}, no camera ${noCam}, called ${called}, snapped ${snapped}, step kept ${S.id === id0}`, "static");
}

// ---------------------------------------------------------------- 3. bias: contact at the ramp feet
{
  const b = fitBias(fW);
  const farOld = 900 + OLD_BOX * 1.42 + 110 + 25 * 2, oldDepth = 0.0002 * (farOld - 1), oldNormal = 0.05;
  check("the bias is a few texels, not a quarter metre: depth <= 5 cm, normal <= 3 cm (the old box's: the ramp feet's light gap)",
    b.depth <= 0.05 && b.normal <= 0.03 && b.depth + b.normal < oldDepth + oldNormal, `winter golden: ${cm(b.depth)} + ${cm(b.normal)} (old: ${cm(oldDepth)} + ${cm(oldNormal)})`, "<= 5 + 3 cm");
}

// ---------------------------------------------------------------- 4. the filter: no pass, bounded taps
{
  const F = read("viewer/shadowPCSS.js");
  const taps = +/BLOCKER_TAPS = (\d+)/.exec(F)[1] + +/PCF_TAPS = (\d+)/.exec(F)[1];
  const noPass = !/RenderTarget|\.render\(|QuadMesh|PassNode|pass\(/.test(F.replace(/\/\/.*$/gm, ""));
  const look = read("debug/bikeSpotLook.js");
  const wired = /if \(LAB_LIGHT\.shadow\) \{ lighting\.shadowFit = LAB_SHADOW_AREA; lighting\.sun\.shadow\.filterNode = pcssFilter; \}/.test(look)
    && /shadow: QL\.get\("bikeshadow"\) !== "old"/.test(look);
  const before = look.indexOf("lighting.sun.shadow.filterNode = pcssFilter") < look.indexOf("await lighting.attach(camera)") && look.indexOf("lighting.sun.shadow.filterNode = pcssFilter") < look.indexOf("const meshes = []");
  check("the soft filter (PCSS) is a shader only: no render pass / target, <= 24 taps a lit pixel, set before any material compiles; ?bikeshadow=old = the city's box + three's PCF",
    taps <= 24 && noPass && wired && before, `${taps} taps, no pass ${noPass}, wired + switch ${wired}, before compile ${before}`, "shader only");
}

// ---------------------------------------------------------------- 5. the time of day = the city's sun
{
  const L = read("viewer/lighting.js");
  // the lab's presets name city presets that exist, and the city's preset hours are what this check assumes
  const firm = /const FIRM_TIMES = \{([\s\S]*?)\n\};/.exec(L)[1];
  const hoursOk = Object.entries(FIRM_HOURS).every(([k, h]) => new RegExp(`${k}: \\{ hours: ${h.toFixed(h % 1 ? 2 : 1).replace(/0$/, "")}`).test(firm) || new RegExp(`${k}: \\{ hours: ${h}`).test(firm));
  const basesOk = Object.values(LAB_TIMES).every((p) => FIRM_HOURS[p.base] != null);
  // Lighting's sun: sunDirection({ hours: this.hour, dayOfYear: this.day, latitude: BRUSSELS_LAT }), hour = override ?? url ?? preset
  const cityFn = /return sunDirection\(\{ hours: this\.hour, dayOfYear: this\.day, latitude: BRUSSELS_LAT \}, this\._sd\)/.test(L) && /const BRUSSELS_LAT = 50\.8;/.test(L)
    && /get hour\(\) \{ return this\.hourOverride \?\? this\.urlHour \?\? this\.firm\.hours; \}/.test(L);
  // a mock Lighting with the city's semantics (apply: the preset's hour on the day, presetHour) -> the lab's sun
  const mock = () => ({ day: 0, firm: { hours: 0 }, hourOverride: null, urlHour: null, applied: null, lights: 0,
    apply(id) { this.applied = id; const h = FIRM_HOURS[id]; this.firm.hours = this.day !== SUMMER_DAY ? presetHour(id, h, sunInfo(this.day), sunInfo(SUMMER_DAY)) : h; },
    get hour() { return this.hourOverride ?? this.urlHour ?? this.firm.hours; } });
  let worstDeg = 0, n = 0;
  for (const day of [LAB_DAY, 337, 80]) for (const [id, p] of Object.entries(LAB_TIMES)) {
    const m = mock(); applyLabTime(m, null, { base: p.base, hour: p.hour, day });
    const want = sun(p.hour ?? (day !== SUMMER_DAY ? presetHour(p.base, FIRM_HOURS[p.base], sunInfo(day), sunInfo(SUMMER_DAY)) : FIRM_HOURS[p.base]), day);
    const got = sun(m.hour, m.day);
    worstDeg = Math.max(worstDeg, Math.acos(Math.min(1, got.x * want.x + got.y * want.y + got.z * want.z)) * 180 / Math.PI); n++;
  }
  // the URL
  const U = (q, sd = 337) => labTimeFromUrl(new URLSearchParams(q), sd);
  const u1 = U(""), u2 = U("?time=noon&hour=10.5"), u3 = U("?time=twilight&day=100", 100), u4 = U("?season=winter&time=golden");
  const urlOk = u1.preset === "afternoon" && u1.day === LAB_DAY && u2.base === "midday" && u2.hour === 10.5 && u3.base === "twilight" && u3.day === 100 && u3.hour === null && u4.day === 337 && u4.pinnedDay;
  check("the lab's time of day is the city's sun: every preset (x 3 days) = a city Lighting preset at an hour on a day through Lighting's own sun (sunDirection, Brussels, hour = override ?? ?hour= ?? preset); ?time= / ?hour= / ?day= / ?season= as the city",
    cityFn && hoursOk && basesOk && worstDeg < 1e-9 && urlOk, `${n} preset x day suns, worst ${worstDeg.toExponential(1)} deg; city fn ${cityFn}, hours ${hoursOk}, bases ${basesOk}, url ${urlOk}`, "the city's");
}

// ---------------------------------------------------------------- 6. no light added / removed by the time of day
{
  const T = read("viewer/bike/bikeTime.js"), look = read("debug/bikeSpotLook.js"), page = read("debug/bikeSpot.js");
  const strip = (s) => s.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const timeFns = strip(T) + strip(look.slice(look.indexOf("setLabTime(t)"), look.indexOf("update(dt, focus, s)")));
  const noLight = !/scene\.add|\.remove\(|new THREE\.\w*Light|Light\(/.test(timeFns);
  const panel = page.slice(page.indexOf('if (LAB_LIGHT.time && look.time) {'), page.indexOf('if (LAB_LIGHT.shadow) {'));
  const panelOk = panel.length > 100 && !/scene\.add|new THREE\.\w*Light|\.remove\(/.test(panel) && /look\.setLabTime\(/.test(panel);
  // the lamps' pool: created once, at boot, before the sky / any material (lampLightPool: 6 PointLights, intensity x night)
  const poolAtBoot = /const lampLights = LAB_LIGHT\.time \? lampLightPool\(scene\) : null;/.test(look) && look.indexOf("lampLightPool(scene)") < look.indexOf("await lighting.attach(camera)");
  const pool = read("viewer/lamps.js"), fixed = /if \(poolLights \|\| \/\[\?&\]lamplights=0\/\.test\(location\.search\)\) return \(\) => \{\};/.test(pool) && /const POOL = 6;/.test(pool);
  check("no light is added or removed by the time of day (the preset / hour / day path sets uniforms and sky params only; the lamps' 6 pool lights are in the scene from boot, 0 by day)",
    noLight && panelOk && poolAtBoot && fixed, `time path ${noLight}, panel ${panelOk}, pool at boot ${poolAtBoot}, pool fixed ${fixed}`, "fixed");
}

// ---------------------------------------------------------------- 7. the twilight lift
{
  const tour = [];
  for (const day of [SUMMER_DAY, 337, 355]) for (const [id, h] of Object.entries(FIRM_HOURS)) { const hh = day === SUMMER_DAY ? h : presetHour(id, h, sunInfo(day), sunInfo(SUMMER_DAY)); tour.push([`${id}@${day}`, elev(sun(hh, day))]); }
  const atTour = tour.map(([k, e]) => [k, twilightLiftEV(e)]).filter(([, v]) => v > 0);
  let maxJump = 0, peak = 0;
  for (let e = 10; e >= -10; e -= 0.01) { const a = twilightLiftEV(e), b = twilightLiftEV(e - 0.01); maxJump = Math.max(maxJump, Math.abs(a - b)); peak = Math.max(peak, a); }
  const L = read("viewer/lighting.js");
  const sw = /export const TWILIGHT_LIFT = .*get\("bikesky"\) !== "old"/.test(L) && /if \(TWILIGHT_LIFT\) \{/.test(L);
  check("the twilight lift (the eye adaptation's cap over the minutes after sunset) is 0 at every city / tour preset's sun (3 days), continuous (< 0.02 EV per 0.01 deg: the eye adaptation's 0.6-0.9 s easing on top), <= 1.4 EV, full at -2.2 deg; ?bikesky=old none",
    !atTour.length && maxJump < 0.02 && peak <= LIFT_EV + 1e-9 && twilightLiftEV(-2.2) > 1.3 && twilightLiftEV(5) === 0 && sw,
    `${tour.length} preset suns, lifted ${atTour.map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ") || "none"}; max step ${maxJump.toFixed(4)} EV, peak ${peak.toFixed(2)}, at -2.2 deg ${twilightLiftEV(-2.2).toFixed(2)}; switch ${sw}`, "0 at presets");
}

// ---------------------------------------------------------------- 8. the lamps
{
  const pts = [];
  const rect = (what, x0, x1, z0, z1) => { for (let x = x0; x <= x1 + 1e-6; x += Math.max(0.5, (x1 - x0) / 8)) for (let z = z0; z <= z1 + 1e-6; z += Math.max(0.5, (z1 - z0) / 8)) pts.push([what, x, z]); };
  for (const S of SOLIDS) rect(S.name, S.x0, S.x1, S.zmin, S.zmax);
  for (const [n, [x, z]] of Object.entries(SPOT_SPOTS)) pts.push([`spot ${n}`, x, z]);
  for (const c of CHALLENGES) { if (c.spot) pts.push([`${c.id} spot`, c.spot[0], c.spot[1]]); if (c.start) pts.push([`${c.id} start`, c.start[0], c.start[1]]);
    for (const st of c.steps || []) { if (st.gate) pts.push([`${c.id} ${st.label}`, st.gate[0], st.gate[1]]); if (st.cross) for (const q of st.cross) pts.push([`${c.id} ${st.label}`, q[0], q[1]]); if (st.at) pts.push([`${c.id} ${st.label}`, st.at[0], st.at[2]]); } }
  for (const [x, z] of [...CONES, ...BINS]) pts.push(["cone / bin", x, z]);
  for (let a = 0; a < 6.283; a += 0.3) pts.push(["drift pad", SPOT.drift.x + Math.cos(a) * SPOT.drift.r, SPOT.drift.z + Math.sin(a) * SPOT.drift.r]);
  const PT = SPOT.pump, BM = SPOT.berm, WH = SPOT.whoops, TB = SPOT.table, Ar = CORNER.area, W = SPOT.wall;
  rect("pump track", PT.ax - PT.R - 1.6, PT.bx + PT.R + 1.6, PT.z - PT.R - 1.6, PT.z + PT.R + 1.6); rect("berm", BM.x - BM.R - 1.6, BM.x + BM.R + 1.6, BM.z - 1, BM.z + BM.R + 1.6);
  rect("whoops", WH.xc - 2.5, WH.xc + 2.5, WH.z0, WH.z1); rect("table", TB.xc - 3, TB.xc + 3, TB.zmin - 1.5, TB.zmax + 1.5); rect("street corner", Ar.x0, Ar.x1, Ar.z0, Ar.z1); rect("graffiti wall", W.x0, W.x1, W.z - 0.5, W.z + 0.5);
  rect("plaza", SPOT.plaza.x0, SPOT.plaza.x1, SPOT.plaza.z0, SPOT.plaza.z1);
  let near = { d: 1e9 };
  for (const l of SPOT_LAMPS) for (const [what, x, z] of pts) { const d = Math.hypot(l.x - x, l.z - z); if (d < near.d) near = { d, what, l }; }
  const CL = spotColliders(KIND), posts = SPOT_LAMPS.every((l) => CL.circles.some((c) => c.x === l.x && c.z === l.z && c.kind === KIND.post));
  const look = read("debug/bikeSpotLook.js"), inst = /new THREE\.InstancedMesh\(lod\.iron, LM\.iron, SPOT_LAMPS\.length\), glass = new THREE\.InstancedMesh\(lod\.glass, LM\.glass, SPOT_LAMPS\.length\)/.test(look);
  check("the lab's lamps: 6 posts off every line (>= 2 m from every obstacle, spot, challenge step, the dirt line, the corner, the plaza), each a collider, all in one instanced draw for the iron and one for the glass",
    SPOT_LAMPS.length === 6 && near.d >= 2 && posts && inst, `${SPOT_LAMPS.length} lamps, nearest ${near.d.toFixed(2)} m (${near.what} from (${near.l?.x}, ${near.l?.z})); colliders ${posts}; instanced ${inst}`, ">= 2 m");
}

// ---------------------------------------------------------------- 9. the switches
{
  const code = `globalThis.location = { search: "?biketime=old&bikeshadow=old&bikesky=old" };
    const S = await import("./viewer/bike/bikeSpot.js"); const { KIND } = await import("./viewer/drive/colliders.js");
    const CL = S.spotColliders(KIND);
    console.log(JSON.stringify({ lamps: S.SPOT_LAMPS.length, posts: CL.circles.filter((c) => c.r === 0.2 && c.kind === KIND.post).length }));`;
  const r = spawnSync(process.execPath, ["--import", "./tools/heap/register.mjs", "--input-type=module", "-e", code], { encoding: "utf8", cwd: new URL("../../", import.meta.url) });
  let j = null; try { j = JSON.parse(r.stdout.trim().split("\n").pop()); } catch { /* */ }
  const look = read("debug/bikeSpotLook.js"), page = read("debug/bikeSpot.js");
  const timeGated = /time: QL\.get\("biketime"\) !== "old"/.test(look) && /const T0 = LAB_LIGHT\.time \? labTimeFromUrl\(QL, SEASON\.day\) : null;/.test(look)
    && /if \(!LAB_LIGHT\.time\) fl\.add\(P, "time", TIMES\)/.test(page) && /if \(LAB_LIGHT\.time && look\.time\) \{/.test(page);
  // the old shadow path measured against this row's limits: it fails them (the switch is a real A/B)
  const oldFails = worstOld > 0.09 && oldAlong(dW) > 0.09 && 0.0002 * (900 + OLD_BOX * 1.42 + 110 + 50 - 1) > 0.05;
  check("?biketime=old: no lamps (no posts, no pool lights), the old two presets on the city's date; ?bikeshadow=old / ?bikesky=old gated (checks 4 and 7); the old shadow path fails the texel and bias limits above",
    j && j.lamps === 0 && j.posts === 0 && timeGated && oldFails, j ? `${JSON.stringify(j)}, time gated ${timeGated}, old shadow fails the limits ${oldFails} (${cm(oldAlong(dW))} on the ground at the winter golden sun)` : `child failed: ${r.stderr.slice(0, 300)}`, "old paths");
}

const ms = performance.now() - T0;
if (!quiet || failed) {
  console.log("| check | result | got | want |\n|---|---|---|---|");
  for (const r of rows) console.log(`| ${r.join(" | ")} |`);
}
console.log(`\n${failed ? `${failed} of ${rows.length} bike light checks FAIL` : `all ${rows.length} bike light checks pass`} (${(ms / 1000).toFixed(1)} s)`);
process.exit(failed ? 1 : 0);
