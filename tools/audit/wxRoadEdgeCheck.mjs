// THE WEATHER'S ROAD EDGE (claude/xmascheck, rule wx-road-edge): gate row `wxroadedge`. Node only.
// The asphalt shader (viewer/roadPaint.js buildAsphalt) keeps snow / slush / puddles at the road's "edge". That edge
// must be the carriageway's GUTTER (the drain coordinate aPiece.y: -1..1 across the carriageway, 0 at the crown), never
// a lane boundary: with aLateral (-1..1 across EACH lane) every lane line in the middle of a two-lane street kept a
// snow band that stopped dead at the junction pads and fanned into wedges where lanes diverge (Place Saint-Job, snow
// day 15-26 Dec, 2026-11-27).
//   node --import ./tools/road_audit/register.mjs tools/audit/wxRoadEdgeCheck.mjs [--quiet] [--old] [--tiles I6,E4]
//   --old: evaluate the old formula (aLateral): the row must FAIL (the mutation test)
// (claude/xmasfix, rule vote-whole-surface) THE SEAMS: a sett street's junction box cut by the tile grid voted pavers on
// one side (Chaussee d'Alsemberg x Rue Xavier De Bue, streetsurface/11433, cut at z -500: E3 setts, E4 pavers), so a
// triangle of pavers lay in the sett street; pavers are salted (saltMask 1) and the setts are not (0.15): a sharp bare
// triangle in the white road on the snow days (2026-11-28). Checks: every carriageway surface the grid cuts votes ONE
// code in all its tiles (the worker's vote with data/roads/streetVote.json bySurface); the table is what
// tools/build_street_vote.mjs writes from the tiles as they are; 11433 is drawn as setts in E3 and E4 (the worker's build
// through the gate tile cache: its asphalt triangles' aSurf); --old (?xmasfix=old) must fail them
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet"), OLD = process.argv.includes("--old");
const ti = process.argv.indexOf("--tiles");
const TILES = ti > 0 ? process.argv[ti + 1].split(",") : ["I6", "E4", "D3"];   // Saint-Job, Saint-Pierre / Alsemberg, the town hall
let fails = 0;
const out = (ok, msg) => { if (!ok) fails++; if (!ok || !QUIET) console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };

