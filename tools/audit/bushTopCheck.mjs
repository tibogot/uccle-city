// node --import ./tools/characters/threeHook.mjs tools/audit/bushTopCheck.mjs [--quiet] [--old]
// THE BUSHES' TOP CLUMP ATTACHED (claude/bushblob, rule bush-top-attached; ?bushtop=old = before). The owner's green
// "psychedelic" blob (2026-11-29/30, police + falcon games): the tall bush shapes (laurel's clipped-tall, tall; the box
// ball's round-fine) put their top clump on the axis above a ring of clumps pushed out to the crown's rim, whose cards
// lean OUTWARD (vendor buildTree): over the core the axis was empty, so the top clump was a lighter ball (its cards
// at the crown's top colour) on a thin neck at LOD 0 and DETACHED at LOD 1 (silhouette width 0 between them). The card
// morph (26-40 m from the view camera) shrinks the LOD-0-only cards that made the neck, so while driving or flying
// past, the top ball came loose, floated and changed shape. bushGate's shape rows only checked the foot and the top
// height, never that the crown is ONE piece.
// The check is on the cards as built by the vendor's own builder (the city's path) and as the material sizes them
// through the morph (lodMorph: x mix(1, 1.35, t1), the rank-2 cards x (1 - t1)); a camera-facing card covers its
// sphere (centre, 0.7 x half size: the mask's round cluster) from every view, so the silhouette from any side is the
// union of those spheres:
//   1. joined: every card sphere reaches the bush's foot through overlapping spheres (overlap >= 25 % of the smaller
//      radius), LOD 0 at t1 0 / 0.25 / 0.5 / 0.75 / 0.95 and LOD 1 at t1 1: no floating clump (a joins-like contact
//      check: the top clump has to touch the bush, as a scripted model touches the ground)
//   2. neck: seen from 8 sides, the bush's silhouette below its top clump is never narrower than 0.5 x the top
//      clump's (no ball on a stalk); the whole morph range
//   3. wind: the bushes' sway (treesStylized.js bushWindOf) reads no camera input (one offset per card from its
//      centre, its foot and the time: continuous as the camera moves), and its lean at the strongest wind (20 m/s, gust x 2) <= 35 % of
//      the bush's height
//   4. the mutation: the same rows on ?bushtop=old (BUSH_TOP_OLD=1, a child process) must FAIL
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const OLD = process.argv.includes("--old");
if (OLD) process.env.BUSH_TOP_OLD = "1";
const quiet = process.argv.includes("--quiet");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const THREE = await import("three/webgpu");
const { createStylizedTrees } = await import("../../vendor/stylized-trees/stylizedTrees.js");
const { bushShape, BUSH_SHAPES, BUSH_SEED, BUSH_TOP_OLD } = await import("../../viewer/plants/bushes.js");

const rows = [];
let fails = 0;
const check = (name, ok, detail) => { rows.push([name, ok ? "PASS" : "FAIL", detail]); if (!ok) fails++; };
if (OLD !== BUSH_TOP_OLD) check("switch", false, `BUSH_TOP_OLD ${BUSH_TOP_OLD} under ${OLD ? "--old" : "the default"}`);

const shared = {};
const mask = new THREE.DataTexture(new Uint8Array(4), 2, 2, THREE.RedFormat);
createStylizedTrees({ scene: new THREE.Group(), trees: [], shared, variants: BUSH_SHAPES.length, params: { leafMask: mask, shape: bushShape, seed: BUSH_SEED, crownLift: 0 } });

/** the card spheres of a built bush at morph t1: [x, y, z, r] (r at its drawn size; a card the morph has shrunk below half its size is going: it may join others but need not be joined) */
function spheres(g, t1) {
  const P = g.attributes.position, S = g.attributes.cardSpin, out = [];
  for (let i = 0; i < P.count; i += 4) {
    const f = (1 + 0.35 * t1) * (S.getW(i) > 1.5 ? 1 - t1 : 1);
    if (f > 0) out.push([P.getX(i), P.getY(i), P.getZ(i), Math.hypot(S.getX(i), S.getY(i)) * 0.7 * f, f >= 0.5]);
  }
  return out;
}
/** spheres not reachable from the foot through touching spheres */
function floating(sp, h) {
  const n = sp.length, seen = new Uint8Array(n), q = [];
  sp.forEach((s, i) => { if (s[1] - s[3] <= 0.12 * h) { seen[i] = 1; q.push(i); } });
  while (q.length) {
    const a = sp[q.pop()];
    for (let j = 0; j < n; j++) {
      if (seen[j]) continue;
      const b = sp[j], d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (d <= a[3] + b[3]) { seen[j] = 1; q.push(j); }
    }
  }
  return sp.filter((s, i) => !seen[i] && s[4]);
}
/** the narrowest silhouette slice between 0.4 h and the top clump's widest slice, over its widest (8 sides) */
function neck(sp, h) {
  let worst = Infinity, at = 0;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 8, ca = Math.cos(a), sa = Math.sin(a), w = [];
    for (let s = 0; s <= 60; s++) {
      const y = (s / 60) * h * 1.15, iv = [];
      for (const [x, cy, z, r] of sp) { const dy = y - cy; if (Math.abs(dy) < r) { const u = x * ca + z * sa, hw = Math.sqrt(r * r - dy * dy); iv.push([u - hw, u + hw]); } }
      iv.sort((p, q) => p[0] - q[0]);
      let best = 0, s0 = null, e0 = null;
      for (const [p, q] of iv) { if (s0 === null || p > e0) { if (s0 !== null) best = Math.max(best, e0 - s0); s0 = p; e0 = q; } else e0 = Math.max(e0, q); }
      if (s0 !== null) best = Math.max(best, e0 - s0);
      w.push({ y, width: best });
    }
    const top = w.filter((x) => x.y > 0.75 * h), topW = Math.max(...top.map((x) => x.width));
    const iTop = w.findIndex((x) => x.y > 0.75 * h && x.width === topW);
    for (let s = 0; s < iTop; s++) if (w[s].y > 0.4 * h && w[s].width / topW < worst) { worst = w[s].width / topW; at = w[s].y; }
  }
  return { ratio: worst === Infinity ? 1 : worst, at };
}

