// ONE SCENE WALK A PASS TREE (claude/perf8, rule nested-render-walk; ?perf8=old = before).
// three r187 Renderer.render() walks the whole scene's world matrices (scene.updateMatrixWorld: ~1,350 objects, ~0.13 ms
// at the Place, staticFreeze.js) at the start of EVERY render of it. The sun shadow cache (lighting.js renderShadow:
// the movers every frame + the static casters on a full redraw) and three's own shadow passes (ShadowNode: the lamp
// spots at night) render the city scene INSIDE the scene pass's render (the shadow node's updateBefore), after that
// render's own walk: nothing can move in between (no onBeforeRender of ours moves an object; the city scene has no
// onBeforeRender), so their walks recompute the same matrices. Here a render of the city scene nested in another
// render of it skips the walk (matrixWorldAutoUpdate off for that call, restored after). Every matrix stays what the
// outer walk set: the same picture. The camera's own update (renderer._updateCamera) is untouched.
//   installNestedWalk(renderer, scene)       nestedWalkStats() -> { outer, nested, skipped }
export const NESTED_WALK = new URLSearchParams(globalThis.location?.search || "").get("perf8") !== "old";
const stats = { outer: 0, nested: 0, skipped: 0 };
export const nestedWalkStats = () => stats;

export function installNestedWalk(renderer, scene) {
  if (!NESTED_WALK || renderer.__nestedWalk) return false;
  const render0 = renderer.render;
  let depth = 0;
  renderer.render = function (s, camera) {
    if (s !== scene) return render0.call(this, s, camera);
    const skip = depth > 0 && s.matrixWorldAutoUpdate === true;
    if (skip) { s.matrixWorldAutoUpdate = false; stats.skipped++; }
    if (depth > 0) stats.nested++; else stats.outer++;
    depth++;
    try { return render0.call(this, s, camera); }
    finally { depth--; if (skip) s.matrixWorldAutoUpdate = true; }
  };
  renderer.__nestedWalk = true;
  return true;
}
