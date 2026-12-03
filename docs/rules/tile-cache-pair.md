---
status: provisional
added: 2026-12-03
check: `tilecachepair` (tools/audit/tileCachePairCheck.mjs: the real viewer/tileCache.js over an in-memory Cache API: fill past the cap, the bump racing a sweep, every half / stale / short / corrupted / unreadable entry a clean miss that removes what is left, orphan blobs swept, a failed second put leaves nothing, the fixes in __tileTrace.cacheFix; self-tests on ?spawn2=old's old read / write)
---
**Rule.** When one cached thing is stored as several entries (the browser tile cache: a tile's blob and its meta), they live and die together: the payload is written first and the small record last (the commit), a delete removes the record first and awaits it, then the payload; both carry one write id. A read that finds only one half, two halves of different writes, a payload shorter than its record says, or a record or payload that does not parse, is a clean miss that removes what is left (and says so: the miss reason, `__tileTrace.cacheFix`). Anything that rewrites the record (an LRU bump) checks afterwards that the payload is still there. The size sweep removes orphans of either half and counts every payload it keeps.

**Why.** viewer/tileCache.js's Cache API store bumped a tile's meta with a blind `put` after the read; when another worker's cap sweep removed the pair in between, the meta came back without its tile ("meta without its tile" for 7 tiles in one falcon boot, 2026-12-02). Such a read was a miss that left the orphan in place (read again on every visit), and the sweep still counted its bytes, so it evicted real tiles for it. A blob whose meta never landed (the tab closed between the two puts, a quota error) was invisible to the sweep, which lists metas only: bytes outside the 800 MB cap for ever. The deletes were fired unawaited, in either order. docs/perf/SPAWN2_2026-12-03.md.

**Switch.** `?spawn2=old` = the old read and write (capiGetOld / capiPutOld; the same cache keys, so one cache serves the A/B).
