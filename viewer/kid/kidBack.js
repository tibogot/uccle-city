// THE KID'S BACK (rule kid-back-natural, claude/kidposture, 2026-11-28; docs/KIDCHAR.md phase 8). The owner, kid A
// next to the BMX: "his back is not so good, he looks like he has a bump on his back, something that makes him stand
// weird and not natural". ?kidback=old (features.js) brings the back as it was.
//
// Root cause, measured on the CPU-skinned LOD0 (tools/kid/kidBack.mjs backProfile; gate row `kida`): the POSE. Every
// UAL clip carries the mannequin's slouch: spine_02 and spine_03 each flexed ~10-11 deg forward in the Idle (and in the
// walk, the sit, the push, the stairs...), the head 11-16 deg down. Kid A's rest matches the mannequin's bone by bone
// (rule posture-at-rest-match, docs/KIDCHAR.md phase 4), so the clips' slouch came across whole, and phase 4's posture
// row compared him WITH the mannequin (head joint vs shoulders), so it passed the slouch. On his real-proportioned
// MPFB back (a stronger bulge per degree than the mannequin's: +0.8 cm per 10 deg at spine_03, the mannequin +0.4
// scaled) it read as a hump: the back bulged 5.0 cm behind the line from the lower back to the base of the neck in
// every standing pose (3.4 in his own bind shape, the old kid 1.2) and the back of the head sat 6 cm in front of the
// upper back. Ruled out: the jacket (round 1 / round 2 / old look: the same profile within 2 mm; ?kidlook=r1 / old),
// the weights (a re-blend of the upper back's spine_02 / spine_03 / neck_01 weights over the mannequin's ~25 cm
// changed the hump by < 1 mm: tried and dropped).
//
// The fix: BACK_POSE, a small extension at spine_02 / spine_03 on top of EVERY clip frame (a constant offset in each
// bone's own frame: the clips' motion is kept, only the slouch goes). The viewer applies it once at load
// (applyKidBack), tools/kid/kidTest.mjs the same on the GLB's sampled poses. The rider (viewer/kid/riderIK.js) builds
// its spine from the bind pose + its own bend (not the clips): its back is checked by the same profile.

export const KID_BACK = !(typeof location !== "undefined" && /[?&]kidback=old(&|$)/.test(location.search));

/** deg of EXTENSION (the top of the bone back) about the body's lateral axis in each bone's own frame. Tuned on the
 *  back profile (docs/KIDCHAR.md phase 8): Idle hump 5.0 -> 3.8 cm, the head 6.0 -> 2 cm in front of the upper back,
 *  the gaze 11 -> ~2 deg down (the neck and head ride the extension up; the head gives 3 deg of it back) */
export const BACK_POSE = { spine_02: 6, spine_03: 8, Head: -3 };

// ------------------------------------------------------------------------------------------------ quaternion helpers
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qinv = (a) => [-a[0], -a[1], -a[2], a[3]];
const qrot = (a, v) => { const p = qmul(qmul(a, [v[0], v[1], v[2], 0]), qinv(a)); return [p[0], p[1], p[2]]; };
const axisAngle = (ax, ang) => { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; };

/**
 * The per-bone corrective rotations (local, post-multiplied: local' = local * C[bone]).
 * restWorldQ: (name) => the bone's REST world quaternion [x, y, z, w] in model space (the model faces +z, its left +x).
 * Returns { [bone]: quat } or {} when off.
 */
export function backPoseOffsets(restWorldQ, on = KID_BACK, P = BACK_POSE) {
  const C = {};
  if (!on) return C;
  for (const [n, deg] of Object.entries(P)) {
    const R = restWorldQ(n); if (!R || !deg) continue;
    // the model's lateral axis (+x) in the bone's own frame; a rotation about +x tips +y toward +z (forward), so the
    // extension is the negative angle
    const ax = qrot(qinv(R), [1, 0, 0]);
    C[n] = axisAngle(ax, -deg * Math.PI / 180);
  }
  return C;
}

/** apply the offsets to a flat quaternion keyframe array (in place): values = [x, y, z, w] * n */
export function offsetQuatTrack(values, c) {
  for (let k = 0; k < values.length; k += 4) {
    const r = qmul([values[k], values[k + 1], values[k + 2], values[k + 3]], c);
    values[k] = r[0]; values[k + 1] = r[1]; values[k + 2] = r[2]; values[k + 3] = r[3];
  }
  return values;
}

/**
 * The viewer's hook (viewer/character/characterModel.js loadLoco, once at load, kid A only): every clip's quaternion
 * track of the BACK_POSE bones post-multiplied by its offset. gltf: GLTFLoader's result (its scene in the rest pose).
 * Returns the bones changed (empty when ?kidback=old).
 */
export function applyKidBack(gltf, on = KID_BACK) {
  if (!on || gltf.userData?.kidBack) return [];
  const byName = new Map(); gltf.scene.traverse((o) => { if (o.isBone && !byName.has(o.name)) byName.set(o.name, o); });
  // the bones' rest rotation in the model's space (every ancestor up to gltf.scene)
  const restW = (n) => { let o = byName.get(n); if (!o) return null; let r = [0, 0, 0, 1];
    while (o && o !== gltf.scene) { const q = o.quaternion; r = qmul([q.x, q.y, q.z, q.w], r); o = o.parent; }
    return r; };
  const C = backPoseOffsets(restW, true);
  for (const clip of gltf.animations) for (const tr of clip.tracks) {
    const [node, prop] = tr.name.split(".");
    if (prop === "quaternion" && C[node]) offsetQuatTrack(tr.values, C[node]);
  }
  (gltf.userData ||= {}).kidBack = true;
  return Object.keys(C);
}
