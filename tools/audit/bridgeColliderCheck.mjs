// Gate row `bridgecols` (rule falcon-proxy-every-hero, claude/smallfix1 2026-12-03): the Rue de Verrewinkel bridge by
// the Lycée Français collides as it is drawn, for the car, the walker and the falcon.
//
//   A. the falcon (the cause found): cityFlyer.js's background watch stopped at `heroes.length + 3` names, written for 3
//      hero bridges; with 9 bridges + 2 tunnels it stopped with the Verrewinkel bridge (the last bridge to load), the
//      Wolvendael and the police still loading (a full boot 2026-12-03: 25 proxies, none of the three), so the falcon
//      flew through that deck. The watch (viewer/falconFlight/proxyWatch.js) is run here over that boot's order: every
//      name gets its proxy; self-test: the old count leaves the three out.
//   B. wiring: cityFlyer.js loops on proxyWatchGoes with main.js's bridge list (window.__bridgeNames).
//   C. the car on the deck (viewer/heroColliders.js layeredBlockersSync over the bridge's LOD0, the city's own code, the
//      layers of tile F7 with the hero road deck): the roadway between the parapets is free (a car body 0.9 m half width
//      anywhere 0.25 m off a parapet) and both parapets block along the whole deck, the flared ends included: every 0.5 m
//      the first car collider out from the deck lies no deeper than 0.35 m into the drawn parapet (a closed barrier).
//   D. the walk / drive height on the deck (viewer/rail/roadDeck.js deckHeightFn, what walk / drive / third person stand
//      on) = the drawn deck top (the LOD0's highest face under it within 0.3 m) on >= 95 % of the deck's points, within 5 cm.
//
//   node --import ./tools/road_audit/register.mjs tools/audit/bridgeColliderCheck.mjs [--quiet]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const QUIET = process.argv.includes("--quiet");
let fails = 0;
const check = (name, ok, msg) => { if (!ok) fails++; if (!ok || !QUIET) console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${msg}`); };
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const src = (p) => fs.readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

// ------------------------------------------------------------------------------------------------ A. the falcon's watch
globalThis.location ??= { search: "" };
const { proxyWatchGoes, proxyWatchWait } = await imp("viewer/falconFlight/proxyWatch.js");
const flyer = src("viewer/falconFlight/cityFlyer.js");
const heroes = JSON.parse((/const heroes = (\[[^\]]*\]);/.exec(flyer) || [, "[]"])[1].replace(/'/g, '"'));
const { heroBridgeNames } = await imp("viewer/rail/railData.js");
const BRIDGES = heroBridgeNames(true);
// the full boot of 2026-12-03 (foundation c05559be, ?peds=0): when each model was in (s), as the watch saw them
const LATE = { wolvendael: 140, police: 150 };
const BRIDGE_AT = { stjob: 20, tunnel_kleindal: 22, tunnel_brasserie: 24, engeland: 60, bigarreaux: 62, ruestalle: 64, calevoet: 66, engeland_chord: 70, kauwberg: 75, linkebeek: 80, verrewinkel: 110 };
function simulate(old) {
  const done = new Set(); let t = 0;
  for (let round = 0; proxyWatchGoes({ done, heroes, bridges: BRIDGES, round, old }) && t < 3600e3; round++) {
    for (const h of heroes) if (!done.has(h) && t >= (LATE[h] ?? 30) * 1000) done.add(h);
    for (const [b, at] of Object.entries(BRIDGE_AT)) if (!done.has(`bridge:${b}`) && t >= at * 1000) done.add(`bridge:${b}`);
    t += proxyWatchWait(round);
  }
  return { done, t };
}
const neu = simulate(false), was = simulate(true);
const missing = (r) => [...heroes.filter((h) => !r.done.has(h)), ...BRIDGES.filter((b) => !r.done.has(`bridge:${b}`)).map((b) => `bridge ${b}`)];
check("falcon: every landmark and bridge gets its proxy", heroes.length >= 10 && missing(neu).length === 0 && neu.done.has("bridge:verrewinkel"),
  `${heroes.length} landmarks + ${BRIDGES.length} bridges over the 2026-12-03 boot's order: ${missing(neu).length ? "missing " + missing(neu).join(", ") : "all in"} (watch over at ${(neu.t / 1000).toFixed(0)} s)`);
check("falcon self-test: the old count stops early", missing(was).includes("bridge verrewinkel") && missing(was).includes("wolvendael"),
  `?falconproxy=old (heroes + 3): missing ${missing(was).join(", ") || "nothing"}`);
check("falcon: the watch waits for main.js's list", proxyWatchGoes({ done: new Set([...heroes, ...BRIDGES.map((b) => `bridge:${b}`)]), heroes, bridges: undefined, round: 0, old: false }) === true,
  "before window.__bridgeNames is set the watch goes on");

// ------------------------------------------------------------------------------------------------ B. wiring
const main = src("viewer/main.js");
check("falcon: cityFlyer.js / main.js wiring", /for \(let round = 0; proxyWatchGoes\(\{ done, heroes, bridges: window\.__bridgeNames, round \}\); round\+\+\)/.test(flyer)
  && /setTimeout\(r, proxyWatchWait\(round\)\)/.test(flyer) && !/done\.size < heroes\.length \+ 3/.test(flyer)
  && /const BRIDGES = [^\n]*heroBridgeNames\(BRIDGES2\);\n\s*window\.__bridgeNames = BRIDGES;/.test(main)
  && /old\("falconproxy"/.test(src("viewer/features.js")),
  "the background watch loops on proxyWatchGoes over window.__bridgeNames (set next to main.js's BRIDGES), ?falconproxy row in features.js");

// ------------------------------------------------------------------------------------------------ C + D. the deck
const nodeFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  const url = new URL(String(u));
  if (url.protocol !== "file:") return nodeFetch(u, o);
  try { return new Response(await readFile(fileURLToPath(url)), { status: 200 }); } catch { return new Response(null, { status: 404 }); }
};
if (!globalThis.OffscreenCanvas) globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; }
  getContext() { return new Proxy({}, { get: (t, k) => (k === "getImageData" ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true }); } };
