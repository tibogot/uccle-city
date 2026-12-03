// BIKE LAB 2: THE BMX SPOT (2026-11-28, owner: "more than a lab, like a real bike test that looks good already; many
// obstacles, close"). A 90s Brussels waste-ground BMX spot (viewer/bike/bikeSpot.js: the world; bikeSpotMeshes.js: the
// meshes; debug/bikeSpotLook.js: the materials, the city's light / sky / post, grass, trees). The kid, the BMX, the
// physics, the camera, the mount and the keys are the old lab's (debug/bikeLab.js, unchanged: debug/bikeLab.html?lab=old).
// URL: ?spot=<name> (start there, e.g. ?spot=quarter%20pipe), ?ride=1 (start on the bike), ?time=midday, ?grass=low,
// ?slow=0.25, ?cam=low, ?edges=1 (the grind lines)
import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Panel } from "../viewer/panelUI.js";
import { DT, BIKE, BIKE_RANGES, BIKE_PARK, BIKE_PARK_RANGES, BIKE_FLOW, BIKE_FLOW_RANGES, BIKE_GRIND, BIKE_GRIND_RANGES, GRIND_KINDS, SURFACES, createBikeState, advanceBike, bikePose, bikeSpeed, getUp } from "../viewer/bike/bikePhysics.js";
import { createBikeEnv } from "../viewer/bike/bikeEnv.js";
import { SPOT_SPOTS, spotDustKind, spotHeight, spotGround, spotHeightRamped, spotEdges, spotEdgeLines, spotColliders, withOneWay, spotSurface, spotPuddleAt, spotWetP } from "../viewer/bike/bikeSpot.js";
// (claude/bikepuddles, rule bike-puddles) the puddles: one field for the shader, the grip and the fx
import { PUDDLE_STATE } from "../viewer/bike/bikePuddles.js";
import { uPuddleLevel } from "./bikeSpotLook.js";
import { EDGE_NAMES } from "../viewer/bike/bikeEdges.js";
import { soundGate } from "../viewer/audio/soundGate.js";
import { BikeSound, SOUND, SOUND_RANGES } from "../viewer/bike/bikeAudio.js";
import { buildColliders, KIND } from "../viewer/drive/colliders.js";
import { createBikeModel } from "../viewer/bike/bikeModel.js";
import { BikeCamera, BIKE_CAMERA } from "../viewer/bike/bikeCamera.js";
import { BikeKeys } from "../viewer/bike/bikeInput.js";
import { ThirdPerson, CollisionWorld, Heightfield, PrismSet } from "../viewer/character/index.js";
import { RiderIK, RIDE, RIDE_KIDA } from "../viewer/kid/riderIK.js";
import { MOUNT, createMount, stepMount, parkStep, ridden, mountSpot } from "../viewer/kid/kidMount.js";
import { loadBmx } from "../viewer/kid/bmxModel.js";
import { buildSpotLook, LAB_LIGHT } from "./bikeSpotLook.js";
// (claude/bikelight) the time of day (viewer/bike/bikeTime.js: the city's presets + sun at an hour on a day)
import { LAB_TIMES, LAB_DAY, HOUR_RANGE } from "../viewer/bike/bikeTime.js";
import { SEASON } from "../viewer/seasons/seasonMode.js";
import { BLOCKER_TAPS, PCF_TAPS } from "../viewer/shadowPCSS.js";
import { createSkidFx } from "./bikeSpotFx.js";
import { applyFeel, FEEL } from "../viewer/bike/bikeFeel.js";
import { mountControls, grindHelpText, onKeyCaps, capOf } from "./bikeControls.js";
import { createGrindFx } from "./bikeGrindFx.js";
import { TAP } from "../viewer/bike/bikeInput.js";
// (claude/biketricks) the air tricks (viewer/bike/bikeTricks.js) on the rig (viewer/kid/trickPose.js), their HUD, the challenges
import { TRICKS, TRICKS_RANGES, TRICK_NAMES } from "../viewer/bike/bikeTricks.js";
import { createTrickPose } from "../viewer/kid/trickPose.js";
import { mountTrickHud } from "./bikeTricksHud.js";
import { mountChallenges } from "./bikeChallenges.js";
// (claude/bikeprops) the loose props + the ramps the kid builds (viewer/bike/bikeProps.js; drawn by debug/bikeProps.js)
import { createLabProps, BIKE_PROPS, BUILD } from "../viewer/bike/bikeProps.js";
import { propsMaterial, createPool, mountBuild } from "./bikeProps.js";

const qs = new URLSearchParams(location.search);
Object.assign(RIDE, RIDE_KIDA);
// (round 2) the feel: "new" (a higher charged hop, the skid drift, quicker steering, softer landings) or ?feel=old
const FEELN = qs.get("feel") === "old" ? "old" : "new";
applyFeel(FEELN);
const DEFAULTS0 = { ...BIKE }, FLOW_DEFAULTS = { ...BIKE_FLOW }, GRIND_DEFAULTS = { ...BIKE_GRIND }, PARK_DEFAULTS = { ...BIKE_PARK }, SURF_DEFAULTS = SURFACES.map((s) => ({ ...s }));
// (claude/biketricks: the challenges' key from the controls menu's lookup, rule hud-keys-from-menu: "," on an AZERTY)
const setTitle = () => { document.getElementById("title").innerHTML = `<b>Bike Lab</b> <small>the BMX spot · ? controls · ${capOf("KeyM")} challenges · <a href="?lab=old" style="color:#8fb8ff">old lab</a></small>`; };
setTitle(); onKeyCaps(setTitle);
// ?gputime=1: GPU timestamps per frame -> window.__gpuTime (the kid look A/B, docs/KIDCHAR.md phase 6)
const GPUTIME = new URLSearchParams(location.search).get("gputime") === "1";
const renderer = new THREE.WebGPURenderer({ antialias: true, reversedDepthBuffer: true, trackTimestamp: GPUTIME });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.domElement.id = "view";
document.body.prepend(renderer.domElement);
await renderer.init();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.05, 6000);
const TIMES = ["golden", "midday"];
const look = await buildSpotLook({ renderer, scene, camera, quality: qs.get("grass") || "high", time: TIMES.includes(qs.get("time")) ? qs.get("time") : "golden" });

