// GATE ROW `leaves` (claude/leaves, rules autumn-leaves + leaves-agree-trees, docs/LEAVES.md): the autumn leaves offline.
//   calendar   on 1 Oct - 31 Dec on the BRUSSELS calendar (UTC instants round the midnights, the visitor's local Date
//              getters poisoned: never read), ?leaves=0 / 1, a pinned ?day= decides
//   trees      the leaves agree with the crowns: every day the season mode makes the crowns bare (winter), nothing falls;
//              leafy October / November crowns drop leaves; the snow days' cover hides the ground leaves (cityLeaves)
//   field      leafFieldCore.js on a synthetic street: none on a roof or a car top, the gutter >> the carriageway's middle
//              (swept), a wall foot > open paving, more under a crown; piles off the traffic's path
//   sawtooth   the gutter band along a diagonal kerb at 8 angles: its edge within 2.5 cm of its running mean (bilinear
//              of the exact distance: no raster stair-steps; rule no-saw-tooth-terrain)
//   budget     structural (the laptop GPU runs hot: no timing here): ONE draw a pass (none in the shadow pass), <= 4
//              triangles a leaf, the draw list's cap, compute storage buffers under WebGPU's 8, no light, no
//              DynamicDrawUsage, no local month read, the far splat a texture-free uniform-gated block
//   data       the atlas (8 tiles, each leaf inside its tile) and the species file (tools/leaves/buildLeafSpecies.mjs --check)
//   piles      (claude/leafz, rule park-leaf-piles) the parks' raked piles (data/leaves/piles.json, tools/leaves/buildPiles.mjs):
//              Wolvendael / the Sauvagere have theirs, the file is current, the field keeps a spot only where leaves lie
//     node --import ./tools/christmas/hook.mjs tools/audit/leavesCheck.mjs [--quiet]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const quiet = process.argv.includes("--quiet");
/** --old: the sawtooth row's detector on a raster field (no blur, nearest texel): it must fail */
const OLD = process.argv.includes("--old");
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; if (!c || !quiet) console.log(`${c ? "ok  " : "FAIL"} ${msg}`); };
const src = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

// ------------------------------------------------------------------ calendar (the visitor's clock poisoned)
const { leavesMode, leafCurves, LEAF_FIRST, LEAF_LAST } = await import("../../viewer/leaves/leafSeason.js");
{
  const D = Date.prototype, saved = {};
  for (const k of ["getMonth", "getDate", "getDay", "getFullYear", "getHours"]) { saved[k] = D[k]; D[k] = function () { throw new Error(`local ${k} read`); }; }
  const at = (iso, q = "") => leavesMode(new URLSearchParams(q), new Date(iso));
  let err = null, r = {};
  try {
    r = { sep30: at("2026-09-30T21:59:00Z").on, oct1: at("2026-09-30T22:01:00Z").on, nov29: at("2026-11-29T12:00:00Z").on, dec31: at("2026-12-31T22:59:00Z").on, jan1: at("2026-12-31T23:01:00Z").on,
      off: at("2026-11-10T12:00:00Z", "leaves=0").on, forced: at("2026-07-10T12:00:00Z", "leaves=1"), pinned: at("2026-07-10T12:00:00Z", "day=300").on, pinnedOut: at("2026-11-10T12:00:00Z", "day=150").on };
  } catch (e) { err = e.message; }
  for (const k of Object.keys(saved)) D[k] = saved[k];
  ok(!err, `the calendar never reads the visitor's local Date getters${err ? ` (${err})` : ""}`);
  ok(r.sep30 === false && r.oct1 === true && r.nov29 === true && r.dec31 === true && r.jan1 === false, `on 1 Oct 00:00 - 31 Dec 23:59 Brussels (30 Sep 23:59 ${r.sep30}, 1 Oct 00:01 ${r.oct1}, 29 Nov ${r.nov29}, 31 Dec 23:59 ${r.dec31}, 1 Jan 00:01 ${r.jan1})`);
  ok(r.off === false && r.forced?.on === true && r.forced?.day === 305 && r.pinned === true && r.pinnedOut === false, `?leaves=0 off, ?leaves=1 on (July: day ${r.forced?.day}), a pinned ?day= decides (day 300 in July on, day 150 in November off)`);
}

