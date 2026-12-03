// A CITY BOOT ASKS FOR NO FILE THAT DOES NOT EXIST (claude/tourpeds, rule boot-no-404, gate row `boot404`).
// Every default boot logged a 404 for models/parkkit/timberkit_nrm.jpg (viewer/parkKit.js asked every kit for a
// tangent-space normal map; only the rock kit bakes one) and the police game four more for data/tiles/C2/... (the tile
// builder asked for the 8 neighbours' DTM grids and the street model's tiles past the built grid). Both failures were
// swallowed (null), so nobody saw them but the network panel. Checks:
//   K1  every park kit in viewer/parkKit.js KITS has its .glb / .json / _ao.png in models/parkkit/
//   K2  KIT_NORMAL_MAPS = exactly the kits that have a <kit>_nrm.jpg (both ways: no request for a missing one, no
//       baked map left unused)
//   K3  the loader asks for <kit>_nrm.jpg only through KIT_NORMAL_MAPS
//   T1  a rim tile (C3: 3 neighbours past the grid) built as the worker builds it (setBuiltTiles = the manifest's
//       built tiles) fetches no file that does not exist
//   T2  the same build with the names unknown (the old behaviour) asks for missing files (self-test: T1 sees them)
//       and both builds give the same data (byte totals of every array + the JSON skeleton)
//   T3  viewer/main.js sends the built names with every tile request and the worker passes them on
//   T4  every built tile's own files exist (the manifest's files, data/gardens|streetlife|bldclass/<T>.json, tramfit on
//       a tram tile): the requests a tile makes for itself
//   L1-L3 the main thread's per-tile layers: a file for every built tile (gardens, streetlife, plants, ivy, stops,
//       streetkit), or asked only through their summary (furniture perTile: 23 tiles without furniture each answered a
//       404 before; fuel stations)
// The tour server (tools/tour/serve.mjs) prints every 404 it answers and writes them into the run's run.json
// (server404); compare.mjs flags a run that has any.
//   node --import ./tools/road_audit/register.mjs tools/audit/bootNo404Check.mjs [--quiet]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet");
let fails = 0;
const out = (ok, msg) => { if (!ok) fails++; if (!ok || !QUIET) console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

// ---------------------------------------------------------------- the park kits (static: parkKit.js imports three)
{
  const src = rd("viewer/parkKit.js");
  const arr = (re) => { const m = re.exec(src); return m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : null; };
  const kits = arr(/export const KITS = \[([^\]]*)\]/), nrm = arr(/export const KIT_NORMAL_MAPS = new Set\(\[([^\]]*)\]\)/);
  const dir = path.join(ROOT, "models/parkkit");
  out(!!kits?.length && !!nrm, `parkKit.js: KITS ${kits?.join(", ")}; KIT_NORMAL_MAPS ${nrm?.join(", ")}`);
  const lack = (kits || []).flatMap((k) => [".glb", ".json", "_ao.png"].map((s) => k + s)).filter((f) => !fs.existsSync(path.join(dir, f)));
  out(lack.length === 0, `K1 every kit's .glb / .json / _ao.png exists${lack.length ? `: missing ${lack.join(", ")}` : ""}`);
  const have = (kits || []).filter((k) => fs.existsSync(path.join(dir, `${k}_nrm.jpg`)));
  const same = nrm && have.length === nrm.length && have.every((k) => nrm.includes(k));
  out(same, `K2 KIT_NORMAL_MAPS (${nrm?.join(", ")}) = the kits with a baked <kit>_nrm.jpg (${have.join(", ")})`);
  const calls = src.split("\n").filter((l) => !/^\s*\/\//.test(l) && /_nrm\.jpg/.test(l)).length;
  out(calls === 1 && /KIT_NORMAL_MAPS\.has\(name\) \? new THREE\.TextureLoader\(\)\.loadAsync\(`\$\{base\}\$\{name\}_nrm\.jpg`\)/.test(src), "K3 the loader asks for <kit>_nrm.jpg only when KIT_NORMAL_MAPS has the kit");
  // self-test: K2 catches the old loader (every kit asked)
  out(!(kits.length === have.length), `self-test: the old loader (every kit asked) would request ${kits.filter((k) => !have.includes(k)).map((k) => k + "_nrm.jpg").join(", ")}: caught by K2`);
}