// ---------------------------------------------------------------- the world: ground, colliders, edges
const CL = spotColliders(KIND);
const COL = withOneWay(buildColliders(CL.polys, CL.circles, CL.bounds), CL);
// (claude/bikeprops: with the props / building on, the height everything rides is the spot's + the built ramps' - the
// bike's ground, the kid's, the camera's, the skid marks'; ?bikeprops=0&bikebuild=0: the spot's alone, as before)
const PROPS_ON = BIKE_PROPS.on || BIKE_PROPS.build;
let envRef = null;
const LAB = PROPS_ON ? createLabProps({ base: spotHeightRamped, surface: spotSurface, sets: () => [COL], solidAt: (x, y, z) => envRef.solidAt(x, y, z), wet: PUDDLE_STATE.on ? spotWetP : null }) : null;
const W = { height: LAB ? LAB.height : spotHeightRamped, ground: LAB ? LAB.ground : spotGround, edges: spotEdges, spots: SPOT_SPOTS };
// the edge layer drawn (debug, off by default, depth tested: never through the kid)
const EDGE_COL = [0x9a9a9a, 0xff9a2e, 0xc77a3a, 0xffb347, 0x4fb3ff, 0x5ad16a];
const edgeLines = (() => {
  const E = W.edges, pos = [], col = [], c = new THREE.Color();
  for (let k = 0; k < E.n; k++) {
    const o = k * 6, li = E.segLine[k];
    c.set(EDGE_COL[E.lineType[li]] || 0xffffff).multiplyScalar(E.lineGrind[li] ? 1 : 0.55);
    pos.push(E.seg[o], E.seg[o + 1] + 0.012, E.seg[o + 2], E.seg[o + 3], E.seg[o + 4] + 0.012, E.seg[o + 5]);
    col.push(c.r, c.g, c.b, c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicNodeMaterial({ vertexColors: true, depthTest: true, transparent: true, opacity: 0.85 }));
  m.renderOrder = 10; scene.add(m);
  return m;
})();

// ---------------------------------------------------------------- the bike + the kid
// (claude/bikepolish) the marks laid on the DRAWN surface (the stairs' treads, not the wheels' ramp over them); the dust by the ground's paint
// (claude/bikeprops: on a built ramp the marks follow its boards; no dust off wood)
const drawnH = LAB ? (x, z) => { const t = LAB.builtTop(x, z), h = spotHeight(x, z); return t > h ? t : h; } : spotHeight;
// (claude/bikepuddles) the splash / wet tracks read the same water as the shader and the grip (dry on a built ramp)
const wetAt = LAB ? (x, z, out) => (LAB.builtTop(x, z) > spotHeight(x, z) ? ((out.water = 0), (out.mud = 0), out) : spotPuddleAt(x, z, out)) : spotPuddleAt;
const skidFx = createSkidFx(scene, drawnH, { dustKind: LAB ? (x, z) => (LAB.builtTop(x, z) > spotHeight(x, z) ? 0 : spotDustKind(x, z)) : spotDustKind, wet: PUDDLE_STATE.on ? wetAt : null });
const grindFx = createGrindFx(scene);
const env = createBikeEnv({ sets: () => [COL], ground: W.ground, edges: W.edges, wallrides: null });
envRef = env;
const model = createBikeModel(BIKE, { rider: false });
scene.add(model.root, model.fallen);
const groundAt = (x, z) => W.height(x, z);
const chase = new BikeCamera(camera, BIKE_CAMERA);
if (qs.get("cam")) BIKE_CAMERA.mode = qs.get("cam");
let s;
const P = { feel: FEELN, fx: true, sparks: true, pause: false, slow: +(qs.get("slow") || 1), spot: SPOT_SPOTS[qs.get("spot")] ? qs.get("spot") : "start", info: "", card: true, edges: qs.get("edges") === "1", time: TIMES.includes(qs.get("time")) ? qs.get("time") : "golden" };
const snd = new BikeSound().followGate(() => s);
soundGate.mountButton();
const K = { on: false, tp: null, rider: null, kid: null, E: null, snap: null, crashYaw: 0, ik: "", bmx: null, trick: null };
function place(name) { placeAt(W.spots[name] || W.spots.start); P.spot = W.spots[name] ? name : "start"; }
/** a fresh bike at [x, z, heading, speed] (a named spot, or a challenge's start) */
function placeAt([x, z, h, v = 0]) {
  s = createBikeState(x, z, h, W.height(x, z));
  if (v) { s.vx = Math.sin(h) * v; s.vz = Math.cos(h) * v; }
  chase.reset();
  if (K.on) { mount.state = "riding"; mount.t = 0; mount.park.mode = "standing"; K.tp.on = false; K.tp.body.root.visible = true; camBlend.t = 1; }
}
try { K.bmx = await loadBmx(renderer, model, { colourway: qs.get("colourway") || null }); K.bmx.setSeatPost?.(RIDE.seatPost || 0); }
catch (e) { console.warn("[bike spot] the BMX failed, placeholder bike:", e); model.bikeFrame.traverse((o) => { if (o.isMesh) o.visible = true; }); }
// (claude/biketricks) the tricks on the BMX's own pivots: the frame round the steering axis, the bars round the Steer node
if (K.bmx?.rig) K.trick = createTrickPose(model, K.bmx.rig);
const mount = createMount(qs.get("ride") === "1" ? "riding" : "foot");
const camBlend = { t: 1, dur: 0.6, p: new THREE.Vector3(), q: new THREE.Quaternion() };
function startCamBlend() { camBlend.t = 0; camBlend.p.copy(camera.position); camBlend.q.copy(camera.quaternion); }
place(P.spot);
try {
  const world = new CollisionWorld();
  world.add(new Heightfield(W.height));
  world.add(new PrismSet(CL.polys.map((p) => ({ rings: p.rings, base: -2, top: p.top ?? 2.5 })), CL.circles.map((c) => ({ x: c.x, z: c.z, r: c.r, base: -2, top: 1.1 }))));
  const tp = new ThirdPerson({ scene, camera, dom: renderer.domElement, world, controller: { height: 1.45, radius: 0.24 } });
  const info = await tp.useCharacter("kidA", renderer);
  K.tp = tp; K.kid = info.kid;
  K.rider = new RiderIK(info.kid.gltf.scene, info.kid.gltf.animations);
  K.E = K.bmx.empties; K.E.cg = BIKE.cgHeight;
  K.on = true;
  const sp = mountSpot(s);
  if (mount.state === "foot") tp.start(sp.x + Math.cos(s.heading) * 0.6, W.height(sp.x, sp.z) + 0.05, sp.z - Math.sin(s.heading) * 0.6, s.heading);
  else { tp.on = false; tp.body.root.visible = true; }
} catch (e) { console.warn("[bike spot] the kid failed:", e); }

const names = Object.keys(SPOT_SPOTS);
// (claude/bikegrind) the controls menu (debug/bikeControls.js): riding keys pause while its panel has the focus
const menu = mountControls({ onOpen: (o) => { if (o) hintShown(); } });
// (claude/biketricks) the trick HUD (score, the trick popup, the landing) + the challenges (gates, timer, menu: M)
const trickHud = mountTrickHud();
const LINE_WHAT = spotEdgeLines().map((l) => l.what || "");
const CH = mountChallenges({ scene, height: (x, z) => W.height(x, z), placeAt: (a) => { placeAt(a); P.spot = "challenge"; }, getState: () => s,
  grindWhat: (st) => (st.grindSeg >= 0 ? LINE_WHAT[W.edges.segLine[st.grindSeg]] : ""), banner: (t) => banner(t) });
menu.pill.addEventListener("keydown", (e) => { if (e.code === "Space" || e.code.startsWith("Arrow")) { e.preventDefault(); menu.pill.blur(); } });
menu.pill.addEventListener("keyup", (e) => { if (e.code === "Space") e.preventDefault(); });
const keys = new BikeKeys({ active: () => !(menu.isOpen && menu.el.contains(document.activeElement)) && !menu.listening && !CH.menu.el.contains(document.activeElement), onKey: (code) => {
  if (code === "KeyE") { K.e = true; return; }
  if (code === "KeyO" || (code === "Escape" && ORB.on)) { orbitToggle(code === "KeyO" ? !ORB.on : false); return; }
  if (CH.onKey(code)) return;
  if (code === "KeyR" || code === "PadBack") { if (!CH.restart()) place(P.spot); LAB?.reset(); }
  else if (code === "KeyV" || code === "PadY") banner(`camera: ${chase.next()}`);
  else if (code === "KeyP") P.pause = !P.pause;
  else if (code === "KeyG") { if (s.crashed) getUp(s, env); }
  else if (/^Digit[0-9]$/.test(code)) { const n = names[(+code.slice(5) + 9) % 10]; if (n) { place(n); banner(n); } }
  else if (code === "KeyN" || code === "KeyB") { const i = names.indexOf(P.spot), n = names[((i < 0 ? 0 : i) + (code === "KeyN" ? 1 : -1) + names.length) % names.length]; place(n); banner(n); }
} });
window.__keys = keys;
// ---------------------------------------------------------------- the orbit camera (O)
const ORB = { on: false, slow: 1 };
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true; orbit.enabled = false; orbit.minDistance = 1.2; orbit.maxDistance = 120;
const FOCUS = new THREE.Vector3(), ORB_PREV = new THREE.Vector3();
function orbitToggle(on) {
  ORB.on = on; orbit.enabled = on; ORB.fixed = false;
  if (on) { const p = bikePose(s, 1, {}); ORB_PREV.set(p.x, p.y + 0.4, p.z); orbit.target.copy(ORB_PREV); orbitPreset("side"); }
  else chase.reset();
  banner(on ? "orbit camera (drag / wheel / right-drag; Esc or O: back)" : "ride camera");
  ui.controllersRecursive().forEach((c) => c.updateDisplay?.());
}
function orbitPreset(name) {
  const p = bikePose(s, 1, {}), h = p.heading, fx = Math.sin(h), fz = Math.cos(h), lx = fz, lz = -fx, t = new THREE.Vector3(p.x, p.y + 0.4, p.z);
  const off = { side: [lx * 4.5, 0.9, lz * 4.5], front: [fx * 4.5, 1.0, fz * 4.5], back: [-fx * 5, 1.6, -fz * 5], top: [-fx * 0.6, 9, -fz * 0.6], low: [lx * 2.2 + fx * 1.5, 0.15, lz * 2.2 + fz * 1.5], park: [-fx * 26 + lx * 14, 16, -fz * 26 + lz * 14] }[name];
  orbit.target.copy(t); ORB_PREV.copy(t); camera.position.set(t.x + off[0], t.y + off[1], t.z + off[2]); orbit.update();
}
function orbitStep(p) { FOCUS.set(p.x, (p.y ?? 0) + 0.4, p.z); camera.position.add(FOCUS.clone().sub(ORB_PREV)); orbit.target.copy(FOCUS); ORB_PREV.copy(FOCUS); orbit.update(); }
// ---------------------------------------------------------------- the controls: the menu (debug/bikeControls.js) replaces
// the old always-on card (claude/bikegrind, owner: "it bloats the screen")
const card = document.getElementById("card");
card.classList.add("hidden");
function hintShown() { /* the menu opened: nothing else to do (its new dots clear themselves) */ }
const bannerEl = document.getElementById("banner");
let bannerT = 0;
function banner(t) { bannerEl.textContent = t; bannerEl.style.opacity = 1; bannerT = 1.6; }
// (claude/bikeback, rule bike-backward-real) the reversing hint: "backing up" / "rolling back" while it lasts, and
// once per visit, after ~2 s at a stop on the bike, "hold S to back up" (gone at the first back-walk)
const hintEl = document.getElementById("hint");
const HINT = { text: "", stopT: 0, shown: false, t: 0 };
function hintStep(dt, riding) {
  const m = s.flow.backMode;
  let t = "";
  if (riding && m === 1) t = "backing up";
  else if (riding && m === 2 && s.flow.backT > 0.25 && !s.air) t = "rolling back";
  else if (riding && !HINT.shown && s.flow.backs === 0) {
    const still = !s.crashed && !s.air && Math.abs(bikeSpeed(s)) < 0.1 && s.grindSeg < 0 && !s.pushing;
    HINT.stopT = still ? HINT.stopT + dt : 0;
    if (HINT.stopT > 2) { HINT.shown = true; HINT.t = 4; }
  }
  if (HINT.t > 0) { HINT.t -= dt; if (s.flow.backs > 0) HINT.t = 0; else if (!t) t = "hold <kbd>S</kbd> to back up"; }
  if (t !== HINT.text) { HINT.text = t; if (t) hintEl.innerHTML = t; hintEl.style.opacity = t ? 1 : 0; }
}

// ---------------------------------------------------------------- the panel
const ui = new Panel({ title: "Bike Lab: the spot", persist: "bikespot", search: true });
{
  const fp = ui.addFolder("Spots", { id: "spot-spots", open: true });
  fp.buttons(names.map((n, i) => [i < 10 ? `${(i + 1) % 10} ${n}` : n, () => { place(n); banner(n); ui.controllersRecursive().forEach((c) => c.updateDisplay?.()); }, `ride the ${n} (with its speed)`]), 2);
  const fl = ui.addFolder("Look", { id: "spot-look", open: false });
  if (!LAB_LIGHT.time) fl.add(P, "time", TIMES).name("time of day").onChange((v) => look.setTime(v));
  if (look.grass) fl.add(look.grass.group, "visible").name("grass blades");
  if (look.trees) fl.add(look.trees.group, "visible").name("trees");
  const fk = ui.addFolder("Kid", { id: "spot-kid", open: false });
  fk.add(K, "ik").name("state").listen();
  const O = { bmx: qs.get("colourway") || "blue", cap: qs.get("cap") === "back" ? "back" : "fwd" };
  fk.add(O, "bmx", ["blue", "red", "purple"]).name("BMX colourway").onChange((v) => K.bmx?.setColourway(v));
  fk.add(O, "cap", ["fwd", "back"]).name("cap").onChange((v) => K.kid?.setCap(v));
  setTimeout(() => K.kid?.setCap(O.cap), 0);
}
// (claude/bikelight, rule lab-time-of-day) THE TIME OF DAY: the city's presets on the city's sun (an hour on a day);
// the light count never changes (the lamps' pool lights are in the scene from the start, 0 by day)
if (LAB_LIGHT.time && look.time) {
  const T = { ...look.time, hourSet: look.time.hour, sun: "" };
  const hourOf = () => look.lighting.hour;
  T.hour = hourOf();
  const go = (patch) => { Object.assign(T, patch); look.setLabTime({ base: T.base, hour: T.hourSet ?? null, day: T.day }); T.hour = hourOf(); ui.controllersRecursive().forEach((c) => c.updateDisplay?.()); };
  const ft = ui.addFolder("Time of day", { id: "spot-time", open: true });
  ft.buttons(Object.entries(LAB_TIMES).map(([id, p]) => [p.label, () => { T.preset = id; T.hourSet = p.hour; go({ base: p.base }); banner(p.label); }, `the city's "${p.base}" at ${p.hour ?? "its own hour"}`]), 3);
  ft.add(T, "hour", HOUR_RANGE[0], HOUR_RANGE[1], 0.05).name("hour (solar)").onChange((v) => { T.hourSet = v; go({}); }).listen();
  ft.add(T, "day", 1, 365, 1).name("day of the year").onChange(() => go({}));
  ft.buttons([["summer day (200)", () => go({ day: LAB_DAY })], ["city today", () => go({ day: SEASON.day })]], 2);
  ft.add(T, "sun").name("sun").listen();
  setInterval(() => { const d = look.lighting.sunDir; T.sun = `${(Math.asin(Math.max(-1, Math.min(1, d.y))) * 57.2958).toFixed(1)} deg up, day ${T.day}, ${T.base}`; }, 500);
}
if (LAB_LIGHT.shadow) {
  const S = { info: "" };
  const fs = ui.addFolder("Shadows (fitted to the lab)", { id: "spot-shadow", open: false });
  fs.add(look.PCSS_STATE, "soft", 0, 3, 0.05).name("penumbra x sun size");
  fs.add(look.PCSS.uMaxPen, "value", 0.05, 1.5, 0.01).name("widest penumbra (m)");
  fs.add(look.PCSS.uMinTexels, "value", 0.5, 3, 0.05).name("sharpest (texels)");
  fs.add(S, "info").name("map").listen();
  setInterval(() => { const f = look.lighting.fit; if (f) S.info = `${(f.texelX * 100).toFixed(2)} x ${(f.texelY * 100).toFixed(2)} cm texels, ${(Math.min(f.alongGround, 9.99) * 100).toFixed(1)} cm on the ground along the sun; bias ${(f.bias?.depth * 100).toFixed(1)} cm; ${BLOCKER_TAPS} + ${PCF_TAPS} taps`; }, 500);
}
const fo = ui.addFolder("Orbit camera (O)", { id: "spot-orbit", open: false });
fo.add(ORB, "on").name("orbit (O / Esc)").onChange((v) => orbitToggle(v));
fo.buttons(["side", "front", "back", "top", "low", "park"].map((n) => [n, () => { if (!ORB.on) orbitToggle(true); orbitPreset(n); }]), 6);
fo.buttons([["slow 0.25x", () => { P.slow = 0.25; ui.controllersRecursive().forEach((c) => c.updateDisplay?.()); }], ["normal 1x", () => { P.slow = 1; ui.controllersRecursive().forEach((c) => c.updateDisplay?.()); }],
  ["pause (P)", () => { P.pause = !P.pause; ui.controllersRecursive().forEach((c) => c.updateDisplay?.()); }]], 3);
const fr = ui.addFolder("Ride", { id: "spot-ride", open: false });
fr.add(P, "feel", ["new", "old"]).name("feel (new: high hop, drift)").onChange((v) => { applyFeel(v); ui.controllersRecursive().forEach((c) => c.updateDisplay?.()); banner(`feel: ${v}`); });
fr.add(P, "fx").name("skid marks + dust").onChange((v) => { skidFx.S.on = v; if (!v) skidFx.clear(); });
fr.add(skidFx.S, "dust").name("dust (?bikedust=0)");
fr.add(skidFx.S, "skids").name("skid marks (?skids=0)").onChange((v) => { if (!v) skidFx.clear(); });
// (claude/bikepuddles) the water level: 1 after the rain, 0 dried up (the shader, the grip and the splash follow it)
if (PUDDLE_STATE.on) {
  fr.add(PUDDLE_STATE, "level", 0, 1, 0.01).name("puddles: water level (0 dry)").onChange((v) => { uPuddleLevel.value = v; });
  fr.add(skidFx.S, "puddles").name("splash + wet tracks");
}
fr.add(P, "pause").name("pause (P)");
fr.add(P, "slow", 0.05, 1, 0.05).name("time scale");
edgeLines.visible = P.edges;
fr.add(P, "edges").name("debug: the grind lines").onChange((v) => { edgeLines.visible = v; });
fr.buttons([["reset bike (R)", () => place(P.spot)], ["get up (G)", () => s.crashed && getUp(s, env)], ["camera (V)", () => banner(`camera: ${chase.next()}`)],
  ["constants to defaults", () => { Object.assign(BIKE, DEFAULTS0); Object.assign(BIKE_FLOW, FLOW_DEFAULTS); Object.assign(BIKE_GRIND, GRIND_DEFAULTS); applyFeel(P.feel); Object.assign(BIKE_PARK, PARK_DEFAULTS); SURFACES.forEach((x, i) => Object.assign(x, SURF_DEFAULTS[i])); ui.controllersRecursive().forEach((c) => c.updateDisplay?.()); }]], 2);
fr.add(P, "info").name("state").listen();
// (claude/bikeprops) the props + built ramps: ONE draw for all of them (debug/bikeProps.js), the build keys, a panel folder
let propsDraw = null, builder = null;
if (LAB) {
  propsDraw = createPool(LAB.items, LAB.itemPose, propsMaterial());
  scene.add(propsDraw.mesh);
  builder = mountBuild({ lab: LAB, scene, capOf, banner: (t) => banner(t),
    active: () => !(menu.isOpen && menu.el.contains(document.activeElement)) && !menu.listening && !CH.menu.el.contains(document.activeElement),
    anchor: () => (K.on && K.tp && K.tp.on ? { x: K.tp.x, z: K.tp.z, heading: K.tp.body.root.rotation.y } : { x: s.x, z: s.z, heading: s.heading }) });
  const fpr = ui.addFolder(`Props & ramps (${capOf("Enter")} / ${capOf("Backspace")})`, { id: "spot-props", open: false });
  fpr.buttons([["reset props (R)", () => LAB.reset()], ["clear built ramps", () => { LAB.clearBuilt(); banner("built ramps cleared"); }],
    ...[1, 2, 3].map((l) => [`build ${l} block${l > 1 ? "s" : ""} ahead`, () => { const p = LAB.planAhead(s, l); if (p.ok) { LAB.build(p); banner(`ramp built (${l})`); } else banner(`can't build here: ${p.why}`); }]),
    ["knock the nearest over", () => { let best = null, bd = 1e9; for (const R of LAB.ramps) if (R.on && R.standing) { const d = Math.hypot(R.plan.x0 - s.x, R.plan.z0 - s.z); if (d < bd) { bd = d; best = R; } } if (best) LAB.knock(best, Math.sin(s.heading) * 3, Math.cos(s.heading) * 3); }]], 2);
  P.props = "";
  fpr.add(P, "props").name("state").listen();
}
const groups = {};
// (claude/bikegrind) the grinds + the 180 (viewer/bike/bikePhysics.js BIKE_GRIND; ?grinds=old: on 0)
{ const ft = ui.addFolder("Bike: air tricks", { id: "spot-bike-tricks", open: false });
  for (const [k, [a, b, st]] of Object.entries(TRICKS_RANGES)) ft.add(TRICKS, k, a, b, st).name(k);
}
{ const fg = ui.addFolder("Bike: grinds", { id: "spot-bike-grinds", open: false });
  fg.add(P, "sparks").name("sparks").onChange((v) => { grindFx.S.on = v; });
  for (const [k, [a, b, st]] of Object.entries(BIKE_GRIND_RANGES)) { const c = fg.add(BIKE_GRIND, k, a, b, st).name(k); if (k === "tapWindow") c.onChange((v) => { TAP.window = v; }); }
  TAP.window = BIKE_GRIND.tapWindow; }
// (round 3) the drop-off fixes, the landings, pumping, the drift (viewer/bike/bikePhysics.js BIKE_FLOW)
for (const [k, [a, b, st, grp]] of Object.entries(BIKE_FLOW_RANGES)) (groups[grp] ||= ui.addFolder(`Bike: ${grp} (round 3)`, { id: `spot-bike-${grp}`, open: false })).add(BIKE_FLOW, k, a, b, st).name(k);
for (const [k, [a, b, st, grp]] of Object.entries(BIKE_PARK_RANGES)) (groups[grp] ||= ui.addFolder(`Bike: ${grp}`, { id: `spot-bike-${grp}`, open: false })).add(BIKE_PARK, k, a, b, st).name(k);
for (const [k, [a, b, st, grp]] of Object.entries(BIKE_RANGES)) (groups[grp] ||= ui.addFolder(`Bike: ${grp}`, { id: `spot-bike-${grp}`, open: false })).add(BIKE, k, a, b, st).name(k);
const fs = ui.addFolder("Surfaces", { id: "spot-surf", open: false });
for (const sp of SURFACES) { fs.heading(sp.name); fs.add(sp, "grip", 0.1, 1.5, 0.01).name(`${sp.name} grip`); fs.add(sp, "roll", 0, 0.4, 0.002).name(`${sp.name} rolling`); }
const fc = ui.addFolder("Camera", { id: "spot-cam", open: false });
for (const [k, a, b, st] of [["distance", 1.5, 10, 0.1], ["height", 0.2, 4, 0.05], ["lookHeight", 0, 2, 0.05], ["lookAhead", 0, 4, 0.1], ["fov", 40, 90, 1], ["fovKick", 0, 30, 1], ["shake", 0, 3, 0.1]]) fc.add(BIKE_CAMERA, k, a, b, st).name(k);
fc.add(BIKE_CAMERA, "mode", ["chase", "far", "low", "side"]).name("mode").onChange(() => chase.reset());
const fsd = ui.addFolder("Sound", { id: "spot-sound", open: false });
for (const [k, [a, b, st]] of Object.entries(SOUND_RANGES)) fsd.add(SOUND, k, a, b, st).name(k);

// ---------------------------------------------------------------- the telemetry strip
const tele = document.getElementById("tele");
// (claude/bikegrind) the grind HUD over the strip: its name + distance and the balance meter (the needle = the side it
// tips to: press the other way); the last grind stays a moment after it ends
const gh = document.getElementById("grindhud");
gh.innerHTML = `<div class="gname" id="gname"></div><div class="meter" aria-label="balance"><i class="zone"></i><i class="needle" id="gneedle"></i></div><div class="ghelp" id="ghelp"></div>`;
// (rule hud-keys-from-menu: the hint from the controls menu's own lookup - the player's layout + remaps - set now and
// re-set whenever the layout map arrives or a key is remapped; never a QWERTY string)
const setGrindHelp = () => { const el = document.getElementById("ghelp"); if (el) el.textContent = grindHelpText(); };
setGrindHelp(); onKeyCaps(setGrindHelp);
const GH = { t: 0, shown: false, text: "", helpN: 0 };
function grindHud(dt) {
  const G = s.flow.g, on = s.grindSeg >= 0 && !s.crashed;
  if (on) {
    const stall = s.grindV < BIKE_GRIND.stallV;
    const t = `${stall ? "stall" : "grind"}: ${GRIND_KINDS[G.kind]} ${s.grindDist.toFixed(1)} m`;
    if (t !== GH.text) { GH.text = t; $("gname").textContent = t; }
    const b = Math.max(-1, Math.min(1, s.grindBal));
    // (+ bal = tipping to the bike's left: the needle goes left)
    $("gneedle").style.left = `${50 - b * 48}%`;
    $("gneedle").style.background = Math.abs(b) > 0.65 ? "#ff6b4a" : Math.abs(b) > 0.35 ? "#f2c12e" : "#8fd694";
    if (!GH.shown) {
      GH.shown = true; gh.classList.add("on"); GH.helpN++;
      setGrindHelp();
      $("ghelp").style.display = GH.helpN <= 3 ? "" : "none";
    }
    GH.t = 1.4;
  } else if (GH.shown) {
    GH.t -= dt;
    if (GH.t < 1.3 && G.lastDist > 0 && !GH.done) { GH.done = true; $("gname").textContent = `${GRIND_KINDS[G.last]} ${G.lastDist.toFixed(1)} m${s.grindExit === "fell off" ? " · fell off" : s.grindExit === "hop" ? " · popped" : ""}`; }
    if (GH.t <= 0) { GH.shown = false; GH.done = false; GH.text = ""; gh.classList.remove("on"); }
  }
}
tele.innerHTML = `<div class="big" id="tv">0<small> km/h</small></div>
<div class="col"><span><span class="k">lean</span> <b id="tl">0</b>° <span class="k">pitch</span> <b id="tp">0</b>°</span><span><span class="k">grade</span> <b id="tg">0</b> % <span class="k">fps</span> <b id="tfps">0</b></span></div>
<div class="col"><span id="tst"></span><span id="tland" class="k"></span></div>`;
const $ = (id) => document.getElementById(id);
window.__bike = { puddles: PUDDLE_STATE, uPuddleLevel, get lab() { return LAB; }, get propsDraw() { return propsDraw; }, get builder() { return builder; }, fx: skidFx, grindFx, menu, BIKE_GRIND, TRICKS, trickHud, CH, placeAt, applyFeel, get state() { return s; }, renderer, camera, orbit,
  /** a fixed look (orbit on, the bike paused): view([x, y, z], [tx, ty, tz]) */
  view(p, t) { if (!ORB.on) orbitToggle(true); ORB.fixed = true; camera.position.set(...p); orbit.target.set(...t); orbit.update(); }, ORB, orbitToggle, orbitPreset, look, BIKE, env, chase, place, P, K, mount, SPOT_SPOTS };

// ---------------------------------------------------------------- autumn leaves (claude/leaves, docs/LEAVES.md): leaf piles on the
// spot to ride / walk through (viewer/leaves/labLeaves.js: the city's leaf system on the spot's ground); ?leaves=0: none
const SPOT_PILES = [[0, -12, 1.3, 0.42], [3, -13.5, 1.0, 0.34], [-3, -10, 1.2, 0.4], [-4, -15, 1.1, 0.36], [4, -17.5, 1.3, 0.42], [-6, -12, 1.0, 0.32], [8, -16, 1.4, 0.45], [-8, -18, 1.2, 0.38]];
let leaves = null;
if (qs.get("leaves") !== "0") import("../viewer/leaves/labLeaves.js").then((m) => { leaves = m.createLabLeaves({ renderer, scene, height: (x, z) => W.height(x, z), piles: SPOT_PILES }); window.__bike.leaves = leaves; }).catch((e) => console.warn("leaves:", e));
const leafPrev = { x: 0, z: 0 };
/** the bike's wheels and the kid's feet -> the leaves' disturbance field */
function leafMovers(onFoot, dt) {
  const mv = [], k = dt > 0 ? 1 / dt : 0;
  if (!onFoot) {
    const sh = Math.sin(s.heading), ch = Math.cos(s.heading);
    // (the bike's speed from its positions: the state's own velocity is the physics' internal one)
    const vx = (s.x - leafPrev.x) * k, vz = (s.z - leafPrev.z) * k, ok = Math.hypot(vx, vz) < 30;
    for (const [f, w] of [[0.5, 0], [-0.5, 1]]) {
      const x = s.x + sh * f, z = s.z + ch * f, gy = W.height(x, z);
      mv.push({ x, y: s.contact?.[w] ? gy : gy + 1, z, r: 0.6, vx: ok ? vx : 0, vz: ok ? vz : 0, strength: 1, ground: gy, dent: 0.85, lift: ok ? Math.min(1.6, Math.hypot(vx, vz) * 0.1) : 0 });
    }
    leafPrev.x = s.x; leafPrev.z = s.z;
  } else if (K.tp) {
    const x = K.tp.x, z = K.tp.z, gy = W.height(x, z);
    mv.push({ x, y: K.tp.y ?? gy, z, r: 0.45, vx: (x - leafPrev.x) * k, vz: (z - leafPrev.z) * k, strength: 0.95, ground: gy, dent: 0.75 });
    leafPrev.x = x; leafPrev.z = z;
  }
  return mv;
}

// ---------------------------------------------------------------- loop
const pose = {};
// (both brakes: the bike held still - S alone at a stop would walk it back, bikePhysics backMode)
const NO_INPUT = { pedal: 0, sprint: false, brakeF: 1, brakeR: 1, steer: 0, lean: 0, hop: false, pump: 0, trick: false, barspin: false, nohand: false, table: false };
const ease = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
let last = performance.now(), frames = 0, landT = -1, fps = 60, fpsT = 0, fpsN = 0;
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
  fpsT += dt; fpsN++; if (fpsT > 0.5) { fps = fpsN / fpsT; fpsT = 0; fpsN = 0; }
  const stepInput = (lag) => keys.sample(now - lag * 1000 / Math.max(0.05, P.slow), DT);
  const fdt = P.pause ? 0 : dt * P.slow;
  if (K.on) {
    const tp = K.tp, root = tp.body.root;
    stepMount(mount, { e: !!K.e }, { x: tp.x, z: tp.z }, { x: s.x, z: s.z, heading: s.heading, speed: bikeSpeed(s), crashed: s.crashed, air: s.air, lean: s.lean, lying: mount.park.mode === "lying" }, fdt);
    K.e = false;
    for (const ev of mount.events) {
      if (ev === "mount" || ev === "getUp") { K.snap = K.rider.snapshot(root); tp.on = false; root.visible = true; s.vx = s.vz = 0; startCamBlend(); chase.reset(); }
      else if (ev === "pickUp") { getUp(s, env); banner("picks the bike up"); }
      else if (ev === "dismount") { K.snap = K.rider.snapshot(root); const sp = mountSpot(s); tp.start(sp.x, W.height(sp.x, sp.z) + 0.03, sp.z, s.heading); tp.autopilot = (inp) => { inp.x = 0; inp.z = 0; inp.run = false; }; startCamBlend(); }
      else if (ev === "foot") { tp.autopilot = null; root.rotation.set(0, root.rotation.y, 0); }
      else if (ev === "tooFast") banner("too fast to get off (slow down)");
      else if (ev === "far") banner("walk up to the bike, then E");
      else if (ev === "crash") { const r = s.rider; K.crashYaw = Math.atan2(r.vx || Math.sin(s.heading), r.vz || Math.cos(s.heading)); }
    }
  }
  const riding = !K.on || ridden(mount);
  const bx0 = s.x, bz0 = s.z;
  if (riding) {
    if (LAB && fdt > 0 && LAB.guard(s, fdt)) banner("knocked the ramp over!");
    advanceBike(s, !K.on || mount.state === "riding" ? stepInput : NO_INPUT, fdt, env, BIKE, SURFACES);
  } else parkStep(mount, s, fdt, W.height(s.x, s.z));
  keys.apply(now);
  if (s.lastLanding && s.lastLanding.t !== landT) { landT = s.lastLanding.t; if (s.lastLanding.band === "sketchy") banner(`sketchy landing (${s.lastLanding.why})`); }
  snd.update(s, BIKE);
  uPuddleLevel.value = PUDDLE_STATE.level;          // (the panel / a persisted slider: the shader follows the physics' level)
  if (!P.pause) { skidFx.update(s, fdt); grindFx.update(s, fdt); }
  grindHud(dt);
  trickHud.update(s, dt); CH.update(fdt);
  bikePose(s, P.pause ? 1 : s.alpha, pose);
  model.update(s, pose, groundAt);
  K.bmx?.update(s, camera.position.distanceTo(model.root.position), groundAt);
  if (K.trick && K.E) K.trick.apply(s, K.E);
  if (K.on) {
    const tp = K.tp, root = tp.body.root, R = K.rider, st = mount.state;
    root.updateMatrixWorld(true);
    if (st === "foot" || st === "dismounting" || st === "pickUp") {
      if (fdt > 0) tp.update(fdt);
      if (st === "dismounting" && K.snap) R.blendFrom(K.snap, root, ease(mount.t / MOUNT.dismountTime));
    } else if (st === "crashed") {
      const r = s.rider, gy = W.height(r.x, r.z), t = mount.t;
      if (t < 0.75) R.clipPose(root, "Roll", 0.15 + t * 1.6, r.x, gy, r.z, K.crashYaw);
      else if (t < MOUNT.tumble) R.clipPose(root, "FallDown", 2.3, r.x, gy, r.z, K.crashYaw);
      else R.clipPose(root, "CrouchIdle", 0, r.x, gy, r.z, K.crashYaw);
    } else {
      if (s.pushing) R.push(K.E, s, root, W.height(pose.x, pose.z), s.walkPhase);
      else R.ride(K.E, s, root, W.height(pose.x, pose.z));
      if (st === "mounting" && K.snap) { const w = ease(mount.t / MOUNT.mountTime); R.blendFrom(K.snap, root, w, Math.sin(Math.PI * w) * 0.12); }
    }
    K.ik = `${st} · LOD${K.kid.lod}`;
  }
  const onFoot = K.on && (mount.state === "foot" || mount.state === "dismounting" || mount.state === "pickUp");
  if (ORB.on && ORB.fixed) orbit.update();
  else if (ORB.on) orbitStep(onFoot ? K.tp : pose);
  else if (!onFoot) chase.update(s, pose, dt, groundAt, env.solidAt);
  if (camBlend.t < 1) {
    camBlend.t = Math.min(1, camBlend.t + dt / camBlend.dur);
    const w = ease(camBlend.t);
    camera.position.lerpVectors(camBlend.p, camera.position.clone(), w); camera.quaternion.slerpQuaternions(camBlend.q, camera.quaternion.clone(), w);
  }
  if (K.on) K.kid.autoLod(camera.position.distanceTo(K.tp.body.root.position));
  const fx = onFoot ? K.tp.x : pose.x, fy = onFoot ? K.tp.y : pose.y, fz = onFoot ? K.tp.z : pose.z;
  if (leaves) leaves.update(camera, fdt, leafMovers(onFoot, fdt), { x: fx, z: fz });
  // (claude/bikeprops) the props: the bike (riding) or the kid on foot pushes them; then the moved ones drawn
  if (LAB) {
    if (fdt > 0) {
      if (onFoot && K.tp) { const W2 = PW; const k = 1 / fdt; LAB.step(fdt, null, 0, 0, { x: K.tp.x, y: K.tp.y ?? W.height(K.tp.x, K.tp.z), z: K.tp.z, vx: (K.tp.x - W2.x) * k, vz: (K.tp.z - W2.z) * k }); W2.x = K.tp.x; W2.z = K.tp.z; }
      else LAB.step(fdt, riding && (!K.on || mount.state === "riding") ? s : null, bx0, bz0, null);
    }
    builder.update(dt);
    propsDraw.update();
    if (frames % 15 === 0) P.props = `${LAB.world.nAwake} awake · ${LAB.count}/${BUILD.cap} built · ${LAB.stats.stepUs.toFixed(0)} us`;
  }
  FOCUS.set(fx, fy, fz); look.update(dt, FOCUS, s); look.render();
  if (GPUTIME) renderer.resolveTimestampsAsync(THREE.TimestampQuery.RENDER).then((ms) => { if (ms > 0) { const g = (window.__gpuTime ||= { n: 0, sum: 0, list: [] }); g.n++; g.sum += ms; g.list.push(ms); if (g.list.length > 3000) g.list.shift(); } });
  if (bannerT > 0 && (bannerT -= dt) <= 0) bannerEl.style.opacity = 0;
  if (s.crashed && s.crashT < 0.05 && s.crashT > 0) banner(`crash: ${s.crashCause}`);
  if (s.flow.boosts !== FLOWSEEN.boosts) { if (s.flow.boosts > FLOWSEEN.boosts) banner("clean drift: + speed"); FLOWSEEN.boosts = s.flow.boosts; }
  if (s.flow.g.spins !== FLOWSEEN.spins) { if (s.flow.g.spins > FLOWSEEN.spins) banner("180!"); FLOWSEEN.spins = s.flow.g.spins; }
  hintStep(fdt, riding && (!K.on || mount.state === "riding"));
  if (++frames % 6 === 0) writeTele();
});
const FLOWSEEN = { boosts: 0, spins: 0 };
const PW = { x: 0, z: 0 };
function writeTele() {
  $("tv").innerHTML = `${Math.abs(bikeSpeed(s) * 3.6).toFixed(0)}<small> km/h</small>`;
  $("tl").textContent = (s.lean * 57.3).toFixed(0); $("tp").textContent = (s.pitch * 57.3).toFixed(0); $("tg").textContent = (s.grade * 100).toFixed(0); $("tfps").textContent = fps.toFixed(0);
  const st = s.crashed ? `<span class="warn">CRASH: ${s.crashCause}</span>` : s.grindSeg >= 0 ? `<span class="hot">${BIKE_GRIND.on ? `${s.grindV < BIKE_GRIND.stallV ? "stall" : "grind"}: ${GRIND_KINDS[s.flow.g.kind]} ${s.grindDist.toFixed(1)} m (${EDGE_NAMES[s.grindType]})` : `${s.grindV < BIKE.grindMinSpeed ? "stall" : "grind"} ${EDGE_NAMES[s.grindType]} ${s.grindDist.toFixed(1)} m`}</span>` : s.air ? `<span class="hot">${s.park.vertT >= 0 ? "vert " : ""}air ${s.airT.toFixed(2)} s${s.flow.k.one >= 0 ? ` · ${TRICK_NAMES[s.flow.k.one]}` : s.flow.k.held >= 0 ? ` · ${TRICK_NAMES[s.flow.k.held]}` : ""}</span>` : s.manual > 0 ? `<span class="hot">manual ${s.manual.toFixed(1)} s</span>` : s.skid ? `<span class="hot">SKID</span>` : s.flow.backMode === 1 ? `<span class="hot">backing up</span>` : s.flow.g.fakieLand ? `<span class="hot">fakie</span>` : s.flow.backMode === 2 ? `<span class="hot">rolling back</span>` : `<span class="ok">riding</span>`;
  $("tst").innerHTML = st + ` <span class="k">hops ${s.hops} grinds ${s.grinds} crashes ${s.crashes} · pumped +${s.flow.pumpGain.toFixed(1)} m/s</span>`;
  const L = s.lastLanding;
  $("tland").textContent = L ? `last landing: ${L.band}${L.band === "clean" ? "" : ` (${L.why})`} (${L.air.toFixed(2)} s air)` : "";
  P.info = `${K.on ? mount.state + " · " : ""}${st.replace(/<[^>]+>/g, "")}`;
}
addEventListener("resize", () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
