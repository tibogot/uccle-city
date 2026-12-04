---
added: 2026-12-04
check: `crowns` (tools/audit/crownsCheck.mjs "pure tables memoized": timing(s) one object per species, the fresh colours bit for bit, frozen)
---
**Rule.** A value derived only from a constant table (a species' colours parsed from hex, linearised, through the
albedo curve) is built once per key and frozen, never rebuilt inside a per-card / per-instance / per-sample loop. The
JS twins of shaders (viewer/leaves/crownSeason.js `timing`) are called per card by the gate rows and the city's
streaming (cityStream speciesThin), so their table lookups must be lookups. A gate row's time limit is set from its
worst case on an E-core (Intel hybrid laptop: a windowless child can land on one while the P-cores are busy), not from
a quiet P-core run.

**Why.** The `crowns` gate row went from 63 s to 157-264 s (and failed its 120 s limit) on 2026-12-04 with its code
untouched: the machine had Chrome / tour jobs on the P-cores and the row's single thread ran on an E-core (pinned to
one: 200 s vs 50 s). The cost underneath was ours: `timing(s)` rebuilt four colours (hex parse, sRGB pow, albedo)
on every call, ~60 % of the row's CPU (cpu-prof: lin 22 %, crownAlbedo 20 %, lin's map 16 %). Memoized: 47.6 -> 16.4 s,
the row's whole output identical.
