---
status: provisional
added: 2026-12-05
check: `bikealloc` (tools/bike/groundAlloc.mjs: each lab ground lookup new vs ?bikealloc=old in fresh processes: the same results bit for bit over 100 000 points, <= 2 bytes a sample over the built ramps and <= 10 % of the old over the riding area, the combined sample <= 2 young collections over 2 000 000; `--self-test` fails on the old lookups) + `bikeprops` (the built-ramp ground lookup: <= 2 young collections, <= 2 bytes a sample)
---
**Rule.** A lookup the bike asks many times a step (the lab's ground: the spot's height and paint, the terrain's relief
and dirt, the puddles, the built ramps' top, the ground query) passes no computed double into a call V8 may not inline
and returns none from one, and makes no closure per call. A heavy helper runs in a STAGE: a function of no argument that
reads its point from a module scratch (Float64Array), runs the very same expression and writes its result back; every
stage is registered once (viewer/bike/bikeAlloc.js `stageId(f)`) and run by its INDEX (`stage(id)`: STAGES[id]()), so
V8 never sees which function runs and never inlines a stage into its caller - each stage is optimised on its own, with
a whole inlining budget (920 bytecodes) for its helpers. A helper too big for a stage's budget (vnoise: 209 bytecodes +
its four hashes; sdRect: 227) gets its own stage; a helper over TurboFan's inlining LIMIT (460 bytecodes: the pump
track's stadium) IS the stage. The scratch objects the lookups write (a point {x, z, h}, the ground's result {h, nx,
ny, nz, surf, wet}, the stairs' segment query) are instances of a CLASS (bikeAlloc.js BikePt / BikeGround, bikeEdges.js
StairQ), never literals, and so should the callers' objects be. The double APIs stay (height(x, z), spotPaint ...) as wrappers small enough to inline at their caller: they
write the scratch and call the stage. The same expressions in the same order, so the numbers are the same bit for bit;
`?bikealloc=old` keeps the old functions. Math.hypot is never used on these paths (V8 never inlines it: a boxed result
per call); `Math.sqrt(a * a + b * b)` where it is bit-safe, or hypot only inside an edge margin (rule per-frame-scratch).

**Why.** The bikeprops row's allocation check was blind (rule gc-count-minor-best-of); counted properly the lab's ground
lookups made ~740 bytes a ground sample over the built ramps (~297 young collections over the row's 2 000 000 samples)
and ~1.3 KB over the riding area. The ground query's five height samples entered spotHeight with boxed doubles (it had
no object form), the paint behind the surface id (10 ragged edges = 20 noise lookups, 9 distance fields) ran past the
inlining budget and boxed every argument and result (~560 bytes a call), the pump track's and the berm's height made a
closure (its context) on every call, even on the early return, and rampTopAt was now and then left un-inlined (~90 bytes
a sample over six ramps). Splitting into stages called directly did not help: V8 inlined the small stages into their
caller, spent its budget there and left the helpers inside as boxing calls (worse: ~1.2 KB a sample); passing the stage
function to a shared runner did not either (a constant argument: V8 inlined through the runner). And in the bikeprops
row (a process that has run the whole test first) the lookups still made ~112 bytes a sample after all that: a plain
literal {x, z, h} or {h, nx, ny, nz, surf, wet} shares its map - and its fields' representation - with every literal of
the same property count and first keys in the program; one of them (the spot's tables, three.js) stored a non-number in
"x" (node --trace-generalization: x d -> t), and a tagged field boxes every double stored to it (16 bytes); a const
double field does the same until it is overwritten. Classes have maps of their own: 112 -> 0.1 bytes a sample.

**Notes.** Left: over the whole riding area a few bytes a height sample remain (~9 B; the ground query ~46 B, five
heights; old ~116 / ~1286): the verge's and the dirt features' small stages, all inlined by TurboFan and steady after
warm-up, still allocate now and then, depending on what ran before (an isolated box of the same ground: ~1 B) - not
found in this job. The pump track's ~40 B a sample was found (its stadium over the inlining limit, now the stage).
Finding a boxing call: the heap sampling profiler sees short-lived objects only with
`includeObjectsCollectedByMinorGC: true` (without it, it reports ~0 while the loop allocates 100 B a sample);
`--trace-turbo-inlining` names a helper "exceeds bytecode limit"; `--trace-generalization` names a field gone tagged. The
double APIs (height(x, z), builtTop, the ground query, spotHeight, terrainH, spotSurface, spotDustKind) are wrappers under
V8's 27-bytecode "small function" size, which it inlines at any caller whatever the caller's budget: a bigger wrapper
was left as a call in the bikeprops row's combined sample (~96 B a sample: x and z boxed for three calls).
