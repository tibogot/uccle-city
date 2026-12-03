// TILE CACHE (2026-11-13, perf audit): a built tile (tileData.js, ~37 MB of typed arrays for a full tile) kept in the
// browser's IndexedDB, so a second visit skips the worker build: I6 builds in ~3,000 ms, reads back in ~40 ms.
// Runs INSIDE the tile worker (tileWorker.js): the main thread never waits on it.
//
// Never stale (each must match, else the tile is rebuilt):
//   - the KEY: the tile entry as the page sends it (its files carry the manifest's ?v= build stamp, and every option
//     flag: kit, grass, rail, hide...), lite or full, the data base URL, and a hash of THIS worker's code (any change
//     to the tile builder = a new bundle = new keys);
//   - the DEPENDENCIES: every other file the build fetched without a ?v= stamp (rail.json, overrides.json, the hero
//     bridges' notes, osm_grass.json, street life...): their ETag / Last-Modified are stored with the tile and
//     re-checked (HEAD, no-cache) on a hit. A file that gives neither header makes the tile uncacheable.
// Size: at most LIMIT bytes, oldest used first out. Any IndexedDB failure (quota, private mode) = no cache, never an
// error. On by default since boot2 (2026-11-15, docs/BOOT.md: return visits' cover 30-31 s -> 20-25 s); ?tilecache=0 in the page: off.

const DB = "uccle-tiles", STORE = "tiles", META = "meta", VERSION = 1;   // tiles: key -> { key, r }; meta: key -> { key, at, bytes, deps, name }
const LIMIT = 600 * 1048576;            // ~16 full tiles

let dbP = null;
function db() {
  // (a database opened elsewhere without our stores, e.g. by a console check: upgraded one version up to add them)
  const open = (v) => new Promise((res) => {
    try {
      const q = indexedDB.open(DB, v);
      q.onupgradeneeded = () => { for (const s of [STORE, META]) if (!q.result.objectStoreNames.contains(s)) q.result.createObjectStore(s, { keyPath: "key" }); };
      q.onsuccess = () => {
        const d = q.result;
        // (perfgame round 3) another worker's upgrade waits for every open connection to close: close ours (the next
        // request reopens), else its open hung until the 8 s deadline and the cache went off for the session
        d.onversionchange = () => { d.close(); dbP = null; };
        if ([STORE, META].every((s) => d.objectStoreNames.contains(s))) return res(d);
        const next = d.version + 1; d.close(); open(next).then(res);
      };
      q.onerror = () => res(null);
      q.onblocked = () => res(null);
    } catch { res(null); }
  });
  return (dbP ||= new Promise((res) => {
    try { const q = indexedDB.open(DB); q.onsuccess = () => { const v = Math.max(VERSION, q.result.version); q.result.close(); open(v).then(res); }; q.onerror = () => res(null); q.onblocked = () => res(null); }
    catch { res(null); }
  }));
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/** FNV-1a 32-bit over a string, twice with different seeds -> 16 hex chars */
function hash(s) {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x01000197); }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}

let codeP = null;
/** this worker's own code, hashed once (the bundle the browser loaded) */
// (perfgame round 4: the hash tools/build_worker.mjs writes into the bundle, at once; the fetch only for an old bundle)
const codeHash = () => (codeP ||= self.__TILE_CODE_HASH ? Promise.resolve(self.__TILE_CODE_HASH) : fetch(self.location.href, { cache: "no-cache" }).then((r) => r.text()).then(hash).catch(() => null));

export function cacheKey(entry, lite, base, code) {
  const { cache, cacheStore, spawn2Old, ...e } = entry;   // (claude/spawn2: ?spawn2=old reads / writes the same entries, one cache for the A/B)
  return hash(JSON.stringify({ e, lite: !!lite, base, code }));
}

// (perfgame round 4: a missing optional file (404) is a stable state too: "status:404", re-checked like a tag; before,
// one optional file a tile looks for and does not find made the whole tile uncacheable)
const tagOf = (r) => (!r.ok ? `status:${r.status}` : r.headers.get("etag") || r.headers.get("last-modified") || null);
const stamped = (url) => /[?&]v=/.test(url);

