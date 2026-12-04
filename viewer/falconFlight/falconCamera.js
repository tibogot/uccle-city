// THE FALCON'S CAMERA (Falcon Flight Lab): a chase camera behind the falcon's path (or behind the mouse aim), stiffer
// the faster it goes (the classic failure is a camera that lags more with speed), the field of view widening with
// airspeed (58 -> 82 deg at 90 m/s), a shake that starts above ~45 m/s and in rough air, a roll that follows a third
// of the bank; air streaks round the camera in the stoop and a speed vignette (a CSS overlay, no extra pass).
// Head cam: from the falcon's head along its path, rolling with the full bank.
// (falcon fun round 3) THE STRIKE CAMERA: strike() at a catch: for ~1 s of real time the camera swings in beside the
// falcon (the side in free air with a clear line to it), the talons and the pigeon in frame, zoomed in a little, the
// roll levelled; weights eased in and out (a function of the time since the strike: no snap). params.strike (falconFun.js
// FUN.strike); nothing when it is not set (?falconfun=old).
// (claude/falconB1, rule falcon-strike-visible) THE STRIKE FRAME: o.prey = { w, x, y, z } (falconGame.js strikeView):
// while the falcon closes on the bird (and a moment after the grab), over the falcon's shoulder ALONG the line to the
// bird, so BOTH are in frame from the strike's start (18 m) to the contact; it swings to the side as the gap closes, the
// look between them weighted to the bird, the roll levelled, through the boom's cast (a wall beside: in front of it).
// THE STOOP'S FEEL: params.dive (falconStoop.js DIVE): a FOV kick and the air streaks at a full tuck going down, even
// before the speed's own ramp.
import * as THREE from "three/webgpu";
import { attribute, vec3, uniform } from "three/tsl";

/** ?perf9=old (claude/perf9, rule falcon-lookups-once): the boom cast as before (the centre column asked twice a step, a
 *  closure a cast) */
export const CAST_P9 = !(typeof location !== "undefined" && /[?&]perf9=old(&|$)/.test(location.search));
/** the boom cast's ring: the 4 columns r round (x, z) at height y, in castOld's order; true at the first solid */
function ringBlocked(col, x, y, z, r) {
  for (let k = 0; k < 4; k++) { const q = col(x + (k === 0 ? r : k === 1 ? -r : 0), z + (k === 2 ? r : k === 3 ? -r : 0), y); if (q.floor > y || q.ceil < y) return true; }
  return false;
}
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const _g1 = new THREE.Vector3(), _g2 = new THREE.Vector3();
const LIFTS = [1.5, 3, 5, 8], SIDES = [1, -1];
const SUN_TIE = 0.15, SUN_INTO = [0, 0];     // (round 3 part B) the strike camera's side against the sun
const _c = new THREE.Vector3(), _q = new THREE.Vector3(), _e = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
const _pv = new THREE.Vector3(), _bd = new THREE.Vector3(), _ov = new THREE.Vector3(), _ad = new THREE.Vector3(), _id = new THREE.Vector3();
const _sl = new THREE.Vector3(), _ss = new THREE.Vector3(), _sp = new THREE.Vector3(), _sk = new THREE.Vector3();
/** (falconB1) the strike frame's geometry (x span): back along the line, beside, up; far = at the strike's start, near = at
 *  the contact (sep 0) */
const lerpN = (a, k) => a[0] + (a[1] - a[0]) * k;
export const STRIKE_FRAME = { back: [2.7, 1.6], side: [1.05, 2.1], up: [0.55, 0.45], lookAt: 0.62, sep0: 18 };
/** ?falconcam=old: the chase camera before round 6 (lifted over the floor at its spot, eased through walls) */
export const CAM_OLD = typeof location !== "undefined" && /[?&]falconcam=old(&|$)/.test(location.search);
// (round 6, rule falcon-cam-collide) THE BOOM: a sphere cast from the bird (its pivot, a little over it) toward the eased
// chase spot through the world's solid at each height (o.colY: the city's column, the crowns whole). HARD: the lens's
// sphere (0.25 m: the near plane's corners at 0.1 m are 0.2 m off the lens) never enters a solid; SOFT (0.6 m): the boom
// starts to come in before the wall does. In fast (~12 /s), back out slowly (~2.2 /s): no jump, no jitter at a corner.
// A wall right behind the bird (the boom under its minimum): the boom swings up over the bird (eased), then casts again.
export const BOOM = { hard: 0.25, soft: 0.6, step: 0.15, kin: 12, kout: 2.2, swingUp: 5, swingDown: 1.2, pivot: 0.4, start: 0.35 };

