// SHARED NODE BUILDS GATE (claude/spawn3, rule docs/rules/shared-node-builds.md, docs/perf/SPAWN3_2026-12-04.md).
//   node tools/audit/sharedBuildsCheck.mjs [--quiet]          exit 1 on a failure
// WHY: three r187 keys a node build (the main-thread TSL -> WGSL build, 5-40 ms each) by the material's node OBJECTS.
// Every consumer of the material library made its own createMaterial(name) (new nodes), every hero bridge its own
// texture(aoTex) node, and the far-LOD merge baked each slot material's colour graph again: under the play loader
// ~half of all node builds made a WGSL an earlier build had already made (police / falcon warm 2026-12-04: ~1000 of
// ~2100 builds, 6-9 s of main thread; the bridges' library slots, their fading copies and the merge bakes the top).
// RULE: a material that only differs by per-material VALUES (textures, numbers) shares its node objects with the others
// of its kind (one template, copies by clone) and gets its own values through properties three binds per material
// (aoMap, map, ...); a bake keyed by what it reads (the nodes), not by the material; ?spawn3=old = as before.
// This runs the real modules (viewer/materials/shipped.js + library.js, viewer/rail/bridgeModel.js, viewer/farMerge.js)
// in node over three r187 (tools/characters/threeHook.mjs), once as shipped and once with ?spawn3=old (the self-test:
// there the same checks must find the repeats).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet");
const CHILD = process.argv.includes("--child");
const OLD = process.argv.includes("--old");