// fetches made while a build runs (every build the worker runs at once records them: a superset, never a miss), and
// every unstamped file this worker ever fetched (shared files are fetched ONCE per worker, by the first build: rail.json,
// overrides.json...; later tiles use them without fetching, so each tile depends on all of them)
const recording = new Set();
const everFetched = new Map();
const realFetch = self.fetch.bind(self);
self.fetch = async (input, init) => {
  const r = await realFetch(input, init);
  {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
    if (!url) return r;
    if (!stamped(url)) { everFetched.set(url, tagOf(r)); for (const deps of recording) deps.set(url, tagOf(r)); }
  }
  return r;
};

/** A cached tile for this request, or null. */
export async function cacheGet(entry, lite, base) {
  if (entry.cache !== true) return null;
  try {
    const [d, code] = await Promise.all([db(), codeHash()]);
    if (!d || !code) return null;
    const key = cacheKey(entry, lite, base, code);
    const meta = await req(d.transaction(META).objectStore(META).get(key));
    if (!meta) { say(entry, lite, "miss (not cached)", key); return null; }
    // the unstamped files it was built from: unchanged?
    for (const [url, tag] of meta.deps) {
      const r = await realFetch(url, { method: "HEAD", cache: "no-cache" }).catch(() => null);
      if (!r || !r.ok || tagOf(r) !== tag) { say(entry, lite, `miss (${url} changed: ${tag} -> ${r && tagOf(r)})`); drop(d, [key]); return null; }
    }
    const rec = await req(d.transaction(STORE).objectStore(STORE).get(key));
    if (!rec) { drop(d, [key]); return null; }
    d.transaction(META, "readwrite").objectStore(META).put({ ...meta, at: Date.now() });   // recently used (the small record only)
    return rec.r;
  } catch (e) { say(entry, lite, "miss (error " + (e?.message || e) + ")"); return null; }
}
const DEBUG = false;          // true: log why a tile missed the cache (worker console)
/** (claude/tilespeed) why the last read of a tile missed (the worker hands it back with the answer: viewer/tileTrace.js) */
export const missWhy = new Map();
function say(entry, lite, msg, key = "") { missWhy.set(`${entry.name}|${lite ? 1 : 0}`, msg); if (DEBUG) console.log(`[tilecache] ${entry.name}${lite ? " (far)" : ""}: ${msg} ${key}`); }

// polish1 (2026-11-15): an IndexedDB that never answers (seen after a Chrome crash: the open / get fired no event at
// all) held the start tile forever, the boot stuck on "Compiling shaders" (stage "tiles"). Every cache step now has a
// deadline: past it the tile is a miss and is built (the cache is skipped for the rest of the session).
let dead = false;
const READ_MS = 2500;
const deadline = (p, ms, what) => Promise.race([p, new Promise((res) => setTimeout(() => { if (!dead) console.warn(`[tilecache] ${what}: no answer in ${ms} ms, cache off for this session`); dead = true; res(null); }, ms))]);

