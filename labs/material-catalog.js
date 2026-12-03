// THE MATERIAL LAB, CATALOGUE VIEW (claude/bikemat 2026-12-03; labs/material-lab.html default; the review lab of
// 2026-11-12 stays at ?review=1, the first lab at ?old=1). Owner: "for the city we had a material lab, I don't remember
// how we use it and which materials we kept ... it can be helpful to compare materials, know which one we can share".
// What it shows, under the CITY's sun / sky / exposure / post (viewer/lighting.js + post.js, the bike lab's time of
// day: viewer/bike/bikeTime.js) with a sun shadow fitted to the bench:
//   row 1  the shared CC0 PBR sets (viewer/materials/pbrSets.js, textures/pbr/pbr.json): a sphere + a tile each
//   row 2  the library's shipped scans (viewer/materials/scans.js, textures/scans.json): what the city's heroes /
//          streets draw today
//   ground the patch under them, any set (panel "Ground patch")
//   table  every textured set (+ the terrain's cover arrays): source, licence, px, download / GPU MB, taps per pixel,
//          and where it is used: city / bike lab / city candidate (viewer/materials/materialUse.js)
//   bench  "measure GPU": the chosen set full screen vs a plain material, GPU timestamps (median ms)
// Own UI (viewer/panelUI.js), no lil-gui. Nothing here adds or removes a light after boot (fixed light count).
import * as THREE from "three/webgpu";
import { uniform } from "three/tsl";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Panel } from "../viewer/panelUI.js";
import { Lighting } from "../viewer/lighting.js";
import { createPipeline } from "../viewer/post.js";
import { LAB_TIMES, LAB_DAY, HOUR_RANGE, labTimeFromUrl, applyLabTime } from "../viewer/bike/bikeTime.js";
import { SEASON } from "../viewer/seasons/seasonMode.js";
import { pcssFilter, syncPCSS } from "../viewer/shadowPCSS.js";
import { loadPbrSets, pbrManifest, pbrMaterial, PBR } from "../viewer/materials/pbrSets.js";
import { loadScans, SCANS } from "../viewer/materials/scans.js";
import { MATERIAL_USE } from "../viewer/materials/materialUse.js";

const qs = new URLSearchParams(location.search);
const MB = (b) => (b / 1048576).toFixed(2);
document.body.insertAdjacentHTML("beforeend", `
<div id="mtitle"><b>Material Lab</b> <small>catalogue · the shared PBR sets + the city's scans under the city's light ·
  <a href="?review=1">review lab (2026-11)</a> · <a href="../docs/MATERIALS.md">docs</a></small></div>
<div id="mlabels"></div>
<div id="mtable"></div>
<div id="mstatus">loading…</div>`);
const css = document.createElement("style");
css.textContent = `
#mtitle { position: fixed; left: 10px; top: 10px; padding: 6px 10px; border-radius: 6px; background: rgba(20,24,30,.8); color: #e6e9ee; z-index: 2; }
#mtitle a { color: #9cc4ff; } #mtitle small { color: #aab4bf; }
#mlabels { position: fixed; inset: 0; pointer-events: none; z-index: 1; }
#mlabels div { position: absolute; transform: translate(-50%, -100%); font: 600 11px/1.2 system-ui, sans-serif; color: #fff; text-shadow: 0 1px 3px #000, 0 0 2px #000; white-space: nowrap; text-align: center; }
#mlabels div i { font-style: normal; font-weight: 500; font-size: 10px; color: #d7dee6; }
#mlabels .b { display: inline-block; padding: 0 4px; margin: 1px; border-radius: 3px; font-size: 9.5px; }
.bc { background: #2f6f3e; } .bb { background: #2b4c78; } .bk { background: #7a5a16; }
#mtable { position: fixed; left: 10px; bottom: 10px; max-width: min(980px, calc(100vw - 380px)); max-height: 38vh; overflow: auto; z-index: 2;
  background: rgba(20,24,30,.86); color: #dfe4ea; border-radius: 8px; font: 11px/1.35 system-ui, sans-serif; }
#mtable table { border-collapse: collapse; } #mtable th, #mtable td { padding: 3px 6px; border-top: 1px solid rgba(255,255,255,.08); text-align: left; vertical-align: top; }
#mtable th { position: sticky; top: 0; background: #20252d; } #mtable a { color: #9cc4ff; } #mtable td.n { text-align: right; font-variant-numeric: tabular-nums; }
#mtable.hidden { display: none; }
#mstatus { position: fixed; left: 10px; top: 44px; padding: 4px 8px; border-radius: 6px; background: rgba(20,24,30,.8); color: #f2c12e; font: 12px ui-monospace, Consolas, monospace; z-index: 2; }`;
document.head.appendChild(css);
const status = (t) => { document.getElementById("mstatus").textContent = t; };

