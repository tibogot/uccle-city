// GATE ROW `crowns` (claude/autumncrowns, rules autumn-crowns + leaves-agree-trees, docs/LEAVES.md "Autumn crowns"): the
// autumn crowns offline, on the JS twin of the shader (viewer/leaves/crownSeason.js; crownLook.js is its TSL copy).
//   calendar   on 15 Jul - 30 Nov on the BRUSSELS calendar (the visitor's local Date getters poisoned), off while the
//              season mode is winter (1 Dec - 6 Jan: the bare crowns), ?crowns=summer off, a pinned ?day= decides
//   agree      per species and day: the crown's turned share = the falling leaves' (same timing, same turn curve) and,
//              once turned, the crown's mean colour has the falling leaves' hue; the species' Uccle order (chestnut / lime
//              early, plane / oak late; maple to orange-red, beech copper, oak brown)
//   lods       a city of synthetic trees: LOD 0 (every card), LOD 1 / LOD 2 (the nested subsets) and the impostor's
//              4-sample mean agree in colour and coverage (no jump at a hand-over); the orthophoto canopy takes the
//              city's mean; lawns / roofs are not canopy
//   thinning   monotonic in the day for every species and tree, none before the RG mask mode's day, >= 0.97 on 30 Nov
//              (the hand-over to December's bare crowns: the same twigs)
//   --old      the crowns of before (summer green all autumn): the agree rows must FAIL (checked in-process every run;
//              with --old the main rows run on that model and the script exits 1)
//   budget     no draw / light / DynamicDrawUsage / local month read in the crown modules; the wiring: the pool's leaf
//              materials (both LOD sets), the impostor shade + coverage, the far tiles and the ground's orthophoto
//     node --import ./tools/christmas/hook.mjs tools/audit/crownsCheck.mjs [--quiet] [--old]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const quiet = process.argv.includes("--quiet"), OLD = process.argv.includes("--old");
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; if (!c || !quiet) console.log(`${c ? "ok  " : "FAIL"} ${msg}`); };
const src = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const C = await import("../../viewer/leaves/crownSeason.js");
const { SPECIES } = await import("../../viewer/leaves/leafSpecies.js");

// ------------------------------------------------------------------ calendar
{
  const D = Date.prototype, saved = {};
  for (const k of ["getMonth", "getDate", "getDay", "getFullYear", "getHours"]) { saved[k] = D[k]; D[k] = function () { throw new Error(`local ${k} read`); }; }
  const at = (iso, q = "") => C.crownsMode(new URLSearchParams(q), new Date(iso));
  let err = null, r = {};
  try {
    r = { jul14: at("2026-07-14T12:00:00Z").on, jul15: at("2026-07-15T12:00:00Z").on, oct20: at("2026-10-20T12:00:00Z").on,
      nov30: at("2026-11-30T22:59:00Z").on, dec1: at("2026-11-30T23:01:00Z").on, summer: at("2026-10-20T12:00:00Z", "crowns=summer").on,
      pinned: at("2026-07-01T12:00:00Z", "day=300"), pinnedDec: at("2026-10-20T12:00:00Z", "day=340").on, xmas: at("2026-10-20T12:00:00Z", "xmas=1").on };
  } catch (e) { err = e.message; }
  for (const k of Object.keys(saved)) D[k] = saved[k];
  ok(!err, `the crowns' calendar never reads the visitor's local Date getters${err ? ` (${err})` : ""}`);
  ok(r.jul14 === false && r.jul15 === true && r.oct20 === true && r.nov30 === true && r.dec1 === false, `on 15 Jul - 30 Nov 23:59 Brussels (14 Jul ${r.jul14}, 15 Jul ${r.jul15}, 20 Oct ${r.oct20}, 30 Nov 23:59 ${r.nov30}, 1 Dec 00:01 ${r.dec1})`);
  ok(r.summer === false && r.pinned?.on === true && r.pinned?.day === 300 && r.pinnedDec === false && r.xmas === false, `?crowns=summer off, a pinned ?day= decides (day 300 in July on, day 340 off), the season mode's winter (?xmas=1) wins`);
  let bad = 0;
  for (let d = 335; d <= 365; d++) for (const q of ["", "xmas=1", "xmas=0"]) if (C.crownsMode(new URLSearchParams(`day=${d}${q ? "&" + q : ""}`)).on) bad++;
  for (let d = 1; d <= 6; d++) if (C.crownsMode(new URLSearchParams(`day=${d}`)).on) bad++;
  ok(bad === 0, `December and the Christmas season untouched: the crowns are off every day 1 Dec - 6 Jan (${bad} on)`);
}

