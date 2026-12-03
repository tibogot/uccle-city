// THE ALPHA FLOCK'S BIRDS (rule falcon-alpha; the flock itself: alphaFlock.js). Each young is a COPY of the player's v2
// falcon (viewer/falconGym/gymBird.js GymBird.copy: the loaded glb's geometry, clips and far LOD shared, a skeleton and a
// mixer each), in the JUVENILE plumage (models/bird/v2p/falcon_v2_juvenile*.ktx2): one material set for all the young
// (cloned once from the player's, its maps the juvenile textures; the eyes the player's own material), so the young add
// no pipeline beyond that set. Per bird:
//   LOD     by the drawn span on screen (gymBird.js LOD_FAR_PX / LOD_NEAR_PX, with hysteresis): near (body, eyes, flight
//           feathers: 7.3k triangles) or far (body + flight feathers: 2.3k; the far eyes, 200 triangles inside the head,
//           not drawn). Shadows: the near body and feathers only (as the player's; the far LOD casts none)
//   anim    the clips posed every frame near and on screen, every 2nd frame far, every 6th off screen (the clips' time
//           accumulates: a bird resumes in step); between two poses only the root's place and turn are written
//   head    the perched look round / preening: the head bone turned about the world's vertical after the pose (the
//           axis in the head's parent frame found once in the Perch pose)
// No light, no DynamicDrawUsage (skinned meshes: three's own bone buffers), no allocation per frame (one reused pose
// record, the poses' option objects one per bird).
import * as THREE from "three/webgpu";
import { LOD_FAR_PX, LOD_NEAR_PX } from "../falconGym/gymBird.js";
import { makePose } from "./alphaFlock.js";

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _qp = new THREE.Quaternion();

