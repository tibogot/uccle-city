// THE CHIMNEY SMOKE CHECK (claude/chimney, owner 2026-12-03: "in winter we need smoke from chimneys ... of course it
// should be very optimized"; gate row `chimneysmoke`, rule chimney-smoke-winter). Node only (the three.js import map:
// tools/characters/threeHook.mjs). What it holds:
//   season   smoke only in the cold season of the city's ONE resolver (seasonMode SEASON.day): none on day 200 (July,
//            the summer mode), none with ?day=200 inside the Christmas season, smoke on the real December days and in
//            January / February; ?chimneysmoke=0 none
//   share    a December noon smokes 22-36 % of the flues, a January evening more (<= maxShare), July 0; the flues kept
//            as candidates are the seeded share (seed < maxShare, deterministic per position)
//   cap      the gather keeps at most SMOKE.cap flues, the nearest, within gatherR (> fadeEnd: entering / leaving the
//            gather is never seen); cap x puffs <= 6400 cards; the fade ends <= 350 m and starts >= 120 m (smooth)
//   draw     start() adds ONE mesh (transparent, no depth write, no shadow, no light), its instanced buffers static
//            (never DynamicDrawUsage) and uploaded through an update range over the live count; nothing per frame but
//            uniforms (update() between gathers touches no buffer); ?chimneysmoke=0: start() adds nothing
//   source   chimneySmoke*.js: no DynamicDrawUsage, no light made; cityRoofs hands the tiles over; main.js starts it
//   self-test a broken config (cap 100 000, a season that smokes in July, an injected DynamicDrawUsage, a gather
//            without the cap) is caught by the same checks
//   node --import ./tools/characters/threeHook.mjs tools/audit/chimneySmokeTest.mjs [--quiet]
globalThis.location ??= { search: "", href: "http://localhost/viewer/index.html" };
globalThis.document ??= { createElement: () => ({ getContext: () => null, style: {} }), addEventListener: () => {} };
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet");
let fails = 0;
const out = (ok, msg) => { if (!ok) fails++; if (!ok || !QUIET) console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

const PLAN = await import("../../viewer/roofs/chimneySmokePlan.js");
const { SMOKE, smokePlan, smokeShare, tileFlues, gatherFlues, coldness, SRC_STRIDE } = PLAN;
const { seasonMode } = await import("../../viewer/seasons/seasonMode.js");
const P = (s) => new URLSearchParams(s);
const B = (y, mo, d, h) => new Date(Date.UTC(y, mo, d, h - (mo >= 3 && mo <= 9 ? 2 : 1)));

// ---------------------------------------------------------------- the checks (also run on broken configs)
function seasonChecks(say) {
  let bad = 0; const c = (ok, m) => { if (!ok) bad++; say(ok, m); };
  const on = (q, t) => smokePlan(P(q), seasonMode(P(q), t).day).on;
  c(!on("", B(2026, 6, 19, 12)), "season: 19 July (summer mode, day 200): no smoke");
  c(!on("day=200", B(2026, 11, 3, 12)), "season: ?day=200 inside the Christmas season: no smoke");
  c(!on("season=summer", B(2026, 11, 3, 12)), "season: ?season=summer in December (day 200): no smoke");
  c(on("", B(2026, 11, 3, 12)), "season: 3 December (the Christmas season, the real day): smoke");
  c(on("", B(2027, 0, 5, 18)), "season: 5 January: smoke");
  c(on("day=20", B(2026, 6, 19, 12)) && on("day=45", B(2026, 6, 19, 12)) && on("day=320", B(2026, 6, 19, 12)), "season: ?day=20 / 45 / 320 (Jan, Feb, Nov): smoke");
  c(!on("day=150", B(2026, 6, 19, 12)) && !on("day=240", B(2026, 6, 19, 12)), "season: ?day=150 / 240 (June, August): none");
  c(!on("chimneysmoke=0", B(2026, 11, 3, 12)), "switch: ?chimneysmoke=0 in December: none");
  const dec = smokeShare(337, 12.5), jan = smokeShare(15, 19.5), jul = smokeShare(200, 19.5);
  c(dec >= 0.22 && dec <= 0.36, `share: a December noon ${(dec * 100).toFixed(1)} % (22-36 %)`);
  c(jan > dec && jan <= SMOKE.maxShare, `share: a January evening ${(jan * 100).toFixed(1)} % (> December noon, <= ${SMOKE.maxShare * 100} %)`);
  c(jul === 0, "share: July 0");
  let mx = 0; for (let d = 1; d <= 365; d++) for (let h = 0; h < 24; h += 0.5) mx = Math.max(mx, smokeShare(d, h, 0.15));
  c(mx <= SMOKE.maxShare + 1e-9, `share: never over maxShare (max ${(mx * 100).toFixed(1)} %): the candidates hold every smoking flue`);
  return bad;
}
function capChecks(say, gather = gatherFlues) {
  let bad = 0; const c = (ok, m) => { if (!ok) bad++; say(ok, m); };
  c(SMOKE.cap > 0 && SMOKE.cap * SMOKE.puffs <= 6400, `cap: ${SMOKE.cap} flues x ${SMOKE.puffs} puffs = ${SMOKE.cap * SMOKE.puffs} cards (<= 6400)`);
  c(SMOKE.fadeEnd <= 350 && SMOKE.fadeStart >= 120 && SMOKE.fadeEnd - SMOKE.fadeStart >= 80, `fade: ${SMOKE.fadeStart} -> ${SMOKE.fadeEnd} m (ends <= 350 m, >= 80 m wide)`);
  c(SMOKE.gatherR >= SMOKE.fadeEnd + 40, `gather: ${SMOKE.gatherR} m >= the fade's end + 40 m (a flue enters / leaves unseen)`);
  // a dense synthetic city: 9 tiles x 3000 pots / cowls
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const tiles = [];
  for (let t = 0; t < 9; t++) {
    const pot = [], cowl = [];
    for (let i = 0; i < 3000; i++) {
      const m = [1, 0, 0, 0, 0, 0.8 + rnd() * 0.5, 0, 0, 0, 0, 1, 0, (t % 3 - 1) * 400 + rnd() * 400 - 200, 60 + rnd() * 20, (Math.floor(t / 3) - 1) * 400 + rnd() * 400 - 200, 1];
      (rnd() < 0.2 ? cowl : pot).push(...m, 0, 0, 0, 0, 0, 0, 0, 0);
    }
    tiles.push({ flues: tileFlues({ pot: new Float32Array(pot), cowl: new Float32Array(cowl) }), t0: t });
  }
  const total = tiles.reduce((s, t) => s + t.flues.length / SRC_STRIDE, 0);
  c(Math.abs(total / 27000 - SMOKE.maxShare) < 0.03, `flues: ${total} candidates of 27000 (${(total / 270).toFixed(1)} %, the seeded share ~${SMOKE.maxShare * 100} %)`);
  const again = tileFlues({ pot: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 12.34, 70, 56.78, 1, 0, 0, 0, 0, 0, 0, 0, 0]) });
  const twice = tileFlues({ pot: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 12.34, 70, 56.78, 1, 0, 0, 0, 0, 0, 0, 0, 0]) });
  c(again.length === twice.length && again.every((v, i) => v === twice[i]), "flues: deterministic (a flue's seed = its position)");
  const src = new Float32Array(SMOKE.cap * 4 + 4096 * 4), aux = new Float32Array(SMOKE.cap * 2 + 4096 * 2);
  const { n, far } = gather(tiles, 0, 0, SMOKE.gatherR, SMOKE.cap, src, aux);
  c(n <= SMOKE.cap && n > 0, `gather: ${n} flues drawn (<= cap ${SMOKE.cap}) in a city of ${total}`);
  let worst = 0; for (let i = 0; i < n; i++) worst = Math.max(worst, Math.hypot(src[i * 4], src[i * 4 + 2]));
  let missed = 0; for (const t of tiles) for (let o = 0; o < t.flues.length; o += SRC_STRIDE) if (Math.hypot(t.flues[o], t.flues[o + 2]) < worst - 0.01) missed++;
  c(missed <= n && worst <= SMOKE.gatherR + 0.01, `gather: the nearest (${missed} candidates nearer than the farthest kept, ${n} kept; farthest ${worst.toFixed(0)} m, reported ${Number.isFinite(far) ? far.toFixed(0) : "none cut"})`);
  return bad;
}
function sourceChecks(say, files) {
  let bad = 0; const c = (ok, m) => { if (!ok) bad++; say(ok, m); };
  for (const [f, src] of Object.entries(files)) {
    const code = src.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    c(!/DynamicDrawUsage/.test(code), `${f}: no DynamicDrawUsage`);
    c(!/new\s+THREE\.\w*Light\b|new\s+\w*Light\s*\(/.test(code), `${f}: no light made`);
  }
  return bad;
}

// ---------------------------------------------------------------- run
const say = out;
seasonChecks(say);
capChecks(say);
const SMOKE_FILES = ["viewer/roofs/chimneySmoke.js", "viewer/roofs/chimneySmokePlan.js"];
sourceChecks(say, Object.fromEntries(SMOKE_FILES.map((f) => [f, rd(f)])));
out(/chimneySmoke\.addTile\(name, roofKit\)/.test(rd("viewer/roofs/cityRoofs.js")) && /chimneySmoke\.removeTile\(name\)/.test(rd("viewer/roofs/cityRoofs.js")), "cityRoofs.js hands each tile's roof kit over (add + remove)");
out(/chimneySmoke\.start\(\{ scene, updaters, lighting, weather: cityWeather, log \}\)/.test(rd("viewer/main.js")), "main.js starts the smoke (with the lighting + the weather)");
out(!/from "three/.test(rd("viewer/roofs/chimneySmokePlan.js")), "chimneySmokePlan.js is three-free");

// ---- the draw, through three.js (node: no renderer, the scene graph + buffers only)
const THREE = await import("three/webgpu");
const { chimneySmoke, smokeLook } = await import("../../viewer/roofs/chimneySmoke.js");
const fresh = () => Object.assign(Object.create(Object.getPrototypeOf(chimneySmoke)), chimneySmoke, { plan: null, mesh: null, tiles: new Map(), n: 0, stats: { flues: 0, tiles: 0, gathers: 0, lastGatherMs: 0 } });
{
  const S = fresh(), scene = new THREE.Scene(), updaters = [];
  S.init(P(""), 337);
  const fakeLight = { day: 337, hour: 12.5, sun: { color: new THREE.Color(1, 0.9, 0.8), intensity: 3 }, sky: null };
  S.start({ scene, updaters, lighting: fakeLight, log: () => {} });
  const meshes = []; scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const lights = []; scene.traverse((o) => { if (o.isLight) lights.push(o); });
  out(meshes.length === 1 && updaters.length === 1 && lights.length === 0, `draw: start() adds ${meshes.length} mesh (1), ${updaters.length} updater, ${lights.length} lights`);
  const m = meshes[0], mat = m?.material, g = m?.geometry;
  out(mat?.transparent === true && mat.depthWrite === false && !m.castShadow && !m.receiveShadow, "draw: transparent, no depth write, no shadow");
  const attrs = ["aSrc", "aAux"].map((k) => g.attributes[k]);
  out(attrs.every((a) => a?.isInstancedBufferAttribute && a.usage === THREE.StaticDrawUsage), "draw: the instanced buffers are static (StaticDrawUsage)");
  out(g.index.count === SMOKE.puffs * 6 && g.attributes.position.count === SMOKE.puffs * 4, `draw: ${SMOKE.puffs} puff cards per flue`);
  // a dense tile at the camera
  const pot = [];
  for (let i = 0; i < 4000; i++) pot.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (i % 64) * 6 - 190, 70, Math.floor(i / 64) * 6 - 190, 1, 0, 0, 0, 0, 0, 0, 0, 0);
  S.addTile("T", { pieces: { pot: new Float32Array(pot) }, stride: 24 });
  const cam = new THREE.PerspectiveCamera(); cam.position.set(0, 80, 0);
  const ver0 = attrs.map((a) => a.version);
  updaters[0](null, cam);
  const ranges = attrs.map((a) => a.updateRanges.map((r) => [r.start, r.count]));
  out(g.instanceCount > 0 && g.instanceCount <= SMOKE.cap, `draw: ${g.instanceCount} flues drawn of ${S.stats.flues} candidates (<= cap ${SMOKE.cap})`);
  out(ranges[0].length === 1 && ranges[0][0][0] === 0 && ranges[0][0][1] === g.instanceCount * 4 && ranges[1][0][1] === g.instanceCount * 2, `draw: uploaded through one update range over the live count (${JSON.stringify(ranges)})`);
  out(smokeLook.uShare.value > 0.2 && m.visible, `draw: a December noon shares ${(smokeLook.uShare.value * 100).toFixed(1)} %, the mesh visible`);
  const ver1 = attrs.map((a) => a.version);
  cam.position.x += 3; for (let i = 0; i < 30; i++) updaters[0](null, cam);
  const ver2 = attrs.map((a) => a.version);
  out(ver1.every((v, i) => v > ver0[i]) && ver2.every((v, i) => v === ver1[i]), "draw: frames between gathers touch no buffer (uniforms only)");
  cam.position.x += SMOKE.regather + 1; updaters[0](null, cam);
  out(attrs.every((a, i) => a.version > ver2[i]), `draw: a gather after ${SMOKE.regather} m of travel`);
  S.removeTile("T"); cam.position.x += 1; updaters[0](null, cam);
  out(g.instanceCount === 0 && !m.visible, "draw: the tile gone -> nothing drawn, the mesh hidden (no empty draw)");
}
{
  const S = fresh(), scene = new THREE.Scene();
  S.init(P("chimneysmoke=0"), 337);
  S.start({ scene, updaters: [], lighting: null, log: () => {} });
  out(scene.children.length === 0, "switch: ?chimneysmoke=0 -> start() adds nothing");
  const S2 = fresh(), scene2 = new THREE.Scene();
  S2.init(P(""), 200);
  S2.start({ scene: scene2, updaters: [], lighting: null, log: () => {} });
  out(scene2.children.length === 0, "season: day 200 -> start() adds nothing");
}

// ---------------------------------------------------------------- self-test: broken configs are caught
{
  const silent = () => {};
  const keep = { ...SMOKE };
  Object.assign(SMOKE, { cap: 100000 });
  const a = capChecks(silent);
  Object.assign(SMOKE, keep, { minCold: 0 });
  const b = seasonChecks(silent);
  Object.assign(SMOKE, keep);
  const cc = sourceChecks(silent, { "injected.js": "const a = new THREE.InstancedBufferAttribute(x, 4); a.setUsage(THREE.DynamicDrawUsage);" });
  const d = capChecks(silent, (tiles, cx, cz, R, cap, src, aux) => gatherFlues(tiles, cx, cz, R, 1e9, src, aux));
  out(a > 0 && b > 0 && cc > 0 && d > 0, `self-test: a broken config is caught (cap 100 000: ${a} fails, smoke in July: ${b}, DynamicDrawUsage: ${cc}, no cap in the gather: ${d})`);
  out(capChecks(silent) === 0 && seasonChecks(silent) === 0, "self-test: the real config passes again after the restore");
}

console.log(fails ? `chimneysmoke: ${fails} FAIL` : "chimneysmoke: all PASS");
process.exit(fails ? 1 : 0);