// ---------------------------------------------------------------- renderer, the city's light
const renderer = new THREE.WebGPURenderer({ antialias: true, reversedDepthBuffer: true, trackTimestamp: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
await renderer.init();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 6000);
camera.position.set(9, 4.2, 10);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(7, 0.6, -2.5); controls.maxPolarAngle = Math.PI * 0.495; controls.update();

const T0 = labTimeFromUrl(qs, SEASON.day);
const lighting = new Lighting(scene, renderer, T0.base);
// the sun's shadow box fitted to the bench (viewer/shadowFit.js: the bike lab's fit), the soft PCSS filter
lighting.shadowFit = { x0: -6, x1: 30, z0: -14, z1: 8, y0: -0.5, y1: 2.5 };
lighting.sun.shadow.filterNode = pcssFilter;
lighting.urlHour = null; applyLabTime(lighting, null, T0);
await lighting.attach(camera);
const pipe = createPipeline(renderer, scene, camera);
pipe.setExposureScale(lighting.exposureScale); pipe.look(T0.base);
const hazeHook = (rt, d, size) => lighting.hazeHook(rt, d, size);

// ---------------------------------------------------------------- the sets
status("loading the sets…");
const man = await pbrManifest();
await loadPbrSets(renderer);
const scanMan = await fetch("../viewer/materials/textures/scans.json").then((r) => r.json());
await loadScans(renderer);
const groundMan = await fetch("../viewer/materials/textures/ground/ground.json").then((r) => r.json()).catch(() => null);
// the library scans through the same samplers: registered as PBR entries "lib_<name>" (gain 1: as the city draws them)
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
for (const [name, s] of Object.entries(SCANS)) {
  const m = s.meta || scanMan[name] || {};
  PBR[`lib_${name}`] = { albedo: s.albedo, nra: s.nra, bytesGPU: s.bytesGPU, bytesFile: s.bytesFile,
    meta: { size_m: m.size_m || 2, mean_lum: m.mean_albedo_linear ? lum(m.mean_albedo_linear) : 0.2, gain: 1, kind: m.lattice ? "grain" : "isotropic", metal: false },
    u: { gain: uniform(1), rough: uniform(1), normal: uniform(1) }, cal: null };
}
const pbrNames = Object.keys(man.sets), libNames = Object.keys(SCANS);

// ---------------------------------------------------------------- the bench: spheres + tiles, the ground patch
const sphereGeo = new THREE.SphereGeometry(0.6, 64, 40), tileGeo = new THREE.BoxGeometry(2, 0.06, 2);
const items = [];
const place = (key, label, x, z, badges) => {
  const mt = pbrMaterial(key, { mapping: "triplanar" }), mg = pbrMaterial(key, { mapping: "ground" });
  const sp = new THREE.Mesh(sphereGeo, mt); sp.position.set(x, 0.6 + 0.06, z - 1.3);
  const tl = new THREE.Mesh(tileGeo, mg); tl.position.set(x, 0.03, z + 0.4);
  for (const o of [sp, tl]) { o.castShadow = o.receiveShadow = true; scene.add(o); }
  const el = document.createElement("div");
  el.innerHTML = `${label}<br><i>${badges}</i>`;
  document.getElementById("mlabels").appendChild(el);
  items.push({ key, sp, tl, el, at: new THREE.Vector3(x, 1.55, z - 1.3) });
};
const badge = (k) => {
  const u = MATERIAL_USE[k] || {};
  return [u.city ? `<span class="b bc">city</span>` : "", u.bike && u.bike !== "old" ? `<span class="b bb">bike lab</span>` : "", u.candidate ? `<span class="b bk">city candidate</span>` : ""].join("");
};
pbrNames.forEach((n, i) => place(n, `${n} <i>(${man.sets[n].source} ${man.sets[n].asset})</i>`, i * 3, 0, badge(`pbr:${n}`)));
libNames.forEach((n, i) => place(`lib_${n}`, `${n} <i>(${scanMan[n]?.source} ${scanMan[n]?.id})</i>`, i * 3, -6.5, badge(`scan:${n}`)));
const G = { ground: "asphalt_worn" };
const groundGeo = new THREE.PlaneGeometry(80, 40).rotateX(-Math.PI / 2);
const ground = new THREE.Mesh(groundGeo, pbrMaterial(G.ground, { mapping: "ground" }));
ground.position.set(14, 0, -4); ground.receiveShadow = true; scene.add(ground);
const groundMats = new Map();
const setGround = (k) => { if (!groundMats.has(k)) groundMats.set(k, pbrMaterial(k, { mapping: "ground" })); ground.material = groundMats.get(k); };

// ---------------------------------------------------------------- the table
const taps = { ground: "hex 6 + macro 1", triplanar: "3 x 2 + macro 1", single: "2 + macro 1" };
function table() {
  const rows = [];
  const use = (k) => { const u = MATERIAL_USE[k] || {}; return [u.city || "—", u.bike === "old" ? "only ?bikemat=old" : u.bike || "—", u.candidate || "—"]; };
  for (const n of pbrNames) {
    const s = man.sets[n], P = PBR[n];
    rows.push([`<b>${n}</b>`, `<a href="${s.url}" target="_blank" rel="noopener">${s.name}</a> (${s.source}${s.authors?.length ? `, ${s.authors.join(", ")}` : ""})`, s.licence, `${s.px}`, `${s.size_m} m`, MB(P.bytesFile), MB(P.bytesGPU), `${s.mean_lum} -> ${s.target_lum ?? "as is"}`, taps.ground, ...use(`pbr:${n}`)]);
  }
  for (const n of libNames) {
    const s = scanMan[n] || {}, P = SCANS[n];
    rows.push([n, s.url?.startsWith("http") ? `<a href="${s.url}" target="_blank" rel="noopener">${s.id}</a> (${s.source})` : `${s.id} (${s.source})`, s.licence, `${s.px}`, `${s.size_m} m`, MB(P.bytesFile), MB(P.bytesGPU), s.mean_albedo_linear ? lum(s.mean_albedo_linear).toFixed(3) : "", "city: hex 6 (+ weathering)", ...use(`scan:${n}`)]);
  }
  for (const l of groundMan?.layers || []) {
    rows.push([`ground: ${l.cover}`, `<a href="${l.url}" target="_blank" rel="noopener">${l.name}</a> (${l.source})`, l.licence, `${l.px}`, `${l.size_m} m`, MB((l.albedo_ktx2_bytes || 0) + (l.nra_ktx2_bytes || 0)), "(array)", l.mean_albedo_linear ? lum(l.mean_albedo_linear).toFixed(3) : "", "terrain shader", ...use(`ground:${l.cover}`)]);
  }
  const head = ["set", "source", "licence", "px", "repeat", "download MB", "GPU MB", "albedo (lin. lum)", "taps / px", "city", "bike lab", "city candidate"];
  const tot = pbrNames.reduce((a, n) => a + PBR[n].bytesFile, 0), totG = pbrNames.reduce((a, n) => a + PBR[n].bytesGPU, 0);
  document.getElementById("mtable").innerHTML = `<table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${i >= 3 && i <= 6 ? "n" : ""}">${c}</td>`).join("")}</tr>`).join("")}
    <tr><td colspan="12">PBR sets: ${MB(tot)} MB download (budget ${man.budget_mb} MB), ${MB(totG)} MB on the GPU (BC7 / ASTC). Licences: every set CC0 1.0 (CREDITS.md). Megascans: not used (Fab licence, docs/MATERIALS.md).</td></tr></table>`;
}
table();