export class AlphaView {
  constructor(scene) {
    this.scene = scene; this.birds = []; this.ready = false; this.visible = false;
    this.pose = makePose();
    this.stats = { near: 0, far: 0, posed: 0, draws: 0, tris: 0 };
    this.frame = 0;
  }
  /** the young from the player's bird (a v2 GymBird with its recipe): n copies in the juvenile plumage */
  build(base, n) {
    if (!base?.copy || !base.recipe) throw new Error("the player's bird is not the v2 falcon: no young (?falconmodel=current)");
    // one juvenile material set (the player's materials cloned once, the juvenile maps; the eyes kept)
    const juv = base.plumages?.juvenile, mats = new Map();
    for (const m of base.meshes) {
      const name = m.material.name, t = juv?.get(name);
      if (!t || mats.has(name)) continue;
      const c = m.material.clone(); c.name = name; c.map = t; c.needsUpdate = true;
      mats.set(name, c);
    }
    this.mats = mats;
    for (let k = 0; k < n; k++) {
      const b = base.copy(1.8, mats);
      b.root.name = `alpha-young-${k}`;
      b.root.visible = false;
      // (the far eyes: 200 triangles inside the head, invisible at that size: never drawn)
      b.farEyes = (b.far || []).filter((m) => /eye/i.test(m.material?.name || ""));
      b.farDraw = (b.far || []).filter((m) => !b.farEyes.includes(m));
      for (const m of b.farEyes) m.visible = false;
      // wingbeats out of step: each bird's clips start at its own time
      const r = (k * 0.618 + 0.13) % 1;
      for (const a of Object.values(b.actions)) a.time = r * a.getClip().duration;
      b.lodNear = true; b.acc = 0; b.posedOnce = false;
      b.opts = { mode: "fly", talons: 0, strike: 0, perchYaw: 0, look: 0, wdt: 0, eat: 0, peck: 0 };
      b.at = new THREE.Vector3();
      this.scene.add(b.root);
      this.birds.push(b);
    }
    this.head = this.findHeadAxis(this.birds[0]);
    const tri = (ms) => ms.reduce((s, m) => s + (m.geometry.index ? m.geometry.index.count / 3 : 0), 0);
    this.tris = { near: tri(this.birds[0].meshes), far: tri(this.birds[0].farDraw) };
    this.ready = true;
    return this;
  }
  /** the head's turn axis (the world's vertical in the head bone's parent frame) in the Perch pose */
  findHeadAxis(b) {
    const head = b.model.getObjectByName("head");
    if (!head?.parent || !b.actions.perch) return null;
    for (const [k, a] of Object.entries(b.actions)) a.setEffectiveWeight(k === "perch" ? 1 : 0);
    b.mixer.update(0); b.root.rotation.set(0, 0, 0); b.root.updateMatrixWorld(true);
    head.parent.getWorldQuaternion(_qp);
    const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(_qp.invert()).normalize();
    for (const a of Object.values(b.actions)) a.setEffectiveWeight(0);
    return { axis };
  }
  /** every young's root and LOD meshes shown (the pipelines' warm-up), or as the LOD says */
  showAll(on) {
    for (const b of this.birds) {
      b.root.visible = on;
      for (const m of b.meshes) m.visible = on;
      for (const m of b.farDraw) m.visible = on;
    }
  }
  setVisible(on) {
    this.visible = on;
    for (const b of this.birds) b.root.visible = on && b.posedOnce;
  }
  /** a frame: the flock's poses onto the birds. camera: the view (LOD, on screen), viewH: its height in px */
  update(dt, flock, camera, viewH) {
    if (!this.ready || !this.visible) return;
    this.frame++;
    const P = this.pose, cam = camera.position, e = camera.matrixWorld.elements;
    const k0 = -1 / Math.max(1e-6, Math.hypot(e[8], e[9], e[10])), cfx = e[8] * k0, cfy = e[9] * k0, cfz = e[10] * k0;
    const tanH = Math.tan((camera.fov * Math.PI) / 360);
    let near = 0, far = 0, posed = 0;
    for (let k = 0; k < this.birds.length; k++) {
      const b = this.birds[k];
      flock.poseOf(k, P);
      const dx = P.x - cam.x, dy = P.y - cam.y, dz = P.z - cam.z, d = Math.max(Math.hypot(dx, dy, dz), 1e-3);
      const onScreen = (dx * cfx + dy * cfy + dz * cfz) / d > 0.35;
      // the LOD by the drawn span (px), with hysteresis
      if (Math.abs(b.span - P.span) > 0.004) b.setSpan(P.span);
      const px = (P.span / (2 * d * tanH)) * viewH;
      const wantNear = b.lodNear ? px >= LOD_FAR_PX : px > LOD_NEAR_PX;
      if (wantNear !== b.lodNear || !b.posedOnce) {
        b.lodNear = wantNear;
        for (const m of b.meshes) m.visible = wantNear;
        for (const m of b.farDraw) m.visible = !wantNear;
      }
      if (wantNear) near++; else far++;
      // the animation rate: every frame near on screen, every 2nd far, every 6th off screen
      b.acc += dt;
      const every = !onScreen ? 6 : wantNear ? 1 : 2;
      b.at.set(P.x, P.y, P.z);
      if (!b.posedOnce || (this.frame + k) % every === 0) {
        const O = b.opts;
        O.mode = P.mode; O.perchYaw = P.perchYaw; O.wdt = b.acc; O.eat = P.eat; O.peck = P.peck;
        b.pose(b.acc, b.at, P.f, O);
        b.acc = 0; posed++;
        // the head's turn (perched): about the world's vertical, after the clips and layers
        if (this.head && P.look !== 0 && P.mode === "perch") {
          const h = (b._head ??= b.model.getObjectByName("head"));
          if (h) h.quaternion.premultiply(_q.setFromAxisAngle(this.head.axis, P.look));
        }
        if (!b.posedOnce) { b.posedOnce = true; b.root.visible = this.visible; }
      } else {
        // (between poses: the place and the heading only)
        b.root.position.copy(b.at);
        b.root.rotation.y = P.mode === "perch" ? P.perchYaw : P.f.heading;
      }
    }
    const S = this.stats;
    S.near = near; S.far = far; S.posed = posed;
    // (draws a frame: near = body + eyes + feathers, far = body + feathers; the near ones' shadows: body + feathers)
    S.draws = near * 3 + far * this.birdsFarDraws(); S.tris = near * this.tris.near + far * this.tris.far;
  }
  birdsFarDraws() { return this.birds[0]?.farDraw.length ?? 2; }
  dispose() {
    for (const b of this.birds) this.scene.remove(b.root);
    for (const m of this.mats?.values() || []) m.dispose();
    this.birds.length = 0; this.ready = false;
  }
}
