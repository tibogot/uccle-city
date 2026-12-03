// TILE CACHE PAIR GATE (claude/spawn2, rule docs/rules/tile-cache-pair.md, docs/perf/SPAWN2_2026-12-03.md).
//   node tools/audit/tileCachePairCheck.mjs [--quiet]          exit 1 on a failure
// WHY: the browser tile cache (viewer/tileCache.js, the Cache API store the tile workers share) keeps a tile as TWO
// entries, its blob and its meta. The LRU bump re-put the meta blindly after a read, so a sweep by another worker in
// between left a meta without its tile ("meta without its tile" for 7 tiles in one falcon boot, 2026-12-02); such a read
// was a miss that left the orphan in place, the sweep counted its bytes and evicted real tiles for it; a blob whose meta
// never landed was invisible to the sweep (outside the cap for ever); deletes were fired unawaited in any order.
// RULE: a tile's meta and blob live and die together (blob first, meta = the commit; meta deleted first, awaited); a
// half / stale / short / unreadable entry is a clean miss that removes what is left; the sweep removes orphans.
// This runs the REAL viewer/tileCache.js in node over an in-memory Cache API (a few hooks to replay the races).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else if (!QUIET) console.log("ok  ", m); return c; };
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r\n/g, "\n");

// ---- an in-memory Cache API (one store: the tile workers share one origin's cache) + the worker globals
class FakeCache {
  constructor() { this.m = new Map(); this.hooks = {}; }
  async match(u) { u = typeof u === "string" ? u : u.url; const e = this.m.get(u); await this.hooks.match?.(u, !!e); return e ? new Response(e.body.slice(0), { headers: e.headers }) : undefined; }
  async put(u, res) { u = typeof u === "string" ? u : u.url; const body = await res.arrayBuffer(); await this.hooks.put?.(u); this.m.set(u, { body, headers: Object.fromEntries(res.headers) }); }
  async delete(u) { u = typeof u === "string" ? u : u.url; return this.m.delete(u); }
  async keys() { return [...this.m.keys()].map((url) => ({ url })); }
  bytes() { let n = 0; for (const [u, e] of this.m) if (u.endsWith("/tile")) n += e.body.byteLength; return n; }
  orphans() {
    const k = new Map();
    for (const u of this.m.keys()) { const x = /\/__tilecache\/([^/]+)\/(meta|tile)$/.exec(u); if (!x) continue; const e = k.get(x[1]) || {}; e[x[2]] = 1; k.set(x[1], e); }
    return [...k.values()].filter((e) => !e.meta || !e.tile).length;
  }
}
const store = new FakeCache();
globalThis.self = globalThis;
Object.defineProperty(globalThis, "location", { value: { origin: "http://t.test", href: "http://t.test/viewer/tileWorker.bundle.js", search: "" }, configurable: true });
globalThis.__TILE_CODE_HASH = "selftest";
globalThis.fetch = async (u, init) => new Response(init?.method === "HEAD" ? null : "{}", { status: 200, headers: { etag: "\"e1\"" } });
globalThis.caches = { open: async () => store, delete: async () => true };
const TC = await import(pathToFileURL(path.join(ROOT, "viewer/tileCache.js")).href);
const C = TC.__capi;
ok(!!C && typeof C.get === "function" && typeof C.sweep === "function", "tileCache exports its Cache API steps for this check (__capi)");

const MB = 1048576;
const tileOf = (name, mb) => ({ name, a: new Float32Array((mb * MB) / 4).fill(name.charCodeAt(0)), n: 1 });
const entryOf = (name, old = false) => ({ name, cache: true, files: { f: `${name}.json?v=1` }, ...(old ? { spawn2Old: true } : {}) });
const deps = () => new Map([["http://t.test/data/rail.json", "\"e1\""]]);
const keyOf = (name) => TC.cacheKey(entryOf(name), false, "http://t.test/data/tiles/", "selftest");
const U = (name, what) => `http://t.test/__tilecache/${keyOf(name)}/${what}`;
const reset = () => { store.m.clear(); store.hooks = {}; TC.cacheFix.length = 0; };
const put = (name, mb, old) => (old ? C.putOld : C.put)(entryOf(name, old), false, "http://t.test/data/tiles/", tileOf(name, mb), deps());
const get = (name, old) => (old ? C.getOld : C.get)(entryOf(name, old), false, "http://t.test/data/tiles/");
const settle = () => new Promise((r) => setTimeout(r, 30));