// ------------------------------------------------------------------ the card model (a crown of many cards)
let s0 = 12345;
const rnd = () => ((s0 = (Math.imul(s0, 1664525) + 1013904223) >>> 0) / 4294967296);
const OLDLOOK = (s, d, tree, card) => ({ G: C.hueOf(C.REF), t: 0, tl: 0, leafy: 1, turn: 0, thin: 0 });   // (before: summer crowns)
const look = OLD ? OLDLOOK : C.cardLook;
/** a synthetic tree: 9 clumps x 11 cards with the vendor's nested ranks (0: every LOD, 1: LOD 0 + 1, 2: LOD 0) */
function makeTree() {
  const cards = [];
  for (let c = 0; c < 9; c++) for (let k = 0; k < 11; k++) {
    const hA = Math.min(1, Math.max(0, rnd())), ao = 0.25 + 0.75 * rnd() * (0.5 + 0.5 * hA);
    cards.push({ hA, ao, t: rnd(), r: rnd(), m: rnd(), k: rnd(), n: rnd(), rank: k < 2 ? 0 : k < 4 ? 1 : 2 });
  }
  return { h1: rnd(), h2: rnd(), cards };
}
const TREES = Array.from({ length: 160 }, makeTree);
/** a tree's mean colour (from the summer mean REF) and coverage over the cards of LOD l (twigs cover TWIG_COVER) */
function treeStats(s, d, tr, l, lk = look, leavesOnly = false) {
  const col = [0, 0, 0];
  let cov = 0, n = 0, turned = 0;
  for (const c of tr.cards) {
    if (c.rank > 2 - l) continue;
    const L0 = lk(s, d, tr, c), L = leavesOnly ? { ...L0, t: L0.tl, level: 0 } : L0, w = L.t < 0 ? C.TWIG_COVER : C.TWIG_COVER + (1 - C.TWIG_COVER) * (L0.share ?? 1), rgb = C.applyLook(C.REF, L);
    for (let i = 0; i < 3; i++) col[i] += rgb[i] * w;
    cov += w; n++; turned += L0.turn;
  }
  return { col: col.map((v) => v / Math.max(cov, 1e-9)), cov: cov / n, turned: turned / n };
}
const chroma = (c) => { const s = c[0] + c[1] + c[2]; return [c[0] / s, c[1] / s]; };
const dChroma = (a, b) => { const p = chroma(a), q = chroma(b); return Math.hypot(p[0] - q[0], p[1] - q[1]); };
const dRel = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])) / Math.max(1e-6, Math.hypot(...b));

