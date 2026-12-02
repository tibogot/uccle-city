---
status: provisional
added: 2026-12-02
check: `tilespeed` (tools/audit/tileSpeedCheck.mjs: a node round trip of viewer/tilePack.js with empty buffers between others, shared views, nested Map / Set and non-finite numbers; ?tilepack=old still reproduces the failure; capiGet's failure is never swallowed silently; an unreadable blob is said, warned once and dropped; the miss reason goes back to the page; the features rows)
---
**Rule.** What a cache stores must read back to the same thing, for every shape the builder can produce (empty arrays included). A read that fails is never a silent miss: it is said (the miss reason goes back with the answer), warned once a session, and the bad entry is dropped so it is not read again. A packer change gets a node round-trip test of its awkward shapes in the gate.

**Why.** viewer/tilePack.js gave an empty typed array no room in the blob, so the next buffer got the same offset; the reader keyed its buffers on the offset alone and handed the empty one to that buffer's views ("Invalid typed array length"). `capiGet(...).catch(() => null)` turned the throw into a plain miss, so 6 of the police ring's 9 full tiles (F3 F4 E3 F5 D3 D4) were rebuilt on every visit (13-42 s of worker each under load) and stored broken again; only E4, E5 and D5 hit. Nothing showed it: the tiles came, only slowly. Now every buffer gets its own offset, the reader keys on offset + length (an old blob reads too), the miss reason is in `__tileTrace.reqs` (`miss`). Measured 2026-12-02: the 2nd `?game=police` load hit all 9 ring tiles (worker 0.1-0.3 s each, was 7-25 s builds). docs/perf/TILESPEED_2026-11-29.md.

**Switch.** `?tilepack=old` = the old writer AND reader (its own cache keys): the old miss loop, for A/Bs.