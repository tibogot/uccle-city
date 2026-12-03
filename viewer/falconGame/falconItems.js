// THE LITTER AND THE BINS (claude/falconB3, rule docs/rules/falcon-cleanup.md; ?falconcleanup=0 = none). Owner
// 2026-12-02 (falcon round B): "clean-up runs: grab cans, bottles and wrappers and drop them into bins from the air, in
// timed rounds, with a score"; "a sausage snatched from the Christmas market at Place Saint-Job"; "one prey / item at a
// time; a held item makes you heavier".
// The pure state (no three, no DOM; tools/falconEatTest.mjs runs it headless):
//   ItemField     a fixed pool of items (cans, bottles, wrappers, the market's sausage): lying on the ground, held (the
//                 talons or the beak), falling, binned, gone. target() the one to swoop on (ahead, below, in range),
//                 near() one at the feet (the beak), drop() a let-go from the air: its fall PREDICTED once at the drop
//                 (the same integrator as the fall) at the height of each bin's opening; within the bin's CATCH CONE
//                 (BIN.catch0 + BIN.catchK x the drop height, at most BIN.catchMax m from the bin's centre) it is in: the
//                 fall is eased onto the bin's centre over its length and ends inside it (binned, onBin); else it falls
//                 to the ground and lies there (it can be picked up again)
//   predictFall   where a let-go now crosses a height (the HUD's aim point)
//   CleanupRound  a timed round: T s, a goal, the score (ITEM pts x the height bonus, SWISH, the streak)
//   placeLitter   where the litter lies: round the city's bins (data/furniture, the misses), the bike hoops, the
//                 squares, deterministic (a seed), every spot checked against the falcon's world by the caller
// No allocation per frame (the pool's typed arrays, one reused prediction object, events through counters / callbacks).

const Q = typeof location !== "undefined" ? location.search : "";
export const CLEANUP_OFF = /[?&]falconcleanup=0(&|$)/.test(Q);

/** the kinds: id (the pool / the drawn shape), mass (kg added to the falcon), pts, beak (light enough for the beak),
 *  food (feeds the falcon / the eyases: the hold's food flag), label */
export const ITEM = {
  can: { id: 0, mass: 0.03, pts: 10, beak: true, label: "a can" },
  bottle: { id: 1, mass: 0.06, pts: 15, beak: false, label: "a bottle" },
  wrapper: { id: 2, mass: 0.01, pts: 5, beak: true, label: "a wrapper" },
  sausage: { id: 3, mass: 0.08, pts: 0, beak: true, food: true, label: "a sausage" },
};
export const KINDS = ["can", "bottle", "wrapper", "sausage"];
/** the bins (data/furniture bin_round 1.30 m, bin_column 1.26 m): the opening's height over the bin's foot, its radius;
 *  the catch cone: catch0 + catchK x the drop height over the opening, at most catchMax (m, from the bin's centre) */
export const BIN = { top: 1.05, r: 0.25, catch0: 0.75, catchK: 0.12, catchMax: 3.2 };
/** the swoop (F): an item on the ground within range m, within cone rad of the path, close m: any angle; the falcon at
 *  most maxBelow m over it and not under it by more than maxAbove; the beak: an item within pickR m of the feet */
export const GRAB = { range: 26, cone: 1.15, close: 7, maxBelow: 32, maxAbove: 1.5, pickR: 1.1, grip: 1.1, lockRange: 140 };
/** a round: T s, the goal and the number of items by round (the last one repeats), the height bonus thresholds (m) */
export const ROUND = { T: 150, goal: [5, 7, 9], items: [14, 16, 18], skyH: 15, skyH2: 40, streakT: 20 };
export const ST = { ground: 0, held: 1, falling: 2, binned: 3, gone: 4, off: 5 };
const G = 9.81, DRAG = 0.3, FALL_DT = 1 / 60;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ease3 = (s) => s * s * (3 - 2 * s);
// (no Math.hypot in the per-frame paths: V8 does not inline it and boxes every call's result: a heap number a call)
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

/** where a let-go from (x, y, z) at (vx, vy, vz) crosses the height Y (the fall's own integrator): out.x, out.z, out.t
 *  (s; Infinity when it never gets there within 8 s); no allocation */
