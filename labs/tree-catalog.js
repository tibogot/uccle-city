// THE TREE LAB, CATALOGUE VIEW (claude/treeround 2026-12-03; labs/tree-lab.html default; the lab of 2026-11-12 with the
// plane / beech / copper beech / horse chestnut studies stays at ?old=1). The owner: make the tree lab useful again, as
// the Material Lab became a catalogue. It shows the trees AS THE CITY DRAWS THEM, through the city's own code path, no
// lab copy:
//   - the street trees through viewer/treesStylized.js buildStylizedTreeField = the city tree POOL (multi-draw, 3 LODs,
//     the depth pre-pass, the crowns' autumn look and thinning, the bare winter twigs), its far LOD through the impostor
//     kit (viewer/treeKitCity.js, the city's hand-over at IMP.start / IMP.band), the band settle (treeBandSettle);
//   - the shrubs through the same pool (bushPool().addBushes: the city's cityPlants call), every kind and shape;
//   - the crowns' species through the city's lookup (crownSeason.js speciesAt): the lab hands it its own labelled
//     trees (setCrownSpecies, the function the city's data goes through), so each catalogue row IS one species code;
//   - the variants: the city picks a tree's variant from its index (variantOfIndex); the lab gives each catalogue tree
//     the index (`vi`, the city's own field for it) that lands on the wanted variant;
//   - the season: the city reads it ONCE at boot from the URL (?day= / ?season=, seasonMode.js, crownsMode): the
//     season buttons reload the page with them (as the city would boot on that day); time of day is live (the bike
//     lab's viewer/bike/bikeTime.js: the city's Lighting preset at a solar hour on the day; no light added / removed);
//   - the renderer as the city's: the TAAU upscaler (viewer/upscale.js, the thin-AA coverage of the cards) at native
//     scale unless ?quality= says otherwise, the city's post (viewer/post.js) and haze.
// Layout (m, the lab's ground at Y0): the CATALOGUE grid (rows = the 8 crown species codes, columns = the 6 variants),
// the SHRUB row, and an AVENUE of 2 x 130 trees out to 1.6 km for the LOD bands and the impostor hand-over (the dolly
// walks it at a set speed: the owner's "no popping" check). Perf: draws / triangles over every pass of a frame, GPU ms
// (timestamps, median), and an on / off A/B of the trees alternated in this page.
// Own UI (viewer/panelUI.js), never lil-gui.
import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Panel } from "../viewer/panelUI.js";
import { Lighting } from "../viewer/lighting.js";
import { createPipeline } from "../viewer/post.js";
import { UPSCALE, createUpscaler, cityQuality } from "../viewer/upscale.js";
import { LAB_TIMES, HOUR_RANGE, labTimeFromUrl, applyLabTime } from "../viewer/bike/bikeTime.js";
import { SEASON } from "../viewer/seasons/seasonMode.js";
import { STREET, BARE, CROWN_ON, CROWN_THIN, TREE_SHADOW, buildStylizedTreeField, bushPool, setTreeRenderer, setTreeLighting, treeBandSettle } from "../viewer/treesStylized.js";
import { treeKit } from "../viewer/treeKitCity.js";
import { IMP } from "../viewer/impostors.js";
import { lodEye } from "../viewer/lodFade.js";
import { wind } from "../viewer/foliage/wind.js";
import { CROWNS, CROWN_FIELD, setCrownSpecies, speciesAt, OTHER } from "../viewer/leaves/crownSeason.js";
import { SPECIES } from "../viewer/leaves/leafSpecies.js";
import { BUSH_KINDS, BUSH_TYPES, bushEnd } from "../viewer/plants/bushes.js";
import { vergeMaterial } from "../viewer/roadPaint.js";

const qs = new URLSearchParams(location.search);
document.body.insertAdjacentHTML("beforeend", `
<div id="ttitle"><b>Tree Lab</b> <small>catalogue · the city's trees through the city's code ·
  <a href="?old=1">species studies (2026-11)</a> · <a href="./">all labs</a> · <a href="../docs/TREES.md">docs</a></small></div>
<div id="tlabels"></div>
<div id="tinfo">loading…</div>`);
const css = document.createElement("style");
css.textContent = `
html, body { margin: 0; height: 100%; overflow: hidden; background: #8e9aa6; font: 13px/1.4 system-ui, sans-serif; }
canvas { display: block; }
#ttitle { position: fixed; left: 10px; top: 10px; padding: 6px 10px; border-radius: 6px; background: rgba(20,24,30,.8); color: #e6e9ee; z-index: 2; }
#ttitle a { color: #9cc4ff; } #ttitle small { color: #aab4bf; }
#tlabels { position: fixed; inset: 0; pointer-events: none; z-index: 1; }
#tlabels div { position: absolute; transform: translate(-50%, -100%); font: 600 11px/1.2 system-ui, sans-serif; color: #fff; text-shadow: 0 1px 3px #000, 0 0 2px #000; white-space: nowrap; text-align: center; }
#tlabels div i { font-style: normal; font-weight: 500; font-size: 10px; color: #d7dee6; }
#tinfo { position: fixed; left: 10px; bottom: 10px; max-width: min(640px, calc(100vw - 380px)); padding: 8px 10px; border-radius: 6px; z-index: 2;
  background: rgba(20,24,30,.82); color: #dfe4ea; font: 11.5px/1.4 ui-monospace, Consolas, monospace; white-space: pre-wrap; }`;
