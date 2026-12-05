---
status: provisional
added: 2026-12-05
check: `perf9` (tools/audit/perf9Check.mjs: the pigeons' KB a frame from each variant's best process, up to two more old / new pairs when the margin fails; `--self-test` (old vs old) never retries and still fails)
---
**Rule.** A node gate check that compares JS allocation between two code paths (KB a frame from
v8 total_allocated_bytes) compares each path's BEST process (the least garbage it reached), not a single run or a mean,
when one process's figure swings by more than the margin it asserts; a failed margin earns a bounded re-measure (at most
two more pairs), never an open retry, and the self-test (the old path against itself) must still fail without retries.

**Why.** perf9's pigeons check asserts new < old - 2 KB on ~185 KB a frame. In node 26 the pigeons beside the boom casts
fall into a Maglev deopt loop now and then (perf9_RESUME.txt: CityFalconWorld.tileAt / _roofT), and one process's
figure moves 150-192 KB. The merge of claude/perf11 (merge3, 2026-12-05) failed the perf9 row once under load (191.69 vs
186.14 KB, the other jobs' gates and Blender running); two runs straight after passed by 23-38 KB. Nothing in perf11
touched the pigeons. The merge was undone (not pushed), the check fixed on claude/perf11, the merge run again.

**How to apply.** Measure each variant in its own process (fresh JIT), keep the per-process best, take the min across
processes; re-measure only on failure and only a fixed number of times; keep the self-test path free of retries so the
check still sees the old code.
