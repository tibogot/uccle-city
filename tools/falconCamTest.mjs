// node tools/falconCamTest.mjs [--quiet] [--old]
// THE FALCON'S CAMERA NEVER GOES THROUGH WHAT IS SOLID (gate row `falconcam`, rule falcon-cam-collide; owner 2026-12-02:
// "the camera collision might be not so good"). viewer/falconFlight/falconCamera.js's chase camera (as cityFlyer.js drives
// it: the falcon fun's params, the assisted steady view, o.col / o.sight / o.colY over the world) flown through a test
// street with the city world's column() semantics (the floor under a height, the ceiling over it, the crowns whole):
//   facade   gliding 1.5 m off a 15 m façade, then turning away from it (the boom swings into the wall)
//   corner   round a building's corner at 2 m (the boom sweeps across the corner)
//   church   between Saint-Job-like masses: a tower, a pitched wing, a gap of 5 m (in and out of the gap)
//   trees    low over a row of crowns (2 m over their tops, then dipping between them)
//   bridge   under a rail bridge's deck (5.5 m clear, 3 m thick), on and out
//   perched  on the street against a wall, facing out (the wall right behind the bird) and facing it
// Each frame (60 Hz): the lens's sphere (r 0.2 m, the near plane's corners at 0.1 m) never in a solid; no JUMP (the camera's
// step relative to the bird's < 0.45 m a frame); no JITTER (the camera-bird distance never turns back and forth: <= 6 reversals of
// > 2 mm a frame per run); the bird in view (the line from the lens to the bird clear of the solid, the lens >= 0.3 m off it)
// --old: the camera before round 6 (?falconcam=old): must FAIL. Self-test: the same.
import { register } from "node:module";

const THREE_DIR = new URL("./worker/node_modules/three/build/", import.meta.url).href;
register("data:text/javascript," + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (spec === "three/webgpu" || spec === "three") return { url: "${THREE_DIR}three.webgpu.js", shortCircuit: true };
  if (spec === "three/tsl") return { url: "${THREE_DIR}three.tsl.js", shortCircuit: true };
  return next(spec, ctx);
}`));
const args = process.argv.slice(2), QUIET = args.includes("--quiet"), OLD = args.includes("--old");
const el = () => ({ style: { setProperty() {} }, append() {}, classList: { add() {}, remove() {}, toggle() {} } });
globalThis.document = { createElement: el, body: el(), head: el() };
globalThis.location = { search: OLD ? "?falconcam=old" : "" };
const THREE = await import("three/webgpu");
const results = [];
const check = (name, ok, info) => { results.push({ name, ok }); if (!QUIET || !ok) console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${info}`); };