export function predictFall(x, y, z, vx, vy, vz, Y, out) {
  const A = FA; A[0] = x; A[1] = y; A[2] = z; A[3] = vx; A[4] = vy; A[5] = vz; A[6] = Y;
  fallTo(A);
  out.x = A[7]; out.z = A[8]; out.t = A[9];
  return out;
}
// (the core works in a Float64Array, in and out: a double passed to a function V8 does not inline is boxed, and so is
// one stored on an object field, a heap number each; binFor runs it once a bin a frame). A[0..6] in, A[7..9] = x, z, t
const FA = new Float64Array(10);
function fallTo(A) {
  let x = A[0], y = A[1], z = A[2], vx = A[3], vy = A[4], vz = A[5], t = 0;
  const Y = A[6];
  A[7] = x; A[8] = z; A[9] = Infinity;
  if (y < Y) return;
  const k = Math.exp(-DRAG * FALL_DT);
  for (let n = 0; n < 480; n++) {
    const px = x, py = y, pz = z;
    vx *= k; vz *= k; vy = vy * k - G * FALL_DT;
    x += vx * FALL_DT; y += vy * FALL_DT; z += vz * FALL_DT; t += FALL_DT;
    if (y <= Y) { const s = (py - Y) / Math.max(py - y, 1e-9); A[7] = px + (x - px) * s; A[8] = pz + (z - pz) * s; A[9] = t - FALL_DT * (1 - s); return; }
  }
}

export class ItemField {
  constructor(N = 48) {
    this.N = N; this.n = 0;
    this.x = new Float64Array(N); this.y = new Float64Array(N); this.z = new Float64Array(N); this.yaw = new Float64Array(N);
    this.vx = new Float64Array(N); this.vy = new Float64Array(N); this.vz = new Float64Array(N); this.spin = new Float64Array(N);
    this.kind = new Uint8Array(N); this.state = new Uint8Array(N).fill(ST.off); this.gen = new Float64Array(N);
    // a fall into a bin: its bin, the correction (m) eased in over its length, the time it takes, the drop's height
    this.bin = new Int32Array(N).fill(-1); this.cx = new Float64Array(N); this.cz = new Float64Array(N); this.ft = new Float64Array(N); this.fT = new Float64Array(N);
    this.fh = new Float64Array(N); this.miss = new Float64Array(N);
    this.bins = [];                     // [{ x, y (the foot), z }]
    this.binned = 0; this.landed = 0; this.dirty = true;
    this.onBin = null;                  // (i, kind, bin, h, miss) on the frame it goes in
    this._p = { x: 0, z: 0, t: 0 }; this._fa = new Float64Array(10); this.missD = Infinity; this.dropH = 0;
    this._td = new Float64Array(1); this._td[0] = Infinity;   // target(): the distance of the one returned (td; a typed slot: a double on a field is boxed a store)
  }
  get td() { return this._td[0]; }
  clear() { this.n = 0; this.state.fill(ST.off); this.bin.fill(-1); this.dirty = true; }
  add(kind, x, y, z, yaw = 0) {
    if (this.n >= this.N) return -1;
    const i = this.n++;
    this.kind[i] = ITEM[kind] ? ITEM[kind].id : 0; this.state[i] = ST.ground; this.gen[i]++;
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.yaw[i] = yaw; this.vx[i] = this.vy[i] = this.vz[i] = 0; this.bin[i] = -1;
    this.dirty = true;
    return i;
  }
  kindName(i) { return KINDS[this.kind[i]] || "can"; }
  left() { let k = 0; for (let i = 0; i < this.n; i++) if (this.state[i] === ST.ground && this.kind[i] !== ITEM.sausage.id) k++; return k; }