// ------------------------------------------------------------------------------------------------ the Cache API store
// perfgame round 4 (?tilecache=idb: the IndexedDB store above, as before). The IndexedDB store never answered in the
// play sessions of 2026-11-16 (every read past its deadline, in every worker: the cache was off, the start tile built
// again on every visit, 19 s for E4). Its weak points: up to 4 workers opening / upgrading the same database, ~37 MB
// readwrite transactions (a full tile) that every read queues behind, and the dependency check's HEAD requests one
// after another inside the read. The Cache API has no transactions, no versions, no blocking between workers: a tile
// is ONE Response body (viewer/tilePack.js: its typed arrays back to back + a JSON skeleton) and a small meta entry
// (its dependencies' ETags); the dependencies are checked IN PARALLEL and each URL once per worker session; the write
// happens after the tile went back to the page (packed first, then put in the background).
import { packTile, unpackTile } from "./tilePack.js";
if (typeof caches !== "undefined") caches.delete("tilecache-v1").catch(() => {});   // (v1: the packer without shared references)
const CNAME = "tilecache-v2";
let CAP_BYTES = 800 * 1048576;   // (~16 full tiles + the far ring)
let warnedNull = false, warnedBad = false;
const urlOf = (key, what) => `${self.location.origin}/__tilecache/${key}/${what}`;
const tagMemo = new Map();          // url -> Promise<tag> (one HEAD per url per worker session)
const tagNow = (url) => { if (!tagMemo.has(url)) tagMemo.set(url, realFetch(url, { method: "HEAD", cache: "no-cache" }).then((r) => tagOf(r)).catch(() => null)); return tagMemo.get(url); };
async function capiGetOld(entry, lite, base) {
  if (entry.cache !== true || typeof caches === "undefined") return null;
  const code = await codeHash(); if (!code) return null;
  const key = cacheKey(entry, lite, base, code), c = await caches.open(CNAME);
  const metaR = await c.match(urlOf(key, "meta"));
  if (!metaR) { say(entry, lite, "miss (not cached)", key); return null; }
  const meta = await metaR.json();
  const tags = await Promise.all(meta.deps.map(([u]) => tagNow(u)));
  if (meta.deps.some(([, t], i) => tags[i] !== t)) { say(entry, lite, `miss (a dependency changed: ${meta.deps.filter(([, t], i) => tags[i] !== t).slice(0, 2).map(([u, t], i) => `${u.split("/").slice(-2).join("/")} ${t} -> ${tags[meta.deps.findIndex((d) => d[0] === u)]}`).join("; ")})`); c.delete(urlOf(key, "meta")); c.delete(urlOf(key, "tile")); return null; }
  const res = await c.match(urlOf(key, "tile"));
  if (!res) { say(entry, lite, "miss (meta without its tile)"); return null; }
  // (claude/tilespeed, rule tile-cache-roundtrip) a blob that does not read back is said (once a session) and dropped:
  // the silent miss rebuilt the same tiles on every visit and stored them broken again
  let r;
  try { r = unpackTile(await res.arrayBuffer(), { old: entry.packOld === true }); }
  catch (e) {
    say(entry, lite, `miss (unreadable: ${e?.message || e})`);
    if (!warnedBad) { warnedBad = true; console.warn(`[tilecache] ${entry.name}${lite ? " (far)" : ""}: the stored tile does not read back (${e?.message || e}): dropped, rebuilt`); }
    c.delete(urlOf(key, "meta")); c.delete(urlOf(key, "tile")); return null;
  }
  c.put(urlOf(key, "meta"), new Response(JSON.stringify({ ...meta, at: Date.now() }), { headers: { "content-type": "application/json" } })).catch(() => {});   // (recently used)
  return r;
}
function capiPutOld(entry, lite, base, r, deps) {
  if (entry.cache !== true || typeof caches === "undefined") return;
  if ([...deps.values()].some((t) => t == null)) {                         // a dependency we cannot re-check: not cached
    if (!warnedNull) { warnedNull = true; console.warn(`[tilecache] ${entry.name}${lite ? " (far)" : ""} not stored: no ETag / Last-Modified on ${[...deps].filter(([, t]) => t == null).map(([u]) => u).slice(0, 4).join(", ")}`); }
    return;
  }
  let blob;
  try { blob = packTile(r, { old: entry.packOld === true }); } catch (e) { say(entry, lite, "not stored: " + e.message); return; }   // (packed now: the caller transfers r's buffers)
  (async () => {
    const code = await codeHash(); if (!code) return;
    const key = cacheKey(entry, lite, base, code), c = await caches.open(CNAME);
    await c.put(urlOf(key, "tile"), new Response(blob, { headers: { "content-type": "application/octet-stream" } }));
    await c.put(urlOf(key, "meta"), new Response(JSON.stringify({ name: entry.name, lite: !!lite, at: Date.now(), bytes: blob.byteLength, deps: [...deps.entries()] }), { headers: { "content-type": "application/json" } }));
    // over CAP_BYTES: the least recently used go (bytes, not a count: a far tile is ~2-4 MB, a full one ~40 MB; a count
    // cap let the far ring push out the full tiles)
    const metas = (await c.keys()).filter((q) => q.url.endsWith("/meta"));
    // (another worker's sweep can delete an entry between keys() and match(): skip it instead of failing the sweep)
    const info = (await Promise.all(metas.map(async (q) => {
      const res = await c.match(q); if (!res) return null;
      const m = await res.json().catch(() => null); return m ? [q.url, m.at || 0, m.bytes || 0] : null;
    }))).filter(Boolean);
    let total = info.reduce((n, x) => n + x[2], 0);
    if (total > CAP_BYTES) {
      info.sort((a, b) => a[1] - b[1]);
      for (const [u, , b] of info) { if (total <= CAP_BYTES) break; c.delete(u); c.delete(u.replace(/\/meta$/, "/tile")); total -= b; }
    }
  })().catch((e) => console.warn(`[tilecache] ${entry.name}${lite ? " (far)" : ""} not stored: ${e?.message || e}`));
}

