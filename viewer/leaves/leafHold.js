// THE GROUND LEAVES UNDER THE PLAY LOADER (claude/spawn3, rule spawn-leaves-placed, docs/perf/SPAWN3_2026-12-04.md;
// ?spawn3=old = not waited for). The autumn leaves on the ground are drawn only inside their FIELD (leafSystem.js
// `inside`: fOrigin / fSize / fieldOk), which cityLeaves.js builds in a worker from the weather's overhead bake round
// the camera and from the crowns of the tiles loaded at that time. Nothing in the play loader's hold waited for it: a
// field baked before the spawn's tiles were in has no leaves there, and the next bake (every 30 s when only the leaves
// need it) put them down in front of the player (police start 2026-12-04: the yard's leaves appeared round the car
// 5-10 s after the cover lifted). main.js areaReady now waits for a field over the spawn point baked AFTER every tile
// that touches it came, asks the weather for that bake, and gives up LEAF_HOLD_MAX ms past the other conditions.
export const LEAF_HOLD = typeof location === "undefined" || !/[?&]spawn3=old(&|$)/.test(location.search);
export const LEAF_HOLD_MAX = 6000;

/**
 * The spawn's ground leaves: { ok, why, newest } (why: off / setup / camaway / nofield / elsewhere / stale / placed; newest =
 * when the newest tile touching the field window came, so the caller can ask for a bake newer than that)
 * groundAt = when the last tile the hold needs joined the world (its ground: the field samples world.ground when it is
 * built, so a field built before that has the old ground there and no leaves): a bake must start after it too
 * cam = the camera position ({ x, z }): the bake follows the camera, so while it is away from the spot (the falcon
 * start's first hold, before the bird is placed) no field can cover the spot: not waited for (the next hold is)
 * L = cityLeaves ({ on, dead, mode.litter, sys.u.{ fieldOk, fOrigin, fSize }, tileAt: Map(name -> { t, b }), fieldBakeAt })
 */
export function leavesState(L, x, z, cam = null, groundAt = -Infinity) {
  if (!L || !L.on || L.dead || !(L.mode?.litter > 0)) return { ok: true, why: "off", newest: -Infinity };
  const s = L.sys;
  if (!s) return { ok: false, why: "setup", newest: -Infinity };
  // the window a bake round (x, z) covers: the current field's size (the weather's map size), else 128 m
  const n = s.u.fSize.value > 1 ? s.u.fSize.value : 128;
  if (cam && Math.hypot(cam.x - x, cam.z - z) > n * 0.2) return { ok: true, why: "camaway", newest: -Infinity };
  let newest = groundAt;
  const wx0 = x - n / 2, wx1 = x + n / 2, wz0 = z - n / 2, wz1 = z + n / 2;
  for (const { t, b } of L.tileAt?.values?.() ?? []) if (b.x1 > wx0 && b.x0 < wx1 && b.z1 > wz0 && b.z0 < wz1) newest = Math.max(newest, t);
  if (!(s.u.fieldOk.value > 0.5)) return { ok: false, why: "nofield", newest };
  const o = s.u.fOrigin.value, m = n * 0.25;
  if (!(x > o.x + m && x < o.x + n - m && z > o.y + m && z < o.y + n - m)) return { ok: false, why: "elsewhere", newest };
  if (!((L.fieldBakeAt ?? -Infinity) >= newest)) return { ok: false, why: "stale", newest };
  return { ok: true, why: "placed", newest };
}
export const leavesPlaced = (L, x, z, cam = null, groundAt = -Infinity) => leavesState(L, x, z, cam, groundAt).ok;
