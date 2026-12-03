// THE BIKE'S GROUND FX: tyre marks and dust (bike lab 2, round 2 "that brutal BMX drift"; claude/bikepolish 2026-12-02,
// rule bike-ground-fx). Fixed pools made once: no light, no mesh added at runtime, no allocation per frame, no
// DynamicDrawUsage (static buffers; only what changed is uploaded, by update ranges).
//   MARKS (?skids=0: none)  a RIBBON of 512 quads behind the locked rear wheel: a ring buffer (the oldest quad is the next
//          one written). Each quad's corners are laid ON the drawn surface: each corner at its own ground point + 1.2 cm
//          along the normal there (on a ramp, a roller, the berm, the hill, across a cross slope); a segment spanning a
//          crease (a ramp's foot, a kicker's lip) is split until its middle is within ~6 mm of the ground. Each corner
//          carries its birth time and its sequence number, so the FADE is in the shader (no re-upload as marks age): full
//          for fadeStart s, gone by fadeEnd s, and the oldest ringFade quads fade out before the ring writes over them (no
//          pop). Laying one quad uploads that quad (48 + 64 bytes, addUpdateRange), never the whole buffer.
//   DUST  (?bikedust=0: none)  64 pooled puffs from the rear wheel ON LOOSE GROUND (dirt / gravel: brown / grey-brown;
//          concrete a faint grey at most; asphalt, wood, grass: none): while skidding, at a landing (a burst at both
//          wheels, with the impact) and when pedalling hard (roost thrown back). Each puff fades in and out (a per-puff
//          opacity: a static instance attribute re-sent only on the frames puffs live).
//   SPLASH + WET TRACKS (claude/bikepuddles, rule bike-puddles; ?bikepuddles=0: none) a wheel rolling in a puddle (the
//          page's wet(x, z, out): viewer/bike/bikePuddles.js, the field the ground shader draws) throws water drops from the
//          same pool (small, bright, falling fast: brown from a mud puddle), more and higher with speed, a burst as the
//          front wheel enters; out of it each tyre carries the water a few metres: a WET track (a second pen per wheel in
//          the same ribbon ring: a dark, damp strip, no rubber colour), its strength falling with the distance, dried in the
//          shader by ~24 s. None on grass, none without a puddle.
// The skid's sound is the bike's own (viewer/bike/bikeAudio.js reads s.skid; off by default, the speaker button).
import * as THREE from "three/webgpu";
import { float, normalView, pow, abs, instancedBufferAttribute, attribute, uniform, smoothstep, clamp, mix, color, select } from "three/tsl";

/** the tunables */
export const FX = {
  marks: 512, puffs: 160,
  step: 0.12,             // m between ribbon corners
  lift: 0.012,            // m off the surface along its normal
  crease: 0.006,          // m: a segment whose middle is further than this off the ground is split (<= 4 parts)
  wHard: 0.055, wLoose: 0.09,
  opacity: 0.55, fadeStart: 25, fadeEnd: 70, ringFade: 96,
  // dust per kind of ground (0 none, 1 concrete, 2 dirt, 3 gravel): puffs a second sliding, peak opacity x, colour, size
  dust: [null,
    { rate: 4, peak: 0.4, col: 0xc4c4bf, r0: 0.08, r1: 0.05, life: 0.35 },
    { rate: 26, peak: 1, col: 0xc2ab88, r0: 0.16, r1: 0.12, life: 0.55 },
    { rate: 20, peak: 0.85, col: 0xb3a994, r0: 0.14, r1: 0.1, life: 0.5 }],
  landMin: 1.3,           // m/s down at touch-down from which a landing throws dust
  roostAcc: 1.0,          // m/s^2 forward from which pedalling hard throws roost
  // (claude/bikepuddles) the splash: drops a second per wheel at 4 m/s in a full puddle (x speed / 4, <= x 2), their
  // radius (m), life (s), peak opacity (x the pool's 0.2: a drop is near opaque), colours (clear / mud), the entry burst
  splash: { rate: 80, vMin: 0.8, r0: 0.013, r1: 0.017, life: 0.55, peak: 4.5, col: 0xeef4f7, mud: 0x5e4a36, burst: 5, gravity: 9.81 },
  // the wet tracks: the tyre's water fades over wetRun m out of the puddle (gone below wetMin), the track's width, its
  // opacity, its drying in the shader (full for wetFadeStart s, gone by wetFadeEnd s)
  wetRun: 2.6, wetMin: 0.06, wWet: 0.055, wetOpacity: 0.42, wetFadeStart: 6, wetFadeEnd: 24,
};
const off = (k) => typeof location !== "undefined" && new RegExp(`[?&]${k}=0(&|$)`).test(location.search);
/** the switches (viewer/features.js rows bikedust / skids) */
export const FX_SWITCH = { dust: !off("bikedust"), skids: !off("skids"), puddles: !off("bikepuddles") };

