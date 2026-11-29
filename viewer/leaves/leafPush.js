// THE LEAVES' DISTURBANCE FIELD (claude/leaves, docs/LEAVES.md): what kicks the leaves up and dents the piles. A 48 m
// square round the camera, 0.5 m cells, in ONE toroidal storage buffer (a world cell always uses the same slot; each
// slot keeps the world cell it holds as a tag: a stale slot reads as untouched), as viewer/grass/grassPush.js.
// Per frame one compute pass: every cell's KICK fades fast (~0.12 s: a gust that passed), its DENT slowly (the pile
// settles back over ~40 s), then the movers stamp into it:
//   kick  = the mover's speed through the cell + its lift (a falcon's downwash, a car's wake), with its velocity
//   dent  = how much a pile is pressed flat here (a wheel, a foot, a landing falcon)
// The movers are uniforms (CPU: a few writes a frame, no CPU per leaf):
//   push.set(i, { x, y, z, r, vx, vz, strength, ground, radial, lift, dent })   mover i (0..MAX-1) this frame
//   push.clear(i)
// radial: share of the push that blows OUTWARD from the mover's centre (a downwash), lift: an upward kick (m/s) even
// standing still. A mover more than 0.5 m over its ground does nothing to the leaves on it (a jumping bike in the air),
// except through `lift` (the falcon's wings reach down ~2 m).
import * as THREE from "three/webgpu";
import { Fn, If, uniform, float, int, uint, vec2, vec4, instanceIndex, instancedArray, floor, length, max, min, exp, smoothstep, select } from "three/tsl";

export const LEAF_PUSH = { N: 96, cell: 0.5, MAX: 12 };

export class LeafPush {
  constructor() {
    const { N, MAX, cell } = LEAF_PUSH;
    // two vec4 a cell: (vx, vz, kick, tag) + (dent, lift, 0, 0)
    this.buf = instancedArray(N * N * 2, "vec4");
    this.u = {
      base: uniform(new THREE.Vector2()), dt: uniform(0), kickFade: uniform(0.12), dentFade: uniform(40),
      P: Array.from({ length: MAX }, () => uniform(new THREE.Vector4(0, -1e5, 0, 0))),   // x, y, z, radius
      V: Array.from({ length: MAX }, () => uniform(new THREE.Vector4(0, 0, 0, 0))),      // vx, vz, strength, ground y
      K: Array.from({ length: MAX }, () => uniform(new THREE.Vector4(0, 0, 0, 0))),      // radial, lift (m/s), dent, 0
    };
    this.live = new Array(MAX).fill(false);
    const { base, dt, kickFade, dentFade, P, V, K } = this.u, buf = this.buf;
    this.stamp = Fn(() => {
      const i = instanceIndex;
      const sx = int(i.mod(uint(N))), sz = int(i.div(uint(N)));
      const bx = int(base.x), bz = int(base.y);
      const gx = bx.add(sx.sub(bx).mod(N).add(N).mod(N)), gz = bz.add(sz.sub(bz).mod(N).add(N).mod(N));
      const tag = float(gx.bitAnd(1023).mul(1024).add(gz.bitAnd(1023)));
      const a = buf.element(i.mul(2)).toVar(), b = buf.element(i.mul(2).add(1)).toVar();
      If(a.w.notEqual(tag), () => { a.assign(vec4(0, 0, 0, tag)); b.assign(vec4(0)); });
      a.z.assign(a.z.mul(exp(dt.negate().div(kickFade))));
      b.x.assign(b.x.mul(exp(dt.negate().div(dentFade))));
      b.y.assign(b.y.mul(exp(dt.negate().div(kickFade))));
      const c = vec2(float(gx).add(0.5), float(gz).add(0.5)).mul(cell);
      for (let k = 0; k < MAX; k++) {
        const p = P[k], q = V[k], kk = K[k];
        const rel = c.sub(vec2(p.x, p.z)), d = length(rel);
        const fall = float(1).sub(smoothstep(p.w.mul(0.4), p.w, d)).mul(select(p.w.greaterThan(0), float(1), float(0)));
        const contact = float(1).sub(smoothstep(0.25, 0.6, p.y.sub(q.w)));
        const away = rel.div(max(d, 0.05));
        // the push's velocity: the mover's own, plus the radial blow
        const vel = vec2(q.x, q.y).add(away.mul(kk.x));
        const amt = fall.mul(q.z).mul(contact);
        If(amt.greaterThan(a.z.mul(0.8)), () => { a.assign(vec4(vel, max(a.z, amt), tag)); });
        b.x.assign(max(b.x, fall.mul(kk.z).mul(contact)));
        // the lift reaches down without contact (a falcon's wings), falling off with the height over the ground
        b.y.assign(max(b.y, fall.mul(kk.y).mul(float(1).sub(smoothstep(0.5, 2.6, p.y.sub(q.w))))));
      }
      buf.element(i.mul(2)).assign(a);
      buf.element(i.mul(2).add(1)).assign(b);
    })().compute(N * N, [64]);
    this.stamp.setName("leaf push");
  }

  set(i, { x, y, z, r, vx = 0, vz = 0, strength = 1, ground = y, radial = 0, lift = 0, dent = 0.6 }) {
    this.u.P[i].value.set(x, y, z, r);
    this.u.V[i].value.set(vx, vz, strength, ground);
    this.u.K[i].value.set(radial, lift, dent, 0);
    this.live[i] = true;
  }
  clear(i) { if (!this.live[i]) return; this.u.P[i].value.set(0, -1e5, 0, 0); this.u.V[i].value.set(0, 0, 0, 0); this.u.K[i].value.set(0, 0, 0, 0); this.live[i] = false; }

  /** the stamp pass to run this frame (or null when nothing has moved leaves for a while: dents settled) */
  frame(camPos, dt) {
    const { N, cell } = LEAF_PUSH;
    this.idle = this.live.some((x) => x) ? 0 : (this.idle ?? 1e9) + dt;
    this.u.base.value.set(Math.floor(camPos.x / cell) - N / 2, Math.floor(camPos.z / cell) - N / 2);
    this.u.dt.value = dt;
    return this.idle > 4 * this.u.dentFade.value ? null : this.stamp;
  }

  /** TSL (compute): the field at world xz -> { a: vec4(vx, vz, kick, 0), b: vec4(dent, lift, 0, 0) } (0 when stale) */
  at(xz) {
    const { N, cell } = LEAF_PUSH;
    const g = floor(xz.div(cell)), gx = int(g.x), gz = int(g.y);
    const slot = gx.mod(N).add(N).mod(N).add(gz.mod(N).add(N).mod(N).mul(N));
    const a = this.buf.element(slot.mul(2)), b = this.buf.element(slot.mul(2).add(1));
    const tag = float(gx.bitAnd(1023).mul(1024).add(gz.bitAnd(1023)));
    const ok = a.w.equal(tag);
    return { a: select(ok, vec4(a.x, a.y, a.z, 0), vec4(0)), b: select(ok, b, vec4(0)) };
  }
}