// ------------------------------------------------------------------ crowns agree with the leaves (per species, per day)
function agreeRows(lk) {
  let worstTurn = 0, worstHue = 0, at = "", hueAt = "";
  for (let s = 0; s < SPECIES.length; s++) for (let d = 250; d <= 334; d += 3) {
    let crownTurn = 0, col = [0, 0, 0], nCol = 0;
    for (const tr of TREES.slice(0, 40)) {
      const st = treeStats(s, d, tr, 2, lk, true);     // (the leaves' colour, the thinning aside: what is still on the tree)
      crownTurn += st.turned / 40;
      for (let i = 0; i < 3; i++) col[i] += st.col[i] / 40; nCol++;
    }
    let leafTurn = 0;
    const leaf = [0, 0, 0];
    for (let k = 0; k < 400; k++) {
      const r = (k + 0.5) / 400, m = ((k * 0.618) % 1);
      leafTurn += C.turnOf(C.speciesTurn(s, d), r) / 400;
      const c = C.leafLook(s, d, r, m); for (let i = 0; i < 3; i++) leaf[i] += c[i] / 400;
    }
    // the miner's early browning is the crown's own (lower / inner leaves of the chestnut, before they fall)
    const dt = Math.abs(crownTurn - leafTurn);
    if (dt > worstTurn) { worstTurn = dt; at = `${SPECIES[s].id} day ${d}: crown ${crownTurn.toFixed(2)} vs leaves ${leafTurn.toFixed(2)}`; }
    // (the chestnut's leaf-miner blotches brown its crown's lower / inner leaves: a darker brown in its mean, allowed 0.06)
    if (leafTurn > 0.85 && crownTurn > 0.85) { const dh = dChroma(col, leaf) - (SPECIES[s].miner ? 0.06 : 0); if (dh > worstHue) { worstHue = dh; hueAt = `${SPECIES[s].id} day ${d}`; } }
  }
  return { worstTurn, worstHue, at, hueAt };
}
{
  const A = agreeRows(look);
  ok(A.worstTurn < 0.12, `the crowns turn with their leaves: every species, 7 Sep - 30 Nov, |crown - falling leaves| turned share <= ${A.worstTurn.toFixed(3)} (< 0.12)${A.at ? `; worst ${A.at}` : ""}`);
  ok(A.worstHue < 0.05, `once turned, the crown's mean colour has its falling leaves' hue (chroma distance <= ${A.worstHue.toFixed(3)}, < 0.05${A.hueAt ? `; worst ${A.hueAt}` : ""})`);
  const O = agreeRows(OLDLOOK);
  ok(OLD || O.worstTurn >= 0.12, `the mutation: the summer crowns of before fail the agree rows (turn ${O.worstTurn.toFixed(2)}, hue ${O.worstHue.toFixed(3)})`);
  // the species' Uccle order and hues (on the crown model)
  const half = (s) => { for (let d = 196; d <= 334; d++) if (C.speciesTurn(s, d) >= 0.5) return d; return 999; };
  const id = Object.fromEntries(SPECIES.map((p, i) => [p.id, i]));
  const H = Object.fromEntries(SPECIES.map((p) => [p.id, half(id[p.id])]));
  ok(H.chestnut < H.maple && H.lime < H.maple && H.maple < H.beech && H.beech < H.plane && H.beech < H.oak, `Uccle's order (50 % turned): chestnut ${H.chestnut}, lime ${H.lime} < maple ${H.maple} < beech ${H.beech} < plane ${H.plane}, oak ${H.oak}`);
  const T = (s) => C.timing(id[s]);
  const red = (c) => c[0] / Math.max(c[1], 1e-6);
  ok(red(T("maple").B) > red(T("maple").A) * 1.5 && red(T("beech").B) > 1.6 && red(T("oak").A) > 1.1 && red(T("lime").A) < 1.6 && T("chestnut").miner > 0,
    `the hues: maple yellow -> orange-red (r/g ${red(T("maple").A).toFixed(2)} -> ${red(T("maple").B).toFixed(2)}), beech copper (${red(T("beech").B).toFixed(2)}), oak brown, lime yellow (${red(T("lime").A).toFixed(2)}), the chestnut's leaf-miner browning`);
  const gm = C.cardLook(id.chestnut, 236, { h1: 0.5, h2: 0.5 }, { hA: 0.2, ao: 0.4, t: 0.5, r: 0.5, m: 0.5, k: 1, n: 0.05 });
  ok(gm.t > 0.4 && C.speciesTurn(id.chestnut, 236) < 0.05, `late August: chestnut leaf-miner browning on the lower / inner cards (t ${gm.t.toFixed(2)}) before the autumn turn`);
}

