// THE BIKE LAB'S LOOSE PROPS AND BUILT RAMPS (claude/bikeprops, 2026-12-03, owner: "finish the bike lab before the bike
// goes into the city"; rules bike-props, bike-build-ramps; gate row `bikeprops`, tools/bike/propsTest.mjs). Pure JS (no
// three): debug/bikeProps.js draws it, the node test rides it.
//
//   PROPS   traffic cones (the spot's slalom + the plaza pair: no longer posts), wheelie bins against the graffiti wall, a
//           football, a fruit crate and builder's buckets: bodies of the city's PropWorld (viewer/props/propWorld.js, rule
//           physics-props: one solver for the car's street props and the kid's bike), in its EXACT ground mode (each
//           contact point on the spot's own height: the kickers, the funbox, the quarter pipe, the ramps the kid builds;
//           a ramp's side a wall). The bike is its player (a 51 kg two-wheeler: one impulse with both masses at the
//           wheel's axle; a bin slows it a little, a cone hardly); the kid on foot kicks them. At rest every prop is
//           ASLEEP (frozen: no jitter), woken when the bike / the kid / another prop reaches it. R puts them back.
//   BUILD   hold the build key: a ghost of a plank ramp in front of the bike (a stack of breeze blocks, two scaffold
//           boards on two battens leaning on it), its height steps up every BUILD.holdStep s (1, 2, 3 blocks: 19 / 38 /
//           57 cm); release: built there (a fixed cap of BUILD.cap ramps, the oldest removed). A built ramp is GROUND: its
//           boards' top (their toe sawn flat to the ground) and the stack's top enter the bike's height (the ramp hop,
//           landings, skid marks, the props all ride it). Ridden into from a side / the back over BUILD.knockV it falls
//           over: the boards and the blocks become prop bodies (the bike pays the hit). The remove key takes the nearest
//           one away.
import { PropWorld, PROP, poseMatrix } from "../props/propWorld.js";
import { CONES, SPOT_PROPS, solidAt } from "./bikeSpot.js";
import { groundQuery } from "./bikePhysics.js";
import { BIKEALLOC, BikePt, stage, stageId } from "./bikeAlloc.js";
const BQ = new Float64Array(3);          // (claude/bikealloc) builtTop's point and result

export { SPOT_PROPS as BIKE_PROPS };
const hyp = (a, b) => Math.sqrt(a * a + b * b);
const rnd = (k) => { const v = Math.sin(k * 91.7 + 13.1) * 43758.5453; return v - Math.floor(v); };

/** the prop classes (PropWorld: kg, its shape's contact points, friction, bounce, the lift a hit gives it) */
export const PROP_CLASSES = {
  cone: { name: "cone", type: "light", mass: 1.8, shape: "cone", mu: 0.7, e: 0.35, lift: 0.45, walk: true },
  wheelie: { name: "wheelie bin", type: "light", mass: 10, shape: "box", mu: 0.5, e: 0.05, lift: 0.12, walk: true },
  ball: { name: "football", type: "light", mass: 0.43, shape: "sphere", mu: 0.6, e: 0.68, lift: 0.28, walk: true, roll: 0.45 },
  crate: { name: "crate", type: "light", mass: 1.8, shape: "box", mu: 0.55, e: 0.25, lift: 0.35, walk: true },
  bucket: { name: "bucket", type: "light", mass: 0.9, shape: "cyl", mu: 0.55, e: 0.3, lift: 0.35, walk: true },
  block: { name: "breeze block", type: "light", mass: 8, shape: "box", mu: 0.75, e: 0.1, lift: 0.08, walk: false },
  plank: { name: "plank", type: "light", mass: 9, shape: "box", mu: 0.55, e: 0.12, lift: 0.12, walk: false },
};
/** each kind's box from its FOOT (the bottom centre at rest: the drawn geometry's origin, viewer/bike/bikePropsMeshes.js) */
export const PROP_SHAPES = {
  cone: { cx: 0, cy: 0.2675, cz: 0, hx: 0.198, hy: 0.2675, hz: 0.198 },     // (the collision base corners at hx * 1.35: the 38 cm square plate)
  wheelie: { cx: 0, cy: 0.5, cz: -0.02, hx: 0.31, hy: 0.5, hz: 0.4 },
  ball: { cx: 0, cy: 0.11, cz: 0, hx: 0.11, hy: 0.11, hz: 0.11 },
  crate: { cx: 0, cy: 0.14, cz: 0, hx: 0.25, hy: 0.14, hz: 0.155 },
  bucket: { cx: 0, cy: 0.146, cz: 0, hx: 0.17, hy: 0.146, hz: 0.17 },       // (8 rim points: their chords on the 15.7 cm rim)
  block: { cx: 0, cy: 0.095, cz: 0, hx: 0.195, hy: 0.095, hz: 0.095 },
  plank: { cx: 0, cy: 0.034, cz: 0, hx: 0.225, hy: 0.034, hz: 1.2 },
};
/** the props where they stand: [kind, x, z, yaw]. The cones: the spot's slalom on the drift pad + the plaza pair; the
 *  rest along the graffiti wall's foot and the plaza's south edge (off the riding lines, in sight of the start) */
