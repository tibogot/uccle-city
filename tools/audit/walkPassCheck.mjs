// node --preserve-symlinks --import ./tools/road_audit/register.mjs --import ./tools/characters/threeHook.mjs tools/audit/walkPassCheck.mjs [--quiet] [--old]
// THE WALKER GOES WHERE A MODEL IS DRAWN OPEN, AND UP ITS DRAWN STAIRS (gate row `walkpass`, rules field-hole-no-rim,
// open-doors-pass, stairs-climbable; claude/collide3, the owner's playtest 2026-12-04: the walker stuck at / inside
// Stalle's open west door and on a villa's entrance stairs). The third-person controller itself (viewer/character:
// CharacterController, CollisionWorld, Heightfield, TriBVH) over the real geometry, the city's own way:
//   A. a field hole: the layers that cut the terrain out under a room / a deck return -1e4 (Heightfield.height); a flat
//      field with a hole and a slab in it, crossed in and out both ways; and the census of those layers in viewer/
//      (each returns a height <= world.js HOLE, so the field treats it as no ground).
//   B. Stalle (tile D5's terrain): the chapel's LOD0 through heroTriangles() (the walker's hero soup, viewer/heroTris.js;
//      its door leaves marked userData.door as stalleModel.js make() marks them), the interior cell's Collider, the field
//      cut under the room as stalleCity.js cuts it: walk in through the west door to the nave and out again.
//   C. the hero villa of tile H9 (its frame: models/villa/villa.json placement.frame, u / w in m): LOD0 (Villa, ivy, kit,
//      art), the interior Collider, the grounds' deck (villaGroundsGeom.js) and the field cut under the drive and the
//      rooms as villaCity.js cuts it: from the street (u 7, w 20) through the gate, the drive, the forecourt, up the
//      entrance stairs to the door and back; every drawn stair across its whole width both ways (the entrance stairs,
//      the terrace steps, the interior stair); the entrance steps' rise <= the controller's stepHeight.
//   D. the door steps the tiles draw (rule stairs-climbable; tiles D5 and I6 built by the worker's own code, one a child
//      process): every flight of the façade kit's steps and of the maison de maître's (viewer/character/stepColliders.js,
//      the walker's prisms; the drawn ground, the buildings' prisms): from 1.2 m before its lowest step to its top tread,
//      ending ON it (within 6 cm); a flight whose top tread lies in a building's footprint is counted apart (drawn inside a
//      solid: unreachable); its lowest riser over the drawn ground <= 0.21 m (the kit adds steps: placement.js stepsMore)
//   E. every hero's drawn stair flights (tools/audit/stairFlights.mjs over its LOD0, tools/audit/census/openMeshes.mjs
//      HERO_LIST; the DTM under it): each walked up and down in lanes across its width; a known defect of a model (the
//      fix is a model's: Blender) is listed in tools/audit/walkPass.allow.json with its reason, the rest must pass
//   Self-test: the same run with ?collide3=old (a child process) must FAIL A, B, C's route and D.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const args = process.argv.slice(2), QUIET = args.includes("--quiet"), OLD = args.includes("--old");
globalThis.location = { search: OLD ? "?collide3=old" : "" };
globalThis.self ??= globalThis;
const imp = (p) => import(pathToFileURL(join(ROOT, p)).href);
const J = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const src = (p) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const THREE = await import("three/webgpu");
const { readGlb } = await imp("tools/mesh_audit/glb.mjs");
const { Heightmap } = await imp("viewer/heightmap.js");
const { CollisionWorld, Heightfield, HOLE, FIELD } = await imp("viewer/character/world.js");
const { TriBVH } = await imp("viewer/character/bvh.js");
const { CharacterController } = await imp("viewer/character/controller.js");
const { heroTriangles } = await imp("viewer/heroTris.js");
const { groundsGeometry } = await imp("viewer/villa/villaGroundsGeom.js");
// each part in a CHILD process (D builds one tile a child: its memory back between parts); --part X runs one
const PARTS = ["base", "doorsteps:D5", "doorsteps:I6", "herostairs"];
const PART = args.includes("--part") ? args[args.indexOf("--part") + 1] : null;
if (!PART) {
  const fails = [], NL = String.fromCharCode(10);
  for (const q of PARTS) {
    const r = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), "--part", q, ...args.filter((a) => a === "--quiet" || a === "--old")], { cwd: ROOT, encoding: "utf8", timeout: 280e3, stdio: ["ignore", "pipe", "inherit"] });
    process.stdout.write(r.stdout || "");
    if (r.status !== 0) fails.push(...(r.stdout || "").split(NL).filter((l) => l.startsWith("FAIL  ")).map((l) => l.slice(6).split(":")[0]), ...(r.status !== 1 ? [`part ${q} exit ${r.status}`] : []));
  }
  if (!OLD && !args.includes("--noself")) {
    const r = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), "--old", "--noself"], { cwd: ROOT, encoding: "utf8", timeout: 900e3 });
    const out = r.stdout || "", failed = (k) => new RegExp(`FAIL  ${k}`).test(out);
    const ok = r.status !== 0 && failed("field hole: a body") && failed("Stalle: the walker") && failed("villa \\(H9\\): from the street") && failed("door steps D5") && failed("door steps I6");
    if (!ok) fails.push("self-test");
    if (!QUIET || !ok) console.log(`${ok ? "PASS" : "FAIL"}  self-test: ?collide3=old fails the field hole, Stalle's door, the villa's route and the door steps: exit ${r.status}; ${out.split(NL).filter((l) => l.startsWith("FAIL  ")).map((l) => l.slice(6, 70)).join(" | ")}`);
  }
  console.log(`${fails.length ? "FAIL" : "PASS"} walkpass${OLD ? " (--old)" : ""}: ${fails.length ? fails.join("; ") : "all checks"}`);
  process.exit(fails.length ? 1 : 0);
}
const fails = [];
const check = (name, ok, info) => { if (!ok) fails.push(name); if (!QUIET || !ok) console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${info}`); };
const terrain = (T) => new Heightmap(J(`data/tiles/${T}/terrain.json`), readFileSync(join(ROOT, `data/tiles/${T}/terrain.u16`)).buffer.slice(0));
const inRing = (r, a, b) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [ai, bi] = r[i], [aj, bj] = r[j]; if ((bi > b) !== (bj > b) && a < ai + ((b - bi) * (aj - ai)) / (bj - bi)) c = !c; } return c; };

/** walk the controller through pts ([x, z], world) from the surface under pts[0]: reached?, where it stopped */
function walker(cw) {
  const ctl = new CharacterController(cw, {});
  const floor = (x, z, top) => top - cw.ray(x, top, z, 0, -1, 0, 400);
  // top / endTop: where the rays down that find the start's / the end's floor start (under any roof); ok = the end
  // reached in plan AND on the end's floor (not on a roof, not fallen through)
  return (pts, T = 30, top = 200, endTop = top) => {
    const [sx, sz] = pts[0], [ex, ez] = pts.at(-1), want = floor(ex, ez, endTop);
    ctl.teleport(sx, floor(sx, sz, top) + 0.05, sz);
    let k = 1, s = 0;
    while (k < pts.length && s < T) {
      const [tx, tz] = pts[k], dx = tx - ctl.pos[0], dz = tz - ctl.pos[2], d = Math.hypot(dx, dz);
      if (d < 0.25) { k++; continue; }
      ctl.input.x = dx / d; ctl.input.z = dz / d; ctl.step(1 / 120); s += 1 / 120;
    }
    return { ok: k >= pts.length && Math.abs(ctl.pos[1] - want) < 0.35, x: ctl.pos[0], y: ctl.pos[1], z: ctl.pos[2], want, leg: k };
  };
}

// ------------------------------------------------------------------------------------------------ A. field holes
if (PART === "base") {
  const cw = new CollisionWorld();
  cw.add(new Heightfield((x, z) => (x > 0 && x < 4 && z > -2 && z < 2 ? -1e4 : 0)));
  cw.add(new TriBVH(new Float32Array([-0.5, 0, -2.5, 4.5, 0, 2.5, 4.5, 0, -2.5, -0.5, 0, -2.5, -0.5, 0, 2.5, 4.5, 0, 2.5])));   // the room's / deck's own floor
  const walk = walker(cw);
  const a = walk([[-3, 0], [7, 0]]), b = walk([[2, 0], [-3, 0]]);
  check("field hole: a body walks into a cut-out region and out of it", a.ok && b.ok, `across (-3 -> 7): ${a.ok ? "ok" : `stopped at x ${a.x.toFixed(2)}`}, from inside out (2 -> -3): ${b.ok ? "ok" : `stopped at x ${b.x.toFixed(2)}`} (FIELD.holes ${FIELD.holes})`);
  // census: every layer that cuts the field (hf.height = ... ? <const> : orig) returns a height the field treats as a hole
  const files = []; const scan = (d) => { for (const f of readdirSync(join(ROOT, d))) { const p = `${d}/${f}`; if (statSync(join(ROOT, p)).isDirectory()) scan(p); else if (/\.js$/.test(f) && !/bundle/.test(f)) files.push(p); } };
  scan("viewer");
  const cuts = [];
  for (const f of files) for (const m of src(f).matchAll(/\.height = \([^)]*\) => \(?[^;]*?\?\s*(-?[\d.e]+)\s*:/g)) cuts.push({ f, v: +m[1] });
  const bad = cuts.filter((c) => !(c.v <= HOLE));
  check("field hole census: every layer that cuts the field returns <= HOLE", cuts.length >= 4 && bad.length === 0, `${cuts.length} cuts (${[...new Set(cuts.map((c) => c.f.replace(/^viewer\//, "")))].join(", ")})${bad.length ? `; over HOLE ${HOLE}: ${bad.map((c) => `${c.f} ${c.v}`).join(", ")}` : `, all <= ${HOLE}`}`);
}

// ------------------------------------------------------------------------------------------------ B. Stalle's west door
if (PART === "base") {
  const notes = J("models/stalle/stalle.json"), info = J("models/stalle/interior.json");
  const pl = notes.placement, P = pl.city_local_position, th = pl.rotation_y_rad, c = Math.cos(th), s = Math.sin(th);
  const ext = await readGlb(join(ROOT, "models/stalle/stalle.glb")), ins = await readGlb(join(ROOT, "models/stalle/interior.glb"));
  const mesh = (p) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(p.positions), 3)); g.setIndex(new THREE.BufferAttribute(Uint32Array.from(p.index), 1)); return new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial()); };
  // as stalleCity.js places stalleModel.js make(0): the door's leaves marked userData.door
  const root = new THREE.Group(); root.position.set(...P); root.rotation.y = th;
  const l0 = new THREE.Group(); l0.name = "stalle_lod0"; root.add(l0);
  for (const p of ext.parts.filter((q) => ["Stalle", "Stalle_door", "Stalle_slates"].includes(q.node))) { const m = mesh(p); m.name = p.node === "Stalle_door" ? `door ${p.slot}` : p.slot || p.node; m.userData.door = p.node === "Stalle_door"; l0.add(m); }
  const W = (u, y, w) => [u * c + w * s + P[0], y + P[1], -u * s + w * c + P[2]];
  const soup = (parts) => { const o = []; for (const p of parts) for (let k = 0; k < p.index.length; k++) { const v = p.index[k] * 3; o.push(...W(p.positions[v], p.positions[v + 1], p.positions[v + 2])); } return Float32Array.from(o); };
  const hm = terrain("D5"), room = info.room.plan_local_uw;
  const local = (x, z) => { const dx = x - P[0], dz = z - P[2]; return [dx * c - dz * s, dx * s + dz * c]; };
  const cw = new CollisionWorld();
  cw.add(new Heightfield((x, z) => (inRing(room, ...local(x, z)) ? -1e4 : hm.surface(x, z))));    // stalleCity.js hook(): contains(p, -0.3)
  cw.add(new TriBVH(heroTriangles(root)));
  cw.add(new TriBVH(soup(ins.parts.filter((p) => p.node === "Collider"))));
  const walk = walker(cw);
  const ob = info.openings.find((o) => o.name === "west door").box, wm = (ob[0][2] + ob[1][2]) / 2;
  const at = (u, w) => { const [x, , z] = W(u, 0, w); return [x, z]; };
  const fy = info.levels_taw.floor + 1.5, a = walk([at(-4, wm), at(5, wm)], 30, fy), b = walk([at(5, wm), at(-4, wm)], 30, fy);
  const u = (r) => local(r.x, r.z)[0].toFixed(2);
  check("Stalle: the walker walks in through the open west door and out again", a.ok && b.ok, `west door (u 0): in (u -4 -> 5) ${a.ok ? "ok" : `stopped at u ${u(a)} y ${a.y.toFixed(2)}`}, out (u 5 -> -4) ${b.ok ? "ok" : `stopped at u ${u(b)} y ${b.y.toFixed(2)}`}`);
}

// ------------------------------------------------------------------------------------------------ C. the hero villa (tile H9)
if (PART === "base") {
  const notes = J("models/villa/villa.json"), inJ = J("models/villa/interior.json"), F = notes.placement.frame, oy = F.oy;
  const ext = await readGlb(join(ROOT, "models/villa/villa.glb")), ins = await readGlb(join(ROOT, "models/villa/interior.glb"));
  const W = (u, y, w) => [F.origin_city[0] + F.u[0] * u + F.w[0] * w, y + oy, F.origin_city[1] + F.u[1] * u + F.w[1] * w];
  const UW = (x, z) => [(x - F.origin_city[0]) * F.u[0] + (z - F.origin_city[1]) * F.u[1], (x - F.origin_city[0]) * F.w[0] + (z - F.origin_city[1]) * F.w[1]];
  const soup = (parts) => { const o = []; for (const p of parts) for (let k = 0; k < p.index.length; k++) { const v = p.index[k] * 3; o.push(...W(p.positions[v], p.positions[v + 1], p.positions[v + 2])); } return Float32Array.from(o); };
  const hm = terrain("H9");
  const gg = groundsGeometry({ notes, toWorld: (u, w) => { const [x, , z] = W(u, 0, w); return [x, z]; }, groundAt: (x, z) => hm.surface(x, z) });
  const GT = new Float32Array(gg.I.length * 3); for (let i = 0; i < gg.I.length; i++) for (let k = 0; k < 3; k++) GT[i * 3 + k] = gg.P[gg.I[i] * 3 + k];
  const drive = notes.drive_plane.zones.map((z) => notes.grounds[z]), NT = inJ.no_terrain;
  const cw = new CollisionWorld();
  // villaCity.js: the field is cut under the drive's rings (hookGrounds) and the interior's no_terrain boxes (hook)
  cw.add(new Heightfield((x, z) => { const [u, w] = UW(x, z); if (drive.some((r) => inRing(r, u, w))) return -1e4; return NT.some((b) => u > b.u[0] && u < b.u[1] && w > b.w[0] && w < b.w[1]) ? -1e4 : hm.surface(x, z); }));
  cw.add(new TriBVH(soup(ext.parts.filter((p) => ["Villa", "Villa_ivy", "Villa_kit", "Villa_art"].includes(p.node)))));
  cw.add(new TriBVH(soup(ins.parts.filter((p) => p.node === "Collider"))));
  cw.add(new TriBVH(GT));
  const walk = walker(cw);
  const at = (u, w) => { const [x, , z] = W(u, 0, w); return [x, z]; };
  const say = (r) => { if (r.ok) return "ok"; const [u, w] = UW(r.x, r.z); return `stopped at u ${u.toFixed(2)} w ${w.toFixed(2)} y ${r.y.toFixed(2)} (end floor ${r.want.toFixed(2)})`; };
  const route = [[7, 20], [11, 20], [11, 14], [13.1, 13.5], [13.1, 8.6], [14.6, 7.5], [16.5, 7.5]];
  const fy = inJ.levels_taw.ground + 1.5, a = walk(route.map((p) => at(...p)), 40, 200, fy), b = walk([...route].reverse().map((p) => at(...p)), 40, fy, 200);
  check("villa (H9): from the street through the gate, the drive and up the entrance stairs to the door, and back", a.ok && b.ok, `in ${say(a)}, out ${say(b)}`);
  // every drawn stair, across its whole width, both ways: the lanes from wall to wall (its cheeks / the stairwell's walls,
  // found by rays across at the flight's middle), the body's radius in from each
  const R0 = new CharacterController(new CollisionWorld(), {}).p.radius;
  const sweep = (name, from, to, lo, hi, step, axis, topFrom, topTo) => {
    const bad = [];
    let n = 0;
    const m = (from + to) / 2, c = (lo + hi) / 2, mp = axis === "u" ? [c, m] : [m, c], [mx, , mz] = W(mp[0], 0, mp[1]), top = Math.max(topFrom, topTo);
    const y = top - cw.ray(mx, top, mz, 0, -1, 0, 20) + 0.4, d = axis === "u" ? F.u : F.w;
    const wa = c - cw.ray(mx, y, mz, -d[0], 0, -d[1], 5), wb = c + cw.ray(mx, y, mz, d[0], 0, d[1], 5);
    lo = Math.max(lo, wa + R0 + 0.05); hi = Math.min(hi, wb - R0 - 0.05);
    for (let v = lo; v <= hi + 1e-6; v += step) for (const [p, q, tp, tq] of [[from, to, topFrom, topTo], [to, from, topTo, topFrom]]) {
      n++;
      const P0 = axis === "u" ? [v, p] : [p, v], P1 = axis === "u" ? [v, q] : [q, v], r = walk([at(...P0), at(...P1)], 20, tp, tq);
      if (!r.ok) bad.push(`${axis} ${v.toFixed(2)} ${p}->${q}: ${say(r)}`);
    }
    check(`villa (H9): the ${name} climbable across their width, up and down`, bad.length === 0 && n >= 6, `${n} walks (${axis} ${lo.toFixed(2)}..${hi.toFixed(2)}${Number.isFinite(wa) || Number.isFinite(wb) ? `, walls ${wa.toFixed(2)} / ${wb.toFixed(2)}` : ""})${bad.length ? `, ${bad.length} stopped: ${bad.slice(0, 3).join("; ")}` : ", all through"}`);
  };
  const es = notes.entrance_steps, G = inJ.levels_taw.ground, U = inJ.levels_taw.first;
  sweep("entrance stairs", 13.5, 8.0, 12.0, 14.2, 0.15, "u", es.bottom + 1.5, G + 1.5);
  sweep("terrace steps", 43.5, 47.5, -0.6, 4.6, 0.4, "w", G + 1.5, G + 1.5);
  sweep("interior stair", 20.4, 28.6, 9.4, 11.4, 0.1, "w", G + 1.5, U + 1.5);
  const sh = new CharacterController(new CollisionWorld(), {}).p.stepHeight;
  check("villa (H9): the entrance steps' rise is under the walker's step height", es.rise <= sh, `${es.n} steps of ${es.rise.toFixed(3)} m (stepHeight ${sh})`);
}

// ------------------------------------------------------------------------------------------------ D. the tiles' door steps
if (PART?.startsWith("doorsteps:")) {
  const T = PART.split(":")[1];
  const el = () => ({ style: { setProperty() {} }, append() {}, classList: { add() {}, remove() {}, toggle() {} } });
  if (!globalThis.document?.body) globalThis.document = { ...(globalThis.document || {}), createElement: el, body: el(), head: el() };
  if (!globalThis.OffscreenCanvas) globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return new Proxy({}, { get: (t, k) => (k === "getImageData" ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true }); } };
  let seed0 = 7; Math.random = () => { seed0 = (seed0 * 1664525 + 1013904223) >>> 0; return seed0 / 4294967296; };
  const { tileData } = await imp("tools/gate/tileBuild.mjs");
  const { driveHeight } = await imp("viewer/drive/colliders.js");
  const { PrismSet } = await imp("viewer/character/prisms.js");
  const { stepPrisms, STEPS_OLD } = await imp("viewer/character/stepColliders.js");
  const manifest = J("data/tiles/manifest.json"), e0 = J("tools/boot3/entries.json").find((e) => !e.lite).entry;
  const entry = { ...e0, ...manifest.tiles.find((t) => t.name === T), collide3: !OLD };          // (main.js entry.collide3: ?collide3=old false)
  const log0 = console.log; console.log = () => {};
  const d = await tileData(entry, pathToFileURL(join(ROOT, "data/tiles") + "/").href).finally(() => { console.log = log0; });
  const hm = Heightmap.from(d.hdr, d.y, d.orig), G = (x, z) => driveHeight(hm, d.drive.ground, x, z);
  const kit = d.buildings.kit, steps = d.buildings.steps, S = kit?.stride || 14, K = kit?.pieces?.step || [];
  const hide = new Set(entry.hide || []), polys = [];
  for (const b of J(`data/tiles/${T}/buildings.json`).buildings) { if (hide.has(b.attrs?.BU_ID) || hide.has(b.id)) continue; const rings = (b.footprint || []).filter((r) => r.length >= 3); if (rings.length) polys.push({ rings, base: (+b.base || 0) - 3, top: +b.top || 1e4 }); }
  // the walker's world as cityHook.js builds it for the tile: the ground (here the DRAWN one: the road mesh's), the
  // buildings' prisms (colliderWorker.js), the door steps' prisms (gather: stepPrisms, ?collide3=old none)
  const cw = new CollisionWorld();
  cw.add(new Heightfield(G)); cw.add(new PrismSet(polys, []));
  const sp = STEPS_OLD ? [] : stepPrisms(kit, steps);
  if (sp.length) cw.add(new PrismSet(sp, []));
  const ctl = new CharacterController(cw, {});
  // the flights: the kit's steps one 0.3 m further out and 0.17 m lower each; the type steps from their 0.35 m landing
  const fl = [];
  for (let i = 0; i < K.length; i += S) {
    const p = fl.at(-1)?.at(-1), e = { x: K[i], y: K[i + 1], z: K[i + 2], nx: K[i + 3], nz: K[i + 4] };
    if (p && !p.type && Math.abs(e.x - p.x - p.nx * 0.3) < 0.02 && Math.abs(e.z - p.z - p.nz * 0.3) < 0.02 && Math.abs(p.y - 0.17 - e.y) < 0.02) fl.at(-1).push(e); else fl.push([e]);
  }
  for (let i = 0; i < (steps?.length || 0); i += 9) {
    if (Math.abs(steps[i + 6] - 0.35) > 0.01) { fl.at(-1)?.push({ y: steps[i + 7], d: steps[i + 6] }); continue; }
    fl.push([{ x: (steps[i] + steps[i + 2]) / 2, z: (steps[i + 1] + steps[i + 3]) / 2, y: steps[i + 7], nx: steps[i + 4], nz: steps[i + 5], type: true }]);
  }
  const inBld = (x, z) => polys.some((p) => inRing(p.rings[0], x, z));
  let ok = 0, solid = 0, kitN = 0, typeN = 0, worstRise = 0;
  const bad = [];
  for (const f of fl) {
    const a = f[0], out = a.type ? f.at(-1).d ?? 0.35 : 0.3 * f.length + 0.3;
    const face = a.type ? [a.x, a.z] : [a.x - a.nx * 0.3, a.z - a.nz * 0.3];
    const at = (dn) => [face[0] + a.nx * dn, face[1] + a.nz * dn];
    const [gx, gz] = at(a.type ? 0.2 : 0.4), [sx, sz] = at(out + 1.2);
    if (inBld(...at(0.2)) || inBld(...at(out - 0.15)) || inBld(sx, sz)) { solid++; continue; }
    if (a.type) typeN++; else kitN++;
    const low = f.at(-1).y, rise = low - G(...at(out + 0.15));
    worstRise = Math.max(worstRise, rise);
    ctl.teleport(sx, G(sx, sz) + 0.05, sz);
    for (let t = 0; t < 6; t += 1 / 120) { const dx = gx - ctl.pos[0], dz = gz - ctl.pos[2], dd = Math.hypot(dx, dz); if (dd < 0.08) break; ctl.input.x = dx / dd; ctl.input.z = dz / dd; ctl.step(1 / 120); }
    ctl.input.x = 0; ctl.input.z = 0; for (let k = 0; k < 30; k++) ctl.step(1 / 120);
    const dy = ctl.pos[1] - a.y;
    if (Math.abs(dy) < 0.06 && rise <= 0.25) ok++; else bad.push(`${a.type ? "type" : "kit"} ${f.length} at ${a.x.toFixed(1)},${a.z.toFixed(1)}: ${(dy).toFixed(2)} m off the top tread, lowest riser ${rise.toFixed(2)} m`);
  }
  const n = kitN + typeN;
  check(`door steps ${T}: every drawn flight climbed to its top tread`, bad.length === 0 && n >= 20, `${n} flights (${kitN} kit, ${typeN} maison de maître; ${K.length / S} kit steps, ${(steps?.length || 0) / 9} type steps; ${solid} more drawn inside a building's footprint, apart): ${ok} on the top tread, worst lowest riser ${worstRise.toFixed(2)} m${bad.length ? `; ${bad.length} not: ${bad.slice(0, 3).join("; ")}` : ""}`);
}

// ------------------------------------------------------------------------------------------------ E. the heroes' stairs
if (PART === "herostairs") {
  const { HERO_LIST, levelsOf, heroPlacement, placeSoup } = await imp("tools/audit/census/openMeshes.mjs");
  const { soupFromParts, groundAt } = await imp("tools/audit/census/lib_mesh.mjs");
  const { treads, flights } = await imp("tools/audit/stairFlights.mjs");
  const G = await groundAt(), allow = J("tools/audit/walkPass.allow.json").stairs;
  const rows = [], bad = [], known = [], stale = [];
  let nf = 0, buried = 0;
  for (const name of HERO_LIST) {
    const g = await readGlb(join(ROOT, "models", name + ".glb"));
    const nodes = [...new Set(g.parts.map((p) => p.node))], L = levelsOf(nodes), { toCity } = heroPlacement(name);
    // LOD0 as the walker collides with it (heroTris.js: the door leaves that open are no collider)
    const pos = placeSoup(soupFromParts(g.parts, (n) => L[0](n) && !/_door$/.test(n)), toCity);
    const F = flights(treads(pos), G);
    if (!F.length) continue;
    const cw = new CollisionWorld();
    cw.add(new Heightfield((x, z) => { const h = G(x, z); return Number.isFinite(h) ? h : HOLE * 10; }));
    cw.add(new TriBVH(pos));
    const ctl = new CharacterController(cw, {});
    const floor = (x, z, top) => top - cw.ray(x, top, z, 0, -1, 0, 30);
    const walk = (A, B, top0, top1) => {
      ctl.teleport(A[0], floor(A[0], A[1], top0) + 0.05, A[1]);
      const want = floor(B[0], B[1], top1);
      for (let t = 0; t < 15; t += 1 / 120) { const dx = B[0] - ctl.pos[0], dz = B[1] - ctl.pos[2], d = Math.hypot(dx, dz); if (d < 0.15) break; ctl.input.x = dx / d; ctl.input.z = dz / d; ctl.step(1 / 120); }
      return Math.hypot(B[0] - ctl.pos[0], B[1] - ctl.pos[2]) < 0.4 && Math.abs(ctl.pos[1] - want) < 0.12;
    };
    let hn = 0;
    for (const f of F) {
      const b = f.treads[0], t = f.treads.at(-1), ux = f.ux, uz = f.uz, hero = name.split("/")[0];
      if (b.y < G(b.cx, b.cz) - 0.15) { buried++; continue; }          // under the ground (a bore's, the underpass's: their own rows)
      nf++; hn++;
      // the lanes: where every tread is, 0.45 m in from its ends (a body's radius + a hand rail's post)
      const c0 = t.cx * t.dx + t.cz * t.dz; let lo = -Infinity, hi = Infinity;
      for (const q of f.treads) { const m = q.cx * t.dx + q.cz * t.dz - c0; lo = Math.max(lo, m - q.len / 2); hi = Math.min(hi, m + q.len / 2); }
      const a0 = lo + 0.45, a1 = hi - 0.45, n = a1 <= a0 ? 1 : Math.max(2, Math.min(5, Math.ceil((a1 - a0) / 0.8) + 1)), lanes = [];
      for (let k = 0; k < n; k++) lanes.push(n === 1 ? (lo + hi) / 2 : a0 + ((a1 - a0) * k) / (n - 1));
      const back = (b.cx - t.cx) * ux + (b.cz - t.cz) * uz - b.dep / 2 - 0.7;
      let nb = 0;
      for (const o of lanes) {
        const A = [t.cx + t.dx * o + ux * back, t.cz + t.dz * o + uz * back], B = [t.cx + t.dx * o, t.cz + t.dz * o];
        if (!walk(A, B, b.y + 1, t.y + 1)) nb++;
        if (!walk(B, A, t.y + 1, b.y + 1)) nb++;
      }
      const id = `${hero} ${f.treads.length} treads at ${t.cx.toFixed(0)},${t.cz.toFixed(0)}`;
      const al = allow.find((q) => q.hero === hero && Math.hypot(q.at[0] - t.cx, q.at[1] - t.cz) < 3);
      if (nb && al) known.push(`${id} (${nb} of ${lanes.length * 2} walks: ${al.why})`);
      else if (nb) bad.push(`${id}: ${nb} of ${lanes.length * 2} walks stopped (${b.y.toFixed(2)} -> ${t.y.toFixed(2)} m)`);
      else if (al) stale.push(`${id}: listed in walkPass.allow.json but climbable now: take it out`);
    }
    rows.push(`${name.split("/")[0]} ${hn}`);
  }
  check("hero stairs: every drawn flight climbable up and down across its width", bad.length === 0 && stale.length === 0 && nf >= 20, `${nf} flights in ${rows.length} heroes (${rows.join(", ")}; ${buried} under the ground, apart)${bad.length ? `; NEW: ${bad.join("; ")}` : ""}${stale.length ? `; ${stale.join("; ")}` : ""}`);
  if (known.length && !QUIET) console.log(`      known (models to fix): ${known.join("; ")}`);
}

console.log(`${fails.length ? "FAIL" : "PASS"} walkpass part ${PART}${OLD ? " (--old)" : ""}: ${fails.length ? fails.join("; ") : "all checks"}`);
process.exit(fails.length ? 1 : 0);