// ------------------------------------------------------------------ no colour / coverage jump across the LODs
{
  let worstC = 0, worstA = 0, worstI = 0, worstIA = 0, at = "";
  for (let s = 0; s <= C.OTHER; s++) for (const d of [260, 280, 290, 300, 310, 320, 330]) {
    const m = [0, 1, 2].map(() => ({ col: [0, 0, 0], cov: 0 })), imp = { col: [0, 0, 0], cov: 0 };
    for (const tr of TREES) {
      for (let l = 0; l < 3; l++) { const st = treeStats(s, d, tr, 2 - l); for (let i = 0; i < 3; i++) m[l].col[i] += st.col[i] / TREES.length; m[l].cov += st.cov / TREES.length; }
      const L = OLD ? { G: C.hueOf(C.REF), t: 0, tw: 0, alpha: 1 } : C.impostorLook(s, d, tr);
      const rgb = C.applyImpostor(C.REF, L);
      for (let i = 0; i < 3; i++) imp.col[i] += rgb[i] / TREES.length; imp.cov += L.alpha / TREES.length;
    }
    const dc = Math.max(dRel(m[1].col, m[0].col), dRel(m[2].col, m[1].col)), da = Math.max(Math.abs(m[1].cov - m[0].cov), Math.abs(m[2].cov - m[1].cov));
    const di = dRel(imp.col, m[2].col), dia = Math.abs(imp.cov - m[2].cov);
    if (di > worstI) { worstI = di; at = `species ${s} day ${d}`; }
    worstC = Math.max(worstC, dc); worstA = Math.max(worstA, da); worstIA = Math.max(worstIA, dia);
  }
  ok(worstC < 0.06 && worstA < 0.06, `LOD 0 -> 1 -> 2 (the nested card sets): the mean crown colour within ${(worstC * 100).toFixed(1)} % and the coverage within ${worstA.toFixed(3)} (< 6 %), every species and day`);
  ok(worstI < 0.12 && worstIA < 0.08, `LOD 2 -> the far impostor (its 8-sample mean, coverage x alphaScale): colour within ${(worstI * 100).toFixed(1)} % (< 12 %; worst ${at}), coverage within ${worstIA.toFixed(3)} (< 0.08)`);
  // the orthophoto: a canopy texel takes the city's mean crown look; lawns, roofs, roads are not canopy
  const L = C.cityLook(320), canopy = [0.045, 0.07, 0.025], lawn = [0.19, 0.27, 0.07], roof = [0.12, 0.08, 0.07], road = [0.05, 0.05, 0.055];
  const w = C.canopyWeight(canopy), oT = C.orthoTint(canopy, L), want = C.applyImpostor(canopy, L);
  ok(w > 0.6 && C.canopyWeight(lawn) < 0.25 && C.canopyWeight(roof) < 0.05 && C.canopyWeight(road) < 0.05 && dRel(oT, want) < 0.4 * (1 - w) + 1e-6,
    `the far orthophoto: canopy texels (weight ${w.toFixed(2)}) take the city's crown look of the day, lawns ${C.canopyWeight(lawn).toFixed(2)} / roofs / roads none`);
}

