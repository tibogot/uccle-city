// node --import ./tools/heap/register.mjs tools/kid/kidPoseDump.mjs --out DIR [--model kidA] [--steps 6]
// KID LOOK ROUND 3 (docs/KIDCHAR.md phase 9): the poses tools/blender/kidClothFolds.py simulates the jacket and the
// shorts over. For each pose, kid A's LOD0 CPU-skinned (linear blend, as the GPU) at `steps` stages from the bind
// (T-pose) to the pose (every bone's local rotation slerped, its position lerped: the arms swing down round the
// shoulders, never through the body), in the PELVIS's bind frame (the pelvis stays put, so the cloth sees the limbs
// move, not the bike), plus gravity in that frame. Poses: the Idle (standing, arms down: the clips' back as the
// viewer plays it, viewer/kid/kidBack.js), seated pedalling and standing on the pedals on the BMX (riderIK, RIDE_KIDA:
// the rider the game shows). Out: DIR/poses.json + DIR/<pose>.bin (Float32, (steps + 1) x nv x 3, mesh-local glTF
// coordinates, stage 0 = the bind) + DIR/bind.bin (nv x 3).
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg("--out"), MODEL = arg("--model", "kidA"), STEPS = +arg("--steps", 6);
if (!OUT) throw new Error("--out DIR");
fs.mkdirSync(OUT, { recursive: true });
const THREE = await import("three/webgpu");
const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
const R = await import("../../viewer/kid/riderIK.js"); Object.assign(R.RIDE, R.RIDE_KIDA);
const { RiderIK } = R;
const { createBikeModel } = await import("../../viewer/bike/bikeModel.js");
const { BIKE, createBikeState, bikePose } = await import("../../viewer/bike/bikePhysics.js");
const { rigBmx } = await import("../../viewer/kid/bmxModel.js");
const { readGLB } = await import("../characters/gltfAnim.mjs");
const KB = await import("../../viewer/kid/kidBack.js");

