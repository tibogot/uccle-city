---
status: provisional
added: 2026-12-05
check: `bikeprops` (tools/bike/propsTest.mjs: the built-ramp ground lookup, young collections only, read after a 30 ms wait, backed by v8 total_allocated_bytes, best of up to 3 windows of 2 000 000 samples, <= 2 collections and <= 2 bytes a sample) + `bikealloc` (tools/bike/groundAlloc.mjs: bytes a sample per lookup in fresh processes; `--self-test` fails on the old lookups)
---
**Rule.** A node check that proves "allocates nothing" by counting garbage collections (perf_hooks PerformanceObserver,
entryTypes gc) counts the YOUNG collections only (`entry.detail.kind === constants.NODE_PERFORMANCE_GC_MINOR`), reads
them after a TIMER (30 ms) once the loop is done - never after a setImmediate - and takes the best of a few windows (at
most 3, stopping at the first pass). The count is backed by the bytes the loop allocated (`v8.getHeapStatistics()
.total_allocated_bytes` before and after: a few bytes a sample at most), and the check has a self-test (the old code)
that must fail, so a blind counter cannot pass unnoticed.

**Why.** The bikeprops row's "built-ramp ground lookup allocates nothing" disconnected its observer after a
setImmediate: the gc entries are delivered later, so it counted 0 almost every run while the 2 000 000-sample lookup made
~297 young collections (~740 bytes a sample: env.ground ~228 collections, height / height.P / builtTop ~30-40 each, the
harness ~4; found in the merge of claude/falconnormals, merge3 2026-12-05, when the same check once saw 8 under memory
pressure and passed on rerun). A setImmediate alone lost all 64 collections of a loop that allocates on purpose. Counting
every gc entry also let a major / memory-reducing collection set off by the rest of the machine fail a clean loop.

**How to apply.** `import { PerformanceObserver, constants } from "node:perf_hooks"`; warm the code first; observe,
wait 30 ms, zero the count, run the loop between two `total_allocated_bytes` reads, wait 30 ms, disconnect; count only
the minor kind; `min()` over the windows; assert both the count and the bytes; prove the check with the old path
(`--self-test`, or the switch's old value) failing it. Keep the harness out of the count: the measured loop in its own function (a loop in the module body runs as its OSR code, which inlines the whole test around it and leaves the lookups as boxing calls), and the point / result objects it passes of the classes the code itself uses (viewer/bike/bikeAlloc.js BikePt / BikeGround: a literal can carry a tagged field from another literal of its shape, rule bike-lookups-no-garbage). Measured at the merge of claude/bikealloc: today's lookups 369-405 young collections, ~1.6 KB a sample in the bikeprops row; the new ones 0, 0.1 B.
