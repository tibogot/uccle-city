// SPAWN LAYERS EARLY GATE (claude/spawn2, rule docs/rules/spawn-layers-early.md, docs/perf/SPAWN2_2026-12-03.md).
//   node tools/audit/spawnLayersCheck.mjs [--quiet]          exit 1 on a failure
// WHY: loadTile started a tile's other files (the street life's worker layout, gardens, plants, stops, furniture, street
// kit, fuel, two-wheelers, ivy, the street-life doc, the orthophoto) only when it started, i.e. after the tile worker
// had answered and the main thread took the (often parked) answer: under the boot cover / the play loader each ring
// tile then waited 0.3-5 s for them (police warm 2026-12-03: 11.4-12.7 s of waits per boot, the ring done 9.2-9.4 s
// after the cover). RULE: a full tile prefetched while the cover / the loader is up starts its files at its worker
// request; loadTile takes them once; after the boot nothing changes; ?spawn2=old = as before.
// This runs main.js's real helper block (sliced from the source) over stubs, plus the street-life layer's prefetch,
// plus the wiring.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else if (!QUIET) console.log("ok  ", m); return c; };
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
const M = read("viewer/main.js");

// ---- 1. the helper block, run over stubs
const a = M.indexOf("const LAYERS_EARLY = !SPAWN2_OLD;"), b = M.indexOf("/** Load and build one tile into the shared layer groups.", a);
ok(a > 0 && b > a, "main.js: the early-layers helper block found");
const block = M.slice(a, b);
function harness(SPAWN2_OLD) {
  const calls = [];
  let now = 0, liftCover = null, disposed = 0;
  const layer = (k) => ({ fetchTile: (n) => { calls.push(`${k}:${n}@${now}`); return Promise.resolve({ k, n }); } });
  const env = {
    SPAWN2_OLD, performance: { now: () => now }, afterCover: () => new Promise((r) => { liftCover = r; }), playLoader: { active: false },
    VILLA_GARDEN_V3: false, VILLA_HEDGE_RUNS: null, LAMP_EXTRAS: true, KERB_BARRIERS: false, DATA: new URL("http://t/data/tiles/"),
    cityStreetLife: { prefetch: (n) => { calls.push(`streetlife:${n}@${now}`); return true; } },
    cityFuel: layer("fuel"), cityStops: layer("stops"), cityFurniture: layer("furn"), cityStreetKit: layer("sk"), cityTwoWheelers: layer("tw"),
    cityGardens: layer("gardens"), cityIvy: layer("ivy"), cityPlants: layer("plants"),
    fetch: (u) => { calls.push(`slDoc:${String(u).split("/").pop()}@${now}`); return Promise.resolve({ ok: true, json: () => ({}) }); },
    texLoader: { loadAsync: (u) => { calls.push(`ortho:${u.split("/").pop()}@${now}`); return Promise.resolve({ dispose: () => { disposed++; } }); } },
    THREE: { SRGBColorSpace: "srgb" }, traceMark: () => {},
  };
  const names = Object.keys(env);
  const api = new Function(...names, `${block}\nreturn { prefetchLayers, takeLayers, layerPre, LAYERS_TTL };`)(...names.map((k) => env[k]));
  return { ...api, env, calls, set: (t) => { now = t; }, lift: () => liftCover(), disposed: () => disposed };
}
const entry = (name) => ({ name, files: { ortho: `../ortho/${name}.jpg` }, bounds: { x: [0, 1], z: [0, 1] } });
{
  const H = harness(false);
  H.prefetchLayers(entry("E4"));
  ok(H.calls.length === 11 && H.calls.every((c) => c.endsWith("@0")), `under the cover: a prefetched tile starts all 11 of its files at its request (${H.calls.length})`);
  H.prefetchLayers(entry("E4"));
  ok(H.calls.length === 11, "a second prefetch of the same tile starts nothing more");
  H.set(500);
  const L = H.takeLayers(entry("E4"));
  ok(!!L && L.fuel && L.gardens && L.ortho && L.streetLife === true, "loadTile takes the early files");
  ok(H.takeLayers(entry("E4")) === null, "taken once (a second loadTile starts its own)");
  // the TTL: a prefetched tile the stream never loads
  H.prefetchLayers(entry("F4")); H.set(500 + H.LAYERS_TTL + 1);
  ok(H.takeLayers(entry("F4")) === null, "a prefetch older than the TTL is not used");
  await new Promise((r) => setTimeout(r, 0));
  ok(H.disposed() === 1, "its early photo texture is disposed");
  // after the cover, no loader: nothing early (behaviour identical after the boot)
  H.lift(); await new Promise((r) => setTimeout(r, 0));
  const n0 = H.calls.length; H.prefetchLayers(entry("G4"));
  ok(H.calls.length === n0 && H.takeLayers(entry("G4")) === null, "after the cover, no play loader: nothing starts early");
  H.env.playLoader.active = true; H.prefetchLayers(entry("G4"));
  ok(H.calls.length === n0 + 11, "under the play loader (a teleport / a game's hold): early again");
}
{
  const H = harness(true);
  H.prefetchLayers(entry("E4"));
  ok(H.calls.length === 0 && H.takeLayers(entry("E4")) === null, "self-test: ?spawn2=old starts nothing early (the old path: everything at loadTile)");
}