  /** the item to swoop on: on the ground, within GRAB.lockRange m, nearest the view's direction (dx, dy, dz unit);
   *  this.td its distance; -1 none */
  target(fx, fy, fz, dx, dy, dz, cone = 0.6, food = true) {
    let best = -1, bs = Infinity;
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] !== ST.ground || (!food && this.kind[i] === ITEM.sausage.id)) continue;
      const ex = this.x[i] - fx, ey = this.y[i] - fy, ez = this.z[i] - fz;
      if (Math.abs(ex) > GRAB.lockRange || Math.abs(ez) > GRAB.lockRange) continue;
      const d = Math.sqrt(ex * ex + ey * ey + ez * ez);
      if (d > GRAB.lockRange || d < 0.3) continue;
      const c = (ex * dx + ey * dy + ez * dz) / d;
      const a = Math.acos(clamp(c, -1, 1));
      if (a > cone && d > GRAB.close * 2) continue;
      const s = a * 40 + d;                  // (nearest the view's centre first, then the nearest)
      if (s < bs) { bs = s; best = i; }
    }
    this._td[0] = best >= 0 ? len3(this.x[best] - fx, this.y[best] - fy, this.z[best] - fz) : Infinity;
    return best;
  }
  /** item i in the swoop window for a falcon at p flying v (V its speed): in range, ahead, not under the falcon by more
   *  than maxAbove, at most maxBelow under it */
  inWindow(i, px, py, pz, vx, vy, vz, V) {
    if (i < 0 || this.state[i] !== ST.ground) return false;
    const ex = this.x[i] - px, ey = this.y[i] - py, ez = this.z[i] - pz, d = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (d > GRAB.range || ey > GRAB.maxAbove || -ey > GRAB.maxBelow) return false;
    if (d < GRAB.close) return true;
    const c = (ex * vx + ey * vy + ez * vz) / (d * Math.max(V, 0.1));
    return Math.acos(clamp(c, -1, 1)) < GRAB.cone;
  }
  /** an item on the ground within GRAB.pickR m of (x, y, z) (the feet): its index, -1 none */
  near(x, y, z, r = GRAB.pickR) {
    let best = -1, bd = r;
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] !== ST.ground) continue;
      const d = len3(this.x[i] - x, (this.y[i] - y) * 0.5, this.z[i] - z);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  hold(i) { if (i >= 0 && i < this.n) { this.state[i] = ST.held; this.dirty = true; } }
  /** the held item at (x, y, z) (the talons / the beak, the glue's per frame) */
  carry(i, x, y, z, yaw) { this.x[i] = x; this.y[i] = y; this.z[i] = z; this.yaw[i] = yaw; }
  /** gone for good (eaten, fed to the eyases) */
  gone(i) { if (i >= 0 && i < this.n) { this.state[i] = ST.gone; this.dirty = true; } }

  /** the bin whose catch cone takes a let-go now (-1 none); out.x / out.z where it crosses that bin's opening, out.t,
   *  this.missD the distance from the bin's centre there, this.dropH the height over the opening */
  binFor(x, y, z, vx, vy, vz) {
    let best = -1, bm = Infinity, bt = 0, bx = 0, bz = 0, bh = 0;
    const P = this._p;
    for (let b = 0; b < this.bins.length; b++) {
      const B = this.bins[b], top = B.y + BIN.top;
      if (Math.abs(B.x - x) > 200 || Math.abs(B.z - z) > 200 || y < top) continue;
      const A = this._fa; A[0] = x; A[1] = y; A[2] = z; A[3] = vx; A[4] = vy; A[5] = vz; A[6] = top;
      fallTo(A);
      if (A[9] === Infinity) continue;
      const m = len3(A[7] - B.x, 0, A[8] - B.z), h = y - top, R = Math.min(BIN.catchMax, BIN.catch0 + BIN.catchK * h);
      if (m < R && m < bm) { bm = m; best = b; bt = A[9]; bx = A[7]; bz = A[8]; bh = h; }
    }
    P.x = bx; P.z = bz; P.t = bt; this.missD = bm; this.dropH = bh;
    return best;
  }
  /** let item i go at (x, y, z) with (vx, vy, vz): into the bin whose cone takes it, else down to the ground; returns
   *  the bin (-1: none) */
  drop(i, x, y, z, vx, vy, vz) {
    if (i < 0 || i >= this.n) return -1;
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.state[i] = ST.falling; this.spin[i] = 4 + Math.abs(vx + vz) * 0.2; this.ft[i] = 0; this.dirty = true;
    const b = this.binFor(x, y, z, vx, vy, vz);
    this.bin[i] = b;
    if (b >= 0) { const B = this.bins[b], P = this._p; this.cx[i] = B.x - P.x; this.cz[i] = B.z - P.z; this.fT[i] = Math.max(P.t, 0.05); this.fh[i] = this.dropH; this.miss[i] = this.missD; }
    return b;
  }
  /** per frame: the falling items (floor(x, z, y): the solid under them); dt game s. True when something moved */
  step(dt, floor) {
    let moved = false;
    const k = Math.exp(-DRAG * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] !== ST.falling) continue;
      moved = true;
      // the bin's ease: the same fall plus the correction eased in over its length (a smoothstep: no kink at the start)
      if (this.bin[i] >= 0) {
        const T = this.fT[i], t0 = Math.min(1, this.ft[i] / T), t1 = Math.min(1, (this.ft[i] + dt) / T);
        const de = ease3(t1) - ease3(t0);
        this.x[i] += this.cx[i] * de; this.z[i] += this.cz[i] * de;
      }
      this.ft[i] += dt;
      this.vx[i] *= k; this.vz[i] *= k; this.vy[i] = this.vy[i] * k - G * dt;
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt;
      this.yaw[i] += this.spin[i] * dt;
      const b = this.bin[i];
      if (b >= 0) {
        const B = this.bins[b];
        if (this.y[i] <= B.y + BIN.top - 0.12) {
          this.state[i] = ST.binned; this.binned++; this.dirty = true;
          this.onBin?.(i, this.kindName(i), b, this.fh[i], this.miss[i]);
        }
        continue;
      }
      const fl = floor ? floor(this.x[i], this.z[i], this.y[i]) : 0;
      if (this.y[i] <= fl + 0.02) { this.y[i] = fl + 0.02; this.state[i] = ST.ground; this.landed++; this.vx[i] = this.vy[i] = this.vz[i] = 0; this.dirty = true; }
    }
    return moved;
  }
}