const { tileData } = await imp("tools/gate/tileBuild.mjs");
const { Heightmap } = await imp("viewer/heightmap.js");
const { surfaceLayers } = await imp("viewer/drive/surfaceLayers.js");
const { deckHeight } = await imp("viewer/streets/bridgeDecks.js");
const { deckHeightFn, roadFrame } = await imp("viewer/rail/roadDeck.js");
const { layeredBlockersSync, soft } = await imp("viewer/heroColliders.js");
const { readGlb } = await imp("tools/mesh_audit/glb.mjs");
const info = JSON.parse(src("models/rail/verrewinkel.json"));
const entries = JSON.parse(src("tools/boot3/entries.json"));
const manifest = JSON.parse(src("data/tiles/manifest.json"));
const T = "F7";
const entry = { ...entries.find((e) => !e.lite).entry, ...manifest.tiles.find((t) => t.name === T), cache: false };
const log = console.log; console.log = () => {};
const d = await tileData(entry, pathToFileURL(path.join(ROOT, "data/tiles") + "/").href);
console.log = log;
const hm = Heightmap.from(d.hdr, d.y, d.orig), ground = d.drive.ground;
const decks = [];
for (const dk of d.bridgeDecks || []) decks.push(Object.assign(deckHeight(dk, (x, z) => hm.ground(x, z), { drawn: true }), { osm: true }));
for (const dk of d.neighbourDecks || []) decks.push(Object.assign(deckHeight(dk, (x, z) => hm.ground(x, z), { drawn: true }), { osm: true }));
const deck = deckHeightFn(info);
decks.push(deck);
const layers = (x, z) => surfaceLayers(decks, hm, ground, x, z);
// the LOD0 soup placed as the city places it (driveCheck.mjs: the nodes without _far / _xfar / _lodN, no soft parts)
const { parts } = await readGlb(path.join(ROOT, "models/rail/verrewinkel.glb"));
const [px, py, pz] = info.placement.city_local_position, ry = info.placement.rotation_y_rad, c = Math.cos(ry), s = Math.sin(ry);
const tri = [];
for (const p of parts) {
  if (/_(far|xfar|lod\d)$/i.test(p.name) || soft({ name: p.node || p.name, material: { name: p.slot } })) continue;
  const I = p.index, P = p.positions, n = I ? I.length : P.length / 3;
  for (let q = 0; q + 2 < n; q += 3) for (let e = 0; e < 3; e++) { const v = I ? I[q + e] : q + e; tri.push(px + P[v * 3] * c + P[v * 3 + 2] * s, py + P[v * 3 + 1], pz - P[v * 3] * s + P[v * 3 + 2] * c); }
}
const TZ = Float32Array.from(tri);
const polys = layeredBlockersSync(TZ, layers);
const F = roadFrame(info), D = F.d;
const boxes = polys.map((p) => { const r = p.rings[0]; let a = 1e9, b = -1e9, e = 1e9, f = -1e9; for (const [x, z] of r) { a = Math.min(a, x); b = Math.max(b, x); e = Math.min(e, z); f = Math.max(f, z); } return { a, b, e, f, base: p.base, top: p.top }; });
// a point is blocked for a car whose band (0.30-1.30 m over the deck) meets a collider there
let BX = boxes;
const blockedAt = (x, z, y) => BX.some((q) => x >= q.a && x <= q.b && z >= q.e && z <= q.f && q.base <= y + 1.3 && q.top >= y + 0.3);
function deckRun() {
  let free = 0, freeN = 0, parN = 0, parOk = 0, worstIn = -1; const parBad = [], freeBad = [];
for (let X = D.x0 + 0.5; X <= D.x1 - 0.5; X += 0.5) {
  const inner = F.faceY(X, D.parapet_inner);
  for (const Y of [-(inner - 1.15), -0.5, 0, 0.5, inner - 1.15]) {        // the car body (0.9 m half width) anywhere 0.25 m off a parapet
    const [x, z] = F.toWorld(X, Y), y = deck(x, z); if (y == null) continue;
    freeN++; if (!blockedAt(x, z, y)) free++; else if (freeBad.length < 6) freeBad.push(`${X.toFixed(1)}/${Y.toFixed(2)}`);
  }
  for (const side of [1, -1]) {
    // walking out from 0.3 m inside the parapet's inner face: the first blocked point (the car's side stops there) lies at
    // most 0.35 m into the drawn parapet (the cells are 0.25 m world-axis squares on a diagonal deck; at the flared ends the
    // band outside the deck is measured from the bank), and there is one before 0.9 m (the parapet is a closed barrier)
    const [xi, zi] = F.toWorld(X, side * (inner - 0.3)), y = deck(xi, zi);
    if (y == null) continue;
    let first = null;
    for (let o = -0.3; o <= 0.9 + 1e-9 && first == null; o += 0.05) { const [x, z] = F.toWorld(X, side * (inner + o)); if (blockedAt(x, z, y)) first = o; }
    parN++; if (first != null) worstIn = Math.max(worstIn, first);
    if (first != null && first <= 0.35) parOk++; else if (parBad.length < 8) parBad.push(`${X.toFixed(1)} ${side > 0 ? "NE" : "SW"} ${first == null ? "open" : `+${first.toFixed(2)} m`}`);
  }
}
  return { free, freeN, parN, parOk, worstIn, parBad, freeBad };
}
const { free, freeN, parN, parOk, worstIn, parBad, freeBad } = deckRun();
BX = boxes.filter((q) => q.top < 1e3);   // self-test: only the low layer's blockers (the piers in the cutting): the parapets must read open
const selfT = deckRun(); BX = boxes;
check("car self-test: no deck blockers = open parapets", selfT.parOk === 0 && selfT.parN === parN, `with the deck layer's blockers taken out ${selfT.parOk}/${selfT.parN} cross-sections blocked`);
check("car: the deck's roadway is free", freeN > 300 && free === freeN, `${free}/${freeN} points of the roadway (5 lines from 0.25 m off each parapet's inner face, every 0.5 m) with no car collider at deck height${freeBad.length ? "; blocked at X/Y " + freeBad.join(", ") : ""}`);
check("car: both parapets block along the deck", parN > 140 && parOk === parN, `${parOk}/${parN} cross-sections (both sides, every 0.5 m, X ${D.x0}..${D.x1}): the car band blocked no deeper than 0.35 m into the drawn parapet (deepest +${worstIn.toFixed(2)} m from its inner face)${parBad.length ? "; bad: " + parBad.join(", ") : ""}`);