/** the plain fallback when the page gives no dustKind: the physics' surface under the rear (dirt / sand / roots / mud) */
const kindOfSurf = (sf) => (sf === 2 || sf === 4 || sf === 5 || sf === 6 ? 2 : 0);

/**
 * a streak's frame on the ground from (ax, az) to (bx, bz) (round 3's flat streak; kept for the lab tools): fills X
 * (across), Y (the normal), Z (along), P (the centre, 1.2 cm off along the normal); returns the length in 3D
 */
export function streakBasis(groundAt, ax, az, bx, bz, X, Y, Z, P) {
  const ay = groundAt(ax, az), by = groundAt(bx, bz), cx = (ax + bx) / 2, cz = (az + bz) / 2;
  Z.set(bx - ax, by - ay, bz - az); const L = Z.length(); Z.multiplyScalar(1 / (L || 1));
  const hx = Z.z, hz = -Z.x, hl = Math.hypot(hx, hz) || 1, ux = hx / hl * 0.06, uz = hz / hl * 0.06;
  X.set(ux * 2, groundAt(cx + ux, cz + uz) - groundAt(cx - ux, cz - uz), uz * 2).normalize();
  Y.crossVectors(Z, X).normalize(); if (Y.y < 0) Y.negate();
  X.crossVectors(Y, Z).normalize();
  P.set(cx, (ay + by) / 2, cz).addScaledVector(Y, 0.012);
  return L;
}

/**
 * createSkidFx(scene, groundAt, { dustKind(x, z) -> 0 none | 1 concrete | 2 dirt | 3 gravel,
 *   wet(x, z, out) -> out { water 0..1, mud 0..1 } (the puddles: claude/bikepuddles) })
 * -> { S, marks, dust, alpha, update(s, dt), clear(), markAlpha(q), corner(x, z, out) }
 */
