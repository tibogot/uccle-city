// THE BIKE LAB'S PROPS AND BUILT RAMPS, DRAWN AND DRIVEN (claude/bikeprops; viewer/bike/bikeProps.js the bodies and the
// ramps, viewer/bike/bikePropsMeshes.js the geometry; rules bike-props, bike-build-ramps).
//   ONE draw for every prop and every built piece: a single mesh whose geometry holds each item's vertices back to back
//   (a fixed pool made once: 14 props + 6 ramps x 7 pieces), written in the WORLD frame on the CPU only when an item moved
//   (an awake body, a ramp built / knocked / removed): static buffers, an update range per moved item (no DynamicDraw,
//   no whole-buffer upload, nothing written while everything sleeps). Its material: the city's style (MeshStandard,
//   the colour per vertex, the detail from the piece's own frame `lp` so it never swims on a moving prop: the cone's
//   worn paint and street grime, the band's retro-reflective sheen, wood grain, concrete pores, the ball's scuffs).
//   The ghost: one more mesh (the same machinery, 7 pieces, a see-through tint: green = it fits, red = it does not),
//   drawn only while the build key is held.
//   Keys (rule hud-keys-from-menu: shown from the controls menu's lookup): hold BUILD (Enter) = the ghost, its height
//   stepping 1 -> 2 -> 3 blocks; release = build it; REMOVE (Backspace) = the nearest built ramp away (or the ghost
//   cancelled while it is up).
import * as THREE from "three/webgpu";
import { attribute, mx_noise_float, vec3, float, mix, smoothstep, step, abs, select, normalView, positionViewDirection, max, pow, uniform, color } from "three/tsl";
import { BUILD, BIKE_PROPS } from "../viewer/bike/bikeProps.js";
import { propGeometries, PAT } from "../viewer/bike/bikePropsMeshes.js";

const lp = attribute("lp", "vec3"), aux = attribute("aux", "vec4"), vcol = attribute("color", "vec3");
const n3 = (s, o = 0) => mx_noise_float(lp.mul(s).add(o)).mul(0.5).add(0.5);
const one = float(1);
const is = (k) => one.sub(step(0.5, abs(aux.z.sub(k))));

/** the props' material: one for every kind (the pattern in aux.z) */
export function propsMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 });
  const cone = is(PAT.cone), band = is(PAT.band), wood = is(PAT.wood), conc = is(PAT.concrete), ball = is(PAT.leather), plas = is(PAT.plastic), rub = is(PAT.rubber);
  let c = vcol.mul(mix(float(0.93), float(1.04), n3(7)));
  // the cone's paint: sun-faded, scratched paler, scuffed dark round its foot (it is dragged about); the band a little dirty too
  const scratch = smoothstep(0.7, 0.78, mx_noise_float(lp.mul(vec3(90, 6, 90))).mul(0.5).add(0.5)).mul(smoothstep(0.35, 0.7, n3(4, 3)));
  c = mix(c, c.mul(vec3(1.12, 1.0, 0.86)).add(0.05), cone.mul(scratch).mul(0.7));
  c = mix(c, c.mul(0.82), band.mul(smoothstep(0.55, 0.8, n3(30, 2))).mul(0.5));
  // street grime toward the foot of what stands on the street (cone, bin, bucket, crate)
  const grime = one.sub(smoothstep(0.02, 0.22, lp.y)).mul(cone.add(plas).add(band).add(wood.mul(0.5)).min(1)).mul(n3(18, 5).mul(0.6).add(0.2));
  c = mix(c, vec3(0.09, 0.075, 0.06), grime.mul(0.55));
  // wood: grain along the piece's axis (aux.w 0 x, 1 y, 2 z), a plank-to-plank tone, weathered grey
  const gAx = aux.w;
  const gs = vec3(select(gAx.lessThan(0.5), float(3), float(55)), select(gAx.greaterThan(0.5).and(gAx.lessThan(1.5)), float(3), float(55)), select(gAx.greaterThan(1.5), float(3), float(55)));
  const grain = mx_noise_float(lp.mul(gs)).mul(0.5).add(0.5);
  const woodC = c.mul(mix(float(0.78), float(1.1), grain)).mul(mix(float(0.92), float(1.05), n3(1.3, 9)));
  c = mix(c, mix(woodC, vec3(0.42, 0.4, 0.37), smoothstep(0.55, 0.85, n3(2.5, 1)).mul(0.35)), wood);
  // concrete: speckle, pores, a darker damp foot
  const concC = c.mul(mix(float(0.84), float(1.08), n3(28))).mul(mix(float(0.9), float(1.03), n3(3, 4))).mul(one.sub(smoothstep(0.8, 0.9, n3(70, 7)).mul(0.35)));
  c = mix(c, concC, conc);
  // the ball: scuffed leather (grass and dust)
  c = mix(c, c.mul(vec3(0.86, 0.85, 0.78)).add(vec3(0.02, 0.025, 0.01)), ball.mul(smoothstep(0.55, 0.85, n3(16, 6))).mul(0.6));
  m.colorNode = c;
  m.roughnessNode = aux.x.mul(mix(float(0.9), float(1.08), n3(23, 3))).add(rub.mul(0.02)).min(1);
  m.metalnessNode = aux.y;
  // the retro-reflective band: bright where it faces the eye (a fake of the light coming back the way it came)
  const facing = max(normalView.dot(positionViewDirection.negate()), 0);
  m.emissiveNode = color(0xd8dde4).mul(pow(facing, float(6)).mul(0.22)).mul(band);
  return m;
}

