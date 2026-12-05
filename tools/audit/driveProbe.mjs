// DRIVE PROBE (claude/drive4): an ASCII map of one spot of a tile, the evidence for a drivecheck place: the measured
// class raster (UrbIS street surfaces), the surveyed bollards, the drawn buildings (roof grid), the traffic lanes / turns
// and the OSM centre lines, so drawn road vs collider vs source data can be read side by side.
//   node --import ./tools/road_audit/register.mjs tools/audit/driveProbe.mjs T x z [half=12] [--set k=v]
// Legend: class r roadway, t tram road, T tram site, p parking, q square, s sidewalk, m median, w path, a ramp, i pit,
// ' ' none; B building; o bollard; L a lane point, J a turn point, C an OSM centre line point (upper case wins in that
// order: o > L/J > C > B > class).
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const argv = process.argv.slice(2);
const SETS = []; for (let i = argv.indexOf("--set"); i >= 0; i = argv.indexOf("--set")) SETS.push(argv.splice(i, 2)[1]);
const [T, X, Z, H = "12"] = argv; const x0 = +X, z0 = +Z, half = +H, STEP = 0.5;
const nodeFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => { const url = new URL(String(u)); if (url.protocol !== "file:") return nodeFetch(u, o); try { return new Response(await readFile(fileURLToPath(new URL(url.pathname, "file:///"))), { status: 200 }); } catch { return new Response(null, { status: 404 }); } };
if (!globalThis.OffscreenCanvas) globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return new Proxy({}, { get: (t, k) => (k === "getImageData" ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true }); } };
const imp = (p) => import(pathToFileURL(join(ROOT, p)).href);
const { tileData } = await imp("tools/gate/tileBuild.mjs");
const { streetFit } = await imp("viewer/streets/fitCore.js");
const manifest = JSON.parse(readFileSync(join(ROOT, "data/tiles/manifest.json"), "utf8"));
const entries = JSON.parse(readFileSync(join(ROOT, "tools/boot3/entries.json"), "utf8"));
const entry = { ...entries.find((e) => !e.lite).entry, ...manifest.tiles.find((t) => t.name === T.toUpperCase()), cache: false, keepNet: true };
for (const kv of SETS) { const [k, v] = kv.split("="); entry[k] = JSON.parse(v); }
const log = console.log; console.log = () => {};
const d = await tileData(entry, pathToFileURL(join(ROOT, "data/tiles") + "/").href);
console.log = log;
const fit = d.road.surfaceData ? streetFit(d.road.surfaceData) : null;
const CH = "rtTpqsmwai";
const n = Math.round(2 * half / STEP);
const G = Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, i) => { const c = fit?.classAt ? fit.classAt(x0 - half + (i + 0.5) * STEP, z0 - half + (j + 0.5) * STEP) : -1; return c >= 0 ? CH[c] : " "; }));
const put = (x, z, ch, over = () => true) => { const i = Math.floor((x - x0 + half) / STEP), j = Math.floor((z - z0 + half) / STEP); if (i >= 0 && j >= 0 && i < n && j < n && over(G[j][i])) G[j][i] = ch; };
// buildings: the worker's building colliders (their rings, filled by a point-in-polygon per cell)
const col = d.drive.col;
const inPoly = (id, x, z) => { let c = false; for (let ri = col.polyRing[id]; ri < col.polyRing[id + 1]; ri++) { const s0 = col.ringStart[ri], s1 = col.ringStart[ri + 1]; for (let i = s0, j = s1 - 1; i < s1; j = i++) { const xi = col.pts[i * 2], zi = col.pts[i * 2 + 1], xj = col.pts[j * 2], zj = col.pts[j * 2 + 1]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } } return c; };
const near = []; for (let id = 0; id < col.P; id++) { const q = id * 4; if (col.pbox[q + 2] < x0 - half || col.pbox[q] > x0 + half || col.pbox[q + 3] < z0 - half || col.pbox[q + 1] > z0 + half) continue; near.push(id); }
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = x0 - half + (i + 0.5) * STEP, z = z0 - half + (j + 0.5) * STEP; for (const id of near) if (col.pkind[id] === 0 && inPoly(id, x, z)) { G[j][i] = "B"; break; } }
// centre lines, lanes, turns, bollards
const N = new Map(d.roads.nodes.map((q) => [q.id, q]));
const roadsNear = new Set();
for (const r of d.roads.roads) { const P = [N.get(r.a), ...(r.pts || []), N.get(r.b)].filter(Boolean); for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], L = Math.hypot(b.x - a.x, b.z - a.z), m = Math.ceil(L / 0.25); for (let t = 0; t <= m; t++) { const x = a.x + (b.x - a.x) * t / m, z = a.z + (b.z - a.z) * t / m; if (Math.abs(x - x0) < half && Math.abs(z - z0) < half) roadsNear.add(`${r.id} ${r.meta?.highway} ${r.name || r.meta?.name || ""} lanes ${JSON.stringify(r.meta?.lanes ?? null)} oneway ${r.meta?.oneway ?? ""}`); put(x, z, "C", (c) => c !== "o"); } } }
const tr = d.traffic, pathsNear = [];
for (let p = 0; p + 1 < tr.off.length; p++) { let hit = false; for (let i = tr.off[p]; i + 1 < tr.off[p + 1]; i++) { const ax = tr.xy[i * 2], az = tr.xy[i * 2 + 1], bx = tr.xy[i * 2 + 2], bz = tr.xy[i * 2 + 3], L = Math.hypot(bx - ax, bz - az), m = Math.ceil(L / 0.25); for (let t = 0; t <= m; t++) { const x = ax + (bx - ax) * t / m, z = az + (bz - az) * t / m; if (Math.abs(x - x0) < half && Math.abs(z - z0) < half) hit = true; put(x, z, tr.kind[p] ? "J" : "L", (c) => c !== "o"); } } if (hit) pathsNear.push(p); }
const bx = d.road.surfaceData?.bollards || [], bolls = [];
for (let i = 0; i < bx.length / 3; i++) { const x = bx[i * 3], z = bx[i * 3 + 2]; if (Math.abs(x - x0) < half && Math.abs(z - z0) < half) { bolls.push([x, z, fit?.classAt?.(x, z)]); put(x, z, "o"); } }
log(`${T} (${x0}, ${z0}) +-${half} m, ${STEP} m a cell, x east ->, z south v`);
log("   +" + "-".repeat(n) + "+");
for (let j = 0; j < n; j++) log(`${String(Math.round(z0 - half + j * STEP)).padStart(6)}|${G[j].join("")}|`);
log(`roads: ${[...roadsNear].join(" ; ")}`);
log(`bollards: ${bolls.map(([x, z, c]) => `${x.toFixed(1)},${z.toFixed(1)} c${c}`).join(" ")}`);
log(`paths: ${pathsNear.length} (${pathsNear.map((p) => (tr.kind[p] ? "J" : "L") + p).join(" ")})`);
