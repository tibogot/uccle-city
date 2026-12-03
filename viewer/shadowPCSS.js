// SOFT, CONTACT-HARDENING SUN SHADOWS FOR A FITTED BOX (claude/bikelight, rule docs/rules/shadow-fit-bounded.md).
// A shadow filter (three r187 `shadow.filterNode`) for the box viewer/shadowFit.js fits to a bounded place (the bike
// lab). Three r187 ships PCF (5 taps, a fixed radius in texels), PCFSoft and VSM; none of them widens the penumbra
// with the distance to the caster, which is what makes a sun shadow read as real: sharp where the funbox meets the
// ground, soft where a tree crown 10 m up shades it. This is the classic PCSS (Fernando, NVIDIA 2005), kept cheap:
//   1. receiver-plane depth bias (Isidoro, GDC 2006): the receiver's depth gradient in the map (from the screen
//      derivatives of the shadow coordinate) tilts each tap's comparison along the receiver's own plane, so a wide
//      kernel on a slope or a grazing ground does not shadow itself (no acne, and the constant bias stays small:
//      no peter-panning at the ramp feet);
//   2. a blocker search (8 taps, raw depth reads) over the widest penumbra allowed: no blocker = lit, early out;
//   3. the penumbra = the mean blocker's distance along the light x the sun's angular size x `soft`, at least
//      `minTexels` texels (anti-aliased edges), at most `maxPen` metres;
//   4. PCF of 12 Vogel taps (each a hardware 2x2 bilinear compare) over that penumbra.
// The taps' rotation is noise LOCKED TO THE MAP (interleaved gradient noise of the shadow texel), not to the screen:
// the lab has no TAA, and a screen-locked pattern slid over the shadows as the camera moved (penumbra grain
// "swimming"); locked to the map, the grain stays on the ground like the shadow does.
// Cost (lab, 1280 x 720, RTX 4050 laptop): docs/BIKE.md round 10.
import * as THREE from "three/webgpu";
import { Fn, float, vec2, ivec2, add, abs, max, min, clamp, select, uniform, reference, renderGroup, texture, textureLoad, dFdx, dFdy, vogelDiskSample, interleavedGradientNoise, floor, If } from "three/tsl";

/** live uniforms (lighting.fit -> syncPCSS each frame; the lab panel's "Shadows" folder) */
export const PCSS = {
  uUvPerM: uniform(new THREE.Vector2(1 / 140, 1 / 40)),   // map uv per metre on the light's x / y (1 / (2 hx), 1 / (2 hy))
  uRange: uniform(500),                                    // m: the depth range (far - near): NDC depth -> metres
  uSun: uniform(0.0093),                                   // the sun's angular diameter (rad) x soft
  uMaxPen: uniform(0.25),                                  // m: the widest penumbra (a real sun gives ~1 m under a tree crown at a low sun: tuned on screen)
  uMinTexels: uniform(1.25),                               // texels: the narrowest kernel radius (edge AA)
};
export const PCSS_DEFAULTS = { soft: 1, maxPen: 0.25, minTexels: 1.25 };
export const PCSS_STATE = { soft: 1 };
export const SUN_DIAMETER = 0.0093;                        // rad (0.53 deg)
export const BLOCKER_TAPS = 8, PCF_TAPS = 12;
const SLOPE_CAP = 6;                                       // the receiver plane's slope to the light, at most tan(80 deg)

/** the fit (viewer/shadowFit.js, lighting.fit) -> the filter's uniforms */
export function syncPCSS(fit) {
  if (!fit) return;
  PCSS.uUvPerM.value.set(1 / (2 * fit.hx), 1 / (2 * fit.hy));
  PCSS.uRange.value = fit.far - fit.near;
  PCSS.uSun.value = SUN_DIAMETER * PCSS_STATE.soft;
}

export const pcssFilter = Fn(({ depthTexture, shadowCoord, shadow }, builder) => {
  const rev = builder.renderer.reversedDepthBuffer;
  const mapSize = reference("mapSize", "vec2", shadow).setGroup(renderGroup);
  const uv0 = shadowCoord.xy.toVar(), z0 = shadowCoord.z.toVar();
  const uvPerM = PCSS.uUvPerM, range = PCSS.uRange;
  // 1. the receiver plane: dz/du, dz/dv from the screen derivatives (0 where the derivatives are degenerate), each
  //    clamped to SLOPE_CAP (a silhouette's derivative jump never tilts the taps more than an 80 deg plane would)
  const dx = dFdx(shadowCoord), dy = dFdy(shadowCoord);
  const det = dx.x.mul(dy.y).sub(dx.y.mul(dy.x));
  const g0 = vec2(dy.y.mul(dx.z).sub(dx.y.mul(dy.z)), dx.x.mul(dy.z).sub(dy.x.mul(dx.z))).div(select(abs(det).greaterThan(1e-14), det, float(1)));
  const gcap = vec2(SLOPE_CAP).div(uvPerM.mul(range));
  const g = select(abs(det).greaterThan(1e-14), clamp(g0, gcap.negate(), gcap), vec2(0)).toVar();
  const zAt = (off) => z0.add(g.dot(off));
  const closer = (d, zr) => (rev ? d.greaterThan(zr) : d.lessThan(zr));
  // the rotation: noise of the shadow texel (locked to the map)
  const phi = interleavedGradientNoise(floor(uv0.mul(mapSize))).mul(6.28318530718).toVar();
  // 2. the blocker search over the widest penumbra
  const searchR = uvPerM.mul(PCSS.uMaxPen.mul(0.5));
  const sum = float(0).toVar(), n = float(0).toVar();
  const hi = ivec2(mapSize).sub(1);
  for (let k = 0; k < BLOCKER_TAPS; k++) {
    const off = vogelDiskSample(k, BLOCKER_TAPS, phi).mul(searchR);
    const t = uv0.add(off);
    const d = float(textureLoad(depthTexture, ivec2(t.mul(mapSize)).clamp(ivec2(0), hi)));
    const b = closer(d, zAt(off));
    sum.addAssign(select(b, d, float(0)));
    n.addAssign(select(b, float(1), float(0)));
  }
  const lit = float(1).toVar();
  If(n.greaterThan(0.5), () => {
    // 3. the penumbra (m) from the mean blocker's distance along the light
    const dist = abs(z0.sub(sum.div(n))).mul(range);
    const pen = min(dist.mul(PCSS.uSun), PCSS.uMaxPen);
    const r = max(uvPerM.mul(pen.mul(0.5)), vec2(PCSS.uMinTexels).div(mapSize));
    // 4. PCF over it, each tap on the receiver's plane
    const taps = [];
    for (let k = 0; k < PCF_TAPS; k++) {
      const off = vogelDiskSample(k, PCF_TAPS, phi.add(1.7)).mul(r);
      taps.push(texture(depthTexture, uv0.add(off)).compare(zAt(off)));
    }
    lit.assign(add(...taps).mul(1 / PCF_TAPS));
  });
  return lit;
});
