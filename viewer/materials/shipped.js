// THE CITY'S VIEW OF THE MATERIAL LIBRARY (2026-11-13, owner: "the best-looking version of each material by default"):
// only the materials with a SHIPPED baked set (textures/scans.json: a CC0 scan or a texture-factory set, loaded by
// loadScans() at boot) come from the library; for every other name createMaterial() returns null, so the consumer keeps
// its own look (its temporary material), because the library's live procedural versions were judged worse than the
// consumers' own (docs/TODO.md 2026-11-12). The Material Lab keeps using library.js directly (every variant).
// Consumers: the landmarks' SOURCE (THE ONE LINE), the hero bridges; the façade kit uses scanLook (shipped only).
import { createMaterial as libCreate, DEFS as LIB_DEFS, scanLook, MATERIAL_NAMES, weatherOpts, meanColour } from "./library.js";
import { SCANS } from "./scans.js";

// GROUND materials stay on each consumer's own look until the roads switch (after claude/roads2 merges: the streets'
// asphalt / sidewalks / setts come from roadPaint.js / cobbles.js / plazas.js, and a hero forecourt or a bridge deck in the
// library's version next to them would not match). docs/TODO.md "Texture factory".
export const GROUND_HOLD = ["asphalt", "paving_concrete", "cobbles"];
const shipped = (name) => !!SCANS[name] && !!LIB_DEFS[name] && !GROUND_HOLD.includes(name);

// SPAWN3 (claude/spawn3, rule shared-node-builds, docs/perf/SPAWN3_2026-12-04.md; ?spawn3=old = a new material with NEW
// nodes per call, as before): three r187 keys a node build by the material's node OBJECTS, so every consumer's own
// createMaterial("brick_red_brussels") (17 landmarks, ~10 hero bridges) built the same WGSL again, and the far-LOD
// merge baked the same colour graph's mean again (farMerge.js meanOf: ~190 repeated builds + readbacks per boot). Now one
// material per (name, plain options) is the template and each call returns a copy that shares its node objects and its
// live look uniforms (the same default values every copy had): same pixels, one build. Options that carry nodes or
// objects (a look, a varAttr's own attribute node...) are not plain: those calls build their own, as before.
const SHARE = typeof location === "undefined" || !/[?&]spawn3=old(&|$)/.test(location.search);
const templates = new Map();
const plainOpts = (o) => Object.values(o).every((v) => v == null || ["string", "number", "boolean"].includes(typeof v));
/** a copy sharing the template's node objects (an empty userData while cloning: lodFade.js cloneMaterial's reason) */
function copyOf(t) {
  const ud = t.userData; t.userData = {};
  let c;
  try { c = t.clone(); } finally { t.userData = ud; }
  c.userData = { ...ud };
  return c;
}

/** the library material when `name` has a shipped set, else null (the caller falls back to its own) */
export function createMaterial(name, opts = {}) {
  if (!shipped(name)) return null;
  if (!SHARE || !plainOpts(opts)) return libCreate(name, opts);
  const key = `${name}|${SCANS[name]?.meta?.id ?? ""}|${JSON.stringify(opts)}`;
  let t = templates.get(key);
  if (!t) templates.set(key, (t = libCreate(name, opts)));
  return copyOf(t);
}

/** (the Observatory's contract: getMaterial(slot), uv in metres) */
export function getMaterial(name) {
  return createMaterial(name, { mapping: "uv" });
}

/** DEFS limited to the shipped names (checked at use time: the sets load asynchronously at boot) */
export const DEFS = new Proxy(LIB_DEFS, { get: (t, k) => (typeof k === "string" && shipped(k) ? t[k] : undefined), has: (t, k) => typeof k === "string" && shipped(k) });

export { scanLook, MATERIAL_NAMES, weatherOpts, meanColour, SCANS };

// THE "OWN LOOK" NOTE (citydefects 2026-11-16, owner: the heroes log "library has no zinc_roof: temporary material" at
// load). That is the documented choice above, not a fault: a slot without a SHIPPED set keeps the consumer's own
// material (zinc, glass, painted / cast iron, painted wood, gravel, lawn: CC0 candidates exist in candidates.json, none
// promoted yet: docs/CITYDEFECTS.md). One info line per consumer, listing its slots, instead of a warning per slot.
const own = new Map();
export function ownLook(consumer, name) {
  if (!own.has(consumer)) { own.set(consumer, new Set()); queueMicrotask(() => console.info(`[${consumer}] own materials for ${[...own.get(consumer)].join(", ")} (no shipped library set yet: viewer/materials/shipped.js)`)); }
  own.get(consumer).add(name);
}