document.head.appendChild(css);
const $info = document.getElementById("tinfo");

// ---------------------------------------------------------------- renderer, the city's light and post
const renderer = new THREE.WebGPURenderer({ antialias: !UPSCALE, powerPreference: "high-performance", reversedDepthBuffer: true, trackTimestamp: qs.get("gpu") !== "0" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
await renderer.init();
renderer.info.autoReset = false;             // (the counts of every pass of a frame: reset at the frame's start)
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.3, 8000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.495;

// (golden by default: the city's golden hour keeps its place against the sunset on any day; a fixed solar hour is
// after sunset in December)
const T0 = labTimeFromUrl(qs.has("time") ? qs : new URLSearchParams({ ...Object.fromEntries(qs), time: "golden" }), SEASON.day);
const lighting = new Lighting(scene, renderer, T0.base);
lighting.urlHour = null; applyLabTime(lighting, null, { ...T0, day: SEASON.day });
setTreeRenderer(renderer);
setTreeLighting(lighting);
await lighting.attach(camera);
const pipe = createPipeline(renderer, scene, camera, { upscale: UPSCALE ? createUpscaler(renderer, camera) : null });
cityQuality._pipe = pipe; cityQuality.set(qs.get("quality") || "native");
pipe.setExposureScale(lighting.exposureScale); pipe.look(T0.base);
const hazeHook = (rt, d, size) => lighting.hazeHook(rt, d, size);

// ---------------------------------------------------------------- the ground
const Y0 = 100;                                  // m TAW, in Uccle's range (the haze's floor is 40)
const lawn = new THREE.Mesh(new THREE.CircleGeometry(4000, 64).rotateX(-Math.PI / 2), vergeMaterial());
lawn.position.y = Y0; lawn.receiveShadow = true; scene.add(lawn);
const ground = () => Y0;

// ---------------------------------------------------------------- the trees
// species rows: the crowns' species codes (crownSeason.js: SPECIES 0..6, then OTHER = a labelled tree with no leaf of
// ours: conifers, ginkgo... summer colour, thinning only)
const ROWS = [...SPECIES.map((s, i) => ({ s: i, name: s.id })), { s: -1, name: "other (no leaf of ours)" }];
const VARIANTS = STREET.variants, COL = 15, ROW = 17, CAT_Z0 = -40;
const viFor = (() => { const next = new Map(); return (v) => { let i = next.get(v) ?? 0; while (STREET.variantOfIndex(i) !== v) i++; next.set(v, i + 1); return i; }; })();
const H_CAT = 12;
const trees = [], labelled = [], labels = [];
const label = (html, x, y, z) => { const el = document.createElement("div"); el.innerHTML = html; document.getElementById("tlabels").appendChild(el); labels.push({ el, at: new THREE.Vector3(x, y, z) }); };
ROWS.forEach((r, j) => {
  const z = CAT_Z0 - j * ROW;
  for (let v = 0; v < VARIANTS; v++) {
    const x = (v - (VARIANTS - 1) / 2) * COL;
    trees.push({ x, z, height: H_CAT, vi: viFor(v), turn: 0.6 });
    labelled.push([x, z, r.s]);
  }
  label(`${r.name}<br><i>species code ${r.s < 0 ? OTHER + 1 : r.s + 1}</i>`, -(VARIANTS / 2 + 0.6) * COL, Y0 + 3, z);
});
for (let v = 0; v < VARIANTS; v++) label(`variant ${v}`, (v - (VARIANTS - 1) / 2) * COL, Y0 + H_CAT + 3, CAT_Z0 + 4);
// the avenue: 2 rows, every 12 m, out to 1.6 km, heights 9-16 m, species by the city's own hash (unlabelled positions)
const AV_X = 7, AV_Z0 = 30, AV_N = 130, AV_STEP = 12;
for (let i = 0; i < AV_N; i++) for (const sx of [-1, 1]) {
  const h = 9 + 7 * (((i * 2654435761 + (sx > 0 ? 97 : 0)) >>> 0) % 1000) / 1000;
  trees.push({ x: sx * AV_X + 0.4 * Math.sin(i * 1.7), z: AV_Z0 + i * AV_STEP, height: h, vi: 100000 + i * 2 + (sx > 0 ? 1 : 0) });
}
label("the avenue<br><i>2 x 130 trees to 1.6 km: LOD 0 / 1 / 2, impostor hand-over</i>", 0, Y0 + 14, AV_Z0);
// the crowns' species: the lab's labelled trees through the city's own lookup (replaces the city's inventory here)
setCrownSpecies({ trees: labelled });
const field = buildStylizedTreeField(trees, ground, () => true);
scene.add(field.group);
// the shrubs: every kind x its shapes, two heights, in the city's list format (cityPlants.js addBushes)
const shrubs = new THREE.Group(); shrubs.name = "lab-shrubs"; shrubs.userData.fade = 1; scene.add(shrubs);
const pool = bushPool();
const bushList = [];
const BUSH_H = { box_ball: 0.9, laurel: 2.2, rhododendron: 1.6, hydrangea: 1.2, rose: 1.0, lavender: 0.6 };
let bx = -(VARIANTS / 2) * COL;
const BUSH_Z = 8;
for (const [k, type] of BUSH_KINDS.entries()) {
  const shapes = [...new Set(BUSH_TYPES[type].shapes)];
  const x0 = bx;
  for (const v of shapes) for (const hk of [1, 1.4]) {
    const h = BUSH_H[type] * hk;
    bushList.push(bx, Y0 - 0.05, BUSH_Z, 0.4, h, v, k + 1, bushEnd(type, h));
    bx += Math.max(1.6, h * 1.3);
  }
  label(`${type}<br><i>${BARE && ["hydrangea", "rose"].includes(type) ? "bare (deciduous)" : "evergreen"} · shapes ${shapes.join(", ")}</i>`, (x0 + bx) / 2 - 0.7, Y0 + 3.2, BUSH_Z);
  bx += 1.5;
}
if (pool) { pool.attach(scene); pool.addBushes("lab", shrubs, bushList); }
const kit = treeKit();
const updaters = [treeBandSettle()];
if (kit) kit.ready.then(async () => { await kit.show(scene, (o) => renderer.compileAsync(o, camera, scene)); updaters.push(kit.update); });

// ---------------------------------------------------------------- views, the dolly
const VIEWS = {
  catalogue: [[0, Y0 + 44, CAT_Z0 + 52], [0, Y0 + 3, CAT_Z0 - 52]],
  "catalogue (eye level)": [[-60, Y0 + 1.7, CAT_Z0 + 22], [0, Y0 + 7, CAT_Z0 - 50]],
  "close-up": [[-20, Y0 + 4, -22], [-8, Y0 + 7, -45]],
  crowns: [[0, Y0 + 1.7, -28], [0, Y0 + 12, -60]],
  shrubs: [[-24, Y0 + 3.5, 30], [-24, Y0 + 0.8, 8]],
  avenue: [[0, Y0 + 1.7, 0], [0, Y0 + 6, 200]],
  "avenue from 60 m": [[0, Y0 + 60, -40], [0, Y0, 500]],
};
const setView = (k) => { const [p, t] = VIEWS[k]; camera.position.set(...p); controls.target.set(...t); controls.update(); };
setView(qs.get("view") in VIEWS ? qs.get("view") : "catalogue");
const D = { on: false, speed: 8, z: -20 };       // the dolly: the camera walks the avenue at `speed` m/s, looking ahead

// ---------------------------------------------------------------- the panel
const ui = new Panel({ title: "Tree Lab", persist: "treecat", search: true });
const reload = (patch) => { const p = new URLSearchParams(location.search); for (const [k, v] of Object.entries(patch)) { if (v == null) p.delete(k); else p.set(k, v); } location.search = p.toString(); };
const fs = ui.addFolder("Season (the city reads it at boot: reloads)", { id: "tc-season", open: true });
const SEASONS = [["summer (day 200)", { season: "summer", day: 200 }], ["late summer: miners (240)", { season: "summer", day: 240 }], ["early autumn (285)", { season: "summer", day: 285 }],
  ["peak autumn (300)", { season: "summer", day: 300 }], ["thinning (318)", { season: "summer", day: 318 }], ["late Nov (330)", { season: "summer", day: 330 }],
  ["winter: bare (355)", { season: "winter", day: 355 }], ["city today", { season: null, day: null }]];
fs.buttons(SEASONS.map(([l, p]) => [l, () => reload(p)]), 2);
const SS = { day: SEASON.day, state: "" };
fs.add(SS, "day", 1, 365, 1).name("day of the year (reload)").onChange((d) => { clearTimeout(SS.t); SS.t = setTimeout(() => reload({ day: d, season: d >= 335 || d <= 6 ? "winter" : "summer" }), 600); });
fs.buttons([["crown thinning: by leaf / old", () => reload({ crownthin: CROWN_FIELD ? "old" : null })], ["bare trees on / off", () => reload({ baretrees: qs.get("baretrees") === "0" ? null : "0" })]], 1);
const T = { base: T0.base, hourSet: T0.hour, hour: 0 };
const goTime = (patch) => { Object.assign(T, patch); applyLabTime(lighting, pipe, { base: T.base, hour: T.hourSet ?? null, day: SEASON.day }); T.hour = lighting.hour; };
goTime({});
const ft = ui.addFolder("Time of day (the city's sun on the boot day)", { id: "tc-time", open: true });
ft.buttons(Object.entries(LAB_TIMES).map(([, p]) => [p.label, () => goTime({ base: p.base, hourSet: p.hour })]), 3);
ft.add(T, "hour", HOUR_RANGE[0], HOUR_RANGE[1], 0.05).name("hour (solar)").onChange((v) => goTime({ hourSet: v })).listen();
const fw = ui.addFolder("Wind", { id: "tc-wind", open: false });
fw.add(wind, "speed", 0, 20, 0.1).name("foliage wind m/s (shrubs: the city's wind.js)");
fw.add(wind, "direction", 0, 360, 1).name("direction (deg, toward)");
fw.add(wind, "gust", 0, 1, 0.01).name("gust");
const WA = { amp: 0 };
fw.add(WA, "amp", 0, 0.6, 0.01).name("tree sway (vendor windAmp: 0 in the city)").onChange((v) => { STREET.params().windAmp = v; });
const P = STREET.params();
const fl = ui.addFolder("LOD + hand-over (the city's live values)", { id: "tc-lod", open: true });
fl.add(P, "lodDist", 10, 120, 1).name("LOD 0 -> 1 (m)");
fl.add(P, "farDist", 40, 400, 1).name("LOD 1 -> 2 (m)");
fl.add(P, "lodSlack", 0, 20, 0.5).name("re-bucket slack (m)");
const IM = { start: IMP.start.value, band: IMP.band.value };
fl.add(IM, "start", 150, 900, 5).name("impostor start (m)").onChange((v) => { IMP.start.value = v; });
fl.add(IMP.band, "value", 1, 80, 1).name("hand-over band now (m, settles with speed)").listen();
fl.add(TREE_SHADOW.end, "value", 30, 300, 1).name("tree shadows end (m)");
fl.add(TREE_SHADOW.band, "value", 1, 80, 1).name("shadow fade band now (m)").listen();
const fv = ui.addFolder("Views + dolly (popping check)", { id: "tc-view", open: true });
fv.buttons(Object.keys(VIEWS).map((k) => [k, () => { D.on = false; setView(k); }]), 3);
fv.add(D, "speed", 1, 40, 0.5).name("dolly speed (m/s)");
fv.buttons([["dolly the avenue", () => { D.on = true; D.z = -20; }], ["stop", () => { D.on = false; }]], 2);
const PF = { perf: "", lods: "", ab: "" };
const fp = ui.addFolder("Performance", { id: "tc-perf", open: true });
fp.add(PF, "perf").name("frame").listen();
fp.add(PF, "lods").name("pool").listen();
fp.add(PF, "ab").name("trees on - off").listen();
fp.buttons([["A/B: trees on / off (GPU, 4 rounds)", () => abTrees()]], 1);

// ---------------------------------------------------------------- GPU timing, the A/B
const gpu = [];
let gpuPending = false;
function sampleGpu() {
  if (gpuPending || !renderer.backend.trackTimestamp) return;
  gpuPending = true;
  renderer.resolveTimestampsAsync(THREE.TimestampQuery.RENDER).then((ms) => { if (ms > 0) { gpu.push(ms); if (gpu.length > 600) gpu.shift(); } }).finally(() => { gpuPending = false; });
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const treesVisible = (on) => { if (pool) pool.group.visible = on; if (kit?.group) kit.group.visible = on; };
async function abTrees(rounds = 4) {
  PF.ab = "measuring…";
  const on = [], off = [];
  for (let r = 0; r < rounds; r++) for (const vis of r % 2 ? [false, true] : [true, false]) {
    treesVisible(vis); await sleep(800); gpu.length = 0; await sleep(2000);
    (vis ? on : off).push(median(gpu));
  }
  treesVisible(true);
  const d = on.map((v, i) => v - off[i]);
  PF.ab = `${(median(on) - median(off)).toFixed(2)} ms (on ${median(on).toFixed(2)}, off ${median(off).toFixed(2)}; rounds ${d.map((x) => x.toFixed(2)).join(" / ")})`;
  window.__treeLab.ab = { on, off, delta: d };
  return PF.ab;
}

// ---------------------------------------------------------------- the info box
function info() {
  const kitTxt = kit ? `kit ${kit.atlas ? `${kit.stats.instances} far trees, atlas ${(kit.atlas.bytes / 1048576).toFixed(0)} MB, bake ${kit.stats.bakeMs.toFixed(0)} ms` : "baking…"}` : "kit off (?impkit=0)";
  return [
    `day ${SEASON.day} · ${SEASON.why} · crowns: ${CROWNS.why}`,
    `look: ${BARE ? "BARE winter twigs (rule bare-winter-trees)" : CROWN_ON ? `autumn crowns${CROWN_THIN ? ", thinning" : ""} (${CROWN_FIELD ? "by leaf" : "crownthin=old"})` : "summer crowns"}`,
    `LOD 0 < ${P.lodDist} m < LOD 1 < ${P.farDist} m < LOD 2 < ${IMP.start.value.toFixed(0)} m (band ${IMP.band.value.toFixed(1)} m) < impostors · ${kitTxt}`,
    `${PF.perf}`,
    `pool: ${PF.lods}`,
    PF.ab ? `A/B trees: ${PF.ab}` : "",
  ].filter(Boolean).join("\n");
}

// ---------------------------------------------------------------- the loop
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const v3 = new THREE.Vector3(), camDir = new THREE.Vector3();
let last = performance.now(), frames = 0, fpsAcc = 0, fpsN = 0, fps = 0;
window.__treeLab = { ready: false, abTrees, setView, reload, camera, controls, dolly: D, field, pool, kit: () => kit, species: (x, z) => speciesAt(x, z), counts: () => ({ trees: trees.length, catalogue: labelled.length, bushes: bushList.length / 8 }) };
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  if (D.on) {
    D.z += D.speed * dt;
    if (D.z > AV_Z0 + AV_N * AV_STEP) D.z = -20;
    camera.position.set(0, Y0 + 1.7, D.z); controls.target.set(0, Y0 + 6, D.z + 60);
    camera.lookAt(controls.target);
  } else controls.update();
  renderer.info.reset();
  wind.update(dt);
  lodEye.value.copy(camera.position);
  field.update(camera.position);
  for (const u of updaters) u(camera.position, camera);
  const viewD = camera.position.distanceTo(controls.target);
  lighting.update(camera.position.y, Y0, controls.target, THREE.MathUtils.clamp(viewD * 0.9, 60, 380), dt);
  pipe.render(hazeHook);
  pipe.setExposureFactor(lighting.adapt(dt));
  sampleGpu();
  camera.getWorldDirection(camDir);
  for (const l of labels) {
    const ahead = v3.copy(l.at).sub(camera.position).dot(camDir) > 0;   // (reversed depth: project()'s z is no front test)
    v3.copy(l.at).project(camera);
    const on = ahead && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05 && camera.position.distanceTo(l.at) < 140;
    l.el.style.display = on ? "" : "none";
    if (on) { l.el.style.left = `${(v3.x * 0.5 + 0.5) * innerWidth}px`; l.el.style.top = `${(-v3.y * 0.5 + 0.5) * innerHeight}px`; }
  }
  if (++frames % 15 === 1) {
    const r = renderer.info.render;
    PF.perf = `${fps.toFixed(0)} fps · GPU ${median(gpu.slice(-60)).toFixed(2)} ms · ${r.drawCalls ?? r.calls} draws (all passes)${pipe.upscale ? ` · ${pipe.upscale.hudLine()}` : ""}`;
    const st = pool?.stats?.() ?? [], tr = field.field?.stats?.();
    PF.lods = `${st.map((s, l) => `LOD${l} ${s.inst} inst (${s.chunks} chunks)`).join(" · ")}${tr ? ` · trees held ${tr.trees}, ${(tr.tris / 1e6).toFixed(2)} M tris` : ""}`;
    $info.textContent = info();
    if (!window.__treeLab.ready && frames > 60) window.__treeLab.ready = true;
  }
});