// ---------------------------------------------------------------- the panel
const ui = new Panel({ title: "Material Lab", persist: "matcat", search: true });
const T = { ...T0, hourSet: T0.hour, sun: "" };
const go = (patch) => { Object.assign(T, patch); applyLabTime(lighting, pipe, { base: T.base, hour: T.hourSet ?? null, day: T.day }); T.hour = lighting.hour; ui.controllersRecursive().forEach((c) => c.updateDisplay?.()); };
T.hour = lighting.hour;
const ft = ui.addFolder("Time of day (the city's sun)", { id: "mc-time", open: true });
ft.buttons(Object.entries(LAB_TIMES).map(([id, p]) => [p.label, () => { T.hourSet = p.hour; go({ base: p.base }); }]), 3);
ft.add(T, "hour", HOUR_RANGE[0], HOUR_RANGE[1], 0.05).name("hour (solar)").onChange((v) => { T.hourSet = v; go({}); }).listen();
ft.add(T, "day", 1, 365, 1).name("day of the year").onChange(() => go({}));
ft.buttons([["summer day (200)", () => go({ day: LAB_DAY })], ["city today", () => go({ day: SEASON.day })]], 2);
ft.add(T, "sun").name("sun").listen();
setInterval(() => { const d = lighting.sunDir; T.sun = `${(Math.asin(Math.max(-1, Math.min(1, d.y))) * 57.2958).toFixed(1)} deg up`; }, 500);
const fg = ui.addFolder("Ground patch", { id: "mc-ground", open: true });
fg.add(G, "ground", [...pbrNames, ...libNames.map((n) => `lib_${n}`)]).name("material").onChange(setGround);
const fs = ui.addFolder("Tune a PBR set (live uniforms)", { id: "mc-tune", open: false });
const TU = { set: pbrNames[0] };
const bind = () => { const u = PBR[TU.set].u; TU.gain = u.gain.value; TU.rough = u.rough.value; TU.normal = u.normal.value; ui.controllersRecursive().forEach((c) => c.updateDisplay?.()); };
bind();
fs.add(TU, "set", pbrNames).name("set").onChange(bind);
fs.add(TU, "gain", 0.3, 2, 0.01).name("albedo x (on the calibration)").onChange((v) => { PBR[TU.set].u.gain.value = v; });
fs.add(TU, "rough", 0.3, 1.6, 0.01).name("roughness x").onChange((v) => { PBR[TU.set].u.rough.value = v; });
fs.add(TU, "normal", 0, 2, 0.01).name("normal x").onChange((v) => { PBR[TU.set].u.normal.value = v; });
const fv = ui.addFolder("View", { id: "mc-view", open: true });
const V = { table: true, labels: true };
fv.add(V, "table").name("the table").onChange((v) => document.getElementById("mtable").classList.toggle("hidden", !v));
fv.add(V, "labels").name("labels").onChange((v) => { document.getElementById("mlabels").style.display = v ? "" : "none"; });
fv.buttons([["bench row", () => { camera.position.set(9, 4.2, 10); controls.target.set(7, 0.6, -2.5); }], ["close-up", () => { camera.position.set(1.5, 1.2, 2.2); controls.target.set(0, 0.6, -0.8); }], ["grazing", () => { camera.position.set(-3, 0.5, 3); controls.target.set(10, 0, -3); }]], 3);
// the bench: the chosen ground material full screen (camera straight down) vs a plain MeshStandardNodeMaterial
const B = { result: "", running: false };
const fb = ui.addFolder("Cost (GPU timestamps)", { id: "mc-cost", open: true });
fb.add(B, "result").name("last bench").listen();
fb.buttons([["measure GPU: ground set vs plain", () => bench()]], 1);
const gpu = [];
async function bench() {
  if (B.running) return; B.running = true;
  const save = { p: camera.position.clone(), t: controls.target.clone(), m: ground.material, lab: V.labels };
  for (const it of items) it.sp.visible = it.tl.visible = false;
  camera.position.set(14, 6, -4.001); controls.target.set(14, 0, -4); controls.update();
  const run = async (mat) => { ground.material = mat; gpu.length = 0; await new Promise((r) => setTimeout(r, 1500)); gpu.length = 0; await new Promise((r) => setTimeout(r, 3000)); const s = [...gpu].sort((a, b) => a - b); return s[s.length >> 1] || 0; };
  const plain = new THREE.MeshStandardNodeMaterial({ color: 0x777777, roughness: 0.8 });
  const a = await run(save.m), b = await run(plain), a2 = await run(save.m);
  B.result = `${G.ground}: ${((a + a2) / 2).toFixed(3)} ms vs plain ${b.toFixed(3)} ms (+${((a + a2) / 2 - b).toFixed(3)} ms full screen)`;
  ground.material = save.m; camera.position.copy(save.p); controls.target.copy(save.t); controls.update();
  for (const it of items) it.sp.visible = it.tl.visible = true;
  B.running = false; window.__matBench = B.result;
}

// ---------------------------------------------------------------- the loop
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const v3 = new THREE.Vector3(), focus = new THREE.Vector3(14, 0, -4);
let last = performance.now();
status("");
window.__matLab = { ready: true, sets: pbrNames.length, scans: libNames.length };
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
  controls.update();
  lighting.update(camera.position.y, 0, focus, 30, dt);
  syncPCSS(lighting.fit);
  if (V.labels) for (const it of items) {
    v3.copy(it.at).project(camera);
    const on = v3.z < 1 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05;
    it.el.style.display = on ? "" : "none";
    if (on) { it.el.style.left = `${(v3.x * 0.5 + 0.5) * innerWidth}px`; it.el.style.top = `${(-v3.y * 0.5 + 0.5) * innerHeight}px`; }
  }
  pipe.render(hazeHook); pipe.setExposureFactor(lighting.adapt(1 / 60));
  renderer.resolveTimestampsAsync(THREE.TimestampQuery.RENDER).then((ms) => { if (ms > 0) { gpu.push(ms); if (gpu.length > 2000) gpu.shift(); } });
});