/**
 * The fixed pool: kinds[i] -> the item's geometry; pose(i, out, o) -> its foot pose (x y z qx qy qz qw) or false
 * (hidden). -> { mesh, update(): items written this frame, stats }
 */
export function createPool(kinds, pose, material, { name = "bike-props", shadows = true } = {}) {
  const G = propGeometries();
  let nv = 0, ni = 0;
  const start = new Uint32Array(kinds.length), count = new Uint32Array(kinds.length);
  kinds.forEach((k, i) => { start[i] = nv; count[i] = G[k].attributes.position.count; nv += count[i]; ni += G[k].index.count; });
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Float32Array(nv * 3), ax = new Float32Array(nv * 4), lpA = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let io = 0;
  kinds.forEach((k, i) => {
    const g = G[k], v0 = start[i];
    lpA.set(g.attributes.position.array, v0 * 3); col.set(g.attributes.color.array, v0 * 3); ax.set(g.attributes.aux.array, v0 * 4);
    const I = g.index.array; for (let j = 0; j < I.length; j++) idx[io + j] = I[j] + v0; io += I.length;
    for (let j = 0; j < count[i]; j++) pos[(v0 + j) * 3 + 1] = -500;
  });
  const geo = new THREE.BufferGeometry();
  const posA = new THREE.BufferAttribute(pos, 3), nrmA = new THREE.BufferAttribute(nrm, 3);
  geo.setAttribute("position", posA); geo.setAttribute("normal", nrmA); geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aux", new THREE.BufferAttribute(ax, 4)); geo.setAttribute("lp", new THREE.BufferAttribute(lpA, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name; mesh.frustumCulled = false; mesh.castShadow = shadows; mesh.receiveShadow = shadows; mesh.matrixAutoUpdate = false;
  // the last pose written per item; shown 0 = hidden (the pool starts hidden: every vertex parked under the ground)
  const last = new Float64Array(kinds.length * 7).fill(NaN), shown = new Uint8Array(kinds.length), T = new Float64Array(7);
  const LP = (i) => G[kinds[i]];
  const stats = { written: 0, ranges: 0, frames: 0, verts: nv, tris: ni / 3 };
  function write(i, P) {
    const g = LP(i), v0 = start[i], n = count[i], src = g.attributes.position.array, srcN = g.attributes.normal.array;
    if (!P) {
      for (let j = 0; j < n; j++) { const o = (v0 + j) * 3; pos[o] = 0; pos[o + 1] = -500; pos[o + 2] = 0; }
    } else {
      const x = P[3], y = P[4], z = P[5], w = P[6];
      const r00 = 1 - 2 * (y * y + z * z), r01 = 2 * (x * y - z * w), r02 = 2 * (x * z + y * w);
      const r10 = 2 * (x * y + z * w), r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - x * w);
      const r20 = 2 * (x * z - y * w), r21 = 2 * (y * z + x * w), r22 = 1 - 2 * (x * x + y * y);
      const tx = P[0], ty = P[1], tz = P[2];
      for (let j = 0; j < n; j++) {
        const s = j * 3, o = (v0 + j) * 3, a = src[s], b = src[s + 1], c = src[s + 2], na = srcN[s], nb = srcN[s + 1], nc = srcN[s + 2];
        pos[o] = r00 * a + r01 * b + r02 * c + tx; pos[o + 1] = r10 * a + r11 * b + r12 * c + ty; pos[o + 2] = r20 * a + r21 * b + r22 * c + tz;
        nrm[o] = r00 * na + r01 * nb + r02 * nc; nrm[o + 1] = r10 * na + r11 * nb + r12 * nc; nrm[o + 2] = r20 * na + r21 * nb + r22 * nc;
      }
    }
    // (an update range per moved item; three uploads them at its next render and clears them then: never cleared here,
    // so several updates between two renders all reach the GPU - rule bike-ground-fx)
    posA.addUpdateRange(v0 * 3, n * 3); nrmA.addUpdateRange(v0 * 3, n * 3);
    stats.ranges++;
  }
  function update() {
    let w = 0;
    for (let i = 0; i < kinds.length; i++) {
      const on = pose(i, T, 0), o = i * 7;
      if (!on) { if (shown[i]) { write(i, null); shown[i] = 0; w++; } continue; }
      let same = shown[i] === 1;
      if (same) for (let k = 0; k < 7; k++) if (Math.abs(T[k] - last[o + k]) > 1e-6) { same = false; break; }
      if (same) continue;
      write(i, T); shown[i] = 1; for (let k = 0; k < 7; k++) last[o + k] = T[k];
      w++;
    }
    if (w) { posA.needsUpdate = true; nrmA.needsUpdate = true; }
    // (bounded pending lists: a long stretch with no render folds them into one span)
    if (posA.updateRanges.length > 96) { posA.clearUpdateRanges(); nrmA.clearUpdateRanges(); posA.addUpdateRange(0, nv * 3); nrmA.addUpdateRange(0, nv * 3); }
    stats.written += w; stats.frames++;
    return w;
  }
  return { mesh, update, stats, posA, nrmA, start, count, kinds };
}

