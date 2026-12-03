// Tile worker: builds a tile's CPU data off the main thread (see tileData.js).
// The browser loads the bundled copy, tileWorker.bundle.js (node tools/build_worker.mjs), because module
// workers don't see the page's import map and vendor/roads imports three's earcut by bare name.
// Built tiles are kept in IndexedDB (viewer/tileCache.js): a second visit reads them back instead (?tilecache=0: off).
import { buildTileData, buildLiteData, transferables, setBuiltTiles } from "./tileData.js";
import { cached, missWhy, cacheFix } from "./tileCache.js";

// errors outside a build's own try (a rejected promise nobody awaits, a throw in a callback) never reached the page:
// forwarded as { fatal } (main.js: console.error + the loader's error line)
self.addEventListener("unhandledrejection", (e) => self.postMessage({ fatal: String(e.reason?.stack || e.reason) }));
self.addEventListener("error", (e) => self.postMessage({ fatal: String(e.error?.stack || e.message) }));

// (claude/tilespeed, viewer/tileTrace.js) each answer carries the worker's own timestamps (epoch ms): when its handler
// started, how many builds it already held (they all run at once), the cache read / the build, when it posted back
let held = 0;
const epoch = () => performance.timeOrigin + performance.now();
self.onmessage = async (e) => {
  const { id, entry, base, lite, tiles } = e.data;
  if (tiles) setBuiltTiles(tiles);   // (rule boot-no-404) the manifest's built tiles: no request for a tile past the grid
  const tt = { in: epoch(), held: held++, hit: true, buildMs: 0, cacheMs: 0 };
  try {
    let tb = 0;
    const r = await cached(entry, lite, base, () => { tt.hit = false; tb = epoch(); tt.cacheMs = Math.round(tb - tt.in); return (lite ? buildLiteData : buildTileData)(entry, base).finally(() => { tt.buildMs = Math.round(epoch() - tb); }); });
    if (tt.hit) tt.cacheMs = Math.round(epoch() - tt.in);
    tt.out = epoch(); held--;
    if (!tt.hit) tt.miss = missWhy.get(`${entry.name}|${lite ? 1 : 0}`) ?? "?";
    if (cacheFix.length) tt.cacheFix = cacheFix.splice(0);   // (claude/spawn2, rule tile-cache-pair) half entries this worker removed since its last answer
    self.postMessage({ id, r, tt }, [...transferables(r)]);
  } catch (err) {
    held = Math.max(0, held - 1);
    self.postMessage({ id, error: String(err?.stack || err) });
  }
};
