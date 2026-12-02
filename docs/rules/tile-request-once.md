---
status: provisional
added: 2026-12-02
check: `tilespeed` (tools/audit/tileSpeedCheck.mjs: tileData joins a running build nobody has taken; the running build is registered and cleared on its answer; prefetchTiles (and pumpBoot through it) skips tiles in flight, loaded or loading; ?tileonce=old keeps the old path)
---
**Rule.** One worker build per tile at a time. A request for a tile whose build is already running (a boot / hold prefetch, a prefetch the stream dropped) takes that build; a prefetch never starts a tile that is in flight, loaded or loading.

**Why.** The boot's ring (pumpBoot's bootRing) kept tiles stream() had already prefetched or loaded, and stream() dropped prefetches that were still building: D3 / D4 / F3 were built twice in one police boot (D3 on a hold worker and on full0: 20 s of full0 lost under the loader), each duplicate a full worker build competing with the ring the loader waits for. Now tileData keeps the running requests by "name|lite" (`inFlight`, with `taken` once a loadTile has it) and joins an untaken one; prefetchTiles skips what is in flight or `tileTaken` (the stream's pending + the world's tiles). docs/perf/TILESPEED_2026-11-29.md.

**Switch.** `?tileonce=old` = as before (a second build beside a running one).