ok(keyOf("X") === TC.cacheKey({ ...entryOf("X"), spawn2Old: true }, false, "http://t.test/data/tiles/", "selftest"), "?spawn2=old is not in the cache key (one cache for the A/B)");

// ---- 1. fill past the cap: LRU pairs out, no orphan, the cap held
async function fill(old) {
  reset(); C.setCap(10 * MB);
  for (let i = 0; i < 9; i++) { const p = put(`T${i}`, 2, old); if (p) await p; await settle(); }
  if (!old) await C.sweep(store);
  return { orphans: store.orphans(), bytes: store.bytes(), first: !!store.m.get(U("T0", "meta")), last: !!store.m.get(U("T8", "meta")) };
}
const f = await fill(false);
ok(f.orphans === 0, `fill past the cap: no orphan meta or blob (${f.orphans})`);
ok(f.bytes <= 10 * MB + 64 * 1024, `fill past the cap: the blobs within the cap (${(f.bytes / MB).toFixed(1)} MB of 10)`);
ok(!f.first && f.last, "fill past the cap: the least recently used went, the newest stayed");
// a read in between keeps a tile (the bump)
reset(); C.setCap(7 * MB);
await put("A", 2); await settle(); await put("B", 2); await settle();
ok(!!(await get("A")), "a stored tile reads back");
await settle(); await put("C", 2); await settle(); await put("D", 2); await settle();
ok(!!store.m.get(U("A", "meta")) && !store.m.get(U("B", "meta")) && !store.m.get(U("B", "tile")), "the LRU bump: the tile read stays, the older unread one goes with its blob");
ok(store.orphans() === 0, "no orphan after the bump + sweep");

// ---- 2. the race: a sweep (another worker) removes the pair while a read is in it, then the bump
async function bumpRace(old) {
  reset(); C.setCap(800 * MB);
  await put("R", 2, old); await settle();
  // the moment the read has the blob, the other worker's sweep deletes both halves
  store.hooks.match = async (u, had) => { if (had && u === U("R", "tile") && !store.raced) { store.raced = true; store.m.delete(U("R", "meta")); store.m.delete(U("R", "tile")); } };
  const r = await get("R", old); store.hooks = {}; store.raced = false;
  await settle();
  return { got: !!r, orphans: store.orphans(), metaLeft: !!store.m.get(U("R", "meta")) };
}
const rn = await bumpRace(false), bumpLogged = TC.cacheFix.some((x) => x.what === "bump"), ro = await bumpRace(true);
ok(rn.orphans === 0 && !rn.metaLeft, `bump after a sweep: the meta is NOT brought back without its tile (orphans ${rn.orphans})`);
ok(ro.metaLeft && ro.orphans === 1, `self-test: ?spawn2=old's blind bump leaves the orphan meta (orphans ${ro.orphans}) - the check sees the old fault`);
ok(bumpLogged, "the taken-back meta is logged (cacheFix -> __tileTrace.cacheFix)");