// ------------------------------------------------------------------ no moving blobs (claude/foliageblob)
// rules crown-thin-by-leaf + crown-look-field. The owner (2026-12-02) saw "moving blobs that appear" in the autumn
// crowns: each card is a dense cluster of leaves, the thinning dropped whole cards (a few dense card-sized leaf blobs
// left among the twigs), coloured by one hash per card, and the nested LODs grow a clump's kept cards over the ones
// they shrink away as the camera moves (vendor stylizedTrees.js lodMorph): the blobs grew, moved, came and went. Here:
// synthetic crowns with the vendor's card layout (clumps of 11 cards at 0.3-0.75 of the pad radius, half size 0.8-1.1 x
// it, ranks 0 / 1 / 2) drawn as an orthographic picture (the front card wins; a leaf pattern in the card's own
// coordinates, each leaf texel with its drop number; twigs TWIG_COVER of it) at 11 steps through each morph band (a slow
// approach, frame to frame). `excess` = the share of the pixels drawn in both frames whose colour flips (|delta rgb| /
// lum(REF) > FLIP) per step, over the summer crown's (the same cards, its own light and shade). The crowns of today must
// stay <= MORPH_MAX and <= MORPH_RATIO x the crowns of before (whole cards, one hash per card: ?crownthin=old, which
// must fail; --old-thin runs the row on it and exits 1).
const OLD_THIN = process.argv.includes("--old-thin");
{
  let sd = 777;
  const rr = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296);
  const mkTree = () => {
    const clumps = [];
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + rr() * 0.5, el = (rr() - 0.3) * 1.1; clumps.push({ c: [Math.cos(a) * Math.cos(el) * 2.7, 6 + Math.sin(el) * 2.4, Math.sin(a) * Math.cos(el) * 2.7], r: 1.45 + rr() * 0.55, core: false }); }
    clumps.push({ c: [0, 6, 0], r: 2.2, core: true });
    const cards = [];
    for (const cl of clumps) {
      const n = cl.core ? 6 : 11, n1 = cl.core ? 2 : 4, n2 = cl.core ? 1 : 2;
      const out = cl.core ? [0, 0, 0] : [cl.c[0], cl.c[1] - 6, cl.c[2]].map((v, i, a) => v / Math.hypot(...a));
      for (let k = 0; k < n; k++) {
        let d = [rr() * 2 - 1, rr() * 2 - 1, rr() * 2 - 1]; const L = Math.hypot(...d); d = d.map((v, i) => v / L + out[i] * 0.6); const L2 = Math.hypot(...d);
        const rad = cl.r * (0.3 + rr() * 0.45), p = cl.c.map((v, i) => v + (d[i] / L2) * rad);
        const depth = Math.min(1, rad / cl.r), hA = Math.min(1, Math.max(0, (p[1] - 2.5) / 8));
        const ao = (0.4 + 0.6 * depth) * (0.5 + 0.5 * hA) * (cl.core ? 0.6 : 1) * (0.92 + rr() * 0.12);
        cards.push({ p, s: cl.r * (0.8 + rr() * 0.3), rank: k < n2 ? 0 : k < n1 ? 1 : 2, hA, ao, own: [0, 1, 2, 3, 4].map(() => rr()), mk: rr() * 1000 });
      }
    }
    return { h1: rr(), h2: rr(), cards };
  };
  const MT = Array.from({ length: 8 }, mkTree);
  const N = 48, X0 = -7.5, Y0 = -1, SPAN = 14.5, LEAF = 0.55;
  const shade = (c) => C.REF.map((v) => v * (0.45 + 0.75 * c.ao));
  const fr = (x) => x - Math.floor(x);
  // one picture: per pixel the front card's colour (null: sky), the cards sized by the morph (t1, t2)
  function picture(s, d, tr, t1, t2, mode) {
    const img = new Array(N * N).fill(null), zb = new Float32Array(N * N).fill(-1e9);
    const grow = (1 + 0.35 * t1) * (1 + (1.7 / 1.35 - 1) * t2);
    for (const c of tr.cards) {
      const sizeF = grow * (c.rank === 2 ? 1 - t1 : c.rank === 1 ? 1 - t2 : 1), R = c.s * sizeF;
      if (R < 1e-3) continue;
      const ix0 = Math.max(0, Math.floor(((c.p[0] - R - X0) / SPAN) * N)), ix1 = Math.min(N - 1, Math.ceil(((c.p[0] + R - X0) / SPAN) * N));
      const iy0 = Math.max(0, Math.floor(((c.p[1] - R - Y0) / SPAN) * N)), iy1 = Math.min(N - 1, Math.ceil(((c.p[1] + R - Y0) / SPAN) * N));
      const hc = { hA: c.hA, ao: c.ao, t: c.own[0], r: c.own[1], m: c.own[2], k: c.own[3], n: c.own[4] };
      const perCard = mode === "old" ? C.cardLook(s, d, tr, hc, false) : null;
      for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
        const x = X0 + ((ix + 0.5) / N) * SPAN, y = Y0 + ((iy + 0.5) / N) * SPAN, u = (x - c.p[0]) / R, v = (y - c.p[1]) / R;
        if (u * u + v * v > 1 || c.p[2] <= zb[iy * N + ix]) continue;
        let L = null;
        if (mode === "old") L = perCard;
        else if (mode === "new") { const f = C.crownField([x, y, c.p[2]], tr.h1); L = C.cardLook(s, d, tr, { ...hc, t: f.t, r: f.r, m: f.m, n: f.n }); }
        // the card's mask texel (in its own unit coordinates: it scales with the card): a leaf (with its drop number) or a twig
        const cell = Math.floor((u + 1) * 6) * 12.9898 + Math.floor((v + 1) * 6) * 78.233 + c.mk;
        const hl = fr(Math.sin(cell) * 43758.5453), hu = fr(Math.sin(cell + 1.7) * 24634.6345), ht = fr(Math.sin(cell + 3.1) * 35791.2468);
        const level = L ? L.level : 0, twig = L && ht < LEAF * C.TWIG_COVER, leaf = hl < LEAF && hu >= level / C.THIN_LEVELS;
        if (!leaf && !twig) continue;
        // (as the shader: every texel in the card's colour, the twigs' at level 3)
        const asTwig = L && L.t < 0;
        zb[iy * N + ix] = c.p[2]; img[iy * N + ix] = L ? C.applyLook(shade(c), asTwig ? { t: -1 } : L) : shade(c);
      }
    }
    return img;
  }
  const FLIP = 0.3;   // a visible flip of a block (green <-> orange, leaves <-> bare); the summer crown's own light and shade stay under it
  /** the share of the blocks drawn in two successive frames whose colour flips, over the two morph bands */
  // blob scale: the picture in 4 x 4 pixel blocks (~1.5 m, a third to half a card): a whole card changing colour shows,
  // the leaf / twig texels of one card average out (the texture-scale shimmer of any alpha-tested crown)
  const B = 4, NB = N / B;
  const blocks = (img) => {
    const out = [];
    for (let by = 0; by < NB; by++) for (let bx = 0; bx < NB; bx++) {
      const c = [0, 0, 0]; let k = 0;
      for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) { const p = img[(by * B + y) * N + bx * B + x]; if (p) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; k++; } }
      out.push(k >= (B * B) / 4 ? c.map((v) => v / k) : null);
    }
    return out;
  };
  function energy(s, d, tr, mode) {
    let e = 0, n = 0;
    for (const band of [0, 1]) {
      let prev = null;
      for (let i = 0; i <= 10; i++) {
        const t = i / 10, img = blocks(band ? picture(s, d, tr, 1, t, mode) : picture(s, d, tr, t, 0, mode));
        if (prev) for (let q = 0; q < img.length; q++) {
          const a = img[q], b = prev[q];
          if (!a || !b) continue;   // (crown <-> sky: the see-through of any thinning crown, also December's)
          n++;
          if ((Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / C.LUM_REF > FLIP) e++;
        }
        prev = img;
      }
    }
    return e / Math.max(n, 1);
  }
  const MORPH_MAX = 0.06, MORPH_RATIO = 0.6;
  const summer = MT.map((tr) => energy(0, 300, tr, "summer"));
  let worst = { ex: -1 }, worstOld = { ex: -1 };
  const rows = [];
  for (let s = 0; s < SPECIES.length; s++) for (const d of [300, 312, 322, 328]) {
    let es = 0, eo = 0, en = 0;
    MT.forEach((tr, i) => { es += summer[i]; eo += energy(s, d, tr, "old"); en += energy(s, d, tr, "new"); });
    es /= MT.length; eo /= MT.length; en /= MT.length;
    rows.push(`${SPECIES[s].id}@${d} summer ${es.toFixed(4)} old ${eo.toFixed(4)} new ${en.toFixed(4)}`);
    const exN = (OLD_THIN ? eo : en) - es, exO = eo - es;
    if (exN > worst.ex) worst = { ex: exN, exO, s, d };
    if (exO > worstOld.ex) worstOld = { ex: exO, s, d };
  }
  if (process.argv.includes("--morph-rows")) console.log(rows.join("\n"));
  const tag = (w) => `${SPECIES[w.s]?.id} day ${w.d}`, pc = (x) => `${(x * 100).toFixed(1)} %`;
  ok(worst.ex <= MORPH_MAX && worst.ex <= MORPH_RATIO * Math.max(worst.exO, 0), `no moving blobs: a slow approach through both LOD morph bands flips ${pc(worst.ex)} of a turning / thinning crown's blocks (~1.5 m) per step over the summer crown's (<= ${pc(MORPH_MAX)}, and <= ${MORPH_RATIO} x the crowns of before, ${pc(worst.exO)} there; worst ${tag(worst)})${OLD_THIN ? " [--old-thin: whole cards, one hash per card]" : ""}`);
  ok(OLD_THIN || worstOld.ex > MORPH_MAX, `the mutation: the crowns of before (?crownthin=old: whole cards, one hash per card) fail it (${pc(worstOld.ex)} > ${pc(MORPH_MAX)}, ${tag(worstOld)})`);
  // the leaf levels: monotonic, the crown's leaf share = 1 - thin on average (the impostors' coverage as before)
  let back = 0, worstShare = 0;
  for (let s = 0; s <= C.OTHER; s++) for (let d = 262; d <= 334; d += 2) {
    let share = 0, thin = 0;
    for (let i = 0; i < 400; i++) { const k = (i + 0.5) / 400, L = C.cardLook(s, d, { h1: 0.5, h2: 0.5 }, { hA: 0.5, ao: 0.6, t: 0.5, r: 0.5, m: 0.5, k, n: 0.5 }), L2 = C.cardLook(s, d + 2, { h1: 0.5, h2: 0.5 }, { hA: 0.5, ao: 0.6, t: 0.5, r: 0.5, m: 0.5, k, n: 0.5 }); share += L.share / 400; thin = L.thin; if (L2.level < L.level) back++; }
    worstShare = Math.max(worstShare, Math.abs(share - (1 - thin)));
  }
  ok(back === 0 && worstShare < 0.01, `the leaf levels (a third of a card's leaves at a time): never back (${back}), the crown's leaf share = 1 - thin within ${worstShare.toFixed(4)} (< 0.01): the turned / thinned shares and the far impostors' coverage as before`);
  // the patch field keeps the shares: uniform after its CDF
  const hist = new Array(10).fill(0); let q = 4242;
  const qq = () => ((q = (Math.imul(q, 1664525) + 1013904223) >>> 0) / 4294967296);
  const M = 30000;
  for (let i = 0; i < M; i++) { const h = C.crownField([qq() * 400, qq() * 400, qq() * 400], qq()); hist[Math.min(9, Math.floor(h.r * 10))]++; }
  const dev = Math.max(...hist.map((v) => Math.abs(v / M - 0.1)));
  ok(dev < 0.015, `the patch field is uniform after its CDF (FIELD_Q): every tenth within ${(dev * 100).toFixed(2)} % of 10 % (< 1.5 %)`);
  const lk = src("viewer/leaves/crownLook.js"), tsx = src("viewer/treesStylized.js");
  ok(/fieldHashes\(positionWorld/.test(lk) && /FIELD_Q/.test(lk) && /THIN_LEVELS/.test(lk) && /m\.r, select\(l\.level\.lessThan\(1\.5\), m\.b, select\(l\.level\.lessThan\(2\.5\), m\.a, m\.g\)\)/.test(tsx) && /THREE\.RGBAFormat/.test(tsx) && /old\("crownthin"/.test(src("viewer/features.js")),
    "the wiring: the pool's card look reads the patch field at the drawn corners and keeps its leaf level's mask channel (.r / .b / .a / .g of ONE RGBA mask) in the depth AND shadow passes; ?crownthin=old a features.js row");
}

// ------------------------------------------------------------------ thinning: monotonic, smooth into December
{
  let nonMono = 0, early = 0, minEnd = 1, at = "";
  for (let s = 0; s <= C.OTHER; s++) for (const tr of TREES.slice(0, 30)) for (const c of tr.cards.slice(0, 30)) {
    let prevThin = -1, prevLeafy = 2, prevLevel = -1;
    for (let d = C.CROWN_FIRST; d <= 365; d++) {
      const L = look(s, d, tr, c);
      if (L.thin < prevThin - 1e-9 || L.leafy > prevLeafy || (L.level ?? 0) < prevLevel) { nonMono++; at = `species ${s} day ${d}`; }
      prevThin = L.thin; prevLeafy = L.leafy; prevLevel = L.level ?? 0;
      if (d < 262 && L.thin > 0) early++;
      if (d === C.CROWN_LAST) minEnd = Math.min(minEnd, L.thin);
    }
  }
  ok(nonMono === 0, `the thinning is monotonic (no card regrows its leaves): ${nonMono} steps back${at ? ` (${at})` : ""}`);
  ok(early === 0, `no card thins before day 262 (the mask's thinning mode, treesStylized.js CROWN_THIN): ${early}`);
  ok(minEnd >= 0.97, `30 November: every crown >= 0.97 thinned (min ${minEnd.toFixed(3)}): the hand-over to the bare December crowns is the same twig picture`);
  let tw = 1; for (let s = 0; s <= C.OTHER; s++) tw = Math.min(tw, OLD ? 0 : C.impostorLook(s, C.CROWN_LAST, { h1: 0.5, h2: 0.5 }).tw);
  ok(tw >= 0.95, `the far impostors on 30 November: twigs >= 95 % of what they draw (min ${tw.toFixed(3)}), as December's twig-baked atlas`);
}

// ------------------------------------------------------------------ budget + wiring (structural)
{
  const mods = ["viewer/leaves/crownSeason.js", "viewer/leaves/crownLook.js"].map(src).join("\n");
  ok(!/DynamicDrawUsage|new THREE\.\w*Light\b|getMonth\(|getDate\(|new THREE\.(Mesh|InstancedMesh|BatchedMesh)\b|DataTexture|CanvasTexture/.test(mods), "the crown modules: no draw, no light, no texture, no DynamicDrawUsage, no local month read");
  const ts = src("viewer/treesStylized.js"), kit = src("viewer/treeKitCity.js"), ty = src("viewer/impostorKit/types.js"), main = src("viewer/main.js"), gr = src("viewer/ground.js"), ls = src("viewer/leaves/leafSystem.js"), cl = src("viewer/leaves/cityLeaves.js");
  const matsBlock = ts.slice(ts.indexOf("const mats = [shared.leafMat, shared.leafFar].map("), ts.indexOf("// the bush crowns: the vendor's builder"));
  ok(/crownCardLook\(/.test(matsBlock) && /applyCrownLook\(colour\.colorNode/.test(matsBlock) && /applyCrownLook\(em/.test(matsBlock) && /depth\.maskNode = depth\.maskNode\.and\(thinKeep\(\)\)/.test(matsBlock) && /colour\.maskShadowNode = colour\.maskShadowNode\.and\(thinKeep\(\)\)/.test(matsBlock),
    "the pool's leaf materials of EVERY LOD set (near + far, one map over both): the card's look on colour + light through, the thinning on the depth pass AND the shadow pass (the shadow follows)");
  ok(/1024 \* crownCode\(speciesAt\(x, z\)\)/.test(ts) && /code: CROWN_ON \? crownCode\(speciesAt\(p\[0\], p\[1\]\)\)/.test(kit) && /speciesAt as crownSpeciesAt/.test(cl),
    "one species per crown: the pool (treeSlot), the impostor kit (ikTint.y) and the falling leaves all ask crownSeason.js speciesAt");
  ok(/treeShade\(shared\.U, \{ crowns: CROWN_ON \}\)/.test(kit) && /alphaScale: CROWN_ON/.test(kit) && /applyImpostorLook\(tinted, look\)/.test(ty) && /orthoTint\(c, L\)/.test(kit),
    "the far impostors: the same table (colour + light through + coverage), the far fade's ground mean with the orthophoto tint");
  ok(/tm\.colorNode = orthoAutumnColor\(\)/.test(main) && /CROWNS_POOL \? orthoAutumn\(orthoTex\.rgb\)/.test(gr), "the orthophoto canopy: the far tiles AND the full tiles' far ground blend (no colour line at 250-550 m)");
  ok(/speciesTurn\(SPECIES\.indexOf\(s\), CROWNS\.day\)/.test(ls) && /mix\(u\.autumn, this\.sp\(spec, 5\)\.w, u\.bySpecies\)/.test(ls), "the falling / ground leaves turn with their species' timing (the crowns' table)");
  ok(!/crownSeason|crownLook/.test(src("viewer/christmas/xmasDate.js") + src("viewer/seasons/snowSchedule.js") + src("viewer/seasons/seasonMode.js")), "the Christmas layer and the snow days do not read the crowns");
  ok(/sel\("crowns", "world"/.test(src("viewer/features.js")) && /"crowns": "summer"/.test(src("tools/tour/views.json")), "the switch: a features.js row; the tour pins ?crowns=summer (date-free, as ?leaves=0)");
}

// ------------------------------------------------------------------ pure tables memoized (claude/crownslow, rule pure-tables-memo)
// timing(s) is built once per species code (it was rebuilt per card: hex parse + sRGB pow + albedo of 4 colours, ~60 % of
// this row's CPU); the memo must give the fresh values bit for bit and be read-only
{
  let same = 0, eq = 0, frozen = 0, n = 0;
  const fresh = (s) => { const p = SPECIES[s]; return p ? [p.turnA, p.turnB, p.dead, p.green].map((h) => C.crownAlbedo(C.lin(h))) : [C.REF, C.REF, C.REF, C.REF]; };
  for (let s = 0; s <= C.OTHER; s++) {
    n++; const T = C.timing(s), F = fresh(s);
    if (C.timing(s) === T) same++;
    if ([T.A, T.B, T.D, T.Gr].every((c, k) => c.length === 3 && c.every((v, i) => Object.is(v, F[k][i])))) eq++;
    if (Object.isFrozen(T) && (!SPECIES[s] || [T.A, T.B, T.D, T.Gr].every(Object.isFrozen))) frozen++;
  }
  ok(same === n && eq === n && frozen === n, `crownSeason timing(s) memoized per species (${same}/${n} one object), the fresh colours bit for bit (${eq}/${n}), frozen (${frozen}/${n})`);
}

console.log(fails ? `crowns: ${fails} FAIL${OLD ? " (--old: expected)" : ""}` : "crowns: all ok");
process.exit(fails ? 1 : 0);