/** the ghost of a ramp (the build preview): 7 pieces; set(plan, ok) / hide() */
export function createGhost() {
  const P = { plan: null };
  const kinds = ["plank", "block", "block", "block", "block", "block", "block"];
  const tint = uniform(new THREE.Color(0x7ee08a));
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  m.colorNode = tint.mul(mix(float(0.75), float(1.1), smoothstep(0.2, 0.9, vcol.g)));
  m.opacityNode = float(0.42);
  const pool = createPool(kinds, (i, out, o) => {
    const plan = P.plan; if (!plan) return false;
    const Q = plan.poses; if (!(Q[i * 7] === Q[i * 7])) return false;
    for (let k = 0; k < 7; k++) out[o + k] = Q[i * 7 + k];
    out[o + 1] += 0.004;                     // (a hair over the ground: no z-fight with it)
    return true;
  }, m, { name: "bike-build-ghost", shadows: false });
  pool.mesh.renderOrder = 5; pool.mesh.visible = false;
  return {
    mesh: pool.mesh, pool,
    set(plan, ok) { P.plan = plan; tint.value.set(ok ? 0x7ee08a : 0xff6a55); pool.mesh.visible = true; pool.update(); },
    hide() { if (!pool.mesh.visible) return; P.plan = null; pool.update(); pool.mesh.visible = false; },
  };
}

/**
 * The build keys (BUILD key held: the ghost; released: built; REMOVE: the nearest away) for the lab page.
 * anchor() -> { x, z, heading } the ghost goes in front of; active() -> the riding keys live; banner(text); capOf(code)
 */
export const BUILD_KEYS = { build: "Enter", remove: "Backspace" };
export function mountBuild({ lab, scene, anchor, active = () => true, banner = () => {}, capOf = (c) => c }) {
  const ghost = createGhost();
  scene.add(ghost.mesh);
  const H = { held: false, t: 0, level: 1, plan: null };
  const lvlName = (l) => `${l} block${l > 1 ? "s" : ""} (${Math.round(l * BUILD.block[2] * 100)} cm)`;
  addEventListener("keydown", (e) => {
    if (!active() || e.target?.closest?.("input,select,textarea")) return;
    if (e.code === BUILD_KEYS.build) {
      e.preventDefault();
      if (e.repeat || H.held) return;
      if (!BIKE_PROPS.build) { banner("building ramps is off (?bikebuild=0)"); return; }
      H.held = true; H.t = 0; H.level = 1;
    } else if (e.code === BUILD_KEYS.remove) {
      e.preventDefault();
      if (e.repeat) return;
      if (H.held) { H.held = false; ghost.hide(); banner("build cancelled"); return; }
      const a = anchor(), R = lab.removeNearest(a.x, a.z, 10);
      banner(R ? `ramp removed (${lab.count}/${BUILD.cap})` : "no built ramp near");
    }
  });
  addEventListener("keyup", (e) => {
    if (e.code !== BUILD_KEYS.build || !H.held) return;
    H.held = false;
    const p = H.plan; ghost.hide();
    if (!p) return;
    if (!p.ok) { banner(`can't build here: ${p.why}`); return; }
    const old = lab.count >= BUILD.cap;
    lab.build(p);
    banner(`ramp built: ${lvlName(p.plan.level)}${old ? " · the oldest one went" : ""} · ${capOf(BUILD_KEYS.remove)} removes it`);
  });
  addEventListener("blur", () => { if (H.held) { H.held = false; ghost.hide(); } });
  return {
    ghost, H,
    /** each frame (dt s): the ghost follows the anchor, its height steps up while held */
    update(dt) {
      if (!H.held) return;
      H.t += dt;
      H.level = 1 + (Math.floor(H.t / BUILD.holdStep) % BUILD.levels);
      const a = anchor(), d = BUILD.ahead;
      H.plan = lab.planFor(H.level, a.x + Math.sin(a.heading) * d, a.z + Math.cos(a.heading) * d, a.heading);
      ghost.set(H.plan.plan, H.plan.ok);
    },
  };
}