// D. deckHeightFn vs the drawn deck top: per point the highest LOD0 face within 0.3 m of the deck height
const grid = new Map(), G = 1;
for (let i = 0; i < TZ.length; i += 9) {
  const x0 = Math.min(TZ[i], TZ[i + 3], TZ[i + 6]), x1 = Math.max(TZ[i], TZ[i + 3], TZ[i + 6]), z0 = Math.min(TZ[i + 2], TZ[i + 5], TZ[i + 8]), z1 = Math.max(TZ[i + 2], TZ[i + 5], TZ[i + 8]);
  for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++) for (let gz = Math.floor(z0 / G); gz <= Math.floor(z1 / G); gz++) { const k = gx * 100003 + gz; let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(i); }
}
const drawnTop = (x, z, y) => {
  let best = null;
  for (const i of grid.get(Math.floor(x / G) * 100003 + Math.floor(z / G)) || []) {
    const ax = TZ[i], az = TZ[i + 2], bx = TZ[i + 3], bz = TZ[i + 5], cx = TZ[i + 6], cz = TZ[i + 8];
    const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(den) < 1e-9) continue;
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
    const h = l1 * TZ[i + 1] + l2 * TZ[i + 4] + l3 * TZ[i + 7];
    if (Math.abs(h - y) <= 0.3 && (best == null || h > best)) best = h;
  }
  return best;
};
let hN = 0, hOk = 0, worst = 0;
for (let X = D.x0 + 0.25; X <= D.x1 - 0.25; X += 0.5) for (let Y = -2.0; Y <= 2.0; Y += 0.25) {
  const [x, z] = F.toWorld(X, Y), y = deck(x, z); if (y == null) continue;
  const h = drawnTop(x, z, y); hN++;
  if (h != null && Math.abs(h - y) <= 0.05) hOk++; else worst = Math.max(worst, h == null ? 0.3 : Math.abs(h - y));
}
check("walk / drive height = the drawn deck", hN > 1000 && hOk / hN >= 0.95, `${hOk}/${hN} deck points (${(100 * hOk / Math.max(1, hN)).toFixed(1)} %) within 5 cm of the drawn top (worst off ${worst.toFixed(2)} m)`);

console.log(fails ? `bridgecols: ${fails} FAIL` : "bridgecols: all pass");
process.exit(fails ? 1 : 0);