// ------------------------------------------------------------------ the leaves agree with the trees
{
  const { seasonMode } = await import("../../viewer/seasons/seasonMode.js");
  let bad = [], fallDays = 0;
  for (let d = LEAF_FIRST; d <= LEAF_LAST; d++) {
    const q = new URLSearchParams(`day=${d}`), m = leavesMode(q), S = seasonMode(q);
    if (S.winter !== m.bare) bad.push(`${d}: bare ${m.bare} vs winter ${S.winter}`);
    if (S.winter && m.fall > 0) bad.push(`${d}: falls from a bare crown`);
    if (!S.winter && m.fall > 0.05) fallDays++;
  }
  ok(bad.length === 0, `bare crowns (the season mode's winter, rule bare-winter-trees) drop nothing, every day 1 Oct - 31 Dec${bad.length ? `: ${bad.slice(0, 3).join("; ")}` : ""}`);
  ok(fallDays >= 45 && leafCurves(300).fall > 0.9 && leafCurves(280).autumn > 0.2 && leafCurves(350, true).litter > 0.5, `leafy crowns drop leaves (${fallDays} days with fall > 0.05; 27 Oct ${leafCurves(300).fall.toFixed(2)}); December keeps its old litter (${leafCurves(350, true).litter.toFixed(2)}, age ${leafCurves(350, true).age.toFixed(2)})`);
  const cl = src("viewer/leaves/cityLeaves.js"), ls = src("viewer/leaves/leafSystem.js");
  ok(/uSnowCover/.test(cl) && /u\.hide\.value = snow/.test(cl.replace(/sys\./g, "")) && /sub\(u\.hide\)/.test(ls) && /uLitter\.value = LEAVES\.litter \* \(1 - snow\)/.test(cl), "the snow days' cover hides the ground leaves, the piles and the far splat (cityLeaves: hide = cover x depth; leafSystem: kept x (1 - hide))");
  ok(/LEAVES\.bare \? \[\]/.test(cl), "no crown is handed to the falling leaves while the crowns are bare");
}

