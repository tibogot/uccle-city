// THE ALPHA (owner 2026-12-02: "the player's falcon leads a small flock of young falcons that follow it; when the player
// lands they land too, on nearby perches", "that would be funny"; rule docs/rules/falcon-alpha.md, gate row `falconalpha`).
// The pure part: ALPHA.n young falcons (the juvenile v2p plumage, drawn by alphaView.js) follow the player's tiercel.
//   fly       a loose wedge beside and a little behind the leader (each bird its own slot, wandering slowly: a young bird
//             drifts ahead and back), boids-like: the slot's pull, the leader's velocity, separation from each other and
//             from the leader; speed capped a little over the leader's, more when far (catch up, never a teleport);
//             cheap probes in the falcon's own world (CityGymWorld column: the drawn roofs, the church, the crowns): a
//             solid ahead -> climb over it (too tall: turn to the freer side), the slot itself kept over the roofs, a
//             step that would end inside a solid is undone (the bird climbs instead). The stoop is mimicked with a LAG:
//             the leader's fold is replayed from a short history, delayed per bird (0.2-0.8 s), and the wedge trails
//             along the dive. Hopelessly far (> ALPHA.far m) or out of view and far for ALPHA.lostT s: respawned OUT OF
//             SIGHT behind the camera, at the leader's velocity (then it catches up into view).
//   land      the leader perched: each bird picks a free perch within ALPHA.perchR m of it from the falcon's own perch
//             pool (CityGymWorld ledges: every one checked by perchOK to stand on a DRAWN top, rule falcon-land-drawn),
//             re-checked here (the column's floor at its point, noland), else a level drawn touch-down spot round the
//             leader (column noland 0 + perchOK), else it circles over the leader and tries again; an approach point
//             whose line to the perch is clear, then a Hermite final (the Land clip's flare), then it turns round to
//             face the perch's way and idles (head turns, preening, a wing stretch).
//   take-off  the leader flies: each perched bird launches after its own small delay (0.15-1.2 s), up and out.
// The young never hunt: no catch, no lock, they hold back from the leader's strike (its point) and never take an item.
// No allocation per frame: every bird's state in one Float64Array, the leader's history in a ring, one shared result.
// ?alpha=0: none of it (the menu option hidden); ?alpha=1: on whatever the menu says.

const QS = typeof location !== "undefined" ? location.search || "" : "";
export const ALPHA_OFF = /[?&]alpha=0(&|$)/.test(QS);
export const ALPHA_FORCE = /[?&]alpha=1(&|$)/.test(QS);

export const ALPHA = {
  n: 6,                    // the young (a constant; "maybe more later")
  sep: 3.4,                // m: two young keep this apart (separation)
  sepLeader: 3.8,          // m: from the leader
  radius: 30,              // m: the formation radius: beyond it a bird speeds up to catch up
  far: 170,                // m: beyond it a bird is respawned (out of sight)
  lost: 90, lostT: 3,      // m, s: out of view and this far for this long: respawned too
  K: 0.9,                  // 1/s: the slot's pull
  acc: 20,                 // m/s2: the steering's acceleration (x3 in a dive, x2 far)
  perchR: 24,              // m round the leader's perch: where the young land
  landMin: 1.3,            // m: never on top of the leader / each other
  approach: 5,             // m: the approach point out from the perch
  takeoff: [0.15, 1.2],    // s: the take-off delays after the leader's
  span: { life: 0.92, air: 1.8 },   // m: drawn span on the perch / in the air (the player's 1.0 / 2.0: the young a bit smaller)
  zoom: 1.8,               // the chase camera's distance x this while the young fly (the flanks in view; the wheel still sets it)
};

// the per-bird state (one Float64Array, STRIDE doubles a bird)
const PX = 0, PY = 1, PZ = 2, VX = 3, VY = 4, VZ = 5, HEAD = 6, GAM = 7, PHI = 8, FOLD = 9, FLAP = 10, BRAKE = 11, SPD = 12, SPAN = 13;
const SIDE = 14, BACK = 15, UP = 16, W1 = 17, W2 = 18, W3 = 19, P1 = 20, P2 = 21, P3 = 22, LAG = 23;
const T = 24, DELAY = 25, UNSEEN = 26, QX = 27, QY = 28, QZ = 29, QYAW = 30, AX = 31, AY = 32, AZ = 33;
const H0X = 34, H0Y = 35, H0Z = 36, H0VX = 37, H0VY = 38, H0VZ = 39, HT = 40, H1VX = 41, H1VZ = 42;
const YAW = 43, LOOK = 44, LOOKT = 45, LOOKW = 46, PECK = 47, PECKT = 48, EAT = 49, EATT = 50, AGL = 51, PSI = 52, BURST = 53, PICKT = 54, CIRC = 55, ALPHAQ = 56, PECKW = 57;
const STRIDE = 58;
/** the modes */
export const M = { fly: 0, approach: 1, land: 2, perch: 3, launch: 4, circle: 5 };
export const MODE_NAMES = ["fly", "approach", "land", "perch", "launch", "circle"];
const G = 9.81, HN = 96, HDT = 1 / 40;            // the leader's history: 96 samples every 25 ms (2.4 s)

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const ease = (x, t, r, dt) => x + (t - x) * (1 - Math.exp(-r * dt));

/** the leader as the flock reads it (one reused object: leaderFrom fills it from the game) */
export function makeLeader() {
  return { mode: "fly", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, V: 0, heading: 0, fold: 0, perchX: 0, perchY: 0, perchZ: 0, perchYaw: 0,
    striking: false, tx: 0, ty: 0, tz: 0, cam: false, cx: 0, cy: 0, cz: 0, cfx: 0, cfy: 0, cfz: -1, avoid: null };
}
/** the game's FalconGame (falconGame.js) -> the leader; camera: a three camera (its position and view direction) or null.
 *  The bird's FEET (the gym draws it by them; the current controller: its centre) */