export function createSkidFx(scene, groundAt, opt = {}) {
  const MARKS = FX.marks, PUFFS = FX.puffs, dustKind = opt.dustKind || null, wetAt = opt.wet || null;
  // ---------------------------------------------------------------- the marks: one ribbon geometry, 4 corners a quad
  const pos = new Float32Array(MARKS * 12), mk = new Float32Array(MARKS * 16), idx = new Uint16Array(MARKS * 6);
  for (let q = 0; q < MARKS; q++) {
    const v = q * 4, o = q * 6;
    idx[o] = v; idx[o + 1] = v + 2; idx[o + 2] = v + 1; idx[o + 3] = v + 1; idx[o + 4] = v + 2; idx[o + 5] = v + 3;
    for (let k = 0; k < 4; k++) { const m = (v + k) * 4; mk[m] = -1e9; mk[m + 1] = -1e9; mk[m + 2] = 0; mk[m + 3] = k & 1 ? 1 : -1; }
  }
  const mg = new THREE.BufferGeometry();
  const posA = new THREE.BufferAttribute(pos, 3), mkA = new THREE.BufferAttribute(mk, 4);
  posA.setUsage(THREE.StaticDrawUsage); mkA.setUsage(THREE.StaticDrawUsage);
  mg.setAttribute("position", posA); mg.setAttribute("mark", mkA); mg.setIndex(new THREE.BufferAttribute(idx, 1));
  mg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const uTime = uniform(0), uHead = uniform(0);
  // (claude/bikepuddles: the wet tracks in the same unlit material - tried lit with a glossy film: at a low sun the env's
  // Fresnel turned a 5 cm track into a glowing golden line; a wet track is read by its DARKENING, so it is a near-black
  // strip whose opacity is the tyre's water, no rubber colour; rubber / dirt marks exactly as before)
  const mm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  {
    // a.z: the shade - 0 rubber, 1 dirt (as before), 2 + w a wet track (w: its water 0..1), 4 + w a muddy wet track
    const a = attribute("mark", "vec4"), age = uTime.sub(a.x), back = uHead.sub(a.y);
    const wet = a.z.greaterThan(1.5), mud = a.z.greaterThan(3.5), w = clamp(a.z.sub(select(mud, float(4), float(2))), 0, 1);
    const fade = select(wet, float(1).sub(smoothstep(FX.wetFadeStart, FX.wetFadeEnd, age)), float(1).sub(smoothstep(FX.fadeStart, FX.fadeEnd, age)));
    const ring = clamp(float(MARKS).sub(back).div(FX.ringFade), 0, 1);
    const edge = float(1).sub(smoothstep(0.55, 1.0, abs(a.w)));            // (a soft rim across the strip)
    mm.colorNode = select(wet, select(mud, color(0x1a1209), color(0x060708)), mix(color(0x141414), color(0x3b2c1e), clamp(a.z, 0, 1)));
    mm.opacityNode = select(wet, float(FX.wetOpacity).mul(w), float(FX.opacity)).mul(fade).mul(ring).mul(edge.mul(0.6).add(0.4));
  }
  const marks = new THREE.Mesh(mg, mm);
  marks.frustumCulled = false; marks.renderOrder = 2; marks.name = "skid-marks"; marks.castShadow = false; marks.receiveShadow = false;
  scene.add(marks);
  // ---------------------------------------------------------------- the dust: a low icosphere, lit, see-through
  const dg = new THREE.IcosahedronGeometry(1, 3);
  // (a little emissive: dust scatters the sky; in a shadow a puff is a pale haze, not a dark disc)
  const dm = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 1, emissive: 0x3a3630 });
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS), 1);
  alpha.setUsage(THREE.StaticDrawUsage);
  dm.opacityNode = float(0.2).mul(pow(abs(normalView.z), float(2.8))).mul(instancedBufferAttribute(alpha));
  const dust = new THREE.InstancedMesh(dg, dm, PUFFS);
  dust.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  dust.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 3), 3);
  dust.instanceColor.setUsage(THREE.StaticDrawUsage);
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < PUFFS; i++) dust.setMatrixAt(i, hide);
  dust.frustumCulled = false; dust.castShadow = false; dust.name = "skid-dust";
  scene.add(dust);
  // the puffs' state: flat typed lists (no object per puff)
  const PT = new Float32Array(PUFFS).fill(9), PL = new Float32Array(PUFFS).fill(1), PR = new Float32Array(PUFFS), PK = new Float32Array(PUFFS);
  const PX = new Float32Array(PUFFS), PY = new Float32Array(PUFFS), PZ = new Float32Array(PUFFS), VX = new Float32Array(PUFFS), VY = new Float32Array(PUFFS), VZ = new Float32Array(PUFFS);
  // (claude/bikepuddles) a puff that is a water DROP: PD 1 (falls, no growth, dies at the puddle's surface PG)
  const PD = new Uint8Array(PUFFS), PG = new Float32Array(PUFFS);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Vp = new THREE.Vector3(), Vs = new THREE.Vector3(), C = new THREE.Color();
  // ---------------------------------------------------------------- state
  const S = { on: true, dust: FX_SWITCH.dust, skids: FX_SWITCH.skids, puddles: FX_SWITCH.puddles && !!wetAt, marks: 0, puffs: 0, landBursts: 0, roost: 0, splits: 0, upMarks: 0, upDust: 0, frames: 0,
    drops: 0, bursts: 0, wetMarks: 0 };
  // the ribbon's pen: has 0 up, 1 a start point only, 2 drawing (L / Rt: the last quad's end corners); the frame's dirty range
  // (claude/bikepuddles: the pens are objects - the skid's (R) and one WET pen per wheel (WP) - laying into the one ring)
  const pen = () => ({ has: 0, lx: 0.5, lz: 0.5, h: 0.5, L: new Float64Array(3), Rt: new Float64Array(3) });
  const R = pen(), WP = [pen(), pen()];
  const RG = { lo: -1, hi: -1, wrapLo: -1, wrapHi: -1 };
  // the wheels' water: WW[i] the tyre's water 0..1 (1 in a puddle, falling with the distance out of it), WM[i] mud,
  // WIN[i] in a puddle last frame (the entry burst), WX / WZ the last position (the distance run)
  const WW = new Float64Array(2), WM = new Float64Array(2), WIN = new Uint8Array(2), WX = new Float64Array(2), WZ = new Float64Array(2);
  const WQ = { water: 0.5, rim: 0.5, mud: 0.5 };
  let head = 0, seq = 0, pi = 0, prevAir = false, prevOk = false;
  // (claude/bikeprops: the frame's doubles in a typed array - closure `let` doubles were a boxed number per write, the
  // fx frame's young-collection garbage) FS[0] the time T, [1] the dust accumulator, [2] the last vy, [3] the last speed
  const FS = new Float64Array(6), KS = Float64Array.of(0, 0, -1);      // (FS[4..5]: the splash accumulators, claude/bikepuddles)    // KS: the last kind sample (x, z, kind; -1 none)
  /** a corner on the surface: (x, z), its ground height + lift along the ground's normal there -> out[0..2] */
  const corner = (x, z, out) => {
    const e = 0.03, h = groundAt(x, z), gx = (groundAt(x + e, z) - groundAt(x - e, z)) / (2 * e), gz = (groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e);
    const inv = 1 / Math.sqrt(1 + gx * gx + gz * gz);
    out[0] = x - gx * inv * FX.lift; out[1] = h + FX.lift * inv; out[2] = z - gz * inv * FX.lift;
    return out;
  };
  const C0 = new Float64Array(3), C1 = new Float64Array(3);
  const markRange = (q) => {
    const R = RG;
    if (R.lo < 0) { R.lo = q; R.hi = q; }
    else if (q === R.hi + 1) R.hi = q;
    else { R.wrapLo = R.lo; R.wrapHi = R.hi; R.lo = q; R.hi = q; }        // (the ring wrapped this frame: two ranges)
  };
  /** lay one quad from pen R's previous end corners to the corners at (x, z) */
  function lay(R, x, z, w, shade) {
    const dx = x - R.lx, dz = z - R.lz, L = Math.sqrt(dx * dx + dz * dz) || 1, ax = dz / L * w * 0.5, az = -dx / L * w * 0.5;
    if (R.has === 1) { corner(R.lx + ax, R.lz + az, R.L); corner(R.lx - ax, R.lz - az, R.Rt); }    // (a streak's first quad)
    corner(x + ax, z + az, C0); corner(x - ax, z - az, C1);
    const q = head, p = q * 12, m = q * 16;
    pos[p] = R.L[0]; pos[p + 1] = R.L[1]; pos[p + 2] = R.L[2];
    pos[p + 3] = R.Rt[0]; pos[p + 4] = R.Rt[1]; pos[p + 5] = R.Rt[2];
    pos[p + 6] = C0[0]; pos[p + 7] = C0[1]; pos[p + 8] = C0[2];
    pos[p + 9] = C1[0]; pos[p + 10] = C1[1]; pos[p + 11] = C1[2];
    for (let k = 0; k < 4; k++) { mk[m + k * 4] = FS[0]; mk[m + k * 4 + 1] = seq; mk[m + k * 4 + 2] = shade; }
    R.L[0] = C0[0]; R.L[1] = C0[1]; R.L[2] = C0[2]; R.Rt[0] = C1[0]; R.Rt[1] = C1[1]; R.Rt[2] = C1[2];
    R.lx = x; R.lz = z; R.has = 2;
    markRange(q);
    head = (head + 1) % MARKS; seq++; S.marks++;
    if (shade >= 1.5) S.wetMarks++;
  }
  // the span laid since the last upload: three uploads updateRanges and clears them at the next render, so while ranges are
  // still pending (several updates between renders) the new quads extend the span instead of replacing it
  let pS = -1, pN = 0;
  // (claude/bikeprops: the ranges are 2 fixed objects per buffer, pushed after the clear - three's addUpdateRange made a
  // new {start, count} per call: ~1 object per upload frame, the young collections the zero-garbage check counted)
  const RP = [{ start: 0, count: 0 }, { start: 0, count: 0 }], RM = [{ start: 0, count: 0 }, { start: 0, count: 0 }];
  const rng = (a, P, i, start, count) => { const o = P[i]; o.start = start; o.count = count; a.updateRanges.push(o); };
  function flushMarks() {
    const R = RG;
    if (R.lo < 0) return;
    const s0 = R.wrapLo >= 0 ? R.wrapLo : R.lo, n = (R.hi - R.lo + 1) + (R.wrapLo >= 0 ? R.wrapHi - R.wrapLo + 1 : 0);
    if (pS < 0 || posA.updateRanges.length === 0) { pS = s0; pN = n; } else pN = Math.min(MARKS, pN + n);
    S.upMarks += n * 112;
    posA.clearUpdateRanges(); mkA.clearUpdateRanges();
    if (pN >= MARKS) { rng(posA, RP, 0, 0, MARKS * 12); rng(mkA, RM, 0, 0, MARKS * 16); }
    else {
      const n1 = Math.min(pN, MARKS - pS), n2 = pN - n1;
      rng(posA, RP, 0, pS * 12, n1 * 12); rng(mkA, RM, 0, pS * 16, n1 * 16);
      if (n2 > 0) { rng(posA, RP, 1, 0, n2 * 12); rng(mkA, RM, 1, 0, n2 * 16); }
    }
    posA.needsUpdate = true; mkA.needsUpdate = true;
    R.lo = -1; R.hi = -1; R.wrapLo = -1; R.wrapHi = -1;
  }
  /** a puff of kind k at (x, y, z) moving (vx, vy, vz), its size x sc, its life x lf */
  function puff(k, x, y, z, vx, vy, vz, sc, lf) {
    const D = FX.dust[k], i = pi; pi = (pi + 1) % PUFFS;
    PT[i] = 0; PL[i] = D.life * lf * (0.8 + Math.random() * 0.5); PK[i] = D.peak; PD[i] = 0;
    PX[i] = x; PY[i] = y; PZ[i] = z; VX[i] = vx; VY[i] = vy; VZ[i] = vz;
    PR[i] = (D.r0 + Math.random() * D.r1) * sc;
    C.set(D.col); dust.instanceColor.setXYZ(i, C.r, C.g, C.b);
    dust.instanceColor.needsUpdate = true;
    S.puffs++;
  }
  /** move pen R to (x, z), laying quads of width w / shade on the surface (split over a crease, broken at a step) */
  function penStep(R, rx, rz, w, shade) {
    if (R.has) {
      const dx = rx - R.lx, dz = rz - R.lz, L = Math.sqrt(dx * dx + dz * dz);
      // (a jump of more than 1 m in a frame is a reset / a spot change, not a slide: start the streak over)
      if (L > 1) { R.has = 1; R.lx = rx; R.lz = rz; R.h = groundAt(rx, rz); }
      else if (L > 0.04) {
        const mx = (R.lx + rx) / 2, mz = (R.lz + rz) / 2, dev = Math.abs(groundAt(mx, mz) - (groundAt(R.lx, R.lz) + groundAt(rx, rz)) / 2);
        let n = L > FX.step ? Math.ceil(L / FX.step) : 0;
        if (dev > FX.crease) { n = Math.max(n, Math.min(4, Math.ceil(dev / FX.crease) + 1)); S.splits++; }
        if (n > 0) {
          const x0 = R.lx, z0 = R.lz;
          for (let k = 1; k <= n; k++) {
            const x = x0 + dx * k / n, z = z0 + dz * k / n, h = groundAt(x, z);
            // (a STEP in the surface - a solid's 2 cm toe plate, a kerb: the ground jumps more than a slope would - breaks
            // the ribbon: a quad across it would be buried at its foot; the next quad starts on the far side)
            if (Math.abs(h - R.h) > 0.008 + 1.2 * L / n) { R.has = 1; R.lx = x; R.lz = z; }
            else lay(R, x, z, w, shade);
            R.h = h;
          }
        }
      }
    } else { R.has = 1; R.lx = rx; R.lz = rz; R.h = groundAt(rx, rz); }
  }
  /** a water drop at (x, y, z) moving (vx, vy, vz), mud 0 / 1, over the surface gy */
  function drop(x, y, z, vx, vy, vz, mud, gy) {
    const D = FX.splash, i = pi; pi = (pi + 1) % PUFFS;
    PT[i] = 0; PL[i] = D.life * (0.6 + Math.random() * 0.6); PK[i] = D.peak; PD[i] = 1; PG[i] = gy;
    PX[i] = x; PY[i] = y; PZ[i] = z; VX[i] = vx; VY[i] = vy; VZ[i] = vz;
    PR[i] = D.r0 + Math.random() * D.r1;
    C.set(mud > 0.5 ? D.mud : D.col); dust.instanceColor.setXYZ(i, C.r, C.g, C.b);
    dust.instanceColor.needsUpdate = true;
    S.drops++;
  }
  /** the splash from each wheel in a puddle, the wet tracks out of it (claude/bikepuddles) */
  function puddleFx(s, dt) {
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading), v = Math.sqrt(s.vx * s.vx + s.vz * s.vz), D = FX.splash;
    for (let i = 0; i < 2; i++) {
      const x = s.wheelPos[i * 2], z = s.wheelPos[i * 2 + 1], on = s.contact[i] && !s.crashed;
      const P = WP[i];
      if (!on) { P.has = 0; WIN[i] = 0; WX[i] = x; WZ[i] = z; continue; }
      wetAt(x, z, WQ);
      const inW = WQ.water > 0.5;
      const ddx = x - WX[i], ddz = z - WZ[i], run = Math.sqrt(ddx * ddx + ddz * ddz);
      WX[i] = x; WZ[i] = z;
      if (inW) {
        WW[i] = 1; WM[i] = WQ.mud; P.has = 0;
        if (v > D.vMin) {
          const gy = groundAt(x, z), k = Math.min(2, v / 4) * WQ.water;
          // the entry: the front wheel hitting the water throws a sheet both ways
          if (!WIN[i] && i === 0 && v > 2) {
            S.bursts++;
            for (let j = 0, n = Math.round(D.burst * v); j < n; j++) {
              const side = j & 1 ? 1 : -1, sp = (0.8 + Math.random() * 1.2) * Math.min(1.6, v / 4);
              drop(x + side * fz * 0.03, gy + 0.03, z - side * fx * 0.03, fx * v * 0.45 + side * fz * sp, (0.8 + Math.random() * 1.4) * Math.min(1.5, v / 4), fz * v * 0.45 - side * fx * sp, WQ.mud, gy);
            }
          }
          // rolling: the rear tyre throws a rooster tail back and up, the front a spray to both sides
          FS[4 + i] += dt * D.rate * k;
          while (FS[4 + i] >= 1) {
            FS[4 + i] -= 1;
            const r1 = Math.random() - 0.5, up = (1.0 + Math.random() * 1.4) * Math.min(1.6, v / 5 + 0.3);
            if (i === 1) drop(x - fx * 0.12, gy + 0.05, z - fz * 0.12, s.vx * 0.25 - fx * (0.4 + Math.random() * 0.6) + fz * r1 * 0.9, up, s.vz * 0.25 - fz * (0.4 + Math.random() * 0.6) - fx * r1 * 0.9, WQ.mud, gy);
            else { const side = r1 < 0 ? -1 : 1, sp = 0.4 + Math.random() * 0.8 * Math.min(1.5, v / 4); drop(x + side * fz * 0.03, gy + 0.03, z - side * fx * 0.03, s.vx * 0.55 + side * fz * sp, up * 0.7, s.vz * 0.55 - side * fx * sp, WQ.mud, gy); }
          }
        }
      } else {
        WW[i] *= Math.exp(-run / FX.wetRun);
        // the wet track: out of the water, while the tyre still carries some, not on grass (soaks in, nothing shows)
        if (WW[i] > FX.wetMin && WQ.water < 0.3 && s.surf[i] !== 3) penStep(P, x, z, FX.wWet, (WM[i] > 0.5 ? 4 : 2) + Math.min(0.999, WW[i]));
        else { P.has = 0; if (WW[i] <= FX.wetMin) WW[i] = 0; }
      }
      WIN[i] = inW ? 1 : 0;
    }
  }
  const sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  return {
    S, FX, marks, dust, alpha, uTime, uHead, pos, mk, posA, mkA, puffLife: PT, puffEnd: PL,
    get head() { return head; }, get seq() { return seq; }, get time() { return FS[0]; },
    /** the shader's opacity of quad q now, before the rim (its CPU twin, for the tests) */
    markAlpha(q) {
      const a = mk[q * 16], back = seq - mk[q * 16 + 1], z = mk[q * 16 + 2], ring = Math.min(1, Math.max(0, (MARKS - back) / FX.ringFade));
      if (z > 1.5) { const w = Math.min(1, Math.max(0, z - (z > 3.5 ? 4 : 2))); return FX.wetOpacity * w * (1 - sm(FX.wetFadeStart, FX.wetFadeEnd, FS[0] - a)) * ring; }
      return FX.opacity * (1 - sm(FX.fadeStart, FX.fadeEnd, FS[0] - a)) * ring;
    },
    /** quad q is a wet track */
    isWet(q) { return mk[q * 16 + 2] > 1.5; },
    /** the tyres' water (front, rear) */
    get wheelWater() { return WW; },
    corner,
    update(s, dt) {
      S.frames++;
      FS[0] += dt; uTime.value = FS[0];
      if (!S.on) { prevOk = false; R.has = 0; WP[0].has = 0; WP[1].has = 0; return; }
      const rx = s.wheelPos[2], rz = s.wheelPos[3], rear = s.contact[1] && !s.crashed;
      // (claude/bikeprops: the ground's kind sampled again once the rear moved 15 cm - the paint is smooth over ~0.5 m;
      // a sample a frame was most of the fx frame's young garbage: the paint's doubles across its calls)
      let kind;
      if (dustKind) {
        const ddx = rx - KS[0], ddz = rz - KS[1];
        if (ddx * ddx + ddz * ddz > 0.0225 || KS[2] < 0) { KS[0] = rx; KS[1] = rz; KS[2] = dustKind(rx, rz); }
        kind = KS[2];
      } else kind = kindOfSurf(s.surf[1]);
      const loose = kind >= 2;
      const down = rear && s.skid;
      // ---- marks: behind the locked rear wheel
      if (S.skids && down) penStep(R, rx, rz, loose ? FX.wLoose : FX.wHard, loose || s.surf[1] === 3 ? 1 : 0);
      else R.has = 0;
      // ---- (claude/bikepuddles) the puddles: the splash in the water, the wet tracks out of it
      if (S.puddles) puddleFx(s, dt);
      flushMarks();
      uHead.value = seq;
      // ---- dust
      const v = Math.hypot(s.vx, s.vz), fx = Math.sin(s.heading), fz = Math.cos(s.heading), vF = s.vx * fx + s.vz * fz;
      if (S.dust && kind > 0) {
        const D = FX.dust[kind], gy = groundAt(rx, rz);
        // (1) sliding
        if (down && v > 1.5) {
          FS[1] += dt * D.rate * Math.min(1.5, v / 5);
          while (FS[1] >= 1) {
            FS[1] -= 1;
            puff(kind, rx + (Math.random() - 0.5) * 0.2, gy + 0.1, rz + (Math.random() - 0.5) * 0.2,
              -s.vx * 0.15 + (Math.random() - 0.5) * 0.8 + s.slip * fz * 0.2, 0.4 + Math.random() * 0.5, -s.vz * 0.15 + (Math.random() - 0.5) * 0.8 - s.slip * fx * 0.2, 1, 1);
          }
        }
        // (2) a landing: a burst at both wheels with the impact (concrete: a third, faint)
        if (prevOk && prevAir && !s.air && (s.contact[0] || s.contact[1])) {
          const imp = -FS[2];
          if (imp > FX.landMin) {
            const n = Math.round(Math.min(10, Math.max(2, (imp - 1) * 3)) * (kind === 1 ? 0.3 : 1));
            S.landBursts++;
            for (let j = 0; j < n; j++) {
              const wi = j & 1, wx = s.wheelPos[wi * 2], wz = s.wheelPos[wi * 2 + 1], a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 0.9 * Math.min(1.5, imp / 3);
              puff(kind, wx + Math.cos(a) * 0.15, groundAt(wx, wz) + 0.08, wz + Math.sin(a) * 0.15, Math.cos(a) * sp + s.vx * 0.2, 0.25 + Math.random() * 0.4, Math.sin(a) * sp + s.vz * 0.2, 1.25, 1.5);
            }
          }
        }
        // (3) pedalling hard (a sprint off the line on dirt): roost thrown back off the rear tyre
        if (prevOk && rear && !s.skid && s.pedalling > 0.5 && vF > 0.3 && vF < 7) {
          const a = (vF - FS[3]) / Math.max(1e-4, dt);
          if (a > FX.roostAcc) {
            FS[1] += dt * D.rate * 0.4 * Math.min(1, a / 2.5);
            while (FS[1] >= 1) {
              FS[1] -= 1; S.roost++;
              puff(kind, rx - fx * 0.15 + (Math.random() - 0.5) * 0.15, gy + 0.08, rz - fz * 0.15 + (Math.random() - 0.5) * 0.15,
                -fx * (0.9 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.4, 0.35 + Math.random() * 0.45, -fz * (0.9 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.4, 0.8, 0.8);
            }
          }
        }
      }
      prevAir = s.air; FS[2] = s.vy; FS[3] = vF; prevOk = true;
      // ---- the puffs: grow, rise, slow, fade in over 12 % of their life and out over the rest
      let any = false;
      const drag = Math.exp(-2.5 * dt);
      for (let i = 0; i < PUFFS; i++) {
        if (PT[i] >= PL[i]) { if (alpha.array[i] !== 0) { alpha.array[i] = 0; dust.setMatrixAt(i, hide); any = true; } continue; }
        PT[i] += dt; any = true;
        const k = Math.min(1, PT[i] / PL[i]);
        if (PD[i]) {
          // a water drop: ballistic (a little air drag), gone when it falls back to the water / the ground
          const dd = 1 - 0.6 * dt;
          VX[i] *= dd; VZ[i] *= dd; VY[i] -= FX.splash.gravity * dt;
          PX[i] += VX[i] * dt; PY[i] += VY[i] * dt; PZ[i] += VZ[i] * dt;
          if (PY[i] < PG[i] && VY[i] < 0) PT[i] = PL[i];
          const dead = PT[i] >= PL[i], r = dead ? 0 : PR[i];
          alpha.array[i] = dead ? 0 : PK[i] * (1 - k * k);
          // (stretched along its fall: a streak at speed, a bead at the top of its arc)
          M.compose(Vp.set(PX[i], PY[i], PZ[i]), Q.identity(), Vs.set(r, r * (1 + Math.min(2, Math.abs(VY[i]) * 0.5)), r));
          dust.setMatrixAt(i, M);
          continue;
        }
        VX[i] *= drag; VZ[i] *= drag; VY[i] = VY[i] * drag + 0.15 * dt;
        PX[i] += VX[i] * dt; PY[i] += VY[i] * dt; PZ[i] += VZ[i] * dt;
        const dead = PT[i] >= PL[i], r = dead ? 0 : PR[i] * (0.7 + 1.6 * k);
        alpha.array[i] = dead ? 0 : PK[i] * Math.min(1, k / 0.12) * Math.pow(1 - k, 1.5);
        M.compose(Vp.set(PX[i], PY[i], PZ[i]), Q.identity(), Vs.set(r, r * 0.75, r));
        dust.setMatrixAt(i, M);
      }
      if (any) { dust.instanceMatrix.needsUpdate = true; alpha.needsUpdate = true; S.upDust += PUFFS * 68; }
    },
    clear() {
      for (let i = 0; i < MARKS * 4; i++) { mk[i * 4] = -1e9; mk[i * 4 + 1] = -1e9; }
      posA.clearUpdateRanges(); mkA.clearUpdateRanges(); mkA.needsUpdate = true;
      R.has = 0; WP[0].has = 0; WP[1].has = 0; WW[0] = 0; WW[1] = 0; pS = -1; pN = 0;
    },
  };
}