// ------------------------------------------------------------------------------- one tile = one pair (claude/spawn2)
// (rule tile-cache-pair, docs/perf/SPAWN2_2026-12-03.md; ?spawn2=old: capiGetOld / capiPutOld above) a tile is TWO Cache
// API entries, its blob ("tile") and its small "meta" (dependencies, LRU time, bytes). The old code let them part:
//   - the LRU bump (a blind put of the meta after the read) could land after another worker's sweep had deleted both:
//     the meta came back without its tile ("meta without its tile", 7 tiles in one falcon boot of 2026-12-02), and a
//     read of it was a miss that left the orphan in place (read again on every visit, its bytes still counted by the
//     sweep, so it evicted real tiles for it);
//   - a blob whose meta never landed (the tab closed between the two puts, a failed put) was never seen by the sweep
//     (it lists metas only): bytes on disk outside the cap, forever;
//   - the deletes were fired without awaiting, in either order.
// Now: the meta is the pair's commit record (the tile is written first, the meta last; a delete removes the meta first,
// awaited, then the tile), both carry one write id (x-tile-id / meta.id: a meta and a blob of two different writes are
// a stale pair), a half-present / stale / unreadable / short entry is a CLEAN miss that removes what is left of it
// (said in the miss reason and logged in __tileTrace.cacheFix), the bump checks that the tile is still there (else it
// takes its meta back out), and the sweep removes orphan metas, orphan blobs older than ORPHAN_MS (a younger one may be
// another worker's write between its two puts) and counts every blob it keeps.
let ORPHAN_MS = 120000;
/** (claude/spawn2) half entries found and removed, handed to the page with the worker's next answer (tileWorker.js tt.cacheFix) */
export const cacheFix = [];
const fixed = (what, name, why) => { cacheFix.push({ what, name, why, at: Date.now() }); if (cacheFix.length > 64) cacheFix.shift(); };
let writeN = 0;
const newId = () => `${Date.now().toString(36)}-${(++writeN).toString(36)}-${Math.floor(Math.random() * 2 ** 31).toString(36)}`;
/** remove one tile's pair: the meta first (a reader that finds no meta has a clean miss), then the blob */
async function dropPair(c, key) {
  await c.delete(urlOf(key, "meta")).catch(() => false);
  await c.delete(urlOf(key, "tile")).catch(() => false);
}
async function capiGet(entry, lite, base) {
  if (entry.cache !== true || typeof caches === "undefined") return null;
  const code = await codeHash(); if (!code) return null;
  const key = cacheKey(entry, lite, base, code), c = await caches.open(CNAME);
  const half = async (why) => { say(entry, lite, `miss (half entry: ${why}, dropped)`); fixed("read", entry.name + (lite ? " (far)" : ""), why); await dropPair(c, key); return null; };
  const metaR = await c.match(urlOf(key, "meta"));
  if (!metaR) {
    // a blob without its meta: another worker's write between its two puts (young), or an orphan (old: removed)
    const t = await c.match(urlOf(key, "tile"));
    if (t && Date.now() - (+t.headers.get("x-tile-at") || 0) > ORPHAN_MS) return half("tile without its meta");
    say(entry, lite, "miss (not cached)", key); return null;
  }
  let meta = null;
  try { meta = await metaR.json(); } catch {}
  if (!meta || !Array.isArray(meta.deps)) return half("unreadable meta");
  const tags = await Promise.all(meta.deps.map(([u]) => tagNow(u)));
  if (meta.deps.some(([, t], i) => tags[i] !== t)) { say(entry, lite, `miss (a dependency changed: ${meta.deps.filter(([, t], i) => tags[i] !== t).slice(0, 2).map(([u, t]) => `${u.split("/").slice(-2).join("/")} ${t} -> ${tags[meta.deps.findIndex((d) => d[0] === u)]}`).join("; ")})`); await dropPair(c, key); return null; }
  const res = await c.match(urlOf(key, "tile"));
  if (!res) return half("meta without its tile");
  const tid = res.headers.get("x-tile-id");
  if ((meta.id || tid) && meta.id !== tid) return half("meta and tile of two different writes");
  let buf;
  try { buf = await res.arrayBuffer(); } catch (e) { return half(`tile body unreadable: ${e?.message || e}`); }
  if (meta.bytes != null && buf.byteLength !== meta.bytes) return half(`tile ${buf.byteLength} bytes, its meta says ${meta.bytes}`);
  let r;
  try { r = unpackTile(buf, { old: entry.packOld === true }); }
  catch (e) {
    say(entry, lite, `miss (unreadable: ${e?.message || e})`);
    if (!warnedBad) { warnedBad = true; console.warn(`[tilecache] ${entry.name}${lite ? " (far)" : ""}: the stored tile does not read back (${e?.message || e}): dropped, rebuilt`); }
    fixed("read", entry.name + (lite ? " (far)" : ""), "unreadable tile");
    await dropPair(c, key); return null;
  }
  // (recently used) the bump, then the tile checked again: a sweep that removed the pair meanwhile does not get its meta back
  (async () => {
    await c.put(urlOf(key, "meta"), new Response(JSON.stringify({ ...meta, at: Date.now() }), { headers: { "content-type": "application/json" } }));
    if (!(await c.match(urlOf(key, "tile")))) { await c.delete(urlOf(key, "meta")); fixed("bump", entry.name + (lite ? " (far)" : ""), "the tile left during the read: its meta taken back out"); }
  })().catch(() => {});
  return r;
}
/** store a built tile (the blob, then its meta = the commit), then the sweep; returns the background write's promise */
function capiPut(entry, lite, base, r, deps) {
  if (entry.cache !== true || typeof caches === "undefined") return null;
  if ([...deps.values()].some((t) => t == null)) {                         // a dependency we cannot re-check: not cached
    if (!warnedNull) { warnedNull = true; console.warn(`[tilecache] ${entry.name}${lite ? " (far)" : ""} not stored: no ETag / Last-Modified on ${[...deps].filter(([, t]) => t == null).map(([u]) => u).slice(0, 4).join(", ")}`); }
    return null;
  }
  let blob;
  try { blob = packTile(r, { old: entry.packOld === true }); } catch (e) { say(entry, lite, "not stored: " + e.message); return null; }   // (packed now: the caller transfers r's buffers)
  return (async () => {
    const code = await codeHash(); if (!code) return;
    const key = cacheKey(entry, lite, base, code), c = await caches.open(CNAME), id = newId(), at = Date.now();
    try {
      await c.put(urlOf(key, "tile"), new Response(blob, { headers: { "content-type": "application/octet-stream", "x-tile-id": id, "x-tile-at": String(at), "x-tile-bytes": String(blob.byteLength) } }));
      await c.put(urlOf(key, "meta"), new Response(JSON.stringify({ name: entry.name, lite: !!lite, at, bytes: blob.byteLength, id, deps: [...deps.entries()] }), { headers: { "content-type": "application/json" } }));
    } catch (e) { await dropPair(c, key); throw e; }                       // (a quota error between the two: no half entry left)
    await sweep(c);
  })().catch((e) => console.warn(`[tilecache] ${entry.name}${lite ? " (far)" : ""} not stored: ${e?.message || e}`));
}
/** over CAP_BYTES: the least recently used PAIRS go (bytes, not a count); orphans of either half go first */
async function sweep(c) {
  const byKey = new Map();
  for (const q of await c.keys()) {
    const m = /\/__tilecache\/([^/]+)\/(meta|tile)$/.exec(q.url); if (!m) continue;
    const e = byKey.get(m[1]) || {}; e[m[2]] = q; byKey.set(m[1], e);
  }
  const live = [];
  let total = 0;
  // (another worker's sweep can delete an entry between keys() and match(): it is skipped)
  await Promise.all([...byKey].map(async ([key, e]) => {
    if (e.meta && !e.tile) { await c.delete(e.meta).catch(() => false); fixed("sweep", key, "meta without its tile"); return; }
    if (e.tile && !e.meta) {
      const t = await c.match(e.tile); if (!t) return;
      if (Date.now() - (+t.headers.get("x-tile-at") || 0) > ORPHAN_MS) { await c.delete(e.tile).catch(() => false); fixed("sweep", key, "tile without its meta"); }
      else total += +t.headers.get("x-tile-bytes") || 0;                   // (another worker's write in progress: counted, kept)
      return;
    }
    const res = await c.match(e.meta); if (!res) return;
    const m = await res.json().catch(() => null);
    if (!m) { await dropPair(c, key); fixed("sweep", key, "unreadable meta"); return; }
    live.push([key, m.at || 0, m.bytes || 0]); total += m.bytes || 0;
  }));
  if (total <= CAP_BYTES) return;
  live.sort((a, b) => a[1] - b[1]);
  for (const [key, , b] of live) { if (total <= CAP_BYTES) break; await dropPair(c, key); total -= b; }
}
/** (claude/spawn2) for tools/audit/tileCachePairCheck.mjs: the Cache API store's steps, the cap and the orphan age */
export const __capi = { get: capiGet, put: capiPut, getOld: capiGetOld, putOld: capiPutOld, sweep, setCap: (n) => { CAP_BYTES = n; }, setOrphanMs: (n) => { ORPHAN_MS = n; } };