export function leaderFrom(g, camera, L) {
  const f = g.f;
  L.mode = g.mode;
  L.x = g.pos.x; L.y = g.pos.y; L.z = g.pos.z;
  L.vx = f.vel.x; L.vy = f.vel.y; L.vz = f.vel.z; L.V = f.V; L.heading = f.heading; L.fold = f.fold || 0;
  if (g.mode === "perch" && g.perch) { L.perchX = g.perch.pos.x; L.perchY = g.perch.pos.y; L.perchZ = g.perch.pos.z; L.perchYaw = g.perch.yaw; }
  // (the strike / the swoop: its point, the young hold back from it)
  const sv = g.strikeView;
  L.striking = !!(g.sr?.on || g.sw?.on);
  if (L.striking && sv && sv.w > 0) { L.tx = sv.x; L.ty = sv.y; L.tz = sv.z; } else if (L.striking) { L.tx = g.pos.x; L.ty = g.pos.y; L.tz = g.pos.z; }
  if (camera) {
    const e = camera.matrixWorld.elements;
    L.cam = true; L.cx = e[12]; L.cy = e[13]; L.cz = e[14];
    const k = -1 / Math.max(1e-6, Math.sqrt(e[8] * e[8] + e[9] * e[9] + e[10] * e[10]));
    L.cfx = e[8] * k; L.cfy = e[9] * k; L.cfz = e[10] * k;
  } else L.cam = false;
  return L;
}

export class AlphaFlock {
  /** world: the falcon's perch world (CityGymWorld: column(x, z, y), ledges, perchOK); n: the young; seed: their draw */
  constructor(world, { n = ALPHA.n, seed = 7 } = {}) {
    this.world = world; this.n = n;
    this.S = new Float64Array(n * STRIDE);
    this.mode = new Uint8Array(n);
    this.kind = new Array(n).fill("");          // the perch's kind (written at a pick only: a string the pool holds already)
    this.hist = new Float32Array(HN * 2); this.hi = 0; this.hAcc = 0;
    this.seed = seed >>> 0 || 1;
    this.t = 0; this.active = false;
    this.leaderWas = "fly"; this.perchAt = { x: 1e9, y: 0, z: 1e9 };
    // (the self-test only: trust the pool's points without re-checking them, plus extra candidate points: an undrawn top)
    this.trust = false; this.extra = null;
    this.stats = { respawns: 0, picks: 0, spots: 0, circles: 0, blocked: 0, launches: 0, lands: 0, maxD: 0 };
    this._p = { x: 0, y: 0, z: 0 };
    this.R = new Float64Array(4);              // (scratch results: no double returned from a call, V8 boxes those)
    for (let i = 0; i < n; i++) this.slot(i);
  }
  rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  /** bird i's slot in the wedge (side + right, back + behind, up), its wander and its stoop lag */
  slot(i) {
    const S = this.S, o = i * STRIDE, k = (i >> 1) + 1, sg = i & 1 ? 1 : -1;
    // (abreast and a little behind: the chase camera, ~5-7 m behind the leader, keeps the inner pairs in view; the outer
    // pair comes and goes with the wander)
    S[o + SIDE] = sg * (2.6 + 1.6 * k + this.rnd() * 0.5);
    S[o + BACK] = -1.2 + 1.5 * k + this.rnd() * 0.8;
    S[o + UP] = (this.rnd() - 0.5) * 2.4 + (k === 2 ? 0.8 : 0);
    S[o + W1] = 0.11 + this.rnd() * 0.09; S[o + W2] = 0.07 + this.rnd() * 0.07; S[o + W3] = 0.13 + this.rnd() * 0.1;
    S[o + P1] = this.rnd() * 6.283; S[o + P2] = this.rnd() * 6.283; S[o + P3] = this.rnd() * 6.283;
    S[o + LAG] = 0.2 + 0.09 * i + this.rnd() * 0.25;
    S[o + BURST] = this.rnd() * 4; S[o + ALPHAQ] = 0.06;
  }
  i(k, f) { return this.S[k * STRIDE + f]; }
  /** bird k's feet position into out ({x, y, z}) */
  pos(k, out = this._p) { const o = k * STRIDE, S = this.S; out.x = S[o + PX]; out.y = S[o + PY]; out.z = S[o + PZ]; return out; }
  modeOf(k) { return MODE_NAMES[this.mode[k]]; }

  // -------------------------------------------------------------------------------------------- start / stop
  /** on: every bird respawned out of sight round the leader (they join it); off: nothing runs */
  start(L) {
    this.active = true; this.t = 0; this.hi = 0; this.hAcc = 0; this.hist.fill(L.fold || 0);
    this.leaderWas = L.mode === "perch" ? "fly" : L.mode;
    for (let k = 0; k < this.n; k++) this.respawn(k, L, k);
  }
  stop() { this.active = false; }

  // -------------------------------------------------------------------------------------------- the frame
  /** dt (s, the game's time: the strike's slow motion slows the young too); L: the leader (leaderFrom) */
  step(dt, L) {
    if (!this.active || dt <= 0) return;
    this.t += dt;
    // the leader's fold history (the stoop replayed with each bird's lag)
    this.hAcc += dt;
    while (this.hAcc >= HDT) { this.hAcc -= HDT; this.hi = (this.hi + 1) % HN; this.hist[this.hi] = L.fold; }
    // the leader's mode changes: perched (the young land), flying again (they take off after it)
    const perched = L.mode === "perch";
    if (perched && this.leaderWas !== "perch") this.onLeaderPerch(L);
    else if (perched && Math.sqrt((L.perchX - this.perchAt.x) ** 2 + (L.perchZ - this.perchAt.z) ** 2) > ALPHA.perchR * 0.6) this.onLeaderPerch(L);   // (it walked / hopped on)
    if (!perched && this.leaderWas === "perch") this.onLeaderTakeoff(L);
    this.leaderWas = perched ? "perch" : L.mode;
    let maxD = 0;
    for (let k = 0; k < this.n; k++) {
      const m = this.mode[k];
      if (m === M.fly) this.fly(k, dt, L, null);
      else if (m === M.approach || m === M.circle) this.approach(k, dt, L);
      else if (m === M.land) this.land(k, dt, L);
      else if (m === M.perch) this.idle(k, dt, L);
      else if (m === M.launch) this.launch(k, dt, L);
      const o = k * STRIDE, S = this.S;
      const d = Math.sqrt((S[o + PX] - L.x) ** 2 + (S[o + PY] - L.y) ** 2 + (S[o + PZ] - L.z) ** 2);
      if (d > maxD) maxD = d;
      // a pick waiting (the leader perched, this bird still flying: staggered, a few a frame)
      if (perched && m === M.fly) { S[o + PICKT] -= dt; if (S[o + PICKT] <= 0) this.pick(k, L); }
    }
    this.stats.maxD = maxD;
  }

