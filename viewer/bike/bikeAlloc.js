// (claude/bikealloc, rule bike-lookups-no-garbage) THE SWITCH of the bike lab's allocation-free ground lookups: the spot's
// height / surface / paint / puddles, the terrain's relief and dirt, the built ramps' top, the ground query
// (viewer/bike/bikeSpot.js, bikeTerrain.js, bikePuddles.js, bikeProps.js, bikePhysics.js groundQuery). New: every heavy
// helper runs in a STAGE that reads its point from a scratch and writes its result there, so no double crosses a call V8
// did not inline (a boxed HeapNumber each), and no closure is made per call; the same expressions in the same order: the
// same numbers bit for bit. ?bikealloc=old (or BIKEALLOC_OLD=1 in node): the old functions. features.js row bikealloc;
// gate rows bikealloc (tools/bike/groundAlloc.mjs) and bikeprops.
export const BIKEALLOC = !((typeof location !== "undefined" && /[?&]bikealloc=old(&|$)/.test(location.search || ""))
  || (typeof process !== "undefined" && process.env?.BIKEALLOC_OLD === "1"));

const STAGES = [];
/** registers a stage (a function of no argument: its inputs and its result in a scratch) -> its id. Made once (module
 *  load, or once per lab / ground query made), never per call. */
export function stageId(f) { STAGES.push(f); return STAGES.length - 1; }
/** runs stage `id`. The function is read from the registry by index, so even where V8 inlines this call with a constant
 *  id it cannot see WHICH function runs (an element load is never folded to a constant; passing the function itself
 *  was: V8 then inlined the stage into its caller, spent the caller's inlining budget and left the helpers inside, or
 *  the caller's other lookups, as calls with boxed doubles), and the one call site's feedback is megamorphic: a stage is
 *  never inlined into its caller; each is optimised on its own with a whole budget (920 bytecodes) for its helpers. */
export function stage(id) { STAGES[id](); }

// The scratch POINT and GROUND objects, each of its own class. A plain literal {x, z, h} or {h, nx, ny, nz, surf, wet}
// shares its map (and the field representations in it) with every other literal of the same property count whose
// first keys match, anywhere in the program: the spot's tables, three.js, a test's objects. One of those stored a
// non-number in "x" (--trace-generalization: x d -> t), and a tagged field boxes EVERY double stored to it (a 16-byte
// HeapNumber; ~112 bytes a sample in tools/bike/propsTest.mjs); a const double field does the same until it is first
// overwritten. A class gets a map of its own: its fields stay doubles, stored in place.
export class BikePt { constructor() { this.x = 0.5; this.z = 0.5; this.h = 0.5; } }
export class BikeGround { constructor() { this.h = 0.5; this.nx = 0.5; this.ny = 0.5; this.nz = 0.5; this.surf = 0; this.wet = 0.5; } }