// ---- 3. half entries are clean misses and are removed
async function halfMeta(old) {
  reset(); await put("H", 2, old); await settle();
  store.m.delete(U("H", "tile"));                                     // meta without its tile
  const r1 = await get("H", old), left = !!store.m.get(U("H", "meta"));
  return { miss: r1 === null, left };
}
const hn = await halfMeta(false), ho = await halfMeta(true);
ok(hn.miss && !hn.left, "meta without its tile: a clean miss, the meta removed");
ok(ho.miss && ho.left, "self-test: ?spawn2=old leaves the meta without its tile in place (read again every visit)");
reset(); await put("H", 2); await settle(); store.m.delete(U("H", "tile")); TC.cacheFix.length = 0;
await get("H");
ok(TC.cacheFix.some((x) => x.what === "read" && /meta without its tile/.test(x.why)), "the half entry is logged (cacheFix)");
// a blob without its meta: young = another worker's write in progress (kept), old = orphan (removed by read and sweep)
reset(); await put("O", 2); await settle(); store.m.delete(U("O", "meta"));
ok((await get("O")) === null && !!store.m.get(U("O", "tile")), "a young blob without its meta (a write in progress elsewhere): a miss, kept");
C.setOrphanMs(-1);
ok((await get("O")) === null && !store.m.get(U("O", "tile")), "an old blob without its meta: a clean miss, removed");
reset(); await put("P", 2); await settle(); store.m.delete(U("P", "meta")); await put("Q", 1); await settle();
ok(!store.m.get(U("P", "tile")) && store.orphans() === 0, "the sweep removes an orphan blob (invisible to the old sweep: outside the cap for ever)");
reset(); await put("P", 2, true); await settle(); store.m.delete(U("P", "meta")); await put("Q", 1, true); await settle();
ok(!!store.m.get(U("P", "tile")), "self-test: the old sweep never sees an orphan blob");
C.setOrphanMs(120000);
// stale pair: the meta of one write, the blob of another
reset(); await put("S", 2); await settle();
const keep = store.m.get(U("S", "meta")); await put("S", 2); await settle(); store.m.set(U("S", "meta"), keep);
ok((await get("S")) === null && !store.m.get(U("S", "meta")) && !store.m.get(U("S", "tile")), "a stale pair (meta and blob of two writes): a clean miss, both removed");
// corrupted / short blob, unreadable meta
reset(); await put("K", 2); await settle();
{ const e = store.m.get(U("K", "tile")); e.body = e.body.slice(0, e.body.byteLength - 100); }
ok((await get("K")) === null && store.orphans() === 0 && !store.m.get(U("K", "meta")), "a short blob: a clean miss, both removed");
reset(); await put("J", 2); await settle();
store.m.get(U("J", "meta")).body = new TextEncoder().encode("{not json").buffer;
let threw = false, rj;
try { rj = await get("J"); } catch { threw = true; }
ok(!threw && rj === null && !store.m.get(U("J", "tile")), "an unreadable meta: a clean miss (no throw), both removed");
reset(); await put("Z", 2); await settle();
{ const e = store.m.get(U("Z", "tile")); new Uint8Array(e.body).fill(255, 0, 64); }
ok((await get("Z")) === null && store.orphans() === 0 && !store.m.get(U("Z", "tile")), "a corrupted blob (same size): a clean miss, both removed");
// a write that fails between the two puts leaves nothing
reset(); store.hooks.put = async (u) => { if (u.endsWith("/meta")) throw new Error("QuotaExceededError"); };
const warn = console.warn; console.warn = () => {};
await put("W", 2); await settle(); console.warn = warn; store.hooks = {};
ok(store.m.size === 0, "a put failing between the blob and the meta leaves no half entry");

// ---- 4. the wiring
const T = read("viewer/tileCache.js"), W = read("viewer/tileWorker.js"), Tr = read("viewer/tileTrace.js"), M = read("viewer/main.js"), F = read("viewer/features.js");
ok(/const get = entry\.spawn2Old === true \? capiGetOld : capiGet, put = entry\.spawn2Old === true \? capiPutOld : capiPut;/.test(T), "cached(): ?spawn2=old = the old read and write");
ok(/tt\.cacheFix = cacheFix\.splice\(0\)/.test(W) && /\(T\.cacheFix \|\|= \[\]\)\.push/.test(Tr), "the removed half entries reach __tileTrace.cacheFix");
ok(/spawn2Old: SPAWN2_OLD,/.test(M) && /const SPAWN2_OLD = params\.get\("spawn2"\) === "old";/.test(M), "main.js: ?spawn2=old reaches the worker entry");
ok(/\("spawn2",/.test(F), "features.js: row spawn2");
const B = read("viewer/tileWorker.bundle.js");
ok(B.includes("meta and tile of two different writes") && B.includes("cacheFix"), "the committed worker bundle has the new cache code (node tools/build_worker.mjs)");

if (fails) { console.log(`tileCachePairCheck: ${fails} failure(s)`); process.exit(1); }
console.log("tileCachePairCheck: ok");