export const PROP_LAYOUT = [
  ...CONES.map(([x, z], i) => ["cone", x, z, i * 0.4]),
  ["wheelie", -6.2, -18.6, 0.02], ["wheelie", -5.45, -18.65, -0.04], ["wheelie", 5.6, -18.7, 0.05],
  ["ball", 3.0, -14.0, 0],
  ["crate", -3.8, -18.9, 0.3], ["crate", 4.3, -18.2, -0.5],
  ["bucket", -3.0, -19.15, 0], ["bucket", 3.6, -18.9, 0.8],
];

/** the built ramps (m, s, m/s) */
export const BUILD = {
  cap: 6,                 // ramps standing at once (the oldest removed for a new one)
  plankL: 2.4, plankW: 0.45, boardT: 0.038, batten: 0.03, chamfer: 0.15,   // two scaffold boards on two battens; the toe sawn flat
  block: [0.39, 0.19, 0.19], stackD: 0.39,   // a breeze block (L, W, H); the stack's depth along the ramp
  levels: 3,              // 1..3 blocks high
  ahead: 2.3,             // m from the bike's centre to the ramp's toe
  holdStep: 0.5,          // s a height while the build key is held
  knockV: 1.5,            // m/s: ridden into a side / the back faster than this, it falls over
  face: 0.12,             // m: a rise along a wheel's path this sharp is a face (a side / the back), not the boards
  flat: 0.08,             // m: the ground may vary this much under a ramp (else "too bumpy")
};
const BT = () => BUILD.boardT, PIECES = 7;      // a ramp's pieces: the plank (boards + battens) + up to 6 blocks

/** the plan of a ramp with its toe at (x0, z0) facing heading, `level` blocks high, on the ground `base` -> the frame and
 *  the heights the bike rides + every piece's foot pose. Pure. */