/** a timed clean-up round: T s, the goal (items in the bins), the score */
export class CleanupRound {
  constructor() { this.on = false; this.n = 0; this.t = 0; this.T = ROUND.T; this.goal = 5; this.binned = 0; this.score = 0; this.streak = 0; this.lastT = -1e9; this.result = ""; this.last = { pts: 0, labels: "" }; }
  start(n = 1, T = ROUND.T) {
    this.on = true; this.n = n; this.t = 0; this.T = T; this.goal = ROUND.goal[Math.min(n - 1, ROUND.goal.length - 1)];
    this.binned = 0; this.score = 0; this.streak = 0; this.lastT = -1e9; this.result = "";
  }
  get left() { return Math.max(0, this.T - this.t); }
  /** dt game s: "" running | "pass" (time up, the goal reached) | "fail" (time up, short of it) */
  tick(dt) {
    if (!this.on) return this.result;
    this.t += dt;
    if (this.t >= this.T) { this.on = false; this.result = this.binned >= this.goal ? "pass" : "fail"; }
    return this.result;
  }
  /** an item in a bin: its points (the kind x the height bonus, + SWISH within 0.35 m of the centre, + the streak) */
  add(kind, h, miss) {
    const base = ITEM[kind]?.pts ?? 5;
    let mul = 1, labels = "";
    if (h >= ROUND.skyH2) { mul = 2; labels = "SKY DROP x2"; } else if (h >= ROUND.skyH) { mul = 1.5; labels = "HIGH DROP x1.5"; }
    let pts = Math.round(base * mul);
    if (miss < 0.35) { pts += 5; labels += labels ? " · SWISH +5" : "SWISH +5"; }
    this.streak = this.t - this.lastT < ROUND.streakT ? this.streak + 1 : 1;
    if (this.streak >= 2) { pts += 5 * (this.streak - 1); labels += `${labels ? " · " : ""}STREAK ${this.streak}`; }
    this.lastT = this.t;
    if (this.on) { this.binned++; this.score += pts; }
    this.last.pts = pts; this.last.labels = labels;
    return pts;
  }
}

/** a small deterministic random (mulberry32) */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** where the litter lies: anchors [{ x, z, r0, r1, w }] (round the bins: the misses, the hoops, the squares), n items,
 *  ok(x, z) -> the ground's height there or null (the caller's check: open sky, the same level as the street), at least
 *  minGap m apart; kinds cans 45 %, bottles 25 %, wrappers 30 %. [{ kind, x, y, z, yaw }] */
export function placeLitter(anchors, n, seed, ok, minGap = 4) {
  const R = rng(seed), out = [];
  const W = anchors.reduce((s, a) => s + (a.w ?? 1), 0);
  for (let tries = 0; out.length < n && tries < n * 40; tries++) {
    let u = R() * W, A = anchors[0];
    for (const a of anchors) { u -= a.w ?? 1; if (u <= 0) { A = a; break; } }
    if (!A) break;
    const r = A.r0 + (A.r1 - A.r0) * Math.sqrt(R()), a = R() * Math.PI * 2;
    const x = A.x + Math.cos(a) * r, z = A.z + Math.sin(a) * r;
    if (out.some((p) => Math.hypot(p.x - x, p.z - z) < minGap)) continue;
    const y = ok(x, z);
    if (y == null) continue;
    const k = R();
    out.push({ kind: k < 0.45 ? "can" : k < 0.7 ? "bottle" : "wrapper", x, y, z, yaw: R() * Math.PI * 2 });
  }
  return out;
}