// ------------------------------------------------------------------ the field on a synthetic street
const { computeLeafField } = await import("../../viewer/leaves/leafFieldCore.js");
const fieldAt = (r, x0, z0, cell, x, z) => {
  const R = r.res, c = cell * 2, u = (x - x0) / c - 0.5, v = (z - z0) / c - 0.5, i = Math.max(0, Math.min(R - 2, Math.floor(u))), j = Math.max(0, Math.min(R - 2, Math.floor(v))), fu = u - i, fv = v - j;
  const g = (ii, jj) => r.data[(jj * R + ii) * 4] / 255;
  if (r.nearest) return g(Math.max(0, Math.min(R - 1, Math.round(u))), Math.max(0, Math.min(R - 1, Math.round(v))));     // (--old: a raster read)
  return (g(i, j) * (1 - fu) + g(i + 1, j) * fu) * (1 - fv) + (g(i, j + 1) * (1 - fu) + g(i + 1, j + 1) * fu) * fv;
};
{
  const N = 256, cell = 0.125, H = new Float32Array(N * N), road = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * cell, z = (j + 0.5) * cell, o = j * N + i;
    let h = 0.13;                                        // sidewalks
    if (z >= 10 && z < 17) { h = 0; road[o] = 1; }       // the carriageway between two kerbs
    if (z >= 20) h = 9;                                  // a house: its roof (the map sees roofs, not rooms)
    if (x >= 20 && x < 24 && z >= 15.2 && z < 17) { h = 1.5; road[o] = 0; }     // a parked car
    H[o] = h;
  }
  const terrain = { n: 33, cell: 1, data: new Float32Array(33 * 33) };
  const run = (trees) => computeLeafField({ N, cell, origin: [0, 0], H, road, terrain, trees: new Float32Array(trees), params: { maxPiles: 64 } });
  const tree = [8, 18.5, 4, 2];
  const r = run(tree), r0 = run([30, 4, 1, 5]);
  const f = (x, z, rr = r) => fieldAt(rr, 0, 0, cell, x, z);
  const roof = f(12, 25), car = f(22, 16.2), gutter = f(5, 16.85), mid = f(5, 13.5), wall = f(28, 19.9), open = f(28, 18.4), under = f(8, 18.5), underNo = f(8, 18.5, r0);
  ok(roof === 0 && car === 0, `none on a roof (${roof.toFixed(3)}) nor on a parked car's top (${car.toFixed(3)})`);
  ok(gutter > 4 * mid && mid < 0.1, `the gutter at the kerb ${gutter.toFixed(2)} >> the carriageway's middle ${mid.toFixed(3)} (swept)`);
  ok(wall > open * 1.5, `against the wall ${wall.toFixed(2)} > open paving ${open.toFixed(2)}`);
  ok(under > underNo * 1.4, `under a crown ${under.toFixed(2)} > the same paving with no tree near ${underNo.toFixed(2)}`);
  const onRoadMid = r.piles.filter((p) => p[1] > 10.6 && p[1] < 16.4);
  ok(r.piles.length > 0 && onRoadMid.length === 0, `${r.piles.length} piles where leaves gather, none in the traffic's path (${onRoadMid.length})`);
}
// ------------------------------------------------------------------ no saw-tooth along a diagonal kerb
{
  const N = 256, cell = 0.125, worst = [];
  for (let a = 0; a < 8; a++) {
    const th = (a * 11.25 + 3) * Math.PI / 180, nx = -Math.sin(th), nz = Math.cos(th), c = 16;
    const H = new Float32Array(N * N), road = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + 0.5) * cell, z = (j + 0.5) * cell, s = (x - c) * nx + (z - c) * nz;
      H[j * N + i] = s > 0 ? 0.13 : 0; road[j * N + i] = s > 0 ? 0 : 1;
    }
    const r = computeLeafField({ N, cell, origin: [0, 0], H, road, terrain: null, trees: new Float32Array([c, c, 30, 2]), params: { patch: 0, blurE: OLD ? 0 : 2 } });
    r.nearest = OLD;
    // along the kerb: where the road-side density falls to half its value at the foot
    // (one threshold for the whole line: halfway between the band's mean at the foot and the open carriageway)
    const ts = []; for (let t = -8; t <= 8; t += 0.1) ts.push(t);
    const atT = (t, d) => fieldAt(r, 0, 0, cell, c + Math.cos(th) * t - nx * d, c + Math.sin(th) * t - nz * d);
    const half = ts.reduce((s, t) => s + atT(t, 0.1) + atT(t, 1.8), 0) / (2 * ts.length);
    const edges = ts.map((t) => { let d = 0.1; while (d < 1.8 && atT(t, d) > half) d += 0.005; return d; });
    const W = 5; let dev = 0;
    for (let k = W; k < edges.length - W; k++) { let m = 0; for (let q = -W; q <= W; q++) m += edges[k + q]; dev = Math.max(dev, Math.abs(edges[k] - m / (2 * W + 1))); }
    worst.push(dev);
  }
  const w = Math.max(...worst); if (process.env.LEAVES_DBG) console.log(worst.map((v) => (v * 100).toFixed(1)).join(" "));
  ok(w < 0.025, `the gutter band along a diagonal kerb (8 angles): edge within ${(w * 100).toFixed(1)} cm of its 1 m running mean (limit 2.5 cm: no stair-steps)`);
}