  /** the leader's fold lag s ago */
  foldAgo(lag) {
    const back = Math.min(HN - 1, Math.round(lag / HDT));
    return this.hist[(this.hi - back + HN) % HN];
  }

  /** FLY: toward the slot (or tgt: {x, y, z, v} for the approach / circle), the boids terms, the probes, the step */
  fly(k, dt, L, tgt) {
    const S = this.S, o = k * STRIDE, w = this.world;
    const px = S[o + PX], py = S[o + PY], pz = S[o + PZ];
    let vx = S[o + VX], vy = S[o + VY], vz = S[o + VZ];
    const t = this.t;
    let dvx, dvy, dvz, vmax, acc = ALPHA.acc, dive = 0;
    if (!tgt) {
      // the wedge in the leader's frame: forward along its path (the dive's too), right across its heading
      const LV = Math.max(L.V, 1e-3);
      let ux = L.vx / LV, uy = L.vy / LV, uz = L.vz / LV;
      if (L.V < 3) { ux = -Math.sin(L.heading); uy = 0; uz = -Math.cos(L.heading); }
      const rx = Math.cos(L.heading), rz = -Math.sin(L.heading);
      // the stoop with a lag: this bird's fold is the leader's LAG s ago; the wedge trails along the dive
      const fold = this.hist[(this.hi - Math.min(HN - 1, Math.round(S[o + LAG] / HDT)) + HN) % HN];
      dive = smooth(fold, 0.45, 0.85);
      const sc = clamp(L.V / 18, 0.8, 1.15) * (1 + 0.5 * dive);   // (kept inside the chase view at cruise)
      const side = (S[o + SIDE] + 1.2 * Math.sin(t * S[o + W1] * 6.283 + S[o + P1])) * sc * (1 - 0.45 * dive);
      const back = (S[o + BACK] + 2.6 * Math.sin(t * S[o + W2] * 6.283 + S[o + P2])) * sc + 3 * dive + (L.striking ? 14 : 0);
      const up = S[o + UP] + 1.1 * Math.sin(t * S[o + W3] * 6.283 + S[o + P3]) + (L.striking ? 4 : 0);
      // a slot in a solid (beside a low leader: a street between blocks): the wedge narrows toward the leader's own line
      // (a file down the street, each bird further back by its rank), and only then is the slot lifted over the roofs
      let sx = 0, sy = 0, sz = 0;
      for (let s = 0; s < 4; s++) {
        const nar = s === 0 ? 1 : s === 1 ? 0.6 : s === 2 ? 0.3 : 0, bk = back + (1 - nar) * (2 + 2.6 * k);
        sx = L.x - ux * bk + rx * side * nar; sy = L.y + 0.4 - uy * bk + up * nar; sz = L.z - uz * bk + rz * side * nar;
        if (w.column(sx, sz, sy).floor < sy - 1.5) break;
      }
      const cs = w.column(sx, sz, sy);
      if (cs.floor > sy - 1.5) sy = cs.floor + 2.5;
      // (a block between the bird and its slot: over it, then down)
      this.route(px, py, pz, sx, sy, sz, 2.5); sy = this.R[0];
      const dx = sx - px, dy = sy - py, dz = sz - pz, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const over = d > ALPHA.radius ? 1 : smooth(d, 8, ALPHA.radius);
      const K = ALPHA.K * (1 + over);
      dvx = L.vx + dx * K; dvy = L.vy + dy * K; dvz = L.vz + dz * K;
      vmax = Math.max(L.V * 1.18 + 5, 15) + over * (L.V * 0.35 + 12);
      acc *= 1 + 2 * dive + over;
    } else {
      // (the approach / the circle: straight to a point, at most tgt.v m/s, slower near it)
      this.route(px, py, pz, tgt.x, tgt.y, tgt.z, 1.5); const ty = this.R[0];
      const dx = tgt.x - px, dy = ty - py, dz = tgt.z - pz, d = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 1e-3);
      const v = Math.min(tgt.v, 2.5 + d * 1.1);
      dvx = dx / d * v; dvy = dy / d * v; dvz = dz / d * v; vmax = tgt.v;
    }
    // separation: each other young (flying), the leader
    const sep = ALPHA.sep;
    for (let j = 0; j < this.n; j++) {
      if (j === k || this.mode[j] === M.perch) continue;
      const q = j * STRIDE, ex = px - S[q + PX], ey = py - S[q + PY], ez = pz - S[q + PZ], e = Math.sqrt(ex * ex + ey * ey + ez * ez);
      if (e < sep && e > 1e-4) { const f = ((sep - e) * 4.5 + (e < 1.8 ? (1.8 - e) * 14 : 0)) / e; dvx += ex * f; dvy += ey * f * 0.6; dvz += ez * f; }
    }
    {
      const ex = px - L.x, ey = py - L.y, ez = pz - L.z, e = Math.sqrt(ex * ex + ey * ey + ez * ez), s = ALPHA.sepLeader;
      if (e < s && e > 1e-4) { const f = (s - e) * 3.5 / e; dvx += ex * f; dvy += ey * f * 0.6; dvz += ez * f; }
      // (the strike: well clear of its point; the young never take the leader's prey)
      if (L.striking) { const ax = px - L.tx, ay = py - L.ty, az = pz - L.tz, a = Math.sqrt(ax * ax + ay * ay + az * az); if (a < 14 && a > 1e-4) { const f = (14 - a) * 2.5 / a; dvx += ax * f; dvy += ay * f; dvz += az * f; } }
    }
    // the probes (one a frame per bird, cycling 0.5 / 1.0 / 1.8 s ahead): a solid ahead -> climb over it; too tall -> turn
    const V = Math.sqrt(vx * vx + vy * vy + vz * vz);
    const look = (((t * 60) | 0) + k) % 3, lt = look === 0 ? 0.5 : look === 1 ? 1.0 : 1.8;
    const ax = px + vx * lt, az = pz + vz * lt, ay = py + vy * lt * 0.5;
    const ca = w.column(ax, az, ay);
    const clear = tgt ? 1.2 : 2.5;
    if (ca.floor > ay - clear) {
      const need = ca.floor + clear + 0.5 - py;
      if (need > 9 && V > 2) {
        // (too tall to climb at once: the freer side, a quarter turn of the wanted velocity)
        const rx = -vz / V, rz = vx / V;
        const fl = w.column(px + rx * 6 + vx * 0.6, pz + rz * 6 + vz * 0.6, py).floor, fr = w.column(px - rx * 6 + vx * 0.6, pz - rz * 6 + vz * 0.6, py).floor;
        const sgn = fl < fr ? 1 : -1;
        dvx += rx * sgn * V * 0.9 - vx * 0.4; dvz += rz * sgn * V * 0.9 - vz * 0.4;
      }
      dvy = Math.max(dvy, Math.min(12, need * 2.2 + 1.5));
      this.stats.blocked++;
    }
    // the ground / roof under it (the feet over the floor, more in fast flight)
    const c0 = w.column(px, pz, py + 0.3);
    const agl = py - c0.floor;
    S[o + AGL] = agl;
    const low = tgt ? 0.8 : 2 + clamp(V / 10, 0, 3);
    if (agl < low) dvy = Math.max(dvy, (low - agl) * 3);
    // the step: the velocity toward the wanted one at the acceleration, capped speed
    let ex = dvx - vx, ey = dvy - vy, ez = dvz - vz, e = Math.sqrt(ex * ex + ey * ey + ez * ez);
    const am = acc * dt;
    if (e > am) { const f = am / e; ex *= f; ey *= f; ez *= f; }
    vx += ex; vy += ey; vz += ez;
    const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (sp > vmax) { const f = vmax / sp; vx *= f; vy *= f; vz *= f; }
    let nx = px + vx * dt, ny = py + vy * dt, nz = pz + vz * dt;
    // never inside a solid: a step ending in one (the body 0.3 m over the feet) is undone, the bird climbs instead
    if (!this.free(nx, ny, nz)) {
      // the step ends in a solid: slide along it (x alone, z alone), else climb (or, under a ceiling, sink) in place
      this.stats.blocked++;
      if (this.free(nx, ny, pz)) { nz = pz; vz *= 0.2; }
      else if (this.free(px, ny, nz)) { nx = px; vx *= 0.2; }
      else {
        const roofed = w.column(px, pz, py + 0.3).floor <= py + 0.02;
        nx = px; nz = pz; vx *= 0.3; vz *= 0.3;
        if (roofed && w.column(px, pz, py + 0.3).ceil < py + 0.7) { vy = Math.min(vy, -1); ny = py - 0.05; }
        else { vy = Math.max(vy, 3); ny = py + vy * dt; if (!this.free(nx, ny, nz)) { const f2 = w.column(nx, nz, ny + 0.3).floor; if (f2 > ny + 0.02) ny = f2 + 0.05; } }
      }
    }
    S[o + PX] = nx; S[o + PY] = ny; S[o + PZ] = nz; S[o + VX] = vx; S[o + VY] = vy; S[o + VZ] = vz;
    this.attitude(k, dt, vx, vy, vz, tgt ? 0 : dive, ey / Math.max(dt, 1e-4));
    if (!tgt) this.lost(k, dt, L);
  }
  /** free air for the body at feet (x, y, z): the solid's top under the body point, no ceiling within 0.7 m */
  free(x, y, z) { const c = this.world.column(x, z, y + 0.3); return c.floor <= y + 0.02 && c.ceil >= y + 0.7; }
  /** the way to (tx, ty, tz) over what stands between: the line sampled at a third and two thirds; a solid within
   *  `clear` m of it -> the target raised over it (until the bird is within 5 m of it across), else ty */
  route(px, py, pz, tx, ty, tz, clear) {      // (the result in this.R[0]: a double returned from a call is boxed)
    const hx = tx - px, hz = tz - pz;
    const R = this.R;
    R[0] = ty;
    if (hx * hx + hz * hz < 25) return;
    const w = this.world;
    let top = -Infinity;
    for (let s = 1; s <= 2; s++) {
      const u = s / 3, qy = py + (ty - py) * u, f = w.column(px + hx * u, pz + hz * u, qy).floor;
      if (f > qy - clear && f > top) top = f;
    }
    if (top > -Infinity && top + clear + 1 > ty) R[0] = top + clear + 1;
  }
  /** the drawn attitude from the motion: heading, path angle, bank (the turn rate), fold (the lagged stoop), wingbeats */
  attitude(k, dt, vx, vy, vz, dive, ay) {
    const S = this.S, o = k * STRIDE;
    const h = Math.sqrt(vx * vx + vz * vz), V = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (h > 0.4) {
      const hd = Math.atan2(-vx, -vz), rate = wrap(hd - S[o + HEAD]) / Math.max(dt, 1e-4);
      S[o + HEAD] = hd;
      S[o + PHI] = ease(S[o + PHI], clamp(-Math.atan(V * rate / G), -1.0, 1.0), 4, dt);
    } else S[o + PHI] = ease(S[o + PHI], 0, 4, dt);
    S[o + GAM] = ease(S[o + GAM], Math.atan2(vy, Math.max(h, 0.5)), 8, dt);
    S[o + SPD] = V;
    S[o + FOLD] = ease(S[o + FOLD], dive * 0.95, dive > S[o + FOLD] ? 5 : 3.5, dt);
    // wingbeats: slow, climbing or speeding up; else flap-glide bursts of ~1.2 s every ~4 s (each bird its own phase)
    S[o + BURST] += dt;
    const burst = (S[o + BURST] % 4.2) < 1.2 ? 0.55 : 0;
    const want = dive > 0.3 ? 0 : clamp(Math.max(burst, (13 - V) / 5, vy / 4, ay / 10), 0, 1);
    S[o + FLAP] = ease(S[o + FLAP], want, 6, dt);
    S[o + BRAKE] = ease(S[o + BRAKE], 0, 4, dt);
    // the drawn span: life size by the roofs, the readable size up high (as the player's, falconGame.js after)
    const sp = ALPHA.span, agl = S[o + AGL];
    S[o + SPAN] = ease(S[o + SPAN] || sp.air, sp.life + (sp.air - sp.life) * smooth(agl, 6, 30), 2.5, dt);
  }
  /** far / out of view too long: respawned out of sight */
  lost(k, dt, L) {
    const S = this.S, o = k * STRIDE;
    const dx = S[o + PX] - L.x, dy = S[o + PY] - L.y, dz = S[o + PZ] - L.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const seen = this.seen(S[o + PX], S[o + PY], S[o + PZ], L);
    S[o + UNSEEN] = seen ? 0 : S[o + UNSEEN] + dt;
    if (d > ALPHA.far || (d > ALPHA.lost && S[o + UNSEEN] > ALPHA.lostT)) this.respawn(k, L, 0);
  }
  /** in the camera's view cone (60 deg round its axis) */
  seen(x, y, z, L) {
    if (!L.cam) return true;
    const dx = x - L.cx, dy = y - L.cy, dz = z - L.cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    return d < 1e-3 || (dx * L.cfx + dy * L.cfy + dz * L.cfz) / d > 0.5;
  }
  /** OUT OF SIGHT: behind the camera (or behind the leader without one), beside its slot side, in free air, at the
   *  leader's velocity; n: the stagger (the start puts them a little apart) */
  respawn(k, L, n) {
    const S = this.S, o = k * STRIDE, w = this.world;
    let bx, bz;
    if (L.cam) { const h = Math.sqrt(L.cfx * L.cfx + L.cfz * L.cfz) || 1; bx = L.cfx / h; bz = L.cfz / h; } else { bx = -Math.sin(L.heading); bz = -Math.cos(L.heading); }
    const ox = L.cam ? L.cx : L.x, oy = L.cam ? L.cy : L.y, oz = L.cam ? L.cz : L.z;
    const side = S[o + SIDE];
    let x = 0, y = 0, z = 0, ok = false;
    for (let a = 0; a < 6 && !ok; a++) {
      const back = 10 + 3 * n + a * 6, sd = side * (1 + a * 0.3);
      x = ox - bx * back - bz * sd; z = oz - bz * back + bx * sd;
      const c = w.column(x, z, oy + 2);
      y = Math.max(oy + 1 + a * 3, c.floor + 4);
      const c2 = w.column(x, z, y);
      ok = c2.floor < y - 3 && c2.ceil > y + 3 && !(L.cam && this.seen(x, y, z, L));
    }
    if (!ok) { const c = w.column(x, z, oy + 40); y = Math.max(oy + 25, c.floor + 12); }
    S[o + PX] = x; S[o + PY] = y; S[o + PZ] = z;
    S[o + VX] = L.vx; S[o + VY] = Math.max(L.vy, 0); S[o + VZ] = L.vz;
    S[o + HEAD] = L.heading; S[o + GAM] = 0; S[o + PHI] = 0; S[o + FOLD] = 0; S[o + FLAP] = 0.5; S[o + UNSEEN] = 0;
    S[o + SPAN] = ALPHA.span.air; S[o + AGL] = 30;
    this.mode[k] = M.fly; S[o + PICKT] = 0.3 + 0.25 * k;
    this.stats.respawns++;
  }

  // -------------------------------------------------------------------------------------------- landing
  onLeaderPerch(L) {
    this.perchAt.x = L.perchX; this.perchAt.y = L.perchY; this.perchAt.z = L.perchZ;
    const S = this.S;
    for (let k = 0; k < this.n; k++) {
      const o = k * STRIDE, m = this.mode[k];
      // (perched already near the new perch: stays; else a new pick, staggered by its distance)
      if (m === M.perch && Math.sqrt((S[o + QX] - L.perchX) ** 2 + (S[o + QZ] - L.perchZ) ** 2) < ALPHA.perchR + 4) continue;
      if (m === M.perch || m === M.launch) { this.mode[k] = M.launch; S[o + T] = 0; S[o + DELAY] = -1; }
      else this.mode[k] = M.fly;
      S[o + PICKT] = 0.05 + 0.12 * k + this.rnd() * 0.2;
    }
  }
  onLeaderTakeoff(L) {
    const S = this.S, d = ALPHA.takeoff;
    for (let k = 0; k < this.n; k++) {
      const o = k * STRIDE, m = this.mode[k];
      if (m === M.perch) { S[o + DELAY] = d[0] + (d[1] - d[0]) * (0.15 * k / Math.max(1, this.n - 1) + 0.85 * this.rnd()); continue; }
      if (m === M.approach || m === M.circle || m === M.land) this.mode[k] = M.fly;
    }
  }
  /** is (x, y, z) taken: the leader's perch or another young's perch / pick within landMin */
  taken(k, x, y, z, L) {
    const m2 = ALPHA.landMin * ALPHA.landMin;
    if ((x - L.perchX) ** 2 + (z - L.perchZ) ** 2 + ((y - L.perchY) * 0.5) ** 2 < m2) return true;
    const S = this.S;
    for (let j = 0; j < this.n; j++) {
      if (j === k) continue;
      const mj = this.mode[j];
      if (mj !== M.approach && mj !== M.land && mj !== M.perch) continue;
      const q = j * STRIDE;
      if ((x - S[q + QX]) ** 2 + (z - S[q + QZ]) ** 2 + ((y - S[q + QY]) * 0.5) ** 2 < m2) return true;
    }
    return false;
  }
  /** a point the young may stand on: the drawn top there (the falcon world's column: its floor within 4 cm, not noland 2;
   *  a pad (a sill, a railing, a lamp, a church point) is its own drawn piece: the pool's perchOK checked it) */
  standOK(x, y, z, pad) {
    if (this.trust) return true;
    const c = this.world.column(x, z, y + 0.3);
    if (c.noland === 2 && !pad) return false;
    if (!pad && Math.abs(c.floor - y) > 0.04) return false;
    if (pad && c.floor > y + 0.05) return false;
    return c.ceil > y + 0.7;
  }
  /** a clear approach to (x, y, z): from the point dist out along (dx, dz), up h; the line sampled */
  clearTo(x, y, z, dx, dz, dist, h) {
    const w = this.world, Ax = x + dx * dist, Ay = y + h, Az = z + dz * dist;
    const cA = w.column(Ax, Az, Ay);
    if (cA.floor > Ay - 1.2 || cA.ceil < Ay + 1) return false;
    for (let s = 1; s <= 6; s++) {
      const u = s / 7, qx = Ax + (x - Ax) * u, qy = Ay + (y + 0.35 - Ay) * u, qz = Az + (z - Az) * u;
      const c = w.column(qx, qz, qy);
      if (c.floor > qy - 0.12 || c.ceil < qy + 0.3) return false;
    }
    return true;
  }
  /** PICK: the best free perch within perchR of the leader's (the pool, then a drawn spot), its approach; else circle */
  pick(k, L) {
    const S = this.S, o = k * STRIDE, w = this.world, R = ALPHA.perchR;
    let best = -1, bs = Infinity, bx = 0, by = 0, bz = 0, byaw = 0, bdx = 0, bdz = 0, bkind = "";
    const tryPt = (x, y, z, yaw, kind, pad, score) => {
      if (score >= bs || this.taken(k, x, y, z, L) || !this.standOK(x, y, z, pad)) return;
      // the approach: behind the facing (arriving along it), then out sideways, then 8 ways round, then from above
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      for (let a = 0; a < 10; a++) {
        let dx, dz, h = 2.2;
        if (a === 0) { dx = -fx; dz = -fz; } else if (a === 1) { dx = -fz; dz = fx; } else if (a === 2) { dx = fz; dz = -fx; } else if (a === 3) { dx = fx; dz = fz; }
        else if (a < 9) { const an = yaw + (a - 4) * 1.571 + 0.785; dx = -Math.sin(an); dz = -Math.cos(an); } else { dx = 0; dz = 0; h = 5; }
        if (this.clearTo(x, y, z, dx, dz, ALPHA.approach, h)) { best = 1; bs = score; bx = x; by = y; bz = z; byaw = yaw; bdx = dx; bdz = dz; bkind = kind; return; }
      }
    };
    // (1) the falcon's perch pool (each checked to stand on a drawn top: cityGymWorld.js perchOK, rule falcon-land-drawn)
    const P = w.ledges || [];
    for (let q = 0; q < P.length; q++) {
      const l = P[q];
      if (l.k === 6 || l.x > 1e8) continue;                         // (not the eyrie: the female's; an unused slot)
      const d = Math.sqrt((l.x - L.perchX) ** 2 + (l.z - L.perchZ) ** 2);
      if (d > R) continue;
      const dy = Math.abs(l.y - L.perchY);
      if (dy > 12) continue;
      const pad = l.k >= 1 && l.k <= 6;
      tryPt(l.x, l.y, l.z, l.yaw, l.kind, pad, d + dy * 0.6 + (l.k === 4 ? 4 : 0) + this.rnd() * 4);
    }
    const X = this.extra;                                            // (the self-test's: an unchecked point)
    if (X) for (let q = 0; q < X.length; q++) tryPt(X[q].x, X[q].y, X[q].z, X[q].yaw || 0, X[q].kind || "extra", false, X[q].score ?? -1);
    // (2) a level drawn spot round the leader (a flat roof, the street): the falcon world's touch-down rule
    if (best < 0) {
      const a0 = this.rnd() * 6.283;
      for (let r = 3; r <= 15 && best < 0; r += 3) for (let a = 0; a < 10 && best < 0; a++) {
        const an = a0 + a * 0.628 + r * 0.31, x = L.perchX + Math.cos(an) * r, z = L.perchZ + Math.sin(an) * r;
        const c = w.column(x, z, L.perchY + 3), h = c.floor;
        if (h > L.perchY + 3 || Math.abs(h - L.perchY) > 8 || c.noland !== 0 || c.ceil < h + 2) continue;
        let flat = true;
        for (let e = 0; e < 4 && flat; e++) { const ex = e === 0 ? 0.3 : e === 1 ? -0.3 : 0, ez = e === 2 ? 0.3 : e === 3 ? -0.3 : 0; const ce = w.column(x + ex, z + ez, h + 0.5); if (Math.abs(ce.floor - h) > 0.04 || ce.noland !== 0) flat = false; }
        const yaw = Math.atan2(-(x - L.perchX), -(z - L.perchZ)) + Math.PI;           // (facing the leader)
        if (!flat || (w.perchOK && !w.perchOK(x, h, z, yaw, 0))) continue;
        tryPt(x, h, z, yaw, "spot", false, r + 20);
      }
      if (best >= 0) this.stats.spots++;
    }
    if (best < 0) {
      // nowhere: circle over the leader, try again in 2.5 s
      this.mode[k] = M.circle; S[o + T] = 0; S[o + PICKT] = 2.5; S[o + CIRC] = this.rnd() * 6.283;
      this.stats.circles++;
      return false;
    }
    S[o + QX] = bx; S[o + QY] = by; S[o + QZ] = bz; S[o + QYAW] = byaw; this.kind[k] = bkind;
    const h = bdx === 0 && bdz === 0 ? 5 : 2.2;
    S[o + AX] = bx + bdx * ALPHA.approach; S[o + AY] = by + h; S[o + AZ] = bz + bdz * ALPHA.approach;
    this.mode[k] = M.approach; S[o + T] = 0;
    this.stats.picks++;
    return true;
  }
  /** APPROACH (to the approach point, then the final) / CIRCLE (over the leader, a new pick when its timer runs out) */
  approach(k, dt, L) {
    const S = this.S, o = k * STRIDE, tg = (this._tg ??= { x: 0, y: 0, z: 0, v: 0 });
    S[o + T] += dt;
    if (this.mode[k] === M.circle) {
      if (L.mode !== "perch") { this.mode[k] = M.fly; return this.fly(k, dt, L, null); }
      S[o + CIRC] += dt * 0.32;
      const r = 13 + 3 * (k % 3), a = S[o + CIRC];
      tg.x = L.perchX + Math.cos(a) * r; tg.z = L.perchZ + Math.sin(a) * r; tg.y = L.perchY + 9 + 2 * (k % 2); tg.v = 10;
      this.fly(k, dt, L, tg);
      S[o + PICKT] -= dt;
      if (S[o + PICKT] <= 0) this.pick(k, L);
      return;
    }
    tg.x = S[o + AX]; tg.y = S[o + AY]; tg.z = S[o + AZ]; tg.v = 11;
    this.fly(k, dt, L, tg);
    const d = Math.sqrt((S[o + AX] - S[o + PX]) ** 2 + (S[o + AY] - S[o + PY]) ** 2 + (S[o + AZ] - S[o + PZ]) ** 2);
    if (d < 2.2 || (S[o + T] > 7 && d < 8)) this.beginLand(k);
    else if (S[o + T] > 12) { this.mode[k] = M.fly; S[o + PICKT] = 0.3; }        // (stuck on the way: a new pick from here)
  }
  /** the final: a Hermite from here (its velocity) to the perch, arriving slow along the approach's line */
  beginLand(k) {
    const S = this.S, o = k * STRIDE;
    S[o + H0X] = S[o + PX]; S[o + H0Y] = S[o + PY]; S[o + H0Z] = S[o + PZ];
    // (the start velocity capped, never steeply down: the curve does not sag under the approach line into a wall)
    const V0 = Math.sqrt((S[o + VX]) ** 2 + (S[o + VY]) ** 2 + (S[o + VZ]) ** 2), c0 = V0 > 6 ? 6 / V0 : 1;
    S[o + H0VX] = S[o + VX] * c0; S[o + H0VY] = Math.max(S[o + VY] * c0, -1.2); S[o + H0VZ] = S[o + VZ] * c0;
    const dx = S[o + QX] - S[o + PX], dz = S[o + QZ] - S[o + PZ], h = Math.max(Math.sqrt(dx * dx + dz * dz), 1e-3);
    S[o + H1VX] = dx / h * 0.7; S[o + H1VZ] = dz / h * 0.7;
    const d = Math.sqrt(dx * dx + (S[o + QY] - S[o + PY]) ** 2 + dz * dz), V = Math.sqrt((S[o + VX]) ** 2 + (S[o + VY]) ** 2 + (S[o + VZ]) ** 2);
    S[o + HT] = clamp(d / Math.max(V * 0.6, 3.5), 0.9, 2.2);
    S[o + T] = 0;
    this.mode[k] = M.land;
  }
  land(k, dt, L) {
    const S = this.S, o = k * STRIDE;
    S[o + T] += dt;
    const Tt = S[o + HT], s = clamp(S[o + T] / Tt, 0, 1), s2 = s * s, s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
    const d00 = (6 * s2 - 6 * s) / Tt, d10 = 3 * s2 - 4 * s + 1, d01 = (-6 * s2 + 6 * s) / Tt, d11 = 3 * s2 - 2 * s;
    const v1y = -0.4;
    const px = h00 * S[o + H0X] + h10 * Tt * S[o + H0VX] + h01 * S[o + QX] + h11 * Tt * S[o + H1VX];
    const py = h00 * S[o + H0Y] + h10 * Tt * S[o + H0VY] + h01 * S[o + QY] + h11 * Tt * v1y;
    const pz = h00 * S[o + H0Z] + h10 * Tt * S[o + H0VZ] + h01 * S[o + QZ] + h11 * Tt * S[o + H1VZ];
    const vx = d00 * S[o + H0X] + d10 * S[o + H0VX] + d01 * S[o + QX] + d11 * S[o + H1VX];
    const vy = d00 * S[o + H0Y] + d10 * S[o + H0VY] + d01 * S[o + QY] + d11 * v1y;
    const vz = d00 * S[o + H0Z] + d10 * S[o + H0VZ] + d01 * S[o + QZ] + d11 * S[o + H1VZ];
    // (never inside a solid on the way: over its top instead; the last 10 % is the perch's own top)
    let y = py;
    if (s < 0.9) { const f = this.world.column(px, pz, py + 0.3).floor; if (f > py + 0.02) { y = f + 0.02; this.stats.blocked++; } }
    S[o + PX] = px; S[o + PY] = y; S[o + PZ] = pz; S[o + VX] = vx; S[o + VY] = vy; S[o + VZ] = vz;
    S[o + AGL] = Math.max(0, y - S[o + QY]);
    this.attitude(k, dt, vx, vy, vz, 0, 0);
    S[o + FLAP] = ease(S[o + FLAP], 0.6, 6, dt); S[o + BRAKE] = ease(S[o + BRAKE], 1, 6, dt);
    if (s >= 1) {
      // perched: on the point, the body turned from the arrival toward the perch's way (turns round on the spot)
      this.mode[k] = M.perch; S[o + T] = 0;
      S[o + PX] = S[o + QX]; S[o + PY] = S[o + QY]; S[o + PZ] = S[o + QZ]; S[o + VX] = 0; S[o + VY] = 0; S[o + VZ] = 0; S[o + SPD] = 0;
      S[o + YAW] = S[o + HEAD]; S[o + LOOKT] = 1 + this.rnd() * 2; S[o + PECKT] = 4 + this.rnd() * 8; S[o + EATT] = 10 + this.rnd() * 20;
      S[o + DELAY] = -1; S[o + PHI] = 0; S[o + GAM] = 0; S[o + FOLD] = 0;
      this.stats.lands++;
    }
  }
  /** PERCHED: the turn round to the perch's way, the idles (head turns, preening, a wing stretch), the take-off after
   *  its delay once the leader flies */
  idle(k, dt, L) {
    const S = this.S, o = k * STRIDE;
    S[o + T] += dt;
    S[o + YAW] += wrap(S[o + QYAW] - S[o + YAW]) * (1 - Math.exp(-3.5 * dt));
    S[o + SPAN] = ease(S[o + SPAN], ALPHA.span.life, 3, dt);
    S[o + FLAP] = ease(S[o + FLAP], 0, 6, dt); S[o + BRAKE] = ease(S[o + BRAKE], 0, 5, dt);
    // look round: a quick head turn, held a moment
    S[o + LOOKT] -= dt;
    if (S[o + LOOKT] <= 0) { S[o + LOOKW] = (this.rnd() - 0.5) * 1.8; S[o + LOOKT] = 0.8 + this.rnd() * 2.6; }
    // preen: the head down and round to the shoulder for ~2 s
    S[o + PECKT] -= dt;
    let peck = 0;
    if (S[o + PECKT] < 0) { peck = 0.55; S[o + LOOKW] = S[o + PECKW] || 1.6; if (S[o + PECKT] < -2) { S[o + PECKT] = 6 + this.rnd() * 9; S[o + PECKW] = this.rnd() < 0.5 ? 1.7 : -1.7; } }
    S[o + PECK] = ease(S[o + PECK], peck, 8, dt);
    S[o + LOOK] = ease(S[o + LOOK], S[o + LOOKW], 9, dt);
    // a wing stretch now and then (the mantle's spread, short)
    S[o + EATT] -= dt;
    S[o + EAT] = ease(S[o + EAT], S[o + EATT] < 0 ? 0.75 : 0, 5, dt);
    if (S[o + EATT] < -1.3) S[o + EATT] = 14 + this.rnd() * 22;
    // the take-off (after the leader's, its own delay)
    if (S[o + DELAY] >= 0) { S[o + DELAY] -= dt; if (S[o + DELAY] < 0) { this.mode[k] = M.launch; S[o + T] = 0; } }
    else if (L.mode !== "perch" && L.mode !== "land") S[o + DELAY] = ALPHA.takeoff[0] + this.rnd() * (ALPHA.takeoff[1] - ALPHA.takeoff[0]);
  }
  /** LAUNCH: a jump up and out off the perch (0.5 s, the TakeOff clip), then flying */
  launch(k, dt, L) {
    const S = this.S, o = k * STRIDE, w = this.world;
    if (S[o + T] === 0) {
      const y = S[o + YAW];
      let fx = -Math.sin(y), fz = -Math.cos(y);
      // (out the freer way: the facing if the air there is free, else straight up)
      const c = w.column(S[o + PX] + fx * 2, S[o + PZ] + fz * 2, S[o + PY] + 1);
      if (c.floor > S[o + PY] + 0.5) { fx = 0; fz = 0; }
      S[o + VX] = fx * 3.2; S[o + VY] = 4.2; S[o + VZ] = fz * 3.2;
      S[o + LOOK] = 0; S[o + LOOKW] = 0; S[o + PECK] = 0; S[o + EAT] = 0;
      this.stats.launches++;
      this.lastLaunch = this.t;
    }
    S[o + T] += dt;
    S[o + VY] -= 3 * dt;
    let nx = S[o + PX] + S[o + VX] * dt, ny = S[o + PY] + S[o + VY] * dt, nz = S[o + PZ] + S[o + VZ] * dt;
    const c1 = w.column(nx, nz, ny + 0.3);
    if (c1.floor > ny + 0.02) { nx = S[o + PX]; nz = S[o + PZ]; ny = S[o + PY] + 0.05; S[o + VX] = 0; S[o + VZ] = 0; }
    S[o + PX] = nx; S[o + PY] = ny; S[o + PZ] = nz;
    S[o + FLAP] = ease(S[o + FLAP], 1, 10, dt);
    S[o + SPAN] = ease(S[o + SPAN], ALPHA.span.air, 1.2, dt);
    S[o + HEAD] = S[o + YAW];
    if (S[o + T] > 0.5) { this.mode[k] = M.fly; S[o + PICKT] = 0.2 + 0.1 * k; }
  }

  /** the pose the view draws (one reused object): mode (the gym bird's: fly | land | perch | launch), the flight
   *  numbers, the perched yaw, the head's turn, the preen / stretch layers, the span */
  poseOf(k, out) {
    const S = this.S, o = k * STRIDE, m = this.mode[k];
    out.mode = m === M.land ? "land" : m === M.perch ? "perch" : m === M.launch ? "launch" : "fly";
    out.x = S[o + PX]; out.y = S[o + PY]; out.z = S[o + PZ];
    const f = out.f;
    f.heading = S[o + HEAD]; f.gamma = S[o + GAM]; f.alpha = S[o + ALPHAQ]; f.phi = S[o + PHI]; f.fold = S[o + FOLD];
    f.flapLevel = S[o + FLAP]; f.brake = S[o + BRAKE]; f.V = S[o + SPD]; f.walkV = 0;
    out.perchYaw = m === M.perch ? S[o + YAW] : S[o + HEAD];
    out.look = m === M.perch ? S[o + LOOK] : 0; out.peck = m === M.perch ? S[o + PECK] : 0; out.eat = m === M.perch ? S[o + EAT] : 0;
    out.span = S[o + SPAN] || ALPHA.span.air;
    return out;
  }
}
/** one reused pose record (poseOf) */
export function makePose() { return { mode: "fly", x: 0, y: 0, z: 0, f: { heading: 0, gamma: 0, alpha: 0, phi: 0, fold: 0, flapLevel: 0, brake: 0, V: 0, walkV: 0 }, perchYaw: 0, look: 0, peck: 0, eat: 0, span: 1.8 }; }
