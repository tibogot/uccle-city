// TILE CACHE ROUND TRIP + ONE BUILD PER TILE GATE (claude/tilespeed, rules docs/rules/tile-cache-roundtrip.md and
// docs/rules/tile-request-once.md, docs/perf/TILESPEED_2026-11-29.md).
//   node tools/audit/tileSpeedCheck.mjs [--quiet]          exit 1 on a failure
// WHY 1: viewer/tilePack.js gave an empty buffer no room, so the next buffer got the same offset and the reader handed
// the empty one to that buffer's views ("Invalid typed array length"); capiGet's .catch(() => null) made it a SILENT
// miss: 6 of the police ring's 9 full tiles were rebuilt on every visit (13-42 s of worker each) and stored broken again.
// WHY 2: a tile already being built (a boot / hold prefetch, a prefetch stream() dropped) was asked for again: two
// worker builds of D3 / D4 / F3 in one boot.
// RULE: what the cache stores must read back to the same thing (a node round trip of awkward shapes here); a read that
// fails is said and the blob dropped, never a silent miss; one worker build per tile at a time.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else if (!QUIET) console.log("ok  ", m); return c; };
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

// ---- 1. the packer round trip (the real module)
const { packTile, unpackTile } = await import(pathToFileURL(path.join(ROOT, "viewer/tilePack.js")).href);
const shared = new ArrayBuffer(64);
const sample = () => {
  const a = new Float32Array(shared, 0, 8), b = new Uint16Array(shared, 32, 16);
  return {
    e0: new Float32Array(0), f: new Float32Array([1, 2, 3, 4.5]), e1: new Uint32Array(0), e2: new Uint8Array(0),
    g: new Int16Array([-1, 7, 9]), a, b, a2: a, raw: new ArrayBuffer(0), raw2: new Uint8Array([5, 6, 7]).buffer,
    nested: [{ p: new Float64Array([Math.PI]), q: new Float32Array(0) }, new Map([["k", new Int8Array([3, -3])]]), new Set([1, "x"])],
    n: NaN, inf: -Infinity, u: undefined, s: "str",
  };
};
const src = sample();
new Float32Array(shared, 0, 8).set([1, 2, 3, 4, 5, 6, 7, 8]);
new Uint16Array(shared, 32, 16).set(Array.from({ length: 16 }, (_, i) => i * 3));
const same = (x, y) => {
  if (ArrayBuffer.isView(x)) return ArrayBuffer.isView(y) && x.constructor === y.constructor && x.length === y.length && x.every((v, i) => Object.is(v, y[i]));
  if (x instanceof ArrayBuffer) return y instanceof ArrayBuffer && x.byteLength === y.byteLength && new Uint8Array(x).every((v, i) => v === new Uint8Array(y)[i]);
  if (x instanceof Map) return y instanceof Map && x.size === y.size && [...x].every(([k, v]) => same(v, y.get(k)));
  if (x instanceof Set) return y instanceof Set && x.size === y.size && [...x].every((v) => y.has(v));
  if (Array.isArray(x)) return Array.isArray(y) && x.length === y.length && x.every((v, i) => same(v, y[i]));
  if (x && typeof x === "object") return y && typeof y === "object" && Object.keys(x).every((k) => same(x[k], y[k]));
  return Object.is(x, y);
};
let back = null;
try { back = unpackTile(packTile(src).buffer); } catch (e) { ok(false, `pack -> unpack threw: ${e.message}`); }
if (back) {
  ok(same(src, back), "tilePack round trip: empty buffers between others, shared views, nested Map / Set, NaN / Infinity / undefined read back the same");
  ok(back.a === back.a2, "tilePack: the same view twice reads back as one view");
  ok(back.a.buffer === back.b.buffer, "tilePack: two views of one buffer stay on one buffer (transferable once)");
}
// the old layout (?tilepack=old) with the old reader reproduces the failure (the switch is a real A/B)
let oldThrew = false;
try { unpackTile(packTile(sample(), { old: true }).buffer, { old: true }); } catch { oldThrew = true; }
ok(oldThrew, "?tilepack=old (old layout + old reader) still fails on an empty buffer before another (the A/B is the real old path)");
let oldBlobNew = null;
try { oldBlobNew = unpackTile(packTile(sample(), { old: true }).buffer); } catch (e) { ok(false, `the new reader cannot read an old-layout blob: ${e.message}`); }
if (oldBlobNew) ok(same(sample(), oldBlobNew), "the new reader reads an old-layout blob (offset + length keys)");