/** Build through the cache: returns the result (the caller then transfers its buffers). */
export async function cached(entry, lite, base, build) {
  if (entry.cacheStore !== "idb") {
    // (the deadline stays as a safety net: a store that does not answer is a miss, not a stuck tile)
    // (round 4: no "cache off" on a slow read any more: the read's wall time includes OTHER tiles' builds on this worker
    // (a build runs for seconds without yielding; this worker holds several requests), which is what fired the 2.5-8 s
    // deadlines on 2026-11-16, with an empty cache too. A read past 30 s is a miss for that tile only)
    const get = entry.spawn2Old === true ? capiGetOld : capiGet, put = entry.spawn2Old === true ? capiPutOld : capiPut;   // (claude/spawn2, rule tile-cache-pair)
    const hit = await Promise.race([get(entry, lite, base).catch((e) => { say(entry, lite, `miss (read error: ${e?.message || e})`); return null; }), new Promise((res) => setTimeout(() => res(null), 30000))]);
    if (hit) { hit.times = { ...(hit.times || {}), cache: true }; return hit; }
    const deps = new Map();
    recording.add(deps);
    let r;
    try { r = await build(); } finally { recording.delete(deps); }
    for (const [u, tg] of everFetched) if (!deps.has(u)) deps.set(u, tg);
    if (!dead) put(entry, lite, base, r, deps);
    return r;
  }
  if (dead) entry = { ...entry, cache: false };
  // (perfgame round 3: 2.5 s, was 8: a hit answers in ~40-300 ms; an IndexedDB that hangs held the start tile 8 s)
  const hit = await deadline(cacheGet(entry, lite, base), READ_MS, `read ${entry.name}`);
  if (hit) { hit.times = { ...(hit.times || {}), cache: true }; return hit; }
  const deps = new Map();
  recording.add(deps);
  let r;
  try { r = await build(); } finally { recording.delete(deps); }
  for (const [u, tg] of everFetched) if (!deps.has(u)) deps.set(u, tg);
  if (entry.cache === true && !dead) await deadline(cachePut(entry, lite, base, r, deps).catch(() => {}), 8000, `write ${entry.name}`);
  return r;
}