// ---- 2. the wiring in main.js
const pf = M.slice(M.indexOf("function prefetchTiles("), M.indexOf("const BOOT_AHEAD"));
ok(/const p = tileData\(e, lite, viaBoot, viaHold, "prefetch"\);\s*if \(!lite\) prefetchLayers\(e\);/.test(pf), "prefetchTiles: a full tile's request starts its files (a far tile does not)");
const lt = M.slice(M.indexOf("async function loadTile("), M.indexOf("let d = await tileData(entry);"));
ok(/const E = takeLayers\(entry\);/.test(lt), "loadTile takes the early files");
for (const [k, re] of [["fuel", /E \? E\.fuel : cityFuel\.fetchTile/], ["stops", /E \? E\.stops : cityStops\.fetchTile/], ["furniture", /E \? E\.furn : cityFurniture\.fetchTile/], ["streetkit", /E \? E\.sk : cityStreetKit\.fetchTile/], ["twowheel", /E \? E\.tw : cityTwoWheelers\.fetchTile/], ["gardens", /E \? E\.gardens : cityGardens\.fetchTile/], ["ivy", /E \? E\.ivy : cityIvy\.fetchTile/], ["plants", /E \? E\.plants : cityPlants\.fetchTile/], ["slDoc", /const slDocP = E \? E\.slDoc :/], ["ortho", /const orthoP = E && groundLook\(\) && F\.ortho \? E\.ortho :/]])
  ok(re.test(lt), `loadTile: ${k} from the early set, else started now`);
ok(/if \(E\?\.ortho && !groundLook\(\)\) E\.ortho\.then\(\(t\) => t\?\.dispose\(\)\);/.test(lt), "loadTile: an unused early photo is disposed");
ok(/cityStreetLife\.tile\(entry\.name, own\.features\)/.test(lt), "loadTile: the street life built from the layer's prefetched layout (cityStreetLife.tile)");

// ---- 3. the street-life layer's prefetch
const S = read("viewer/streetlife/streetlife.js"), CS = read("viewer/streetlife/cityStreetLife.js");
ok(/prefetch\(name\) \{ return this\.layer \? this\.layer\.prefetch\(name\) : false; \}/.test(CS), "cityStreetLife.prefetch -> the layer");
const pre = S.slice(S.indexOf("  prefetch(tile) {"), S.indexOf("  async addTile("));
ok(/if \(this\.tiles\.has\(tile\) \|\| this\.pre\.has\(tile\)\) return false;/.test(pre) && /this\.pre\.set\(tile, \{ at: now, p \}\);/.test(pre) && /PRE_TTL \|\| this\.pre\.size >= PRE_MAX/.test(pre), "StreetLife.prefetch: once a tile, bounded (PRE_MAX, PRE_TTL)");
ok(/const early = this\.pre\.get\(tile\);\s*if \(early\) this\.pre\.delete\(tile\);\s*const r = await \(early && performance\.now\(\) - early\.at <= PRE_TTL \? early\.p : this\._work\(tile\)\);/.test(S), "StreetLife.addTile takes the prefetched layout once");
ok(/removeTile\(tile, disposed = false\) \{\s*this\.pre\.delete\(tile\);/.test(S), "StreetLife.removeTile forgets a prefetched layout");
// functional: the layer's prefetch + addTile over a stub worker
{
  const src = S.slice(S.indexOf("  prefetch(tile) {"), S.indexOf("  /** build one tile's layer into `parent`"));
  const PRE = /const PRE_TTL = (\d+), PRE_MAX = (\d+);/.exec(S);
  ok(!!PRE, "PRE_TTL / PRE_MAX found");
  const Cls = new Function("performance", "PRE_TTL", "PRE_MAX", `return class { constructor() { this.tiles = new Map(); this.pre = new Map(); this.posted = []; }
    _work(t) { this.posted.push(t); return Promise.resolve({ t }); }
    ${src}
    async take(tile) { const early = this.pre.get(tile); if (early) this.pre.delete(tile); return early && performance.now() - early.at <= PRE_TTL ? early.p : this._work(tile); } }`)({ now: () => 0 }, +PRE[1], +PRE[2]);
  const s = new Cls();
  s.prefetch("E4"); s.prefetch("E4");
  ok(s.posted.length === 1, "the street-life layout of a tile is posted once");
  await s.take("E4");
  ok(s.posted.length === 1 && s.pre.size === 0, "addTile uses the prefetched layout (no second worker job)");
  for (let i = 0; i < 40; i++) s.prefetch(`T${i}`);
  ok(s.pre.size <= +PRE[2], `at most PRE_MAX prefetched layouts held (${s.pre.size})`);
}

// ---- 4. the switch
ok(/const SPAWN2_OLD = params\.get\("spawn2"\) === "old";/.test(M), "main.js: ?spawn2=old");
ok(/\("spawn2",/.test(read("viewer/features.js")), "features.js: row spawn2");

if (fails) { console.log(`spawnLayersCheck: ${fails} failure(s)`); process.exit(1); }
console.log("spawnLayersCheck: ok");