export class FalconCamera {
  constructor(camera, scene) {
    this.camera = camera;
    this.mode = "chase";                              // "chase" | "head"
    this.preyN = -1; this.preySide = 1; this.preyW = 0;   // (claude/falconB1: the strike frame, set up here: one shape)
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
    this.dir = new THREE.Vector3(0, 0, -1);           // the smoothed view direction
    this.roll = 0; this.shakeT = 0; this.fov = 58; this.inited = false;
    this.fix = new THREE.Vector3();                   // the clearance offset on the eased chase position (keepClear)
    this.ceil = Infinity;
    this.strikeT = -1; this.strikeSide = 0; this.strikeW = 0;   // (round 3) the strike camera
    this.boom = -1; this.swing = 0; this.boomInfo = { L: 0, hard: 0, soft: 0, len: 0, swing: 0, alt: 0 };   // (round 6) the boom
    this.alt = 0; this.altDir = new THREE.Vector3(); this.altOk = false;   // (round 6) the way out of a recess
    // (fovV / streakV / vigV: the airspeeds (m/s) over which the FOV widens, the streaks and the vignette come in; the
    // falcon fun sets falconFun.js CAM_FUN: earlier, so a 150 km/h stoop feels fast)
    this.params = { fov0: 58, fov1: 82, dist: 1.0, shake: 1, streaks: true, vignette: true, fovV: [18, 90], streakV: [32, 85], vigV: [35, 95] };
    // air streaks: 140 segments in a box round the camera, stretched along the air velocity
    const N = 140;
    this.N = N; this.sp = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) this.sp[i] = (Math.random() - 0.5) * 50;
    const g = new THREE.BufferGeometry();
    this.sPos = new THREE.BufferAttribute(new Float32Array(N * 6), 3);
    const a = new Float32Array(N * 2); for (let i = 0; i < N; i++) { a[i * 2] = 0; a[i * 2 + 1] = 1; }
    g.setAttribute("position", this.sPos); g.setAttribute("aEnd", new THREE.BufferAttribute(a, 1));
    this.streakOpacity = uniform(0);
    const m = new THREE.LineBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    m.colorNode = vec3(0.85, 0.9, 1.0);
    m.opacityNode = this.streakOpacity.mul(attribute("aEnd", "float").mul(0.8).add(0.2));
    this.streaks = new THREE.LineSegments(g, m); this.streaks.frustumCulled = false; this.streaks.name = "air-streaks";
    scene.add(this.streaks);
    const v = document.createElement("div");
    v.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:1;opacity:0;background:radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(10,14,22,.55) 100%)";
    document.body.append(v); this.vignette = v;
  }

  /** (round 3) a catch: the strike camera for the next ~1.1 s (real time) */
  strike() { if (this.params.strike && this.mode !== "head") { this.strikeT = 0; this.strikeSide = 0; } }
  /** (round 3) the strike camera's spot for a side (+1 right, -1 left, 0 over and behind): out, and its look point lk */
  strikeSpot(b, side, out, lk) {
    const h = b.heading, sp = b.span, fx = -Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
    // (beside and a little ahead, at the talons' height: the feet, the pigeon coming into them and the feathers below)
    if (side) out.set(b.pos.x + rx * side * 1.5 * sp + fx * 0.5 * sp, b.pos.y + 0.1 * sp, b.pos.z + rz * side * 1.5 * sp + fz * 0.5 * sp);
    else out.set(b.pos.x - fx * 1.3 * sp, b.pos.y + 0.8 * sp, b.pos.z - fz * 1.3 * sp);
    lk.set(b.pos.x + fx * 0.1 * sp, b.pos.y - 0.22 * sp, b.pos.z + fz * 0.1 * sp);
    return out;
  }
  /** (round 3 part B) how much a camera at P looking at lk looks INTO the sun (sun: the unit vector toward it): the
   *  horizontal view against the sun's azimuth, weighted by how low the sun is (+1 straight into a low sun, -1 the sun
   *  straight behind, 0 overhead / none) */
  sunInto(sun, P, lk) {
    if (!sun) return 0;
    const sh = Math.hypot(sun.x, sun.z), vx = lk.x - P.x, vz = lk.z - P.z, vl = Math.hypot(vx, vz);
    if (sh < 1e-3 || vl < 1e-3) return 0;
    return ((vx * sun.x + vz * sun.z) / (vl * sh)) * Math.min(1, sh / 0.5);
  }
  /** (round 3) a spot in free air with a clear line to the bird */
  freeSpot(b, o, P) {
    const c = o.col ? o.col(P.x, P.z) : null;
    if (c && !(P.y > c.floor + 0.5 && P.y < c.ceil - 0.3)) return false;
    return this.sight(b, o, b.span, P) >= 1;
  }

  /** the camera's floor (+0.8 m) at two points, and this.ceil (-0.6 m, Infinity: none) */
  solid(o, x1, z1, x2, z2) {
    this.ceil = Infinity;
    if (o.col) {
      let f = -1e9;
      for (let k = 0; k < 2; k++) {
        const c = o.col(k ? x2 : x1, k ? z2 : z1);
        if (c.floor > f) f = c.floor;
        if (c.ceil - 0.6 < this.ceil) this.ceil = c.ceil - 0.6;
      }
      return f + 0.8;
    }
    return o.floor ? Math.max(o.floor(x1, z1), o.floor(x2, z2)) + 0.8 : -1e9;
  }
  /** the line of sight from P to the bird's centre and its two wingtips (half the span to each side, level): the
   *  fraction of the way from the bird to P that is clear (1: all; the first point under the solid + 0.25 m). The
   *  solids that hide the bird: o.sight (the crowns' dense cores, not their leaves, else a bird brushing a crown is
   *  hidden), else o.floor */
  sight(b, o, span, P, whole = false) {
    const sample = (whole && o.sightWhole) || o.sight || o.floor, B = b.pos;
    if (!sample) return 1;
    const rx = -Math.cos(b.heading) * span * 0.5, rz = Math.sin(b.heading) * span * 0.5;
    let worst = 1;
    for (let w = -1; w <= 1; w++) {
      const tx = B.x + rx * w, tz = B.z + rz * w;
      const lx = P.x - tx, ly = P.y - B.y, lz = P.z - tz;
      for (let s = 0.15; s <= 1.001; s += 0.06) {
        if (s >= worst) break;
        const x = tx + lx * s, y = B.y + ly * s, z = tz + lz * s;
        if (y < sample(x, z) + 0.25) { worst = s; break; }
      }
    }
    return worst;
  }
  /** (round 6) the sphere cast from (px, py, pz) along the unit (dx, dy, dz) up to L through o.colY: out = [the free
   *  length for the HARD sphere, for the SOFT one]; a start inside a solid (the bird in a crown's leaves) is skipped until
   *  the boom is out of it */
  cast(o, px, py, pz, dx, dy, dz, L, out) {
    if (!CAST_P9) return this.castOld(o, px, py, pz, dx, dy, dz, L, out);
    // (claude/perf9, rule falcon-lookups-once) the step's centre column asked ONCE for both spheres (it was asked again
    // for the soft one: the same point), the ring test a module function (it was a closure per cast); same verdicts
    const B = BOOM, col = o.colY, rh = B.hard, rs = B.soft;
    let hard = -1, soft = -1, s = B.start;
    const c0 = col(px, pz, py);
    let inside = c0.floor > py || c0.ceil < py;
    let last = 0;
    for (; s <= L + 1e-6; s = Math.min(s + B.step, s >= L ? L + 1 : L)) {
      const x = px + dx * s, y = py + dy * s, z = pz + dz * s;
      const c = col(x, z, y), cf = c.floor, cc = c.ceil;
      const h = cf > y - rh * 0.7 || cc < y + rh * 0.7 || ringBlocked(col, x, y, z, rh);
      if (inside) { if (h) { last = s; if (s >= L) break; continue; } inside = false; }
      if (soft < 0 && (cf > y - rs * 0.7 || cc < y + rs * 0.7 || ringBlocked(col, x, y, z, rs))) soft = last;
      if (h) { hard = last; break; }
      last = s;
      if (s >= L) break;
    }
    if (hard < 0) hard = L;
    if (soft < 0 || soft > hard) soft = hard;
    soft = Math.max(soft, hard - (B.soft - B.hard));
    out[0] = hard; out[1] = soft;
    return out;
  }
  /** cast() as before claude/perf9 (?perf9=old) */
  castOld(o, px, py, pz, dx, dy, dz, L, out) {
    const B = BOOM, col = o.colY;
    let hard = -1, soft = -1, s = B.start;
    const c0 = col(px, pz, py);
    let inside = c0.floor > py || c0.ceil < py;                     // (the pivot itself in a solid: a crown's leaves)
    const blocked = (x, y, z, r) => {
      const c = col(x, z, y);
      if (c.floor > y - r * 0.7 || c.ceil < y + r * 0.7) return true;
      for (let k = 0; k < 4; k++) { const q = col(x + (k === 0 ? r : k === 1 ? -r : 0), z + (k === 2 ? r : k === 3 ? -r : 0), y); if (q.floor > y || q.ceil < y) return true; }
      return false;
    };
    let last = 0;
    for (; s <= L + 1e-6; s = Math.min(s + B.step, s >= L ? L + 1 : L)) {
      const x = px + dx * s, y = py + dy * s, z = pz + dz * s;
      const h = blocked(x, y, z, B.hard);
      if (inside) { if (h) { last = s; if (s >= L) break; continue; } inside = false; }
      if (soft < 0 && blocked(x, y, z, B.soft)) soft = last;
      if (h) { hard = last; break; }
      last = s;
      if (s >= L) break;
    }
    if (hard < 0) hard = L;
    if (soft < 0 || soft > hard) soft = hard;
    // (the soft limit starts the pull-in AHEAD of the hard one: never more than the two radii's difference short of it;
    // a jamb beside the pivot (a sill in a window recess) touched the soft sphere at once and held the boom at 0)
    soft = Math.max(soft, hard - (B.soft - B.hard));
    out[0] = hard; out[1] = soft;
    return out;
  }
  /** (round 6) the chase spot through the boom: P (the eased, unobstructed spot) -> the camera's spot, in place */
  boomTo(dt, b, o, span, P, still) {
    const B = BOOM, I = this.boomInfo, C = (this._cast ??= [0, 0]), col = o.colY;
    const c0 = col(b.pos.x, b.pos.z, b.pos.y);
    const ph = Math.max(0.05, Math.min(B.pivot, (c0.ceil - b.pos.y) * 0.5));
    _pv.set(b.pos.x, b.pos.y + ph, b.pos.z);
    // the pivot out of a wall the bird stands against (a perch by a façade): 8 directions at 0.4 m, moved off the solid
    // ones by up to 0.3 m (the boom then has room for its lens beside the wall)
    let px = 0, pz = 0;
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, dx = Math.cos(a), dz = Math.sin(a), q = col(_pv.x + dx * 0.4, _pv.z + dz * 0.4, _pv.y); if (q.floor > _pv.y - 0.05 || q.ceil < _pv.y + 0.05) { px -= dx; pz -= dz; } }
    const pl = Math.hypot(px, pz);
    if (pl > 1e-3) { const q = col(_pv.x + px / pl * 0.3, _pv.z + pz / pl * 0.3, _pv.y); if (!(q.floor > _pv.y - 0.05 || q.ceil < _pv.y + 0.05)) { _pv.x += px / pl * 0.3; _pv.z += pz / pl * 0.3; } }
    _bd.subVectors(P, _pv); const L = _bd.length();
    if (L < 1e-3) return P;
    _bd.divideScalar(L);
    this.cast(o, _pv.x, _pv.y, _pv.z, _bd.x, _bd.y, _bd.z, L, C);
    let hard = C[0], soft = C[1];
    const minD = 0.62 * span + 0.45;
    // a wall right behind the bird: the boom swings up over it (eased; the bird is in the free air, so is the space over
    // it), leaning away from the wall
    const need = Math.min(soft, hard) < minD * 1.15 ? 1 : 0;
    // (perched: a firm settle, ~1 s, then at rest)
    const kS = still ? 3 : 1;
    this.swing += (need - this.swing) * (1 - Math.exp(-(need > this.swing ? B.swingUp : B.swingDown) * kS * dt));
    if (still && Math.abs(need - this.swing) < 2e-3) this.swing = need;
    _id.copy(_bd);
    if (this.swing > 1e-3) {
      if (pl > 1e-3) _ov.set(px / pl * 0.35, 1, pz / pl * 0.35); else _ov.set(-this.dir.x * 0.35, 1, -this.dir.z * 0.35);
      _ov.normalize().lerp(_bd, 1 - this.swing).normalize();
      _bd.copy(_ov);
      this.cast(o, _pv.x, _pv.y, _pv.z, _bd.x, _bd.y, _bd.z, L, C);
      hard = C[0]; soft = C[1];
    }
    // a recess (a sill between jambs, the façade over it: the city's column is the building's solid up to its roof): the
    // wall behind AND over the bird, the swing finds no room either. The boom takes the freest way out instead (16
    // headings x 3 pitches, the ideal side and the open side preferred), searched once and kept while it stays free,
    // eased in and out like the swing (2026-12-02 browser look: perched in a window, the lens fell onto the bird's head)
    const stuck = Math.min(hard, soft) < minD * 0.9 && this.swing > 0.9 ? 1 : 0;
    if (stuck && this.altOk) { this.cast(o, _pv.x, _pv.y, _pv.z, this.altDir.x, this.altDir.y, this.altDir.z, L, C); if (C[0] < minD) this.altOk = false; }
    if (stuck && !this.altOk) this.altOk = this.findOut(o, L, minD, pl > 1e-3 ? px / pl : 0, pl > 1e-3 ? pz / pl : 0, C);
    const altT = stuck && this.altOk ? 1 : 0;
    this.alt += (altT - this.alt) * (1 - Math.exp(-(altT > this.alt ? B.swingUp : B.swingDown) * kS * dt));
    if (still && Math.abs(altT - this.alt) < 2e-3) this.alt = altT;
    if (this.alt > 1e-3) {
      _bd.lerp(this.altDir, this.alt).normalize();
      this.cast(o, _pv.x, _pv.y, _pv.z, _bd.x, _bd.y, _bd.z, L, C);
      hard = C[0]; soft = C[1];
    }
    // the length: in fast, out slowly, never past the hard limit
    if (this.boom < 0 || !this.inited) this.boom = soft;
    else this.boom += (soft - this.boom) * (1 - Math.exp(-(soft < this.boom ? B.kin : B.kout * kS) * dt));
    if (still && Math.abs(this.boom - soft) < 2e-3) this.boom = soft;
    this.boom = Math.min(this.boom, hard);
    P.copy(_pv).addScaledVector(_bd, this.boom);
    I.L = L; I.hard = hard; I.soft = soft; I.len = this.boom; I.swing = this.swing; I.alt = this.alt;
    return P;
  }
  /** (round 6) the freest boom direction from the pivot (_pv) into this.altDir: 16 headings x 3 pitches cast to L, the
   *  free length first, then toward the ideal boom (_id) and the open side (ox, oz); false when none reaches minD */
  findOut(o, L, minD, ox, oz, C) {
    let best = -Infinity;
    for (let e = 0; e < 3; e++) {
      const el = [0.12, 0.45, 0.85][e], ce = Math.cos(el), se = Math.sin(el);
      for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8, dx = Math.cos(a) * ce, dz = Math.sin(a) * ce;
        this.cast(o, _pv.x, _pv.y, _pv.z, dx, se, dz, L, C);
        if (C[0] < minD) continue;
        const sc = Math.min(C[1], L) / L + 0.5 * (dx * _id.x + se * _id.y + dz * _id.z) + 0.4 * (dx * ox + dz * oz);
        if (sc > best) { best = sc; this.altDir.set(dx, se, dz); }
      }
    }
    return best > -Infinity;
  }
  /** P (a copy of the eased position) moved clear of the bird; returns P */
  keepClear(b, o, span, P) {
    const B = b.pos, minD = 0.62 * span + 0.45;
    let dx = P.x - B.x, dy = P.y - B.y, dz = P.z - B.z, d = Math.hypot(dx, dy, dz);
    const CL = (this.clear ??= { d: 0, pulled: 0, lifted: 0, over: false }); CL.d = d; CL.pulled = 0; CL.lifted = 0; CL.over = false;
    if (d < minD) {
      if (d < 1e-3) { dx = -this.dir.x; dy = -this.dir.y; dz = -this.dir.z; d = 1; }
      const k = minD / d; P.set(B.x + dx * k, B.y + dy * k, B.z + dz * k); this.clear.lifted = minD - d;
      dx = P.x - B.x; dy = P.y - B.y; dz = P.z - B.z; d = minD;
    }
    if (o.perched) return P;
    // (falcon fun, params.fun: the crowns WHOLE hide the bird too (their leaves, not only the dense cores), unless the
    // bird is itself inside one; then the camera first LIFTS over them (1.5 / 3 / 5 / 8 m) before it comes in along the
    // line: low after a catch, the falcon was lost behind the street trees' leaves)
    const whole = !!(this.params.fun && o.sightWhole && o.sightWhole(B.x, B.z) < B.y - 0.3);
    const worst = this.sight(b, o, span, P, whole);
    if (worst >= 1) return P;
    if (whole) {
      for (const h of LIFTS) {
        _q.set(P.x, P.y + h, P.z);
        const c = o.col ? o.col(_q.x, _q.z) : null;
        if (c && !(_q.y > c.floor + 0.3 && _q.y < c.ceil - 0.3)) continue;
        if (this.sight(b, o, span, _q, true) >= 1) { P.copy(_q); this.clear.lifted = h; return P; }
      }
    }
    // pull in along the line to the clear part; when that is closer than minD, go over the bird instead
    const keep = Math.max(worst - 0.08, 0), want = d * keep;
    if (want >= minD) { P.set(B.x + dx * keep, B.y + dy * keep, B.z + dz * keep); this.clear.pulled = d - want; }
    else {
      // straight over the bird (minD above it, leaning back along the view): the bird is in the free air, so is this
      // (when that spot is not free: a ceiling, a crown: in along the line to minD, the best there is)
      const ux = -this.dir.x * 0.35, uz = -this.dir.z * 0.35, ul = Math.hypot(ux, 1, uz);
      const ox = B.x + ux / ul * minD, oy = B.y + minD / ul, oz = B.z + uz / ul * minD;
      const c = o.col ? o.col(ox, oz) : null;
      if (!c || (oy > c.floor + 0.3 && oy < c.ceil - 0.3)) { P.set(ox, oy, oz); this.clear.over = true; }
      else P.set(B.x + dx / d * minD, B.y + dy / d * minD, B.z + dz / d * minD);
      this.clear.lifted += minD;
    }
    return P;
  }

  /** (falconB1) the strike frame: the camera over the falcon's shoulder along the line to the bird (o.prey), weight w */
  strikeFrame(b, o, span, w, cam) {
    const F = b.pos, Q = o.prey, SF = STRIKE_FRAME;
    _sl.set(Q.x - F.x, Q.y - F.y, Q.z - F.z);
    let sep = _sl.length();
    if (sep < 0.4) { _sl.set(b.va.x, b.va.y, b.va.z); const L = _sl.length(); if (L > 1e-3) _sl.divideScalar(L); else _sl.set(-Math.sin(b.heading), 0, -Math.cos(b.heading)); sep = 0; }
    else _sl.divideScalar(sep);
    // the side: picked once per strike (o.prey.n): the free one, else the camera's own side
    _ss.set(-_sl.z, 0, _sl.x);
    if (_ss.lengthSq() < 1e-4) _ss.set(Math.cos(b.heading), 0, -Math.sin(b.heading));
    _ss.normalize();
    // (the spans worked out here, every frame: the side pick below runs once a strike, cold code where a call returning a
    // number boxes it: garbage; so plain arithmetic there)
    const near = 1 - clamp(sep / SF.sep0, 0, 1), kB = lerpN(SF.back, near) * span, kS = lerpN(SF.side, near) * span, kU = lerpN(SF.up, near) * span;
    if (this.preyN !== Q.n) {
      this.preyN = Q.n;
      let best = 0, bestD = Infinity;
      const cp = cam.position;
      for (let si = 0; si < 2; si++) {
        const sd = SIDES[si];
        _sp.copy(F).addScaledVector(_sl, -kB).addScaledVector(_ss, sd * kS).addScaledVector(_Y, kU);
        const c = o.colY ? o.colY(_sp.x, _sp.z, _sp.y) : null;
        if (c && !(_sp.y > c.floor + 0.5 && _sp.y < c.ceil - 0.3)) continue;
        const ex = _sp.x - cp.x, ey = _sp.y - cp.y, ez = _sp.z - cp.z, dd = ex * ex + ey * ey + ez * ez;
        if (!best || dd < bestD) { best = sd; bestD = dd; }
      }
      this.preySide = best || 1;
    }
    _sp.copy(F).addScaledVector(_sl, -kB).addScaledVector(_ss, this.preySide * kS).addScaledVector(_Y, kU);
    // (never under the solid; through the boom's cast from over the falcon: a wall beside the strike puts it in front)
    if (o.col) { const fl = o.col(_sp.x, _sp.z).floor + 0.8; if (_sp.y < fl) _sp.y = fl; }
    if (!CAM_OLD && o.colY) {
      _pv.set(F.x, F.y + 0.1, F.z); _bd.subVectors(_sp, _pv); const Lb = _bd.length();
      if (Lb > 1e-3) { const C = this.cast(o, _pv.x, _pv.y, _pv.z, _bd.x / Lb, _bd.y / Lb, _bd.z / Lb, Lb, (this._cast ??= [0, 0])); _sp.copy(_pv).addScaledVector(_bd, Math.min(1, C[0] / Lb)); }
    }
    // the look: between the two, weighted to the bird
    _sk.set(F.x + (Q.x - F.x) * SF.lookAt, F.y + (Q.y - F.y) * SF.lookAt, F.z + (Q.z - F.z) * SF.lookAt);
    cam.position.lerp(_sp, w);
    this.look.lerp(_sk, w);
  }

  /** (falconB3) the meal frame: o.eat = { w, x, y, z (the prey / the scrape), yaw (the falcon's facing), feed, n (the
   *  meal: the side is picked once a meal, the free one, the right first) }; weight w */
  eatFrame(b, o, span, w, cam) {
    // (s: the falcon's own size, not the chase view's distance scale: the perched view's span reaches ~8)
    const E = o.eat, F = b.pos, s = clamp(span, 0.8, 1.6);
    const fx = -Math.sin(E.yaw), fz = -Math.cos(E.yaw), rx = Math.cos(E.yaw), rz = -Math.sin(E.yaw);
    // eat: ahead and beside, low (the prey lies just ahead of the feet); feed: behind and beside, looking past him in
    const ahead = E.feed ? -1.25 * s : 1.05 * s, side = E.feed ? 0.85 * s : 0.95 * s, up = E.feed ? 0.75 * s : 0.42 * s;
    if (this.eatN !== E.n) {
      this.eatN = E.n; this.eatSide = 1;
      // (the right, the left, then straight behind / ahead: a narrow ledge between two walls; none free: over the falcon)
      for (let si = 0; si < 3; si++) {
        const sd = si === 0 ? 1 : si === 1 ? -1 : 2, k = sd === 2 ? 0 : sd;
        const x = F.x + fx * ahead + rx * k * side, y = F.y + up, z = F.z + fz * ahead + rz * k * side;
        const c = o.colY ? o.colY(x, z, y) : null;
        if (!c || (y > c.floor + 0.25 && y < c.ceil - 0.25)) { this.eatSide = sd; break; }
        if (si === 2) this.eatSide = 0;
      }
    }
    const sd = this.eatSide, k = sd === 2 ? 0 : sd;
    if (sd) _sp.set(F.x + fx * ahead + rx * k * side, F.y + up, F.z + fz * ahead + rz * k * side);
    else _sp.set(F.x + fx * ahead * 1.6, F.y + up + 0.5 * s, F.z + fz * ahead * 1.6);      // (none free: farther along, higher; the boom cast keeps it out of walls)
    // (the floor UNDER the camera (colY): a ledge under the belfry's roof has the roof as its column's top floor)
    { const c = o.colY ? o.colY(_sp.x, _sp.z, _sp.y + 0.3) : o.col ? o.col(_sp.x, _sp.z) : null; if (c && c.floor < F.y + 1.5) { const fl = c.floor + 0.25; if (_sp.y < fl) _sp.y = fl; } }   // (a floor far over the falcon: inside a wall, the boom cast pulls it in)
    if (!CAM_OLD && o.colY) {
      _pv.set(F.x, F.y + 0.15 * s, F.z); _bd.subVectors(_sp, _pv); const Lb = _bd.length();
      if (Lb > 1e-3) { const C = this.cast(o, _pv.x, _pv.y, _pv.z, _bd.x / Lb, _bd.y / Lb, _bd.z / Lb, Lb, (this._cast ??= [0, 0])); _sp.copy(_pv).addScaledVector(_bd, Math.min(1, C[0] / Lb)); }
    }
    _sk.set(F.x + (E.x - F.x) * 0.6, F.y + (E.y - F.y) * 0.6 + 0.12 * s, F.z + (E.z - F.z) * 0.6);
    cam.position.lerp(_sp, w);
    this.look.lerp(_sk, w);
  }

  /**
   * b: { pos (Vector3), va {x,y,z} (air velocity), V, phi, heading, gamma, lift, span, stun, fold }; o: { aim (Vector3
   * dir) | null, steady (the assisted flight: along the heading), look {yaw, pitch}, zoom, perched, perchYaw }
   */
  update(dt, b, o = {}) {
    const P = this.params, cam = this.camera, V = b.V;
    // (round 3) the strike camera's weight: in over camIn, held to camHold, out by camOut (real seconds)
    let sw = 0;
    if (this.strikeT >= 0) {
      const S = P.strike;
      this.strikeT += dt;
      if (!S || o.perched || this.mode === "head" || this.strikeT > S.camOut) this.strikeT = -1;
      else sw = smooth(this.strikeT, 0, S.camIn) * (1 - smooth(this.strikeT, S.camHold, S.camOut));
    }
    this.strikeW = sw;
    // the direction to look along: the path (or the mouse aim), smoothed; perched: the way the bird faces
    if (o.perched) _e.set(-Math.sin(o.perchYaw), -0.25, -Math.cos(o.perchYaw)).normalize();
    else if (o.aim) _e.copy(o.aim);
    else if (o.steady) {
      // (falconfix, the assisted flight) along the HEADING, the path's climb / dive angle damped (a stoop looks down the
      // dive): the view does not follow every bump, a bounce off a wall or a slow bird's wobbling velocity
      const pt = clamp(b.gamma * (b.fold > 0.7 ? 0.8 : 0.55), -1.2, 0.35) - 0.05, cp = Math.cos(pt);
      _e.set(-Math.sin(b.heading) * cp, Math.sin(pt), -Math.cos(b.heading) * cp);
    }
    else _e.set(b.va.x, b.va.y, b.va.z).normalize();
    if (o.look && (o.look.yaw || o.look.pitch)) {
      _e.applyAxisAngle(_Y, o.look.yaw);
      _w.crossVectors(_e, _Y).normalize(); _e.applyAxisAngle(_w, o.look.pitch);
    }
    // faster = stiffer; steady (the assisted flight): softer, and slow in a tumble (no swing round after a crash)
    // perched: a firm settle (~1 s), then at rest
    // (falcon fun: gx = the load factor's share, 2 g -> 7 g: in a hard pull-out the view turns faster with the path, and
    // the camera pulls back and up below; a 150 m stoop's 6-9 g pull-out left the bird behind the view)
    const gx = P.fun && !o.perched ? smooth(b.n ?? 1, 2, 7) : 0;
    const stiff = (o.perched ? 5 : o.steady ? (b.stun > 0 ? 0.5 : 2.4 + V * 0.06) : 3.5 + V * 0.09) * (1 + 1.5 * gx);
    if (!this.inited) { this.dir.copy(_e); }
    this.dir.lerp(_e, 1 - Math.exp(-stiff * dt)).normalize();
    // (falconfix) perched: settle and STOP (the exponential ease otherwise creeps for ever; under a threshold: at rest)
    const still = !!o.perched;
    if (still && this.dir.distanceToSquared(_e) < 4e-6) this.dir.copy(_e);
    const D = this.dir;
    // up: world up made perpendicular to the view (a straight-down view takes the heading as up)
    _u.copy(_Y).addScaledVector(D, -D.y);
    if (_u.lengthSq() < 0.02) _u.set(-Math.sin(b.heading), 0, -Math.cos(b.heading));
    _u.normalize();
    const span = b.span;
    if (this.mode === "head") {
      _t.copy(b.pos).addScaledVector(D, 0.3 * span).addScaledVector(_u, 0.07 * span);
      this.pos.copy(_t);
      this.look.copy(_t).addScaledVector(D, 10);
      this.roll += ((o.perched ? 0 : b.phi) - this.roll) * (1 - Math.exp(-8 * dt));
    } else {
      // chase: behind along the view and above; closer in the stoop (the ground rushes up), farther when slow
      const dist = (1.55 + 0.9 * smooth(V, 4, 18) - 0.35 * smooth(V, 40, 90)) * span * P.dist * (o.zoom ?? 1) * (1 + 0.45 * gx);
      const up = (0.3 + 0.1 * smooth(V, 30, 90) + 0.35 * gx) * span * (o.zoom ?? 1);
      _t.copy(b.pos).addScaledVector(D, -dist).addScaledVector(_u, up);
      // never inside a roof: lifted over it (and then the view tips down, so the bird stays in the frame); o.col (the
      // city: the solid at the bird's height, crowns whole) also holds it under a ceiling (a bridge's arch)
      // (round 6, the boom: only the floor UNDER the bird lifts the spot (the street, a roof it flies over); a solid rising
      // past the bird (a façade behind it) is the boom's: it comes in, no jump onto the roof)
      const boom = !CAM_OLD && !!o.colY;
      let raised = 0;
      if (boom) {
        const c = o.colY(_t.x, _t.z, Math.min(_t.y, b.pos.y)), f = c.floor + 0.8;
        if (c.floor < b.pos.y + 0.1 && f > _t.y) { raised = f - _t.y; _t.y = f; }
      } else {
        const floor = this.solid(o, _t.x, _t.z, (_t.x + b.pos.x) / 2, (_t.z + b.pos.z) / 2);
        raised = Math.max(0, floor - _t.y);
        if (raised > 0) _t.y = floor;
        if (_t.y > this.ceil) _t.y = Math.max(this.ceil, Math.min(_t.y, b.pos.y + 0.3));
      }
      if (!this.inited) this.pos.copy(_t);
      this.pos.lerp(_t, 1 - Math.exp(-(6 + V * 0.12) * dt));
      if (still && this.pos.distanceToSquared(_t) < 4e-6) this.pos.copy(_t);
      // the bird is never cut: the lens stays out of its wings (a lifted camera beside the bird closed in on them as it
      // eased), and the line of sight to the bird and its wingtips stays over the solid (else the camera comes in
      // along that line, or over the bird when that would be too close)
      // (the fix is an offset on the eased position: taken at once when it grows, eased off when it shrinks: no pop)
      const want = boom ? this.boomTo(dt, b, o, span, _c.copy(this.pos), still).sub(this.pos) : this.keepClear(b, o, span, _c.copy(this.pos)).sub(this.pos);
      // (falcon fun: a growing fix is eased in too, fast (~0.1 s): the lift over a crown glides, no snap)
      if (boom) this.fix.copy(want);                                  // (round 6: the boom eases itself)
      else if (P.fun && this.inited && !o.perched && want.lengthSq() >= this.fix.lengthSq()) this.fix.lerp(want, 1 - Math.exp(-14 * dt));
      else if (!this.inited || want.lengthSq() >= this.fix.lengthSq()) this.fix.copy(want);
      else {
        // easing off, unless the eased spot would hide the bird (then the clear spot at once)
        _w.copy(this.fix).lerp(want, 1 - Math.exp(-5 * dt));
        if (o.perched || this.sight(b, o, span, _q.copy(this.pos).add(_w)) >= 1) this.fix.copy(_w); else this.fix.copy(want);
        if (still && this.fix.distanceToSquared(want) < 4e-6) this.fix.copy(want);
      }
      this.raised = (this.raised ?? 0) + (raised - (this.raised ?? 0)) * (1 - Math.exp(-6 * dt));
      this.look.copy(b.pos).addScaledVector(D, 4 * span / (1 + this.raised * 0.5)).addScaledVector(_u, 0.12 * span);
      this.look.y -= this.raised * 0.6;
      this.roll += ((o.perched ? 0 : b.phi * (o.steady ? 0.2 : 0.33)) - this.roll) * (1 - Math.exp(-4 * dt));
      if (still && Math.abs(this.roll) < 2e-3) this.roll = 0;
      if (still && Math.abs(this.raised) < 2e-3) this.raised = 0;
    }
    this.inited = true;
    // FOV with airspeed
    // (falconB1) the stoop's FOV kick: a full tuck going down, eased
    const dv = P.dive && !o.perched ? smooth(b.fold ?? 0, 0.6, 0.95) * smooth(-(b.gamma ?? 0), 0.25, 0.7) : 0;
    this.diveK = (this.diveK ?? 0) + (dv - (this.diveK ?? 0)) * (1 - Math.exp(-4 * dt));
    const fovT = P.fov0 + (P.fov1 - P.fov0) * smooth(V, P.fovV[0], P.fovV[1]) + (this.mode === "head" ? 8 : 0) + (P.dive ? P.dive.fov * this.diveK : 0);
    this.fov += (fovT - this.fov) * (1 - Math.exp(-3 * dt));
    if (still && Math.abs(fovT - this.fov) < 0.01) this.fov = fovT;
    const fovS = this.fov - (P.strike?.zoom ?? 0) * sw;                // (round 3: the strike camera zooms in a little)
    if (Math.abs(cam.fov - fovS) > 0.01) { cam.fov = fovS; cam.updateProjectionMatrix(); }
    // shake: speed + rough air + a hit
    this.shakeT += dt;
    // (falconfix) no shake on a perch: the rough-air and stun terms read the flight's state, frozen while perched (a crash
    // landing left the stun > 0: the view shook for as long as the bird sat)
    const amp = still ? 0 : P.shake * (0.004 * smooth(V, 45, 100) + 0.0025 * clamp(Math.abs(b.liftRate ?? 0) / 3, 0, 1) + (b.stun > 0 ? 0.02 * b.stun : 0));
    const s = this.shakeT;
    const sx = amp * (Math.sin(s * 37.1) * 0.6 + Math.sin(s * 23.3 + 1.2) * 0.4), sy = amp * (Math.sin(s * 31.7 + 0.5) * 0.6 + Math.sin(s * 19.9 + 2.1) * 0.4);
    cam.position.copy(this.pos);
    if (this.mode !== "head") {
      // the eased fix may lag the bird: the lens never closer than minD to it (hard, radial)
      cam.position.add(this.fix);
      const B = b.pos, minD = 0.62 * span + 0.45;
      _c.subVectors(cam.position, B);
      const d = _c.length();
      // (round 6, the boom: never pushed out past its hard limit, into the wall behind: the swing takes it over instead)
      if (d < minD && (CAM_OLD || !o.colY)) cam.position.copy(B).addScaledVector(d > 1e-3 ? _c.divideScalar(d) : _c.copy(this.dir).negate(), minD);
    }
    // (round 3) THE STRIKE CAMERA: beside the falcon, eased in and out (sw); the side picked once (free air, a clear line,
    // the one nearer to where the camera is), else over and behind it
    if (sw > 0 && this.mode !== "head") {
      if (!this.strikeSide) {
        // (round 3 part B) both sides in free air: the one with the SUN BEHIND the camera (the lit side of the falcon and
        // the pigeon; round 3 took the side nearer the camera, and on the sun side it looked into the light: a backlit
        // silhouette, screenshot b2). Within SUN_TIE of each other (the sun high, or straight ahead): the nearer side.
        let best = 0, bd = Infinity, bi = Infinity, bs = 0;
        for (const sd of SIDES) {
          this.strikeSpot(b, sd, _q, _w);
          if (!this.freeSpot(b, o, _q)) continue;
          const d = _q.distanceToSquared(cam.position), into = this.sunInto(o.sun, _q, _w);
          if (d < bd) { bd = d; best = sd; }
          if (into < bi) { bi = into; bs = sd; }
          SUN_INTO[sd > 0 ? 1 : 0] = into;
        }
        if (best && bs && bs !== best && Math.abs(SUN_INTO[1] - SUN_INTO[0]) > 2 * SUN_TIE) best = bs;
        this.strikeSide = best || 2;                                   // (2: over and behind)
        this.strikeInto = best ? SUN_INTO[best > 0 ? 1 : 0] : 0;
      }
      this.strikeSpot(b, this.strikeSide === 2 ? 0 : this.strikeSide, _q, _w);
      const fl = o.col ? o.col(_q.x, _q.z).floor + 0.8 : -Infinity;
      if (_q.y < fl) _q.y = fl;
      // (round 6) the strike spot through the boom too (a wall beside the catch: in front of it)
      if (!CAM_OLD && o.colY) {
        _pv.set(b.pos.x, b.pos.y + 0.1, b.pos.z); _bd.subVectors(_q, _pv); const L = _bd.length();
        if (L > 1e-3) { const C = this.cast(o, _pv.x, _pv.y, _pv.z, _bd.x / L, _bd.y / L, _bd.z / L, L, (this._cast ??= [0, 0])); _q.copy(_pv).addScaledVector(_bd, Math.min(1, C[0] / L)); }
      }
      cam.position.lerp(_q, sw);
      this.look.lerp(_w, sw);
    }
    // (falconB1) THE STRIKE FRAME: over the shoulder along the line to the bird, both in frame (see the top)
    const pw = o.prey && this.mode !== "head" && !o.perched ? clamp(o.prey.w, 0, 1) : 0;
    this.preyW = pw;
    if (pw > 0) this.strikeFrame(b, o, span, pw, cam);
    // (falcon fun) THE FRAME GUARD: the bird stays within 60 % of the half field of view from the view's centre: past it,
    // the look turns toward the bird by the excess (a function of where things are now: smooth, no state, no snap)
    if (P.fun && this.mode !== "head" && !o.perched) {
      _g1.subVectors(this.look, cam.position); const lL = _g1.length();
      _g2.subVectors(b.pos, cam.position); const lB = _g2.length();
      if (lL > 1e-3 && lB > 1e-3) {
        _g1.divideScalar(lL); _g2.divideScalar(lB);
        const a = Math.acos(clamp(_g1.dot(_g2), -1, 1)), amax = 0.6 * (cam.fov * Math.PI / 360) * Math.min(1, cam.aspect || 1);
        if (a > amax) {
          const t = (a - amax) / a, sn = Math.sin(a), ka = Math.sin((1 - t) * a) / sn, kb = Math.sin(t * a) / sn;
          _g1.multiplyScalar(ka).addScaledVector(_g2, kb).normalize();
          this.look.copy(cam.position).addScaledVector(_g1, lL);
          this.guarded = a - amax;
        } else this.guarded = 0;
      }
    }
    // (falconB3) THE MEAL FRAME (falconEat.js): eating on a perch / feeding the eyases, a low three-quarter view framing
    // the falcon and the prey at its feet (the feed: from beside the ledge, into the scrape); o.eat = falconGame.js mealView
    const ew = o.eat && this.mode !== "head" ? clamp(o.eat.w, 0, 1) : 0;
    this.eatW = ew;
    if (ew > 0) this.eatFrame(b, o, span, ew, cam);
    cam.up.copy(_u);
    cam.lookAt(this.look);
    // roll (positive phi = right wing down: the horizon tilts the other way) + shake
    cam.rotateZ(-this.roll * (1 - sw) * (1 - (this.preyW ?? 0)) + sx * 0.5);
    cam.rotateX(sy); cam.rotateY(sx);
    // streaks: segments in a 50 m box round the camera, along the air velocity; only fast
    const so = P.streaks ? Math.max(smooth(V, P.streakV[0], P.streakV[1]), P.dive ? P.dive.streak * this.diveK * smooth(V, 14, 32) : 0) : 0;
    this.streakOpacity.value = so * 0.55;
    this.streaks.visible = so > 0.01;
    if (this.streaks.visible) {
      const A = this.sPos.array, L = clamp(V * 0.05, 0.5, 5);
      const ex = b.va.x / V, ey = b.va.y / V, ez = b.va.z / V;
      const c = cam.position, E3 = this._e3 ??= [0, 0, 0];
      E3[0] = ex; E3[1] = ey; E3[2] = ez;
      for (let i = 0; i < this.N; i++) {
        const o3 = i * 3;
        // move against the air (the bird flies through still streaks), wrap round the camera
        for (let k = 0; k < 3; k++) {
          let q = this.sp[o3 + k] - E3[k] * V * dt;
          if (q < -25) q += 50; else if (q > 25) q -= 50;
          this.sp[o3 + k] = q;
        }
        const x = c.x + this.sp[o3], y = c.y + this.sp[o3 + 1], z = c.z + this.sp[o3 + 2];
        // none right in front of the lens or in the bird
        const near = this.sp[o3] ** 2 + this.sp[o3 + 1] ** 2 + this.sp[o3 + 2] ** 2 < 9;
        A[i * 6] = x; A[i * 6 + 1] = y; A[i * 6 + 2] = z;
        A[i * 6 + 3] = near ? x : x - ex * L; A[i * 6 + 4] = near ? y : y - ey * L; A[i * 6 + 5] = near ? z : z - ez * L;
      }
      this.sPos.needsUpdate = true;
    }
    this.vignette.style.opacity = P.vignette ? (0.9 * smooth(V, P.vigV[0], P.vigV[1])).toFixed(3) : "0";
  }
}
