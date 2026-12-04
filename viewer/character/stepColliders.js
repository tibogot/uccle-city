// THE DOOR STEPS AS WALKER COLLIDERS (claude/collide3, rule stairs-climbable; docs/rules/stairs-climbable.md). The steps
// drawn in front of the doors were no collider: the walker walked through them at pavement level (the owner's playtest
// 2026-12-04). Two kinds, both as the tile draws them:
//   kit    the façade kit's door steps (viewer/facadeKit/placement.js out.step, the "step" run piece of models/facadeKit:
//          1.5 m wide (F[5]), its top at F[1], 0.6 m down, -0.30..+0.312 m about its anchor along the face's normal;
//          up to 3 + the raise / 0.17 a door, one 0.3 m further out and 0.17 m lower each)
//   type   the maison de maître's three steps where the kit is off (viewer/facadeGeom.js typeDetails: stepBoxes, 9 floats:
//          the face line ax, az, bx, bz, the normal nx, nz, the depth, the top, the foot)
// Each becomes a prism (viewer/character/prisms.js: the body stands on its top, steps up its 17 cm riser: controller.js
// stepHeight 0.25). No three.js: the gate (tools/audit/walkPassCheck.mjs) runs it in node. ?collide3=old: none.
export const STEPS_OLD = typeof location !== "undefined" && /[?&]collide3=old(&|$)/.test(location.search || "");
/** the step piece's extent about its anchor along the face normal, its depth under its top (models/facadeKit kit.json "step" LOD0) */
export const KIT_STEP = { n0: -0.3, n1: 0.312, down: 0.6 };

/** the prisms ({ rings, base, top, id }) of a tile's drawn door steps; kit = the tile's façade-kit placements (main.js
 *  tile.kit: { pieces: { step: Float32Array }, stride }), steps = the tile's maison de maître boxes (tile.steps) */
export function stepPrisms(kit, steps, out = []) {
  const K = kit?.pieces?.step, S = kit?.stride || 14;
  if (K) for (let i = 0; i + 6 < K.length; i += S) {
    const x = K[i], top = K[i + 1], z = K[i + 2], nx = K[i + 3], nz = K[i + 4], hw = (K[i + 5] || 1.5) / 2, tx = -nz, tz = nx;
    const P = (u, v) => [x + tx * u + nx * v, z + tz * u + nz * v];
    out.push({ rings: [[P(-hw, KIT_STEP.n0), P(hw, KIT_STEP.n0), P(hw, KIT_STEP.n1), P(-hw, KIT_STEP.n1)]], base: top - KIT_STEP.down, top, id: "step" });
  }
  if (steps) for (let i = 0; i + 8 < steps.length; i += 9) {
    const ax = steps[i], az = steps[i + 1], bx = steps[i + 2], bz = steps[i + 3], nx = steps[i + 4], nz = steps[i + 5], d = steps[i + 6];
    out.push({ rings: [[[ax, az], [bx, bz], [bx + nx * d, bz + nz * d], [ax + nx * d, az + nz * d]]], base: steps[i + 8], top: steps[i + 7], id: "step" });
  }
  return out;
}