// ---------------------------------------------------------------- the tile builder past the grid
{
  const nodeFetch = globalThis.fetch;
  let missing = null;
  globalThis.location ??= { search: "" };
  globalThis.fetch = async (u, o) => {
    const url = new URL(String(u));
    if (url.protocol !== "file:") return nodeFetch(u, o);
    try { return new Response(await fs.promises.readFile(fileURLToPath(new URL(url.pathname, "file:///"))), { status: 200 }); }
    catch { missing?.add(url.pathname.split("/data/tiles/").pop()); return new Response(null, { status: 404 }); }
  };
  if (!globalThis.OffscreenCanvas) globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; }
    getContext() { return new Proxy({}, { get: (t, k) => (k === "getImageData" ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true }); } };
  const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
  const { buildTileData, setBuiltTiles, transferables } = await imp("viewer/tileData.js");
  const manifest = JSON.parse(rd("data/tiles/manifest.json"));
  const names = manifest.tiles.filter((t) => t.status !== "missing").map((t) => t.name);
  const T = "C3";
  const entries = JSON.parse(rd("tools/boot3/entries.json"));
  const entry = { ...entries.find((e) => !e.lite).entry, ...manifest.tiles.find((t) => t.name === T), cache: false };
  const base = pathToFileURL(path.join(ROOT, "data/tiles") + "/").href;
  const build = async (known) => {
    setBuiltTiles(known);
    missing = new Set();
    const realLog = console.log; console.log = () => {};
    let d;
    try { d = await buildTileData(entry, base); } finally { console.log = realLog; }
    const m = [...missing]; missing = null;
    const bytes = [...transferables(d)].reduce((s, b) => s + b.byteLength, 0);
    // (the build's own timings left out: times, ms, *Ms differ between any two builds)
    const skel = JSON.stringify(d, (k, v) => (k === "times" || k === "ms" || /Ms$/.test(k) ? undefined : ArrayBuffer.isView(v) || v instanceof ArrayBuffer ? `#${v.byteLength}` : typeof v === "function" ? "fn" : v));
    return { m, bytes, skel };
  };
  const t0 = Date.now();
  const now = await build(names);
  out(now.m.length === 0, `T1 ${T} (a rim tile) built with the manifest's names fetches no missing file${now.m.length ? `: ${now.m.join(", ")}` : ""} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  const old = await build(null);
  out(old.m.length > 0, `T2 self-test: with the names unknown (as before) the build asks for ${old.m.length} missing files (${old.m.slice(0, 4).join(", ")}${old.m.length > 4 ? " ..." : ""}): T1 would catch them`);
  if (process.env.B404_DEBUG && now.skel !== old.skel) { let i = 0; while (now.skel[i] === old.skel[i]) i++; console.log(now.skel.slice(i - 200, i + 80), "\n---\n", old.skel.slice(i - 200, i + 80)); }
  out(now.bytes === old.bytes && now.skel === old.skel, `T2 both builds give the same data (${now.bytes} / ${old.bytes} bytes of arrays, skeleton ${now.skel.length} / ${old.skel.length} chars, equal)`);
  setBuiltTiles(null);
}

// ---------------------------------------------------------------- every built tile's own per-tile files exist
{
  const manifest = JSON.parse(rd("data/tiles/manifest.json"));
  const built = manifest.tiles.filter((t) => t.status !== "missing");
  const ex = (f) => fs.existsSync(path.join(ROOT, f));
  const lack = [];
  for (const t of built) {
    for (const f of Object.values(t.files || {})) if (typeof f === "string" && !ex(`data/tiles/${f.split("?")[0]}`)) lack.push(`tiles/${f.split("?")[0]}`);
    for (const d of ["gardens", "streetlife", "bldclass"]) if (!ex(`data/${d}/${t.name}.json`)) lack.push(`${d}/${t.name}.json`);
    const feats = JSON.parse(rd(`data/tiles/${t.name}/features.json`));
    if ((feats.lines || []).some((l) => l.kind === "tram") && !ex(`data/tramfit/${t.name}.json`)) lack.push(`tramfit/${t.name}.json`);
  }
  out(lack.length === 0, `T4 the ${built.length} built tiles' own files (manifest files, gardens / streetlife / bldclass, tramfit on tram tiles) all exist${lack.length ? `: missing ${lack.slice(0, 6).join(", ")}${lack.length > 6 ? ` +${lack.length - 6}` : ""}` : ""}`);
}