// ---- the shader: which attribute its weather edge reads (the same expression the check evaluates below)
const src = fs.readFileSync(path.join(ROOT, "viewer/roadPaint.js"), "utf8");
const line = src.split("\n").find((l) => /const edge = smoothstep\(float\(0\.7\), float\(1\.0\), abs\(/.test(l) && /wxMat|saltMask/.test(l)) ?? "";
const usesDrain = /abs\(WX_EDGE_OLD \? lat : piece\.y\)/.test(line) || /abs\(piece\.y\)/.test(line);
out(usesDrain, `shader: the asphalt's weather edge reads the drain aPiece.y (the gutter), ?wxedge=old = aLateral (line: ${line.trim().slice(0, 110)})`);
out(/get\("wxedge"\) === "old"/.test(src), "shader: ?wxedge=old switch (the A/B) read once at module load");
const feats = fs.readFileSync(path.join(ROOT, "viewer/features.js"), "utf8");
out(/old\("wxedge"/.test(feats), "features.js: the wxedge row (the dev panel's A/B)");

// ---- the data: every tile's asphalt, the edge as the shader computes it
const { loadTile } = await import("../road_audit/tile.mjs");
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const useLat = OLD || !usesDrain;
for (const T of TILES) {
  const A = loadTile(T).rd.parts.asphalt;
  const lat = A.attributes.aLateral.array, pc = A.attributes.aPiece.array, ps = A.attributes.aPiece.itemSize;
  let laneLines = 0, midBand = 0, gutters = 0, gutterBand = 0;
  for (let i = 0; i < lat.length; i++) {
    const l = Math.abs(lat[i]), d = Math.abs(pc[i * ps + 1]);
    const edge = ss(0.7, 1.0, useLat ? l : d);
    if (l > 0.85 && d < 0.6) { laneLines++; if (edge > 0.05) midBand++; }   // a lane line in the middle of the carriageway
    if (d > 0.95) { gutters++; if (edge > 0.8) gutterBand++; }              // the gutter (by the kerb)
  }
  out(laneLines > 0 && midBand === 0, `${T}: no snow / slush band on the ${laneLines} mid-carriageway lane-line vertices (|aLateral| > 0.85, |drain| < 0.6): ${midBand} in the band${useLat ? " (OLD formula)" : ""}`);
  out(gutters > 0 && gutterBand / gutters > 0.95, `${T}: the band is in the gutter: ${gutterBand} / ${gutters} vertices with |drain| > 0.95 get edge > 0.8`);
}
// ---- the seams (rule vote-whole-surface)
{
  const { wholeSurfaceVotes } = await import("../surfaceWhole.mjs");
  const city = JSON.parse(fs.readFileSync(path.join(ROOT, "data/roads/streetVote.json"), "utf8"));
  const fresh = wholeSurfaceVotes({ exact: city.exact, loose: city.loose });
  const same = JSON.stringify(Object.entries(fresh.bySurface).sort()) === JSON.stringify(Object.entries(city.bySurface ?? {}).sort());
  out(same, `seams: data/roads/streetVote.json bySurface is current (${Object.keys(city.bySurface ?? {}).length} surfaces; tools/build_street_vote.mjs from the tiles: ${Object.keys(fresh.bySurface).length})`);
  const W = wholeSurfaceVotes(city, ROOT, { whole: !OLD });
  const apart = [...W.per].filter(([, a]) => a.length > 1 && new Set(a.map((p) => p.vote)).size > 1);
  out(apart.length === 0, `seams: the ${W.cut} named carriageway surfaces the tile grid cuts vote one code in all their tiles: ${apart.length} apart${apart.length ? ` (${apart.slice(0, 4).map(([id, a]) => `${id.split("/").pop()} ${a.map((p) => p.tile + ":" + p.vote).join(" ")}`).join("; ")})` : ""}${OLD ? " (OLD: each piece alone)" : ""}`);
  // self-test: without the table the pieces DO vote apart (the check sees the class)
  const raw = wholeSurfaceVotes(city, ROOT, { whole: false });
  out(raw.split.length > 0 && raw.split.some((x) => x.id.endsWith("/11433")), `seams self-test: each piece alone, ${raw.split.length} cut surfaces vote apart (11433 among them)`);
  // drawn: the worker's asphalt in E3 and E4, the 11433 pieces' triangles (aPiece phase = its id's hash) as setts
  globalThis.location ??= { search: "" };
  const { readFile } = await import("node:fs/promises");
  const { pathToFileURL, fileURLToPath: f2p } = await import("node:url");
  const nodeFetch = globalThis.fetch;
  globalThis.fetch = async (u, o) => { const url = new URL(String(u)); if (url.protocol !== "file:") return nodeFetch(u, o);
    try { return new Response(await readFile(f2p(new URL(url.pathname, "file:///"))), { status: 200 }); } catch { return new Response(null, { status: 404 }); } };
  if (!globalThis.OffscreenCanvas) globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; }
    getContext() { return new Proxy({}, { get: (t, k) => (k === "getImageData" ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true }); } };
  const { tileData } = await import(pathToFileURL(path.join(ROOT, "tools/gate/tileBuild.mjs")).href);
  const { hashPhase } = await import(pathToFileURL(path.join(ROOT, "viewer/roadData.js")).href);
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "data/tiles/manifest.json"), "utf8"));
  const entries = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/boot3/entries.json"), "utf8"));
  const ph = hashPhase("be/id/streetsurface/11433");
  for (const T of ["E3", "E4"]) {
    const entry = { ...entries.find((e) => !e.lite).entry, ...manifest.tiles.find((t) => t.name === T), cache: false, ...(OLD ? { xmasFix: false } : {}) };
    const log = console.log; console.log = () => {};
    let d; try { d = await tileData(entry, pathToFileURL(path.join(ROOT, "data/tiles") + "/").href); } finally { console.log = log; }
    const A = d.road.parts.asphalt, P = A.attributes.aPiece.array ?? A.attributes.aPiece, S = A.aSurf.array ?? A.aSurf, I = A.index;
    let n = 0, sett = 0;
    for (let t = 0; t < I.length; t += 3) {
      if (Math.round(P[I[t] * 2] * 100) / 100 !== ph) continue;
      n++; if ([0, 1, 2].every((q) => Math.round(S[I[t + q]]) === 1)) sett++;
    }
    out(n > 0 && sett === n, `seams: ${T} draws the Alsemberg x De Bue junction box (streetsurface/11433) as setts: ${sett} / ${n} triangles${OLD ? " (OLD)" : ""}`);
  }
}

if (fails) { console.log(`wxRoadEdgeCheck: ${fails} FAIL`); process.exit(1); }
console.log("wxRoadEdgeCheck: PASS");