const buf = fs.readFileSync(path.join(ROOT, `models/characters/${MODEL}.glb`));
const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "");
KB.applyKidBack(gltf, true);
const scene = new THREE.Scene(), holder = new THREE.Group();
holder.add(gltf.scene); scene.add(holder);
let mesh = null; gltf.scene.traverse((o) => { if (o.isSkinnedMesh && /LOD0/.test(o.name)) mesh = o; });
const bones = mesh.skeleton.bones;
scene.updateMatrixWorld(true);
const bindL = bones.map((b) => ({ p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() }));
const pelvis = bones.find((b) => b.name === "pelvis");
const pelBindW = pelvis.matrixWorld.clone(), meshBindWInv = mesh.matrixWorld.clone().invert();
const g = mesh.geometry, Pp = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, nv = Pp.count;
const v = new THREE.Vector3(), t = new THREE.Vector3(), acc = new THREE.Vector3(), m4 = new THREE.Matrix4(), M = new THREE.Matrix4();
function skinAll(out, off) {
  scene.updateMatrixWorld(true); mesh.skeleton.update();
  // world -> the pelvis's bind frame -> mesh-local (bind)
  M.copy(meshBindWInv).multiply(pelBindW).multiply(pelvis.matrixWorld.clone().invert()).multiply(mesh.matrixWorld).multiply(mesh.bindMatrixInverse);
  for (let i = 0; i < nv; i++) {
    v.fromBufferAttribute(Pp, i).applyMatrix4(mesh.bindMatrix); acc.set(0, 0, 0);
    for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (!w) continue; m4.fromArray(mesh.skeleton.boneMatrices, si.getComponent(i, k) * 16); acc.addScaledVector(t.copy(v).applyMatrix4(m4), w); }
    acc.applyMatrix4(M);
    out[off + i * 3] = acc.x; out[off + i * 3 + 1] = acc.y; out[off + i * 3 + 2] = acc.z;
  }
}
function gravity() {
  scene.updateMatrixWorld(true);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().copy(meshBindWInv).multiply(pelBindW).multiply(pelvis.matrixWorld.clone().invert()));
  return new THREE.Vector3(0, -1, 0).applyQuaternion(q).toArray().map((x) => +x.toFixed(5));
}
const resetBind = () => bones.forEach((b, i) => { b.position.copy(bindL[i].p); b.quaternion.copy(bindL[i].q); b.scale.copy(bindL[i].s); });
/** the pose set by fn(), then the stages bind -> pose written */
const poses = [];
function dump(name, fn) {
  resetBind(); holder.position.set(0, 0, 0); holder.quaternion.identity(); scene.updateMatrixWorld(true);
  fn();
  const grav = gravity();
  const tgt = bones.map((b) => ({ p: b.position.clone(), q: b.quaternion.clone() }));
  const out = new Float32Array((STEPS + 1) * nv * 3);
  for (let k = 0; k <= STEPS; k++) {
    const a = k / STEPS, e = a * a * (3 - 2 * a);                 // (eased: the cloth starts and settles gently)
    bones.forEach((b, i) => { b.position.lerpVectors(bindL[i].p, tgt[i].p, e); b.quaternion.slerpQuaternions(bindL[i].q, tgt[i].q, e); });
    skinAll(out, k * nv * 3);
  }
  fs.writeFileSync(path.join(OUT, `${name}.bin`), Buffer.from(out.buffer));
  poses.push({ name, gravity: grav, file: `${name}.bin` });
  console.log(`pose ${name}: gravity ${grav.join(", ")}`);
}
// the bind
{ resetBind(); const b = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) { b[i * 3] = Pp.getX(i); b[i * 3 + 1] = Pp.getY(i); b[i * 3 + 2] = Pp.getZ(i); } fs.writeFileSync(path.join(OUT, "bind.bin"), Buffer.from(b.buffer)); }
// the Idle (a relaxed standing frame)
const idle = gltf.animations.find((a) => a.name === "Idle") || gltf.animations.find((a) => /^Idle/.test(a.name));
dump("idle", () => { const mx = new THREE.AnimationMixer(gltf.scene); mx.clipAction(idle).play(); mx.update(0.4); mx.stopAllAction(); });
// on the BMX (as kidTest mounts him)
const SEAT_DIR_T = new THREE.Vector3(0, Math.sin(71 * Math.PI / 180), -Math.cos(71 * Math.PI / 180));
function bmxTree() {
  const gg = readGLB(path.join(ROOT, "models/bike/bmx.glb")), objs = gg.nodes.map((n) => { const o = new THREE.Object3D(); o.name = n.name; o.position.fromArray(n.t); o.quaternion.fromArray(n.r); o.scale.fromArray(n.s); return o; });
  gg.nodes.forEach((n, i) => { for (const c of n.children) objs[i].add(objs[c]); });
  if (R.RIDE.seatPost) { const o = objs.find((x) => x.name === "Seat"); o.position.addScaledVector(SEAT_DIR_T, R.RIDE.seatPost); }
  return objs[gg.nodes.findIndex((n) => n.name === "BMX")] || objs[gg.json.scenes[0].nodes[0]];
}
const rider = new RiderIK(gltf.scene, gltf.animations);
const bm = createBikeModel(BIKE, { rider: false }); scene.add(bm.root);
const rig = rigBmx(bmxTree(), JSON.parse(fs.readFileSync(path.join(ROOT, "models/bike/bmx.json"), "utf8")), bm);
const s = createBikeState(0, 0, 0.3, 0), pose = {};
const ride = (mo, crank) => () => {
  Object.assign(s, { sprint: 0, legs: 0, preload: 0, manual: 0, pitch: 0, lean: 0, air: false, footDown: 0, wobbleNow: 0, wobbleW: 0, grindSeg: -1, grindBal: 0 }, mo);
  s.crank = crank; s.steerAngle = 0; s.prev.lean = s.lean; s.prev.pitch = s.pitch;
  bikePose(s, 1, pose); bm.update(s, pose, () => 0); rig.update(s); bm.root.updateMatrixWorld(true);
  rider._sm = null; rider._t = undefined; rider._w = null;
  rider.ride(rig.empties, s, holder, 0);
};
dump("seated", ride({}, 0));
dump("standing", ride({ sprint: 1 }, Math.PI / 2));
fs.writeFileSync(path.join(OUT, "poses.json"), JSON.stringify({ model: MODEL, nv, steps: STEPS, bind: "bind.bin", poses }, null, 1));
console.log(`${poses.length} poses x ${STEPS + 1} stages, ${nv} vertices -> ${OUT}`);
