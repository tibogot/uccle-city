// THE GRIND'S SPARKS (claude/bikegrind): a fixed pool of 64 short streaks (one InstancedMesh, made once: no light, no mesh
// added at runtime, no DynamicDrawUsage - the instance matrices static, written + flagged only on frames with sparks),
// thrown from the rear peg while it grinds steel / stone fast (bikePhysics s.flow.g.spark, sparkX / Y / Z): hot orange,
// additive, gravity, 0.15-0.35 s. The scrape SOUND is the bike's own (viewer/bike/bikeAudio.js, off by default); the
// hook for anything else is s.flow.g.scrape (0..1) + .mat (0 stone, 1 steel, 2 wood).
import * as THREE from "three/webgpu";

const N = 64;
export function createGrindFx(scene) {
  const geo = new THREE.BoxGeometry(0.006, 0.006, 0.05);
  const mat = new THREE.MeshBasicNodeMaterial({ color: 0xffb04a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  mesh.frustumCulled = false; mesh.name = "grind-sparks";
  const P = Array.from({ length: N }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 0 }));
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), Pp = new THREE.Vector3();
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < N; i++) mesh.setMatrixAt(i, hide);
  scene.add(mesh);
  let next = 0, acc = 0, live = 0, seed = 1;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const S0 = { on: true, thrown: 0 };
  function update(s, dt) {
    if (dt <= 0) return;
    const G = s.flow?.g;
    if (S0.on && G && s.grindSeg >= 0 && G.spark > 0) {
      acc += dt * 90 * G.spark;
      const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
      while (acc >= 1) {
        acc -= 1; const p = P[next]; next = (next + 1) % N;
        p.x = G.sparkX; p.y = G.sparkY; p.z = G.sparkZ; p.t = 0; p.life = 0.15 + rnd() * 0.2;
        // (back along the travel, up and out)
        const sp = 1.5 + rnd() * 2.5;
        p.vx = -fx * sp + (rnd() - 0.5) * 1.6; p.vz = -fz * sp + (rnd() - 0.5) * 1.6; p.vy = 0.4 + rnd() * 1.6; S0.thrown++;
      }
    }
    live = 0;
    for (let i = 0; i < N; i++) {
      const p = P[i];
      if (p.t >= p.life) { if (p.life > 0) { mesh.setMatrixAt(i, hide); p.life = 0; live++; } continue; }
      p.t += dt; p.vy -= 9.81 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; live++;
      V.set(p.vx, p.vy, p.vz); const sp = V.length() || 1; V.multiplyScalar(1 / sp);
      Q.setFromUnitVectors(Z, V); const k = 1 - p.t / p.life; S.set(1, 1, 0.4 + Math.min(1.6, sp * 0.4) * k);
      mesh.setMatrixAt(i, M.compose(Pp.set(p.x, p.y, p.z), Q, S));
    }
    if (live) mesh.instanceMatrix.needsUpdate = true;
  }
  return { update, mesh, S: S0, get live() { return live; } };
}