// ---- 2. the cache read is never a silent miss
const C = read("viewer/tileCache.js");
ok(!/capiGet\([^)]*\)\.catch\(\(\) => null\)/.test(C), "tileCache: capiGet's failure is not swallowed silently (.catch(() => null) gone)");
ok(/catch \(e\) \{\s*say\(entry, lite, `miss \(unreadable:/.test(C) && /c\.delete\(urlOf\(key, "meta"\)\); c\.delete\(urlOf\(key, "tile"\)\); return null;\s*\}/.test(C), "tileCache: an unreadable blob is said (the miss reason) and dropped");
ok(/if \(!warnedBad\) \{ warnedBad = true; console\.warn\(/.test(C), "tileCache: an unreadable blob is warned once a session");
// (claude/spawn2, rule tile-cache-pair) the default store is capiGet's pair version (capiGetOld = ?spawn2=old): there too
ok(/catch \(e\) \{\s*say\(entry, lite, `miss \(unreadable:[\s\S]{0,400}?await dropPair\(c, key\); return null;\s*\}/.test(C.slice(C.indexOf("async function capiGet(entry"))), "tileCache (pair store): an unreadable blob is said and its pair dropped");
ok(/unpackTile\(await res\.arrayBuffer\(\), \{ old: entry\.packOld === true \}\)/.test(C) && /packTile\(r, \{ old: entry\.packOld === true \}\)/.test(C), "tileCache: ?tilepack=old switches both the writer and the reader");
const W = read("viewer/tileWorker.js");
ok(/tt\.miss = missWhy\.get\(/.test(W), "tileWorker: the miss reason goes back to the page with the answer (__tileTrace)");

// ---- 3. one worker build per tile
const M = read("viewer/main.js");
ok(/const TILE_ONCE = params\.get\("tileonce"\) !== "old";/.test(M), "main.js: ?tileonce=old switch");
ok(/packOld: params\.get\("tilepack"\) === "old"/.test(M), "main.js: ?tilepack=old switch reaches the worker entry");
const d0 = M.indexOf("function tileData("), d1 = M.indexOf("function prefetchTiles(", d0);
const D = d0 >= 0 && d1 > d0 ? M.slice(d0, d1) : "";
ok(D.length > 500, "tileData found");
ok(/const fl = TILE_ONCE \? inFlight\.get\(key\) : null;\s*[\s\S]{0,200}if \(fl && !fl\.taken\)[^;]*fl\.taken = true;[\s\S]{0,120}return fl\.p;/.test(D), "tileData: a request joins a running build nobody has taken (no second build beside it)");
ok(/inFlight\.set\(key, rec\);/.test(D) && /if \(inFlight\.get\(key\) === rec\) inFlight\.delete\(key\);/.test(D), "tileData: the running build is registered and cleared when it answers");
const P = M.slice(d1, M.indexOf("const BOOT_AHEAD", d1));
ok(/if \(TILE_ONCE && \(inFlight\.has\(key\) \|\| \(!lite && tileTaken\(e\.name\)\)\)\) continue;/.test(P), "prefetchTiles: skips a tile in flight, loaded or loading (pumpBoot goes through it)");
const pb = M.slice(M.indexOf("function pumpBoot() {"), M.indexOf("function pumpBoot() {") + 1200);
ok(/prefetchTiles\(\[e\], lite, chain === 2\);\s*const p = tilePrefetch\.get\([^)]*\);\s*if \(!p\) continue;/.test(pb), "pumpBoot: asks through prefetchTiles and moves on when it skipped the tile");
ok(/tileTaken = \(n\) => pending\.has\(n\) \|\| world\.tiles\.some\(\(t\) => t\.name === n\);/.test(M), "main(): tileTaken = the stream's pending + the world's tiles");

// ---- 4. the switches are listed
const F = read("viewer/features.js");
for (const k of ["tilepack", "tileonce", "tiletrace"]) ok(new RegExp(`\\("${k}",`).test(F), `features.js: row ${k}`);

if (fails) { console.log(`tileSpeedCheck: ${fails} failure(s)`); process.exit(1); }
console.log("tileSpeedCheck: ok");
