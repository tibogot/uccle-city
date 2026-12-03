// gate row `boot404` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "boot404",
  script: "tools/audit/bootNo404Check.mjs",
  node: ["--import", "./tools/road_audit/register.mjs"],
  args: ["--quiet"],
  guards: "a city boot asks for no missing file (rule boot-no-404, claude/tourpeds: every boot logged a 404 for models/parkkit/timberkit_nrm.jpg, the police game four for data/tiles/C2/...): the park kits' KIT_NORMAL_MAPS = the kits with a baked <kit>_nrm.jpg (both ways) and the loader asks only those; every kit's glb / json / AO exist; the rim tile C3 built as the worker builds it (the manifest's names via setBuiltTiles) fetches no missing file, the same build without the names asks for 8 (self-test) and both give the same data; every built tile's own files exist (manifest files, gardens / streetlife / bldclass, tramfit on tram tiles); the main thread's per-tile layers have a file per tile (gardens, streetlife, plants, ivy, stops, streetkit) or ask through their summary (cityFurniture perTile = the 97 files, 23 tiles answered 404 before; cityFuel stations); viewer/main.js sends the names with every tile request, the worker passes them on",
  timeout: 120,
  deps: ["viewer/parkKit.js", "models/parkkit/", "viewer/tileData.js", "viewer/street/inputs.js", "viewer/tileWorker.js", "viewer/main.js", "data/tiles/manifest.json", "viewer/furniture2/cityFurniture.js", "viewer/fuel/cityFuel.js", "data/furniture/", "data/fuel/summary.json", "data/gardens/", "data/streetlife/", "data/plants/", "data/stops/", "data/streetkit/", "tools/audit/bootNo404Check.mjs"],
};
