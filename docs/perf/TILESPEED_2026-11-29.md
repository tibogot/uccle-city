# The ring tiles under the spawn hold (claude/tilespeed, 2026-11-29 .. 12-02)

Follows docs/perf/POLICESPAWN_2026-11-29.md ("next lever": the ring's full tiles took 8-25 s each under the police
spawn's hold although they were "cache: true"). Rules tile-cache-roundtrip and tile-request-once, gate row `tilespeed`
(tools/audit/tileSpeedCheck.mjs), switches `?tilepack=old`, `?tileonce=old`, `?tiletrace=0` (features.js rows).

## The tile timeline (viewer/tileTrace.js)

Always on (a few records per tile, no per-frame work), `?tiletrace=0` off. In the page's console:
`__tileTimeline()` = one row per full tile load: worker, requests that worker already held, hit / miss and the miss
reason, queue (request -> worker handler), worker_ms, to_main, parked (a prefetched answer nobody had asked for yet),
data_at, the loadTile waits (top 3), main-thread busy, end_at, the collision-world builds overlapping it.
`__tileTrace.reqs` holds the raw worker requests (`hit`, `miss`, `wIn` / `wOut` on the page's clock).

## Findings (timelines, busy machine, 2026-11-29)

1. **Root cause: the tile cache never read back 6 of the 9 police ring tiles** (F3 F4 E3 F5 D3 D4). viewer/tilePack.js
   gave an empty buffer no room in the blob, so the next buffer got the same offset; the reader keyed its buffers on
   the offset alone and handed the empty buffer to the next one's views: "Invalid typed array length". capiGet's
   `.catch(() => null)` made that a silent miss, so every visit rebuilt those tiles (13-42 s of worker each under load)
   and stored them broken again. Only E4, E5 and D5 hit. "cache: true" in the old logs was the flag of the cached()
   wrapper, not a hit.
2. "tile worker no answer in 45 s": the boot's hold prefetch puts 2 full builds on each hold worker and both were
   misses (finding 1): 22-42 s of worker each on the loaded CPU. Not the lazy collider BVH (cityHook has its own
   collider worker; under the loader it built 4 tiles, 0.1-0.5 s each).
3. Duplicate builds: pumpBoot's bootRing kept tiles stream() had already prefetched or loaded, and stream() drops
   prefetches still building: D3 / D4 / F3 built twice in one boot (20 s of full0 lost once).
4. A hit sharing a worker with a miss build waits behind it (goes away with 1). Prefetched answers are parked until
   the cover lifts (the cover's compile, not the tiles); to_main 4-7 s during the cover = main-thread long tasks.
5. loadTile's own waits under the hold: ortho / gardens / street life 0.3-5 s (E4 street life 4.6-8.9 s).

## The changes

- tilePack.js: every buffer its own offset (an empty one takes 1 byte); the reader keys on offset + length (old blobs
  read too). tileCache.js: an unreadable blob is said (the miss reason), warned once a session and dropped; every miss
  reason goes back with the worker's answer (`tt.miss`). `?tilepack=old` = the old writer AND the old reader (own cache
  keys: `packOld` is in the entry), so the A/B really runs the old miss loop.
- main.js: `inFlight` (the running worker requests by "name|lite", `taken` once a loadTile has it): a request joins an
  untaken running build; prefetchTiles (and pumpBoot through it) skips tiles in flight, loaded or loading.
  `?tileonce=old` = as before.

## Verification of the cache fix (browser, 2026-12-02)

`?game=police` twice in fresh tabs: the 1st (cold, new code hash) 0/9 hits, miss reason "not cached"; the 2nd
**hit:true for all 9 ring tiles** (worker 0.1-0.3 s each, was 7-25 s builds). `?game=police&spawnboot=old&tilepack=old&tileonce=old`
warm: exactly the old pattern, E4 / E5 / D5 hit, F4 E3 F3 F5 D4 "miss (unreadable: Invalid typed array length: ...)",
D3 "not cached", D3 / D4 requested twice. (Before the reader switch, the fixed reader read the old blobs: ?tilepack=old
hit 9/9, so it was no A/B; that is why the reader is switched too.)

## Quiet-machine A/B (2026-12-02 21:00-21:30, owner away)

Machine: tools/perf/preflight.ps1 YELLOW (CPU 13 % at rest; mains, High performance, 6.3 GB free, Chrome 2.5 GB, GPU
52 C, no other city server). gpuWatch over the session: median 58 C, max 75 C, power-capped 36 % of the samples:
verdict HOT (by the capped share; the temperature stayed low): absolute times are upper bounds, the pairs count.
Each boot a fresh tab, page in front (`hasFocus` true at every poll), one city tab, browser.lock held. Probe:
debug/spawnAB.js, medians: tools/perf/spawnAB.mjs.

**Method note (cache cap).** A first alternated series in ONE browser profile thrashed the cache: OLD and NEW have their
own cache keys, the cap is 800 MB (~16 full tiles), so each boot evicted the other variant's tiles ("miss (not
cached)": NEW 0/9 after every OLD pair). Real players run one variant only. The A/B therefore ran in two isolated
browser contexts (one cache each, kept alive by a parked about:blank), one cold boot each first (listed apart), then
alternated NEW / OLD / OLD / NEW / NEW / OLD / OLD / NEW.

| ?game=police (warm cache, n = 4 each) | OLD | NEW |
|---|---|---|
| cover -> play (median) | **28.2 s** (27.8-29.0) | **23.1 s** (22.6-24.0) |
| spawn third person boot | 9.1 s | 0.8 s |
| spawn teleport (+ area) = the spawn hold | 12.4 s | 14.5 s |
| police spawn (teleport + area, third person) | 21.9 s | 15.4 s |
| ring tile cache hits | 3 / 9 every boot (E4 E5 D5) | 9 / 9 every boot |
| ring tile worker time (median of medians) | F4 22.7 s, E3 14.7, F3 22.8, F5 9.6, D3 6.7, D4 6.5 (builds) | 0.07-0.26 s |
| duplicate worker builds per boot | D3 and / or D4 twice | none |

Cold first boots (empty cache): NEW 26.2 s cover -> play (0/9), OLD 27.7 s (0/9). The spawn hold is longer in NEW
because the character boot no longer runs in front of it (the ring tiles land inside the hold instead of beside the
boot); the spawn total and the time to play fall.

| warm, n = 2 each | OLD cover -> play | NEW cover -> play | hits OLD / NEW |
|---|---|---|---|
| ?game=falcon | 26.6 s (27.8, 25.5) | 24.4 s (27.4, 21.5) | 0/9, 4/9 / 5/9, 9/9 |
| default boot (start menu) | 25.2 s (25.2, 25.2) | 20.7 s (21.4, 20.0) | 4/9, 4/9 / 9/9, 9/9 |

Falcon caveats: its 1st warm NEW boot had 5/9 because J6 H7 I7 J7 were built last in the cold boot and its tab was
closed ~1.5 s after play, before their cache writes ended ("not cached"); the OLD context also held the police ring
by then and evicted tiles (one boot read "meta without its tile" for 7 tiles: the cap evicts a tile blob before its
meta). Both are harness / cap effects, not the fix. The default boot's NEW cold run was already warm (the falcon start
shares the Saint-Job ring I6).

## Left

- The cache cap: 800 MB is ~16 full tiles; a police start + a falcon start already fill it. "meta without its tile"
  after eviction is handled as a miss but costs a read; evict meta + tile together.
- A cold boot's last tiles are lost when the tab closes before their cache write; harmless for players.
- loadTile's own waits (finding 5) and the cover's compile (finding 4) are the next levers for cover -> play.
