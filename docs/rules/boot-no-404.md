---
status: provisional
added: 2026-12-03
check: `boot404` (tools/audit/bootNo404Check.mjs); the tour server's run.json `server404`, flagged by tools/tour/compare.mjs
---
**Rule.** A city boot (the default, the games, a quick boot) asks the server for no file that does not exist. A loader
asks only for files it knows exist: a park kit's `<kit>_nrm.jpg` only for the kits in viewer/parkKit.js
`KIT_NORMAL_MAPS` (= the kits whose Blender script bakes one), and the tile builder (viewer/tileData.js) asks for a
neighbour's DTM grid, garden file or street-model inputs only for a tile in the manifest (`setBuiltTiles`, the names
the page sends with every worker request); a sparse per-tile layer asks only through its summary (data/furniture
summary.json `perTile`, as cityFuel does with its stations); "try it and swallow the 404" is not a way to find out. The gate builds a rim
tile (C3) as the worker does and wants no missing request (self-test: the same build without the names asks for 8;
both give the same data), checks the kits' list against models/parkkit/ both ways, every built tile's own files and
the main thread's per-tile layers (a file for every tile, or listed in the layer's summary).
The tour server prints every 404 and writes the tour's into run.json (`server404`); compare.mjs flags a run that has any.

**Why.** Every default boot logged a 404 for models/parkkit/timberkit_nrm.jpg (the loader asked every kit for a normal
map and caught the failure; only the rock kit bakes one) and the police game four more for data/tiles/C2/terrain.json,
terrain.u16, surfaces.json, markings.json (the builder asked for all 8 neighbours and every tile a street chain crosses,
past the edge of the 120 built tiles: 49 rim tiles did it), plus the gardens of B3 / C2 for C3; the street furniture
asked every tile for data/furniture/<T>.json, which exists for 97 (the tour: H9, I8, K7). The first tour with the 404
list (foundation 4be45587) counted 37 different missing files. All the answers were
swallowed into null, so only the network panel showed them (noise that hides a real missing file, and wasted requests
in the boot's critical path).
