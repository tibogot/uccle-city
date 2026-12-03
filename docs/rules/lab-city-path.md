---
status: provisional
added: 2026-12-03
check: `treelab` (tools/audit/treeLabCheck.mjs: the Tree Lab catalogue's imports and calls)
---
**Rule.** A lab that shows what the city draws (the Tree Lab catalogue, the Material Lab catalogue) draws it through the
city's OWN code and assets: the same builder (the city tree pool through `buildStylizedTreeField`, the shrubs through
`bushPool().addBushes`, the far trees through the city's impostor kit), the same lookups (the crowns' species through
`setCrownSpecies` / `speciesAt`), the same renderer path (post.js + the TAAU upscaler) and light (viewer/lighting.js,
the time of day through viewer/bike/bikeTime.js), and what the city reads at boot (the season: `?day=` / `?season=`) is
set the way the city reads it (a reload). No lab-only copy of a species, material or shader; no variant option that
bypasses the city path. Our own panel (viewer/panelUI.js), no light made at runtime.

**Why.** The Tree Lab of 2026-11-12 built its trees with `buildField(.., { variantOf })`, which skips the city pool:
it never showed the autumn crowns, the crown thinning, the bare winter twigs or the bushes the city has drawn since,
and its numbers (draws, LOD) were not the city's. A lab that is not the city's path tunes something the city does not
draw.