// ---------------------------------------------------------------- the main thread's per-tile layers
{
  const manifest = JSON.parse(rd("data/tiles/manifest.json"));
  const built = manifest.tiles.filter((t) => t.status !== "missing").map((t) => t.name);
  const ex = (f) => fs.existsSync(path.join(ROOT, f));
  // every built tile has one (each layer's fetchTile asks for every tile it streams)
  const ALL = [["gardens", ".json"], ["streetlife", ".json"], ["plants", ".json"], ["plants", ".ivy.json"], ["stops", ".json"], ["streetkit", ".json"]];
  const lack = ALL.flatMap(([d, s]) => built.filter((t) => !ex(`data/${d}/${t}${s}`)).map((t) => `${d}/${t}${s}`));
  out(lack.length === 0, `L1 data/gardens, streetlife, plants (.json + .ivy.json), stops, streetkit: a file for each of the ${built.length} built tiles${lack.length ? `: missing ${lack.slice(0, 6).join(", ")}${lack.length > 6 ? ` +${lack.length - 6}` : ""}` : ""}`);
  // the sparse ones are asked for only through their summary: furniture (perTile), fuel (stations)
  const fsum = JSON.parse(rd("data/furniture/summary.json")), ffiles = fs.readdirSync(path.join(ROOT, "data/furniture")).filter((f) => /^[A-Z]\d+\.json$/.test(f)).map((f) => f.slice(0, -5));
  const keys = Object.keys(fsum.perTile || {});
  out(keys.length === ffiles.length && keys.every((k) => ffiles.includes(k)), `L2 data/furniture/summary.json perTile (${keys.length}) = the tile files (${ffiles.length})`);
  const cf = rd("viewer/furniture2/cityFurniture.js");
  out(/this\.dataTiles = sum\?\.perTile \? new Set\(Object\.keys\(sum\.perTile\)\)/.test(cf) && /if \(this\.dataTiles && !this\.dataTiles\.has\(name\)\) return Promise\.resolve\(null\)/.test(cf),
    `L2 cityFurniture asks only for the perTile tiles (before: ${built.filter((t) => !ffiles.includes(t)).length} tiles answered 404)`);
  const fuel = JSON.parse(rd("data/fuel/summary.json")), ft = [...new Set(fuel.stations.map((s) => s.tile).filter(Boolean))];
  out(ft.every((t) => ex(`data/fuel/${t}.json`)) && /this\.stationTiles && !this\.stationTiles\.has\(name\)/.test(rd("viewer/fuel/cityFuel.js")), `L3 cityFuel asks only for its ${ft.length} station tiles, each with a file`);
}

// ---------------------------------------------------------------- the page sends the names
{
  const main = rd("viewer/main.js"), wk = rd("viewer/tileWorker.js");
  out(/BUILT_TILES = manifest\.tiles\.filter\(\(t\) => t\.status !== "missing"\)\.map\(\(t\) => t\.name\)/.test(main)
    && /w\.postMessage\(\{ id, entry, base: DATA\.href, lite, tiles: BUILT_TILES \}\)/.test(main) && /m\.setBuiltTiles\(BUILT_TILES\)/.test(main),
    "T3 viewer/main.js sends the manifest's built names with every worker request (and to a main-thread build)");
  out(/if \(tiles\) setBuiltTiles\(tiles\)/.test(wk), "T3 viewer/tileWorker.js passes them to the builder (setBuiltTiles)");
}

console.log(fails ? `boot404: ${fails} FAIL` : "boot404: all PASS");
process.exit(fails ? 1 : 0);
