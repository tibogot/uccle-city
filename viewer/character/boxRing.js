// The walker's box for one instance (viewer/character/cityHook.js gather): the 4 bottom corners of the geometry's box
// through the instance's world matrix W as a ring [[x, z] x4], and the box's lowest / highest y.
// (claude/perf11, rule per-frame-scratch; ?perf11=old = before) the corners walked by index (was a literal array of 4
// corner arrays and its iterator per instance of every tile gathered): the same ring, the same numbers.
export const P11 = !/[?&]perf11=old(&|$)/.test(globalThis.location?.search || "");
const RY = new Float64Array(2);
/** pushes the ring's 4 corners into `ring`; v: a scratch THREE.Vector3; -> [y0, y1] (a reused array: read at once) */
export function boxRing(bb, W, v, ring, p11 = P11) {
  let y0 = Infinity, y1 = -Infinity;
  if (p11) {
    for (let c = 0; c < 4; c++) {
      const cx = c === 1 || c === 2 ? bb.max.x : bb.min.x, cz = c >= 2 ? bb.max.z : bb.min.z;
      v.set(cx, bb.min.y, cz).applyMatrix4(W); ring.push([v.x, v.z]); y0 = Math.min(y0, v.y);
      v.set(cx, bb.max.y, cz).applyMatrix4(W); y1 = Math.max(y1, v.y);
    }
  } else {
    for (const [cx, cz] of [[bb.min.x, bb.min.z], [bb.max.x, bb.min.z], [bb.max.x, bb.max.z], [bb.min.x, bb.max.z]]) {
      v.set(cx, bb.min.y, cz).applyMatrix4(W); ring.push([v.x, v.z]); y0 = Math.min(y0, v.y);
      v.set(cx, bb.max.y, cz).applyMatrix4(W); y1 = Math.max(y1, v.y);
    }
  }
  RY[0] = y0; RY[1] = y1;
  return RY;
}
