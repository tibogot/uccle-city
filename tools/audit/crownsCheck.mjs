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
    const L0 = lk(s, d, tr, c), L = leavesOnly ? { ...L0, t: L0.tl } : L0, w = L.t < 0 ? C.TWIG_COVER : 1, rgb = C.applyLook(C.REF, L);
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

// ------------------------------------------------------------------ thinning: monotonic, smooth into December
{
  let nonMono = 0, early = 0, minEnd = 1, at = "";
  for (let s = 0; s <= C.OTHER; s++) for (const tr of TREES.slice(0, 30)) for (const c of tr.cards.slice(0, 30)) {
    let prevThin = -1, prevLeafy = 2;
    for (let d = C.CROWN_FIRST; d <= 365; d++) {
      const L = look(s, d, tr, c);
      if (L.thin < prevThin - 1e-9 || L.leafy > prevLeafy) { nonMono++; at = `species ${s} day ${d}`; }
      prevThin = L.thin; prevLeafy = L.leafy;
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

console.log(fails ? `crowns: ${fails} FAIL${OLD ? " (--old: expected)" : ""}` : "crowns: all ok");
process.exit(fails ? 1 : 0);