// ------------------------------------------------------------------------------------------------ the test street
// boxes [x0, z0, x1, z1, bottom, top]; a pitched wing: [x0, z0, x1, z1, eave, ridge, "x"|"z"]; crowns: [x, z, cy, R]
const BOX = [
  [-30, -200, 0, 200, 0, 15],             // the façade (the street's x = 0 .. 12 side)
  [20, -20, 40, 0, 0, 12],                // the corner block (its corner at 20, 0)
  [60, -10, 68, -2, 0, 40],               // the tower
  [60, 3, 90, 13, 0, 9],                  // the wing's walls (the pitched roof on top: below)
  [100, -40, 140, -34, 5.5, 8.5],         // the rail bridge's deck (5.5 m clear, 3 m thick), across x 100-140 at z -40..-34
  [200, 0, 230, 30, 0, 15],               // the recess block: its face at x = 200 (a sill perch INSIDE its 0.5 m roof-grid edge)
  [199.6, 9.4, 200, 9.75, 0, 15],         //   the window's jambs, 0.4 m proud of the face, 0.55 m apart round z = 10
  [199.6, 10.3, 200, 10.65, 0, 15],
];
const WING = [[60, 3, 90, 13, 9, 14, "x"]]; // ridge along x at z = 8
const CROWN = []; for (let k = 0; k < 10; k++) CROWN.push([160 + (k % 2 ? 2.5 : -2.5), -60 + k * 8, 8, 4.2]);
const ground = () => 0;
const _c = { floor: 0, ceil: Infinity };
function colY(x, z, y) {
  let h = ground(x, z), ceil = Infinity;
  for (const [x0, z0, x1, z1, lo, hi] of BOX) {
    if (x < x0 || x > x1 || z < z0 || z > z1) continue;
    if (lo > y + 0.05) { ceil = Math.min(ceil, lo); continue; }
    if (hi > h) h = hi;
  }
  for (const [x0, z0, x1, z1, eave, ridge, ax] of WING) {
    if (x < x0 || x > x1 || z < z0 || z > z1) continue;
    const u = ax === "x" ? Math.abs(z - (z0 + z1) / 2) / ((z1 - z0) / 2) : Math.abs(x - (x0 + x1) / 2) / ((x1 - x0) / 2);
    const top = ridge - (ridge - eave) * u; if (top > h) h = top;
  }
  for (const [cx, cz, cy, R] of CROWN) {
    const d2 = (x - cx) ** 2 + (z - cz) ** 2; if (d2 >= R * R) continue;
    const hv = Math.sqrt(R * R - d2) * 0.8, lo = cy - hv, hi = cy + hv;
    if (y >= lo) { if (hi > h) h = hi; } else ceil = Math.min(ceil, lo);
  }
  _c.floor = h; _c.ceil = ceil; return _c;
}
const solidAt = (x, y, z) => { const c = colY(x, z, y); return c.floor > y || c.ceil < y; };
const sphereIn = (p, r) => solidAt(p.x, p.y, p.z) || [[r, 0, 0], [-r, 0, 0], [0, 0, r], [0, 0, -r], [0, r, 0], [0, -r, 0]].some(([a, b, c]) => solidAt(p.x + a, p.y + b, p.z + c));