if (!CHILD) {
  // run the module checks in two fresh node processes (the switch is read at module load), then the wiring
  let fails = 0;
  const run = (old) => {
    const r = spawnSync(process.execPath, ["--no-warnings", "--import", "./tools/road_audit/register.mjs", "--import", "./tools/characters/threeHook.mjs",
      fileURLToPath(import.meta.url), "--child", ...(old ? ["--old"] : [])], { cwd: ROOT, encoding: "utf8", timeout: 120000 });
    return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
  };
  const N = run(false), O = run(true);
  const nj = (() => { try { return JSON.parse(N.out.trim().split("\n").pop()); } catch { return null; } })();
  const oj = (() => { try { return JSON.parse(O.out.trim().split("\n").pop()); } catch { return null; } })();
  const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else if (!QUIET) console.log("ok  ", m); return c; };
  if (!ok(nj && oj, "both module runs reported")) { console.log(N.out.slice(-1500)); console.log(O.out.slice(-1500)); process.exit(1); }
  for (const [k, v] of Object.entries(nj)) ok(v === true, `shipped: ${k}`);
  for (const k of Object.keys(nj).filter((k) => /^leaves: /.test(k))) ok(oj[k] === true, `?spawn3=old: ${k} (the function itself unchanged)`);
  // the self-test: under ?spawn3=old the same checks find the repeats (each must fail there)
  for (const k of ["library copies share one build", "bridge slot copies share one build", "bridge fading copies share one build", "two materials sharing nodes are baked once", "leaves hold switch on"])
    ok(oj[k] === false, `self-test, ?spawn3=old: "${k}" fails there`);
  // the wiring
  const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
  const BM = read("viewer/rail/bridgeModel.js"), SH = read("viewer/materials/shipped.js"), FM = read("viewer/farMerge.js");
  ok(/if \(SHARED_BRIDGE_MATS && library\?\.DEFS\?\.\[slot\]\) return sharedLibMaterial\(/.test(BM), "bridgeModel.js materialFor: library slots through sharedLibMaterial");
  // the old AO weight and the new aoMapIntensity are one number (the same pixels)
  const oldW = /const aoK = mix\(float\(1\), ao, ([\d.]+)\)/.exec(BM)?.[1], newW = [...BM.matchAll(/aoMapIntensity = ([\d.]+)/g)].map((m) => m[1]);
  ok(oldW && newW.length >= 2 && newW.every((w) => w === oldW), `the bridge AO weight is the same (old ${oldW}, aoMapIntensity ${newW.join(" / ")})`);
  ok(/spawn3=old/.test(BM) && /spawn3=old/.test(SH) && /spawn3=old/.test(FM), "every part has the ?spawn3=old switch");
  ok(/if \(!SHARE \|\| !plainOpts\(opts\)\) return libCreate\(name, opts\);/.test(SH), "shipped.js: options carrying objects / nodes build their own");
  const MJ = read("viewer/main.js"), LJ = read("viewer/leaves/leafHold.js");
  ok(MJ.includes("const leaf = LEAF_HOLD ? leavesState(cityLeaves, x, z, camera.position, Math.max(-Infinity, ...seenAt.values())) : null;") && MJ.includes("if (leaf && !leaf.ok && leaf.newest > (cityWeather.bakeStartAt ?? -Infinity)) cityWeather.wantBake = true;") && MJ.includes("const leavesOk = !leaf || leaf.ok || (restOkAt != null && performance.now() - restOkAt > LEAF_HOLD_MAX);") && MJ.includes("q = tilesOk && gpuOk && leavesOk ? q + 1 : 0;"), "main.js areaReady: the hold waits for the spawn's ground leaves (bounded)");
  ok(MJ.includes(".catch((e) => { cityLeaves.dead = true;"), "main.js: a failed leaves start is not waited for");
  ok(/spawn3=old/.test(LJ) && +(/LEAF_HOLD_MAX = (\d+)/.exec(LJ)?.[1] ?? 1e9) <= 10000, "leafHold.js: the switch and a bound of 10 s at most");
  const CL = read("viewer/leaves/cityLeaves.js"), CW = read("viewer/weather/cityWeather.js");
  ok(CL.includes("this.tileAt.set(name, { t: performance.now(), b: bounds })") && CL.includes("bakeAt: W.bakeStartAt") && CL.includes("this.fieldBakeAt = j.bakeAt;") && CW.includes("this.bakeStartAt = performance.now();"), "cityLeaves.js / cityWeather.js: the tile, bake and field times the hold compares");
  const F = read("viewer/features.js");
  ok(/old\("spawn3"/.test(F), "features.js: the spawn3 row");
  if (!QUIET || fails) console.log(fails ? `sharedbuilds: ${fails} FAIL` : "sharedbuilds: all pass");
  process.exit(fails ? 1 : 0);
}

// ---- child: the real modules
globalThis.location = { search: OLD ? "?spawn3=old" : "", href: `http://localhost/viewer/index.html${OLD ? "?spawn3=old" : ""}` };
const imp = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
const THREE = await import("three/webgpu");
const SC = await imp("viewer/materials/scans.js");
const S = await imp("viewer/materials/shipped.js");
const L = await imp("viewer/materials/library.js");
const B = await imp("viewer/rail/bridgeModel.js");
const Fd = await imp("viewer/lodFade.js");
const FM = await imp("viewer/farMerge.js");
const R = {};
const key = (m) => m.customProgramCacheKey();
const tex = () => { const t = new THREE.DataTexture(new Uint8Array(16), 4, 4, THREE.RedFormat); return t; };

// (1) the city's library view: a name with a shipped set (a stand-in entry: the textures load in the browser), the
// procedural variant (no texture needed in node): two consumers' calls share one build, a call with a look its own
const NAME = "brick_red_brussels";
SC.SCANS[NAME] ??= { meta: { id: "gate" } };
const opts = { mapping: "uv", variant: "proc" };
const a = S.createMaterial(NAME, opts), b = S.createMaterial(NAME, opts);
R["library copies share one build"] = !!a && !!b && a !== b && key(a) === key(b);
R["library copies are separate materials (their own properties)"] = !!a && a !== b && a.userData !== b.userData;
const own = S.createMaterial(NAME, { ...opts, look: L.createLook(NAME) });
R["a call with its own look builds its own"] = !!own && key(own) !== key(a);

// (2) the hero bridges: each bridge's slot copy (its own AO map, UV1) shares the build; so do their fading copies
const mk = (s) => S.createMaterial(s, opts);
const t1 = tex(), t2 = tex();
let m1, m2;
if (B.SHARED_BRIDGE_MATS) { m1 = B.sharedLibMaterial(NAME, t1, mk, Fd.cloneMaterial); m2 = B.sharedLibMaterial(NAME, t2, mk, Fd.cloneMaterial); }
else {
  // the old path's own construction (materialFor, the library branch): a texture node per bridge
  const { texture, uv, mix, float } = await import("three/tsl");
  const old = (t) => { const m = L.createMaterial(NAME, opts); const k = mix(float(1), texture(t, uv(1)).r, 0.95); m.aoNode = m.aoNode ? m.aoNode.mul(k) : k; return m; };
  m1 = old(t1); m2 = old(t2);
}
R["bridge slot copies share one build"] = key(m1) === key(m2);
R["each bridge keeps its own AO map on UV1"] = !B.SHARED_BRIDGE_MATS || (m1.aoMap === t1 && m2.aoMap === t2 && t1.channel === 1 && m1.aoMapIntensity === 0.95);
R["bridge fading copies share one build"] = key(Fd.fadeVariant(m1)) === key(Fd.fadeVariant(m2));

// (3) the far-LOD merge's slot bakes: two materials sharing their colour / roughness nodes are baked once
let renders = 0;
const stub = {
  backend: { isWebGPUBackend: true }, getRenderTarget: () => null, getMRT: () => null, setMRT: () => {}, setRenderTarget: () => {},
  render: () => { renders++; }, readRenderTargetPixelsAsync: async () => new Float32Array(64 * 64 * 4).fill(1),
};
const group = (mats) => { const g = new THREE.Group(); g.name = "gate-far"; for (const m of mats) { const geo = new THREE.BoxGeometry(1, 1, 1); geo.deleteAttribute("uv"); g.add(new THREE.Mesh(geo, m)); } return g; };
const c1 = S.createMaterial(NAME, opts), c2 = S.createMaterial(NAME, opts);
try { await FM.mergeFarLevel(group([c1, c2]), { renderer: stub }); } catch (e) { R["far merge ran"] = String(e.message || e); }
// shared nodes: 2 renders (colour + roughness) when baked once, 4 when baked per material
R["two materials sharing nodes are baked once"] = renders === 2;

// (4) rule spawn-leaves-placed: the play loader waits for the spawn's ground leaves (their field over the spot)
const LH = await imp("viewer/leaves/leafHold.js");
const V2 = (x, y) => ({ x, y });
const sys = (ok, ox, oz, n = 128) => ({ u: { fieldOk: { value: ok }, fOrigin: { value: V2(ox, oz) }, fSize: { value: n } } });
const Lv = (o) => ({ on: true, mode: { litter: 0.8 }, sys: null, ...o });
R["leaves hold switch on"] = LH.LEAF_HOLD === true;
R["leaves: no field yet = not placed"] = !LH.leavesPlaced(Lv({ sys: sys(0, -64, -64) }), 0, 0) && !LH.leavesPlaced(Lv({}), 0, 0);
R["leaves: a field elsewhere = not placed"] = !LH.leavesPlaced(Lv({ sys: sys(1, 500, 500) }), 0, 0);
R["leaves: a field over the spawn = placed"] = LH.leavesPlaced(Lv({ sys: sys(1, -64, -60) }), 0, 0);
// a field baked BEFORE a tile over the spot came (its crowns, its ground not in the bake) is stale; one baked after is not
const tileAt = new Map([["T", { t: 100, b: { x0: -40, x1: 40, z0: -40, z1: 40 } }], ["far", { t: 900, b: { x0: 2000, x1: 2400, z0: 0, z1: 400 } }]]);
R["leaves: a field baked before a tile over the spawn came = not placed"] = !LH.leavesPlaced(Lv({ sys: sys(1, -64, -60), tileAt, fieldBakeAt: 50 }), 0, 0) && LH.leavesState(Lv({ sys: sys(1, -64, -60), tileAt, fieldBakeAt: 50 }), 0, 0).newest === 100;
R["leaves: a field baked after it = placed (a far tile does not count)"] = LH.leavesPlaced(Lv({ sys: sys(1, -64, -60), tileAt, fieldBakeAt: 150 }), 0, 0);
R["leaves: camera away from the spot = not waited for, at the spot = waited for"] = LH.leavesState(Lv({ sys: sys(0, 0, 0) }), 0, 0, { x: 400, z: 0 }).why === "camaway" && !LH.leavesPlaced(Lv({ sys: sys(0, 0, 0) }), 0, 0, { x: 3, z: 2 });
R["leaves: a field built before the spawn tile joined the world (its ground) = not placed"] = !LH.leavesPlaced(Lv({ sys: sys(1, -64, -60), tileAt, fieldBakeAt: 150 }), 0, 0, null, 200) && LH.leavesPlaced(Lv({ sys: sys(1, -64, -60), tileAt, fieldBakeAt: 250 }), 0, 0, null, 200);
R["leaves: off / failed / no litter = nothing to wait for"] = LH.leavesPlaced(Lv({ on: false }), 0, 0) && LH.leavesPlaced(Lv({ dead: true }), 0, 0) && LH.leavesPlaced(Lv({ mode: { litter: 0 } }), 0, 0);
console.log(JSON.stringify(R));