const STEPS = [[0, 0], [0, 0.25], [0, 0.5], [0, 0.75], [0, 0.95], [1, 1]];
let worstNeck = { r: Infinity }, nFloat = 0, floatAt = [];
BUSH_SHAPES.forEach((S, v) => {
  let wN = { ratio: Infinity }, fl = 0, flAt = "";
  for (const [lod, t1] of STEPS) {
    const sp = spheres(shared.geoms.get(`${v}:${lod}`).leaves, t1);
    const f = floating(sp, S.h);
    if (process.env.BT_DEBUG && f.length) console.log(S.name, lod, t1, f.length, "of", sp.length, f.slice(0, 3).map((s) => s.map((x) => x.toFixed(2)).join(",")).join(" | "));
    if (f.length) { fl += f.length; flAt ||= `LOD ${lod} t1 ${t1}: ${f.length} card(s) from y ${Math.min(...f.map((s) => s[1])).toFixed(2)} m`; }
    if (S.top) { const n = neck(sp, S.h); if (n.ratio < wN.ratio) wN = { ...n, lod, t1 }; }
  }
  if (fl) { nFloat += fl; floatAt.push(`${S.name} ${flAt}`); }
  if (S.top && wN.ratio < worstNeck.r) worstNeck = { r: wN.ratio, at: `${S.name} LOD ${wN.lod} t1 ${wN.t1} y ${wN.at.toFixed(2)} m` };
  if (!quiet) console.log(`${S.name.padEnd(13)} neck ${S.top ? wN.ratio.toFixed(2) : "-"}  floating cards ${fl}`);
});
check("joined", nFloat === 0, nFloat ? `${nFloat} card(s) not joined to the foot: ${floatAt.join("; ")}` : `every card of the ${BUSH_SHAPES.length} shapes reaches the foot through overlapping cards, LOD 0 through the morph and LOD 1`);
check("neck", worstNeck.r >= 0.5, `the narrowest silhouette under a top clump ${worstNeck.r.toFixed(2)} x its width (>= 0.5; ${worstNeck.at})`);

// ---- 3. the wind (source: the bushes' sway graph)
const TS = fs.readFileSync(path.join(ROOT, "viewer/treesStylized.js"), "utf8");
const i0 = TS.indexOf("const bushWindOf = () => {"), body = i0 < 0 ? "" : TS.slice(i0, TS.indexOf("\n  };", i0));
const camIn = body.match(/camera\w*|lodEye|screen\w*|U\.eye|positionView|positionWorld|instanceIndex/g) || [];
// the lean at the strongest wind (wind.js: uStrength <= 0.55, gusts x 2): w.xy x hA^2 x (hW + 0.2) x k, the flutter x 0.05
const k = +(body.match(/hW\.add\(0\.2\)\)\.mul\(([\d.]+)\)/)?.[1] ?? NaN), kf = +(body.match(/mul\(hW\)\.mul\(([\d.]+)\)/)?.[1] ?? NaN);
let worstLean = 0, leanAt = "";
for (const S of BUSH_SHAPES) for (const h of [0.4, S.h, 2.6]) {
  const lean = 0.55 * 2 * (h + 0.2) * k + (0.25 + 0.08) * 0.55 * h * kf * 1.4, share = lean / h;
  if (share > worstLean) { worstLean = share; leanAt = `${S.name} at ${h} m`; }
}
check("wind", i0 >= 0 && !camIn.length && Number.isFinite(k) && worstLean <= 0.35,
  i0 < 0 ? "bushWindOf not found" : `the sway reads ${camIn.length ? `camera inputs (${[...new Set(camIn)].join(", ")})` : "no camera input (card centre, foot, time)"}; the strongest-wind lean ${(100 * worstLean).toFixed(0)} % of the height (<= 35 %, ${leanAt})`);

// ---- 4. the mutation: the bushes of before fail rows 1-2
if (!OLD) {
  const r = spawnSync(process.execPath, ["--import", "./tools/characters/threeHook.mjs", "tools/audit/bushTopCheck.mjs", "--old", "--quiet"], { cwd: ROOT, encoding: "utf8", env: { ...process.env, BUSH_TOP_OLD: "1" } });
  const failed = (r.stdout.match(/\| (joined|neck) \| FAIL/g) || []).length;
  check("old-fails", r.status === 1 && failed >= 1, `?bushtop=old: exit ${r.status}, ${failed} of joined / neck FAIL (must fail)${failed ? "" : `: ${(r.stdout + r.stderr).slice(-300)}`}`);
}

if (!quiet || fails || OLD) {
  console.log("| check | result | detail |\n|---|---|---|");
  for (const r of rows) console.log(`| ${r.join(" | ")} |`);
}
console.log(fails ? `bushTopCheck${OLD ? " (--old)" : ""}: ${fails} FAIL` : `bushTopCheck: all ${rows.length} pass`);
process.exit(fails ? 1 : 0);