// ------------------------------------------------------------------------------------------------ the runs
const { FalconCamera } = await import("../viewer/falconFlight/falconCamera.js");
const { CAM_FUN } = await import("../viewer/falconFlight/falconFun.js").catch(() => ({ CAM_FUN: null }));
/** path(t) -> { x, y, z, heading, V, perched?, perchYaw? } ; returns the per-run stats */
function run(name, T, path) {
  const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 8000);
  const fc = new FalconCamera(cam, new THREE.Scene());
  if (CAM_FUN) Object.assign(fc.params, CAM_FUN);
  const b = { pos: new THREE.Vector3(), va: { x: 0, y: 0, z: 0 }, V: 12, phi: 0, heading: 0, gamma: 0, lift: 0, liftRate: 0, span: 1.0, stun: 0, fold: 0, n: 1 };
  const o = { aim: null, steady: true, look: { yaw: 0, pitch: 0 }, zoom: 1, perched: false, perchYaw: 0, floor: (x, z) => colY(x, z, 1e4).floor,
    col: (x, z) => colY(x, z, b.pos.y), sight: (x, z) => colY(x, z, b.pos.y).floor, sightWhole: (x, z) => colY(x, z, b.pos.y).floor, colY };
  const dt = 1 / 60, S = { inside: 0, insideAt: null, jump: 0, jumpAt: null, rev: 0, hidden: 0, frames: 0 };
  let prevC = null, prevB = null, prevD = null, prevSign = 0;
  for (let i = 0; i <= T * 60; i++) {
    const p = path(i * dt), last = b.pos.clone();
    b.pos.set(p.x, p.y, p.z); b.heading = p.heading; b.V = p.V ?? 12; b.phi = p.phi ?? 0;
    const vx = (b.pos.x - last.x) / dt, vy = (b.pos.y - last.y) / dt, vz = (b.pos.z - last.z) / dt;
    b.va = i ? { x: vx, y: vy, z: vz } : { x: -Math.sin(p.heading) * b.V, y: 0, z: -Math.cos(p.heading) * b.V };
    o.perched = !!p.perched; o.perchYaw = p.perchYaw ?? 0; o.look.yaw = p.look ?? 0;
    fc.update(dt, b, o);
    const C = cam.position;
    if (i < 30) { prevC = C.clone(); prevB = b.pos.clone(); prevD = C.distanceTo(b.pos); continue; }   // (settling in)
    S.frames++;
    if (process.env.DEBUGCAM === name && i % 3 === 0) console.log(`${(i * dt).toFixed(2)} cam (${C.x.toFixed(2)}, ${C.y.toFixed(2)}, ${C.z.toFixed(2)}) d ${C.distanceTo(b.pos).toFixed(2)} boom ${JSON.stringify(fc.boomInfo, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v))}`);
    if (sphereIn(C, 0.2)) { S.inside++; S.insideAt ??= `t ${(i * dt).toFixed(2)} s (${C.x.toFixed(1)}, ${C.y.toFixed(1)}, ${C.z.toFixed(1)})`; }
    const jump = C.clone().sub(prevC).sub(b.pos.clone().sub(prevB)).length();
    if (jump > S.jump) { S.jump = jump; S.jumpAt = `t ${(i * dt).toFixed(2)} s`; }
    const d = C.distanceTo(b.pos), dd = d - prevD, sg = Math.abs(dd) > 0.002 ? Math.sign(dd) : 0;
    if (sg && prevSign && sg !== prevSign) S.rev++;
    if (sg) prevSign = sg;
    if (i > 90) S.minD = Math.min(S.minD ?? Infinity, d);
    // the bird in view: the line lens -> bird clear (from 0.5 m off the bird), the lens >= 0.3 m off it
    let hid = d < 0.3;
    for (let s = 0; !hid && s < 1; s += 0.05) { const q = b.pos.clone().lerp(C, s); if (q.distanceTo(b.pos) > 0.5 && solidAt(q.x, q.y, q.z)) hid = true; }
    if (hid) S.hidden++;
    prevC = C.clone(); prevB = b.pos.clone(); prevD = d;
    // perched: at rest (the settle done: the last 0.8 s of each pose)
    const tt = i * dt;
    if (p.perched && ((tt > 2.2 && tt < 3) || (tt > 5.2 && tt < 6))) { const k = tt < 3 ? 0 : 1; (S.rest ??= [[], []])[k].push(C.clone()); }
  }
  if (S.rest) S.spread = Math.max(...S.rest.map((L) => Math.max(0, ...L.map((q) => q.distanceTo(L[0])))));
  return S;
}
const fly = (fn) => fn;
const RUNS = {
  // along the façade at x = 1.5 heading -z (forward = -sin h, -cos h: h = 0), then turning right (+x) away from it (the
  // chase spot swings to -x: into the wall)
  facade: [8, fly((t) => { const h = -Math.min(1, Math.max(0, (t - 2) / 2.5)) * 1.2; const z = 100 - t * 11; const x = 1.5 + Math.max(0, t - 2) * Math.max(0, t - 2) * 0.35; return { x, y: 6, z, heading: h, V: 11 }; })],
  // round the corner block's corner (20, 0) at 2.2 m, from the street (x 17.8) heading -z, then turning round it to +x
  // round the corner block's NW corner (20, 0) at 2.2 m: along its north face heading -x, round the corner, down its west face
  corner: [7, fly((t) => { const r = 2.2, t1 = 2, w = 11 / r; if (t < t1) return { x: 20 + (t1 - t) * 11, y: 5, z: r, heading: Math.PI / 2, V: 11 }; const th = Math.min(Math.PI, Math.PI / 2 + (t - t1) * w); if (th < Math.PI) return { x: 20 + r * Math.cos(th), y: 5, z: r * Math.sin(th), heading: Math.PI - th, V: 11 }; const u = t - t1 - (Math.PI / 2) / w; return { x: 20 - r, y: 5, z: -u * 11, heading: 0, V: 11 }; })],
  // along the façade at 1.5 m, the player looking out to the street and back (the free look: the boom swings into the wall)
  look: [7, fly((t) => ({ x: 1.5, y: 6, z: 100 - t * 9, heading: 0, V: 9, look: -1.5 * Math.sin(Math.min(Math.PI, t * 0.9)) }))],
  // into the 5 m gap between the tower (z -10..-2) and the wing (z 3..13) at 7 m, along +x, then up and out over the wing
  church: [7, fly((t) => ({ x: 40 + t * 9, y: 7 + Math.max(0, t - 4) * 2.5, z: 0.5, heading: -Math.PI / 2, V: 9 }))],
  // low over the crowns (their tops 11.4 m) at 12.4-13.6 m along +z, weaving over them
  trees: [6, fly((t) => ({ x: 160 + Math.sin(t * 1.3) * 3, y: 13 + 0.6 * Math.sin(t * 2.1), z: -60 + t * 11, heading: Math.PI, V: 11 }))],
  // under the bridge's deck (5.5 m clear) at 3.5 m, along -z through it
  bridge: [6, fly((t) => ({ x: 120, y: 3.5, z: -10 - t * 9, heading: 0, V: 9 }))],
  // perched on the street, 0.25 m off the façade, facing out (+x: heading -pi/2), then facing the wall
  // (the city's sill in a window recess, 2026-12-02 browser look: the boom fell onto the bird's head) perched on a sill
  // 4 m up, 0.15 m INSIDE the block's face (the roof grid's edge cell), between jambs, the façade over it to 15 m:
  // facing out (-x), then along the wall
  recess: [6, fly((t) => ({ x: 200.15, y: 4.35, z: 10, heading: t < 3 ? Math.PI / 2 : 0, V: 0.1, perched: true, perchYaw: t < 3 ? Math.PI / 2 : 0 }))],
  perched: [6, fly((t) => ({ x: 0.25, y: 0, z: 50, heading: t < 3 ? -Math.PI / 2 : Math.PI / 2, V: 0.1, perched: true, perchYaw: t < 3 ? -Math.PI / 2 : Math.PI / 2 }))],
};
const R = {};
for (const [k, [T, p]] of Object.entries(RUNS)) R[k] = run(k, T, p);
const fmt = (S) => `${S.inside} frames inside${S.insideAt ? " (first " + S.insideAt + ")" : ""}, worst step ${S.jump.toFixed(2)} m (${S.jumpAt}), ${S.rev} reversals, bird hidden ${S.hidden} of ${S.frames}`;
check("perched (against the wall, facing out and facing it): the camera comes to rest (< 0.1 mm over the last 0.8 s)", R.perched.spread < 1e-4, `spread ${(R.perched.spread * 1000).toFixed(4)} mm`);
check("recess (a sill between jambs under the façade): the boom keeps >= 1 m off the bird (never on its head) and comes to rest", R.recess.minD >= 1 && R.recess.spread < 1e-4, `min ${R.recess.minD.toFixed(2)} m, spread ${(R.recess.spread * 1000).toFixed(4)} mm`);
for (const [k, S] of Object.entries(R)) {
  check(`${k}: the lens never in a solid, no jump, no jitter, the bird in view`, S.inside === 0 && S.jump < 0.45 && S.rev <= 6 && S.hidden <= S.frames * 0.02, fmt(S));
}
const fail = results.filter((r) => !r.ok);
console.log(`falconcam${OLD ? " --old" : ""}: ${results.length - fail.length}/${results.length} PASS${fail.length ? ` (FAIL: ${fail.map((b) => b.name.split(":")[0]).join("; ")})` : ""}`);
process.exit(fail.length ? 1 : 0);