export function rampPlan(x0, z0, heading, level, base) {
  const ux = Math.sin(heading), uz = Math.cos(heading), wx = Math.cos(heading), wz = -Math.sin(heading);
  const L = BUILD.plankL, D = BUILD.stackD, Hb = BUILD.block[2];
  const g0 = base(x0, z0), toeY = g0 - 0.003;
  let se = L * 0.95 - D, th = 0, gS = g0, top = g0;
  for (let it = 0; it < 8; it++) {
    const ca = se + D / 2; gS = base(x0 + ux * ca, z0 + uz * ca);
    top = gS - 0.005 + level * Hb;
    th = Math.atan2(top - 0.002 - toeY, se);
    se = L * Math.cos(th) - D + 0.012;
  }
  const r = { x0, z0, heading, level, ux, uz, wx, wz, g0, toeY, se, th, gS, top, cos: Math.cos(th), sin: Math.sin(th), D, L };
  r.aEnd = L * r.cos - BT() * r.sin;
  // the plank's foot frame: local x across, y up the board's normal, z along it (its toe at z = -L/2, the boards' bottom at y = batten)
  const fx = ux * r.cos, fy = r.sin, fz = uz * r.cos, nx = -ux * r.sin, ny = r.cos, nz = -uz * r.sin;
  const ax = ny * fz - nz * fy, ay = nz * fx - nx * fz, az = nx * fy - ny * fx;     // across = up x forward
  const footX = x0 - nx * BUILD.batten + fx * L / 2, footY = toeY - ny * BUILD.batten + fy * L / 2, footZ = z0 - nz * BUILD.batten + fz * L / 2;
  r.poses = new Float64Array(PIECES * 7).fill(NaN);
  setPose(r.poses, 0, footX, footY, footZ, [ax, ay, az, nx, ny, nz, fx, fy, fz]);
  // the blocks: layer by layer, a half-bond (layer 1 / 3: two blocks along the ramp, layer 2: two across it), a few mm of
  // a real builder's slop (deterministic)
  let k = 1;
  const seed = Math.round(x0 * 13 + z0 * 7);
  for (let i = 0; i < level; i++) {
    const y = gS - 0.005 + i * Hb, along = i % 2 === 0;
    for (let j = 0; j < 2; j++) {
      const s = j ? 1 : -1, jit = (rnd(seed + i * 5 + j) - 0.5) * 0.008, jy = (rnd(seed + i * 7 + j + 3) - 0.5) * 0.03;
      const a = se + D / 2 + (along ? jit : s * 0.0955), b = along ? s * 0.0955 + jit : jit;
      const psi = heading + (along ? -Math.PI / 2 : 0) + jy;
      const cx = x0 + ux * a + wx * b, cz = z0 + uz * a + wz * b;
      const c = Math.cos(psi), sn = Math.sin(psi);
      setPose(r.poses, k++, cx, y, cz, [c, 0, -sn, 0, 1, 0, sn, 0, c]);
    }
  }
  // the plan bounds (the props' wake box, the overlap test): the toe's corners to the stack's back
  const hw = Math.max(BUILD.plankW / 2, 0.2) + 0.05, a1 = se + D + 0.05;
  const cs = [[-0.05, -hw], [-0.05, hw], [a1, -hw], [a1, hw]].map(([a, b]) => [x0 + ux * a + wx * b, z0 + uz * a + wz * b]);
  r.box = [Math.min(...cs.map((p) => p[0])), Math.min(...cs.map((p) => p[1])), Math.max(...cs.map((p) => p[0])), Math.max(...cs.map((p) => p[1]))];
  return r;
}
/** a foot pose (x y z + quaternion from a column-major 3x3 of axes) into P at piece i */
function setPose(P, i, x, y, z, m) {
  const [m00, m10, m20, m01, m11, m21, m02, m12, m22] = m, tr = m00 + m11 + m22;
  let qx, qy, qz, qw;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); qw = 0.25 / s; qx = (m21 - m12) * s; qy = (m02 - m20) * s; qz = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); qw = (m21 - m12) / s; qx = 0.25 * s; qy = (m01 + m10) / s; qz = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); qw = (m02 - m20) / s; qx = (m01 + m10) / s; qy = 0.25 * s; qz = (m12 + m21) / s; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); qw = (m10 - m01) / s; qx = (m02 + m20) / s; qy = (m12 + m21) / s; qz = 0.25 * s; }
  const L = Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw) || 1, o = i * 7;
  P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = qx / L; P[o + 4] = qy / L; P[o + 5] = qz / L; P[o + 6] = qw / L;
}
/** a ramp's top at (x, z) (the boards' top, the stack's top) or -Infinity off it. Pure, no allocation. */
export function rampTopAt(r, x, z) {
  const dx = x - r.x0, dz = z - r.z0, a = dx * r.ux + dz * r.uz, b = dx * r.wx + dz * r.wz;
  let h = -Infinity;
  if (a >= 0 && a <= r.aEnd && b >= -BUILD.plankW / 2 && b <= BUILD.plankW / 2) {
    // along the board z' from its toe, its thickness y' there (the toe sawn flat: 4 mm at the tip -> the board's over chamfer)
    const t = BT(), c = BUILD.chamfer;
    let zp = a / r.cos, yp = t;
    for (let it = 0; it < 2; it++) { yp = zp < c ? 0.004 + (t - 0.004) * zp / c : t; zp = (a + yp * r.sin) / r.cos; }
    h = r.toeY + zp * r.sin + yp * r.cos;
  }
  if (a >= r.se && a <= r.se + r.D && b >= -0.195 && b <= 0.195 && r.top > h) h = r.top;
  return h;
}
/** (claude/bikealloc) rampTopAt with the point in RT[0], RT[1] and the top out in RT[2]: the same body (BT() read
 *  inline), an object its only argument - nothing boxed when V8 does not inline it (it did not, now and then: ~90 bytes
 *  a sample over six ramps) */
