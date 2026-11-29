// THE LEAVES IN THE BIKE LAB (claude/leaves, docs/LEAVES.md; debug/bikeLab.html, ?leaves=0: none): the city's
// LeafSystem on the lab's ground. No overhead map there: a 64 m window of the lab's height (its test ground or the
// city spot, W.height) is sampled round the camera (0.25 m) into a float texture, the leaf field (leafFieldCore.js) is
// built from it on the main thread (~10 ms, when the camera has moved 14 m), with leafy patches round the piles (the
// "crowns" are only there for the field: no tree drops leaves in the lab) and the piles below to ride through.
import * as THREE from "three/webgpu";
import { uniform } from "three/tsl";
import { LeafSystem, loadLeafAtlas } from "./leafSystem.js";
import { computeLeafField } from "./leafFieldCore.js";
import { leafCurves } from "./leafSeason.js";

/** the lab's piles [x, z, radius, height]: a leaf alley in front of the start, and along the street (x 100-140) */
export const LAB_PILES = [
  [0, 4.2, 1.3, 0.42], [5, 3, 1.3, 0.42], [-5, 5, 1.1, 0.36], [8, 14, 1.5, 0.48], [-8, 18, 1.2, 0.4], [6, -4, 1.0, 0.32], [12, 4, 1.25, 0.38], [-12, 8, 1.4, 0.45],
  [115, 50, 1.2, 0.4], [105, 60, 1.4, 0.45], [120, 70, 1.1, 0.35], [112, 85, 1.3, 0.42],
];
const RES = 256, CELL = 0.25, SIZE = RES * CELL;

export function createLabLeaves({ renderer, scene, height, piles = LAB_PILES, day = 305 }) {
  const hData = new Float32Array(RES * RES * 4);
  const heightTex = new THREE.DataTexture(hData, RES, RES, THREE.RGBAFormat, THREE.FloatType);
  heightTex.minFilter = heightTex.magFilter = THREE.NearestFilter; heightTex.generateMipmaps = false; heightTex.colorSpace = THREE.NoColorSpace; heightTex.needsUpdate = true;
  const FR = RES / 2, fData = new Uint8Array(FR * FR * 4);
  const fieldTex = new THREE.DataTexture(fData, FR, FR, THREE.RGBAFormat, THREE.UnsignedByteType);
  fieldTex.minFilter = fieldTex.magFilter = THREE.NearestFilter; fieldTex.generateMipmaps = false; fieldTex.colorSpace = THREE.NoColorSpace; fieldTex.needsUpdate = true;
  const hOrigin = uniform(new THREE.Vector2(-1e6, -1e6)), hSize = uniform(SIZE);
  const atlas = loadLeafAtlas(new URL("../../textures/leaves/leaf_atlas.png", import.meta.url).href);
  const sys = new LeafSystem(renderer, { heightTex, hOrigin, hSize, hRes: RES, fieldTex, fieldRes: FR }, { atlas });
  const c = leafCurves(day);
  sys.u.litter.value = 1; sys.u.fall.value = 0; sys.u.autumn.value = Math.max(0.75, c.autumn); sys.u.age.value = 0.3;
  sys.u.wind.value.set(1.2, 0.5);
  scene.add(sys.group);
  const centre = new THREE.Vector2(1e9, 1e9);
  const crowns = new Float32Array(piles.flatMap((p, i) => [p[0], p[1], 5, [0, 2, 1, 4, 5][i % 5]]));
  function rebuild(x, z) {
    const x0 = Math.round((x - SIZE / 2) / CELL) * CELL, z0 = Math.round((z - SIZE / 2) / CELL) * CELL;
    const H = new Float32Array(RES * RES);
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) H[j * RES + i] = height(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL);
    for (let k = 0; k < RES * RES; k++) hData[k * 4] = H[k];
    heightTex.needsUpdate = true; hOrigin.value.set(x0, z0);
    const r = computeLeafField({ N: RES, cell: CELL, origin: [x0, z0], H, trees: crowns, spots: piles, params: { far: 0.3, treeReach: 14 } });
    fData.set(r.data); fieldTex.needsUpdate = true;
    sys.u.fOrigin.value.set(x0, z0); sys.u.fSize.value = SIZE; sys.u.fieldOk.value = 1;
    sys.setPiles(r.piles);
    centre.set(x, z);
    return r;
  }
  return {
    sys,
    /** per frame: movers = [{ x, y, z, r, vx, vz, strength, ground, lift, dent }] (up to 12) */
    update(camera, dt, movers = [], focus = camera.position) {
      if (Math.hypot(focus.x - centre.x, focus.z - centre.y) > 14) this.last = rebuild(focus.x, focus.z);
      sys.u.groundY.value = height(camera.position.x, camera.position.z);
      for (let i = 0; i < 12; i++) if (movers[i]) sys.push.set(i, movers[i]); else sys.push.clear(i);
      const nodes = sys.frame(camera, dt);
      if (nodes.length) renderer.compute(nodes);
    },
  };
}