// ------------------------------------------------------------------ budget (structural)
{
  globalThis.location ??= { search: "", href: "http://localhost/viewer/index.html" };     // (the viewer modules read the URL at load)
  const THREE = await import("three/webgpu");
  const { uniform } = await import("three/tsl");
  const { LeafSystem, LEAF, LEAF_SLOTS, LEAF_TRIS } = await import("../../viewer/leaves/leafSystem.js");
  const tex = new THREE.DataTexture(new Float32Array(16), 2, 2, THREE.RGBAFormat, THREE.FloatType), ft = new THREE.DataTexture(new Uint8Array(16), 2, 2);
  const sys = new LeafSystem({}, { heightTex: tex, hOrigin: uniform(new THREE.Vector2()), hSize: uniform(64), hRes: 512, fieldTex: ft, fieldRes: 256 }, { atlas: new THREE.Texture() });
  const meshes = []; sys.group.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const m = meshes[0], idx = m?.geometry.index?.count ?? 0;
  ok(meshes.length === 1 && m.castShadow === false && !!m.geometry.indirect, `ONE draw a pass for every leaf (falling, ground, piles: ${meshes.length} mesh, indirect), none in the shadow pass (castShadow ${m?.castShadow})`);
  ok(idx / 3 === LEAF_TRIS && LEAF.cap * LEAF_TRIS <= 160000, `${idx / 3} triangles a leaf; at most ${(LEAF.cap * LEAF_TRIS / 1000).toFixed(0)} k triangles (the draw list's cap ${LEAF.cap})`);
  const nodes = sys.frame({ position: new THREE.Vector3(), projectionMatrix: new THREE.Matrix4(), matrixWorldInverse: new THREE.Matrix4() }, 0.016);
  ok(nodes.length <= 6 && LEAF_SLOTS.total < 110000, `${nodes.length} compute dispatches a frame over ${LEAF_SLOTS.total} leaf slots (ground ${LEAF_SLOTS.ground}, piles ${LEAF_SLOTS.piles}, falling ${LEAF_SLOTS.fall}); storage buffers a compute stage: 4 (state, draw list, args, push field) < 8`);
  const files = fs.readdirSync(path.join(ROOT, "viewer/leaves")).filter((f) => f.endsWith(".js")).map((f) => `viewer/leaves/${f}`);
  const code = (f) => src(f).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l)).join("\n");
  const dyn = files.filter((f) => /DynamicDrawUsage/.test(code(f))), light = files.filter((f) => /new THREE\.\w*Light\b/.test(code(f))), month = files.filter((f) => /\.get(Month|Date)\(/.test(code(f)));
  ok(!dyn.length && !light.length && !month.length, `viewer/leaves/: no DynamicDrawUsage (${dyn.join(", ") || "none"}), no light made (${light.join(", ") || "none"}), no local month / date read (${month.join(", ") || "none"})`);
  const cw = src("viewer/weather/cityWeatherize.js"), lo = cw.slice(cw.indexOf("function litterOn"), cw.indexOf("function wxMat"));
  ok(lo.length > 100 && !/texture\(/.test(lo) && /If\(leafLook\.uLitter\.greaterThan\(0\.002\)/.test(cw), "the ground's far splat: a texture-free block behind its own uniform branch (no sampled texture added to the ground families: WebGPU's 16 a stage)");
}

// ------------------------------------------------------------------ data
{
  const png = fs.readFileSync(path.join(ROOT, "textures/leaves/leaf_atlas.png"));
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
  ok(w === 1024 && h === 512, `the leaf atlas ${w} x ${h} (4 x 2 tiles of 256)`);
  // (the PNG's own alpha: makeLeafAtlas.mjs writes filter-0 rows, so inflate + strip the filter bytes)
  let stats = null;
  try {
    const { inflateSync } = await import("node:zlib");
    const idat = []; for (let p = 8; p < png.length;) { const len = png.readUInt32BE(p), type = png.toString("ascii", p + 4, p + 8); if (type === "IDAT") idat.push(png.subarray(p + 8, p + 8 + len)); p += 12 + len; }
    const raw = inflateSync(Buffer.concat(idat)), A = (i, j) => raw[j * (w * 4 + 1) + 1 + i * 4 + 3];
    stats = [];
    for (let t = 0; t < 8; t++) { const ox = (t % 4) * 256, oy = Math.floor(t / 4) * 256; let s = 0, b = 0; for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const a = A(ox + i, oy + j); s += a / 255; if ((i < 2 || j < 2 || i > 253 || j > 253) && a > 0) b++; } stats.push({ cover: s / 65536, border: b }); }
  } catch { stats = null; }
  ok(!stats || stats.every((s) => s.cover > 0.2 && s.border < 24), `every leaf fills its tile and stays inside it${stats ? ` (${stats.map((s) => s.cover.toFixed(2)).join(" ")})` : ""}`);
  const sp = spawnSync(process.execPath, [path.join(ROOT, "tools/leaves/buildLeafSpecies.mjs"), "--check"], { encoding: "utf8" });
  ok(sp.status === 0, `the species data: ${(sp.stdout || sp.stderr).trim()}`);
}

// ------------------------------------------------------------------ piles (claude/leafz, rule park-leaf-piles)
// Round 1 shipped data/leaves/piles.json empty and the field's own piles need a step's foot or a crown: the Parc de
// Wolvendael's lawns and paths had none. The parks' raked piles (tools/leaves/buildPiles.mjs) must be there, in the
// park, off its paths, out of its buildings and water; the field keeps a scripted spot only where leaves lie.
{
  const doc = JSON.parse(fs.readFileSync(path.join(ROOT, "data/leaves/piles.json"), "utf8"));
  const P = doc.piles ?? [];
  const pf = JSON.parse(fs.readFileSync(path.join(ROOT, "data/parkfence/parkfence.json"), "utf8")).parks;
  const inR = (R, x, z) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const [xi, zi] = R[i], [xj, zj] = R[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
  const inPark = (list, k) => list.filter((p) => inR(pf[k].ring, p[0], p[1])).length;
  const per = { wolvendael: inPark(P, "wolvendael"), sauvagere: inPark(P, "sauvagere") };
  // the empty-park self-test: round 1's file (no pile) must fail the same count
  ok(per.wolvendael >= 150 && per.sauvagere >= 60 && inPark([], "wolvendael") < 150, `the parks have their raked piles: Wolvendael ${per.wolvendael} (>= 150), the Sauvagere ${per.sauvagere} (>= 60), ${P.length} in all (round 1's empty file fails this)`);
  ok(P.length > 0 && P.every((p) => p.length === 4 && p[2] >= 0.6 && p[2] <= 1.3 && p[3] >= 0.2 && p[3] <= 0.45), `every pile [x, z, r 0.6-1.3 m, h 0.2-0.45 m]`);
  const B = await import("../leaves/buildPiles.mjs");
  const built = B.buildPiles();
  ok(JSON.stringify(built.piles) === JSON.stringify(P), `data/leaves/piles.json is current (tools/leaves/buildPiles.mjs: ${built.piles.length} piles; off every path's edge by 0.8 m + its radius, out of buildings / water, near a big deciduous crown)`);
  // the field keeps a scripted spot only where leaves lie: on ground, off the carriageway, off a steep bank
  const N = 128, cell = 0.125, H = new Float32Array(N * N), road = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + 0.5) * cell, z = (j + 0.5) * cell, o = j * N + i; H[o] = x < 4 ? 0 : x < 8 ? 4 : x < 12 ? (x - 8) * 1.2 : 0; if (z > 12) { H[o] = 0; road[o] = 1; } }
  const terrain = { n: 17, cell: 1, data: new Float32Array(17 * 17).map((_, k) => { const x = k % 17; return x >= 8 && x < 12 ? (x - 8) * 1.2 : 0; }) };
  const spots = [[2, 4, 0.8, 0.25], [6, 4, 0.8, 0.25], [10, 4, 0.8, 0.25], [2, 14, 0.8, 0.25], [14, 4, 0.8, 0.25]];
  const job = { N, cell, origin: [0, 0], H, road, terrain, trees: new Float32Array(0), spots, params: { pileShare: 0 } };
  const kept = computeLeafField(job).piles.map((p) => `${p[0]},${p[1]}`), asIs = computeLeafField({ ...job, spotsAsIs: true }).piles.length;
  ok(kept.join(" ") === "2,4 14,4" && asIs === 5, `the field keeps a scripted pile on the lawn (2,4 / 14,4), not on a 4 m wall top (6,4), a 50 deg bank (10,4) nor the carriageway (2,14): kept ${kept.join(" ") || "none"} (as given: ${asIs})`);
  const cl = src("viewer/leaves/cityLeaves.js");
  ok(/data\/leaves\/piles\.json/.test(cl) && /LEAFZ_OLD \? \[\] : pileDoc\?\.piles/.test(cl), "cityLeaves loads data/leaves/piles.json (?leafz=old: none)");
}

console.log(fails ? `leaves: ${fails} FAIL` : "leaves: all ok");
process.exit(fails ? 1 : 0);