function byteSize(o, seen = new Set()) {
  if (!o || typeof o !== "object" || seen.has(o)) return 0;
  seen.add(o);
  if (ArrayBuffer.isView(o)) return o.byteLength;
  if (o instanceof ArrayBuffer) return o.byteLength;
  let n = 0;
  for (const v of Array.isArray(o) ? o : Object.values(o)) n += byteSize(v, seen);
  return n;
}

async function cachePut(entry, lite, base, r, deps) {
  if ([...deps.values()].some((t) => t == null)) { say(entry, lite, "not stored: a file without ETag / Last-Modified: " + [...deps].filter(([, t]) => t == null).map(([u]) => u).join(", ")); return; }          // a dependency we cannot re-check: not cached
  const [d, code] = await Promise.all([db(), codeHash()]);
  if (!d || !code) return;
  const key = cacheKey(entry, lite, base, code), bytes = byteSize(r);
  const tx = d.transaction([STORE, META], "readwrite");
  tx.objectStore(STORE).put({ key, r });                                   // cloned now, before the caller transfers
  tx.objectStore(META).put({ key, name: entry.name, lite: !!lite, at: Date.now(), bytes, deps: [...deps.entries()] });
  await done(tx);
  // over the limit: the least recently used go (the small records only are read)
  const all = (await req(d.transaction(META).objectStore(META).getAll())).sort((a, b) => a.at - b.at);
  let total = all.reduce((n, x) => n + (x.bytes || 0), 0);
  const out = [];
  for (const x of all) { if (total <= LIMIT) break; if (x.key === key) continue; out.push(x.key); total -= x.bytes || 0; }
  if (out.length) drop(d, out);
}

const done = (tx) => new Promise((res) => { tx.oncomplete = res; tx.onerror = res; tx.onabort = res; });
/** remove these keys from both stores (best effort) */
function drop(d, keys) {
  try { const tx = d.transaction([STORE, META], "readwrite"); for (const k of keys) { tx.objectStore(STORE).delete(k); tx.objectStore(META).delete(k); } } catch {}
}