const RT = new Float64Array(3);
function rampTopQ(r) {
  const x = RT[0], z = RT[1];
  const dx = x - r.x0, dz = z - r.z0, a = dx * r.ux + dz * r.uz, b = dx * r.wx + dz * r.wz;
  let h = -Infinity;
  if (a >= 0 && a <= r.aEnd && b >= -BUILD.plankW / 2 && b <= BUILD.plankW / 2) {
    const t = BUILD.boardT, c = BUILD.chamfer;
    let zp = a / r.cos, yp = t;
    for (let it = 0; it < 2; it++) { yp = zp < c ? 0.004 + (t - 0.004) * zp / c : t; zp = (a + yp * r.sin) / r.cos; }
    h = r.toeY + zp * r.sin + yp * r.cos;
  }
  if (a >= r.se && a <= r.se + r.D && b >= -0.195 && b <= 0.195 && r.top > h) h = r.top;
  RT[2] = h;
}

/**
 * The lab's props + built ramps over the spot's ground. base(x, z) (with .P(pt) when it has one): the spot's height the
 * bike rides; surface: the bike's surface function; sets(): the spot's collider sets; solidAt(x, y, z): a point inside a
 * collider (bikeEnv.js env.solidAt, the build check). -> the lab object (see the return).
 */
export function createLabProps({ base, surface, sets = () => [], solidAt: solidXYZ = () => false, bikeMass = 51, wet = null } = {}) {
  const ramps = Array.from({ length: BUILD.cap }, (_, i) => ({ i, on: false, standing: false, plan: null, born: 0, pieces: null }));
  let born = 0, box = [Infinity, Infinity, -Infinity, -Infinity];
  const refreshBox = () => {
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const R of ramps) if (R.on && R.standing) { const b = R.plan.box; box[0] = Math.min(box[0], b[0]); box[1] = Math.min(box[1], b[1]); box[2] = Math.max(box[2], b[2]); box[3] = Math.max(box[3], b[3]); }
  };
  /** the built ramps' top at (x, z) (-Infinity: none) */
  const builtTopOld = (x, z) => {
    if (x < box[0] || x > box[2] || z < box[1] || z > box[3]) return -Infinity;
    let h = -Infinity;
    for (let i = 0; i < ramps.length; i++) { const R = ramps[i]; if (R.on && R.standing) { const t = rampTopAt(R.plan, x, z); if (t > h) h = t; } }
    return h;
  };
  // (claude/bikealloc, rule bike-lookups-no-garbage) the same lookup as a STAGE: the point in BQ[0], BQ[1], the top out
  // in BQ[2] (no double crosses a call; rampTopAt inlines inside it); builtTop / height / height.P wrap it
  const builtTopS = () => {
    const x = BQ[0], z = BQ[1];
    if (x < box[0] || x > box[2] || z < box[1] || z > box[3]) { BQ[2] = -Infinity; return; }
    let h = -Infinity;
    RT[0] = x; RT[1] = z;
    for (let i = 0; i < ramps.length; i++) { const R = ramps[i]; if (R.on && R.standing) { rampTopQ(R.plan); const t = RT[2]; if (t > h) h = t; } }
    BQ[2] = h;
  };
  const S_builtTopS = BIKEALLOC ? stageId(builtTopS) : -1;
  const builtTop = BIKEALLOC ? (x, z) => { BQ[0] = x; BQ[1] = z; stage(S_builtTopS); return BQ[2]; } : builtTopOld;
  // THE HEIGHT everything rides: the spot's + the built ramps (object form too: the bike's zero-garbage ground query)
  const bP = base.P || null;
  const heightPN = (pt) => { if (bP) bP(pt); else pt.h = base(pt.x, pt.z); BQ[0] = pt.x; BQ[1] = pt.z; stage(S_builtTopS); const t = BQ[2]; if (t > pt.h) pt.h = t; };
  // (the double form through the object form: a wrapper under V8's 27-bytecode "small function" size, inlined at
  // every caller - x, z never boxed; base.P = base(x, z) bit for bit: the same stages, the same stair cells)
  // (both forms run the body as a stage: never inlined into the caller, which keeps its own inlining budget for the
  // other wrappers - a caller asking height, height.P, builtTop and the ground query in one function inlined the first
  // bodies and left the later wrappers as calls with x, z boxed: ~96 bytes a sample)
  const HQ = new BikePt();     // (its own map: rule bike-lookups-no-garbage)
  // (the stage works on HQ only: callers' points of other shapes would make its stores polymorphic - boxed numbers)
  const heightPS = () => { heightPN(HQ); };
  const S_heightPS = BIKEALLOC ? stageId(heightPS) : -1;
  const height = BIKEALLOC
    ? (x, z) => { HQ.x = x; HQ.z = z; stage(S_heightPS); return HQ.h; }
    : (x, z) => { const h = base(x, z), t = builtTop(x, z); return t > h ? t : h; };
  height.P = BIKEALLOC ? (pt) => { HQ.x = pt.x; HQ.z = pt.z; stage(S_heightPS); pt.h = HQ.h; }
    : (pt) => { if (bP) bP(pt); else pt.h = base(pt.x, pt.z); const t = builtTop(pt.x, pt.z); if (t > pt.h) pt.h = t; };
  // (claude/bikepuddles) the puddles' water (wet(pt): pt.h = 0..1) - dry on a built ramp's boards / stack
  const wetP = wet ? (pt) => { const x = pt.x, z = pt.z; if (builtTop(x, z) > -Infinity) { pt.h = 0; return; } wet(pt); } : null;
  const ground = groundQuery(height, surface, 0.03, wetP);

  const world = new PropWorld({ sets: () => sets(), ground: (x, z) => height(x, z), exact: true });
  world.band0 = 0.08; world.band1 = 1.6; world.bumper = 0.28;      // (the bike: its wheels push a ball; a board lying flat is ridden over)
  // the props: made once (a fixed list), settled where they stand, that pose their home (R)
  const props = PROP_LAYOUT.map(([kind, x, z, yaw], i) => {
    const p = PropWorld.make(PROP_CLASSES[kind], x, base(x, z), z, yaw);
    p.kind = kind; p.idx = i; p.shape = { ...PROP_SHAPES[kind] };
    const c = Math.cos(yaw), s = Math.sin(yaw);
    p.rest = Float64Array.of(c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, base(x, z) + 0.002, z, 1);
    p.home = new Float64Array(7);
    return p;
  });
  // each ramp's pieces as props (the plank + 6 blocks): bodies only once it falls over
  for (const R of ramps) R.pieces = Array.from({ length: PIECES }, (_, j) => { const kind = j ? "block" : "plank"; const p = PropWorld.make(PROP_CLASSES[kind], 0, 0, 0, 0); p.kind = kind; p.shape = { ...PROP_SHAPES[kind] }; p.rest = new Float64Array(16); return p; });

  /** prop p asleep at a foot pose (7 floats) */
  const putAt = (p, P7, o = 0) => {
    if (p.slot >= 0) world.freeBody(p.slot);
    const q = world.dalloc(p);
    world.dpos[q * 3] = P7[o]; world.dpos[q * 3 + 1] = P7[o + 1]; world.dpos[q * 3 + 2] = P7[o + 2];
    for (let i = 0; i < 4; i++) world.dq[q * 4 + i] = P7[o + 3 + i];
    p.state = 2; world.dmoved[q] = 2;
  };
  const stats = { hits: 0, built: 0, removed: 0, knocked: 0, refused: 0, stepUs: 0 };
  // settle: every prop woken where it stands, 3 s on its own, asleep -> its home pose
  function settle() {
    for (const p of props) { world.reset(p); p.state = 0; world.wake(p); }
    for (let i = 0; i < 180 && world.nAwake; i++) world.frame(1 / 60);
    world.sleepAll = true; world.frame(0); world.sleepAll = false;
    for (const p of props) { const q = p.d; for (let i = 0; i < 3; i++) p.home[i] = world.dpos[q * 3 + i]; for (let i = 0; i < 4; i++) p.home[3 + i] = world.dq[q * 4 + i]; }
  }
  if (SPOT_PROPS.on) settle();

  /** every prop back home (asleep), the fallen ramps' debris cleared (R) */
  function reset() {
    if (SPOT_PROPS.on) for (const p of props) putAt(p, p.home);
    for (const R of ramps) if (R.on && !R.standing) removeRamp(R);
  }
  /** wake every asleep prop inside a plan box (a ramp built / removed / fallen under it) */
  function wakeIn(b) {
    for (const p of props) {
      if (p.d < 0 || p.slot >= 0) continue;
      const x = world.dpos[p.d * 3], z = world.dpos[p.d * 3 + 2];
      if (x > b[0] - 0.4 && x < b[2] + 0.4 && z > b[1] - 0.4 && z < b[3] + 0.4) world.wake(p);
    }
  }

  // ---------------------------------------------------------------- the player: the bike, the kid on foot
  const C = { x: 0, z: 0, y: 0, heading: 0, speed: 0, vx: 0, vz: 0, angularVel: 0 }, BOX = { hx: 0.32, hz: 0.74 }, REACT = 0.6;
  /** one frame: the bodies by dt (120 Hz), the bike from (x0, z0) to its state now (s: null on foot), the walker */
  function step(dt, s = null, x0 = 0, z0 = 0, walker = null) {
    if (dt <= 0) return;
    const t0 = performance.now();
    const n = Math.max(1, Math.ceil(dt * 120 - 1e-6)), h = dt / n;
    const rideOn = s && !s.crashed;
    if (rideOn) {
      const sh = Math.sin(s.heading), ch = Math.cos(s.heading);
      for (let i = 0; i < n; i++) {
        const f = (i + 1) / n;
        C.x = x0 + (s.x - x0) * f; C.z = z0 + (s.z - z0) * f; C.heading = s.heading;
        C.y = Math.min(s.wheelBot[0], s.wheelBot[1]);
        const sp = s.vx * sh + s.vz * ch;
        C.speed = sp; C.vx = s.vx - sh * sp; C.vz = s.vz - ch * sp; C.angularVel = 0;
        const v0 = sp;
        world.playerStep(C, BOX, h, bikeMass, true);
        // (the bike keeps the reaction along its heading: a bin slows it a little, a cone hardly)
        // (x KEEP: the rider rides through it - a stiff 51 kg solve alone took 31 % off at a bin, the owner asked "a little")
        if (C.speed !== v0) { const dv = (C.speed - v0) * REACT; s.vx += sh * dv; s.vz += ch * dv; stats.hits++; }
      }
    } else if (walker) world.walk(walker.x, walker.y, walker.z, walker.vx, walker.vz, null);
    world.frame(dt, s ? s.x : walker ? walker.x : 0, s ? s.z : walker ? walker.z : 0);
    const us = (performance.now() - t0) * 1000;
    stats.stepUs = stats.stepUs * 0.95 + us * 0.05;
  }

  // ---------------------------------------------------------------- building
  const P5 = Array.from({ length: 12 }, () => [0, 0]);
  /** where a ramp `level` high would go in front of the bike s (or at x, z, heading) -> { ok, why, plan } */
  function planFor(level, x, z, heading) {
    const plan = rampPlan(x, z, heading, level, base);
    const why = check(plan);
    return { ok: !why, why, plan };
  }
  function planAhead(s, level) { const h = s.heading, d = BUILD.ahead; return planFor(level, s.x + Math.sin(h) * d, s.z + Math.cos(h) * d, h); }
  /** what stops a ramp here ("" = nothing) */
  function check(r) {
    if (!SPOT_PROPS.build) return "building is off (?bikebuild=0)";
    // sample the footprint: the boards (toe, middle, end) and the stack
    let k = 0;
    for (const a of [0.05, r.se * 0.5, r.se - 0.05, r.se + r.D * 0.5, r.se + r.D - 0.02]) for (const b of a > r.se ? [-0.19, 0.19] : [-0.22, 0.22]) {
      const p = P5[k++]; p[0] = r.x0 + r.ux * a + r.wx * b; p[1] = r.z0 + r.uz * a + r.wz * b;
    }
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < k; i++) {
      const [x, z] = P5[i];
      if (solidAt(x, z)) return "not on a ramp or a box";
      const g = base(x, z);
      if (solidXYZ(x, g + 0.3, z)) return "something is in the way";
      if (builtTop(x, z) > -Infinity) return "a built ramp is there";
      lo = Math.min(lo, g); hi = Math.max(hi, g);
    }
    if (hi - lo > BUILD.flat) return "the ground is too bumpy here";
    // (not on another ramp's footprint, with 0.3 m to spare)
    for (const R of ramps) if (R.on && R.standing) { const b = R.plan.box; if (r.box[0] < b[2] + 0.3 && r.box[2] > b[0] - 0.3 && r.box[1] < b[3] + 0.3 && r.box[3] > b[1] - 0.3) return "too close to a built ramp"; }
    return "";
  }
  /** build plan p (from planFor / planAhead): -> the ramp slot */
  function build(p) {
    if (!p.ok) { stats.refused++; return null; }
    let R = ramps.find((x) => !x.on);
    if (!R) { R = ramps.reduce((a, b) => (b.born < a.born ? b : a)); removeRamp(R); }
    R.on = true; R.standing = true; R.plan = p.plan; R.born = ++born;
    for (const q of R.pieces) if (q.d >= 0 || q.slot >= 0) world.reset(q);
    refreshBox(); wakeIn(R.plan.box);
    stats.built++;
    return R;
  }
  function removeRamp(R) {
    if (!R.on) return;
    for (const q of R.pieces) if (q.d >= 0 || q.slot >= 0) world.reset(q);
    const b = R.plan.box;
    R.on = false; R.standing = false;
    refreshBox(); wakeIn(b);
    stats.removed++;
  }
  /** the nearest built ramp to (x, z) within reach m removed -> it, or null */
  function removeNearest(x, z, reach = 8) {
    let best = null, bd = reach;
    for (const R of ramps) if (R.on) { const b = R.plan.box, d = hyp(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3])); if (d < bd) { bd = d; best = R; } }
    if (best) removeRamp(best);
    return best;
  }
  function clearBuilt() { for (const R of ramps) removeRamp(R); }
  /** ramp R falls over: its pieces become bodies thrown by the bike's velocity (vx, vz) */
  function knock(R, vx = 0, vz = 0) {
    if (!R.on || !R.standing) return;
    R.standing = false; refreshBox();
    const P = R.plan.poses, sp = hyp(vx, vz);
    for (let j = 0; j < PIECES; j++) {
      const q = R.pieces[j];
      if (!(P[j * 7] === P[j * 7])) continue;          // (a lower ramp: fewer blocks)
      poseMatrix(P[j * 7], P[j * 7 + 1], P[j * 7 + 2], P[j * 7 + 3], P[j * 7 + 4], P[j * 7 + 5], P[j * 7 + 6], q.rest, 0);
      q.state = 0;
      const k = world.wake(q);
      if (k < 0) continue;
      // the top layers take most of it; a little scatter and spin (deterministic per piece)
      const layer = j ? Math.floor((j - 1) / 2) : R.plan.level, f = j ? 0.25 + 0.15 * layer : 0.45;
      const r1 = rnd(R.born * 7 + j) - 0.5, r2 = rnd(R.born * 11 + j * 3) - 0.5;
      world.vx[k] = vx * f + r1 * 0.6 * Math.min(1, sp); world.vz[k] = vz * f + r2 * 0.6 * Math.min(1, sp); world.vy[k] = j ? 0.4 * layer * Math.min(1, sp / 4) : 0.8 * Math.min(1, sp / 4);
      world.wx[k] = r2 * 3; world.wy[k] = r1 * 2; world.wz[k] = (r1 + r2) * 3;
    }
    wakeIn(R.plan.box);
    stats.knocked++;
  }
  /** before the bike's frame: would a wheel run into a built ramp's side / back (a face over BUILD.face along its path)?
   *  Faster than knockV: it falls over (the bike slowed by the hit), slower: the face stops the wheel (the physics). */
  function guard(s, dt) {
    if (box[0] === Infinity || !s || s.crashed) return null;
    const sp = hyp(s.vx, s.vz);
    if (sp < BUILD.knockV) return null;
    const reach = sp * Math.max(dt, 1 / 60) * 1.3 + 0.3;
    for (let w = 0; w < 2; w++) {
      const x0 = s.wheelPos[w * 2], z0 = s.wheelPos[w * 2 + 1], wb = s.wheelBot[w];
      const ex = s.vx / sp, ez = s.vz / sp, n = Math.ceil(reach / 0.05);
      let prev = height(x0, z0);
      for (let i = 1; i <= n; i++) {
        const d = reach * i / n, x = x0 + ex * d, z = z0 + ez * d;
        const bt = builtTop(x, z), g = base(x, z), top = bt > g ? bt : g;
        if (bt > g && top - prev > BUILD.face && top > wb + 0.05) {
          for (const R of ramps) if (R.on && R.standing && rampTopAt(R.plan, x, z) === bt) {
            knock(R, s.vx, s.vz);
            // the hit: the bike loses a share of its speed (the boards and the top blocks' masses)
            const loss = Math.min(0.45, (PROP_CLASSES.plank.mass + PROP_CLASSES.block.mass * Math.min(2, R.plan.level)) / (bikeMass * 2.2));
            s.vx *= 1 - loss; s.vz *= 1 - loss;
            return R;
          }
        }
        prev = top;
      }
    }
    return null;
  }

  /** every drawn item's foot pose (7 floats into out at o) or false (hidden): the props, then each ramp's 7 pieces */
  function itemPose(i, out, o = 0) {
    let p;
    if (i < props.length) p = props[i];
    else {
      const j = i - props.length, R = ramps[Math.floor(j / PIECES)], pc = j % PIECES;
      if (!R.on) return false;
      if (R.standing) { const P = R.plan.poses; if (!(P[pc * 7] === P[pc * 7])) return false; for (let k = 0; k < 7; k++) out[o + k] = P[pc * 7 + k]; return true; }
      p = R.pieces[pc];
    }
    if (p.d < 0) return false;
    const q = p.d;
    out[o] = world.dpos[q * 3]; out[o + 1] = world.dpos[q * 3 + 1]; out[o + 2] = world.dpos[q * 3 + 2];
    for (let k = 0; k < 4; k++) out[o + 3 + k] = world.dq[q * 4 + k];
    return true;
  }
  /** the drawn items' kinds, in itemPose's order */
  const items = [...props.map((p) => p.kind), ...ramps.flatMap(() => ["plank", "block", "block", "block", "block", "block", "block"])];

  return { world, props, ramps, items, itemPose, height, ground, builtTop, step, reset, settle, planFor, planAhead, build, removeRamp, removeNearest, clearBuilt, knock, guard, stats,
    get count() { return ramps.filter((R) => R.on).length; } };
}
