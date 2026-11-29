// THE AUTUMN CROWNS' CALENDAR (claude/autumncrowns, owner 2026-11-29; docs/LEAVES.md "Autumn crowns", rules
// autumn-crowns + leaves-agree-trees). Three-free: the crowns' shader (crownLook.js), the falling / ground leaves
// (leafSystem.js), the far impostors (impostorKit types.js treeShade), the orthophoto tint and the gate row `crowns`
// (tools/audit/crownsCheck.mjs) all read THESE functions, so the crown, the leaves under it and the far city agree.
//
//   on       from 15 July (the horse chestnuts' leaf-miner browning) to 30 November on the BRUSSELS calendar (rule
//            xmas-season-date: never the visitor's clock), a pinned ?day= decides; off while the season mode is winter
//            (December: the bare twig crowns, rule bare-winter-trees, take over), ?crowns=summer = the old summer crowns
//   turn     per species (leafSpecies.js SPECIES turn / patch / miner) and per card: the tree's own timing (a stable hash
//            of its foot, +-tree days), outer and top cards first (+-exposure days), patchy within the crown (+-patch)
//   colour   a card turns its summer colour C toward the species' hue at C's own luminance (G x lum(C); G = turnA /
//            turnB, a per-card mix leaning per tree, over the crown mean's luminance; toward its dried colour as the
//            crown thins), by the leaves' own turn curve (turnOf): the crown's turned share is the falling leaves'
//   thinning per card: a card whose hash is below the crown's thin keeps only its twigs (the winter mask's .g, the
//            twig colour WINTER_F of the bare crowns): outer / top first, monotonic, every crown >= 0.97 thin on 30 Nov
//            so the hand-over to December's bare crowns is the same picture; the shadow pass reads the same mask
import { SPECIES, crownHash, speciesByHash } from "./leafSpecies.js";
import { seasonMode, yearDay } from "../seasons/seasonMode.js";
import { brusselsDate } from "../christmas/xmasDate.js";

export const CROWN_FIRST = yearDay({ month: 6, day: 15 });   // 196: 15 July (leaf-miner browning starts)
export const CROWN_LAST = yearDay({ month: 10, day: 30 });   // 334: 30 November (1 Dec = the bare winter crowns)
/** the winter twig colour of the bare crowns (treesStylized.js WINTER_F): a thinned card's twigs */
export const WINTER_F = [0.61, 0.34, 1.34];
/** the city crowns' summer palette (treesStylized.js STREET topColor / bottomColor, sRGB) */
export const CROWN_TOP = "#8aa64e", CROWN_BOTTOM = "#27441d";
/** the share of the leaf card's coverage its twigs keep (treesStylized.js twigCoverage vs leafMask, measured: ~0.5) */
export const TWIG_COVER = 0.5;
/** the late-November floor of every crown's thinning (all bare on 30 Nov, whatever the species or tree: no shift) */
export const LATE = [316, 334];
/** a species code for a crown: 0..6 SPECIES, 7 = no leaf of ours (conifers, ginkgo, swamp cypress: summer colour, thins
 *  with the floor so the December hand-over stays smooth); the city's instances carry code + 1 (0 = not a tree) */
export const OTHER = 7;

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = (x) => Math.min(1, Math.max(0, x));
export function lin(hex) {
  const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  return c.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
}
/** the summer crown's mean albedo (linear): the vendor's colour is mix(bottom, top, smoothstep(height)), mean 1/2 */
export const REF = (() => { const t = lin(CROWN_TOP), b = lin(CROWN_BOTTOM); return t.map((v, i) => (v + b[i]) / 2); })();

/** { on, day, why } for the URL params and the instant `now` */
export function crownsMode(params = new URLSearchParams(typeof location !== "undefined" ? location.search : ""), now = new Date()) {
  const pinned = params.has("day") && isFinite(+params.get("day")) ? Math.min(365, Math.max(1, Math.round(+params.get("day")))) : null;
  const day = pinned ?? yearDay(brusselsDate(now));
  if (params.get("crowns") === "summer") return { on: false, day, why: "?crowns=summer" };
  if (seasonMode(params, now).winter) return { on: false, day, why: "the season mode's winter: the bare crowns" };
  const on = day >= CROWN_FIRST && day <= CROWN_LAST;
  return { on, day, why: on ? `day ${day}: the autumn crowns (15 Jul - 30 Nov, Brussels)` : `day ${day}: summer crowns` };
}

/** the leaves' turn curve (leafSystem.js vTurn): a species' turned share t and a per-leaf random r -> the leaf's turn */
export const turnOf = (t, r) => clamp01(t * 1.3 - 0.3 + (r - 0.5) * 0.55);
/** a leaf colour (linear) as the crown draws it: the falling leaf's mean (x 0.8: the atlas detail x 1.32 averages ~0.8),
 *  its luminance softly capped (the crown's lit top is ~1.8 x its mean: a lemon lime must not reach albedo 1) */
export const CROWN_LUM = { k: 0.74, knee: 0.22, over: 0.4, desat: 0.04 };
export function crownAlbedo(c) {
  const v = c.map((x) => x * CROWN_LUM.k), l = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  const L = l > CROWN_LUM.knee ? CROWN_LUM.knee + (l - CROWN_LUM.knee) * CROWN_LUM.over : l;
  // (a crown seen whole is a little less saturated than one leaf: sky light, the leaves' sheen, twigs between them)
  return v.map((x) => (x + (l - x) * CROWN_LUM.desat) * (L / Math.max(l, 1e-6)));
}
/** timing of species code s (OTHER: no turn, the floor's thinning only) */
export function timing(s) {
  const p = SPECIES[s];
  if (!p) return { turn: [400, 401], drop: [300, 334], patch: 6, miner: 0, own: 0, A: REF, B: REF, D: REF, Gr: REF };
  return { turn: p.turn, drop: p.drop, patch: p.patch, miner: p.miner, own: p.ownGreen ?? 0, A: crownAlbedo(lin(p.turnA)), B: crownAlbedo(lin(p.turnB)), D: crownAlbedo(lin(p.dead)), Gr: crownAlbedo(lin(p.green)) };
}
/** the share of species s's leaves that has turned on day d (no tree / card shift): the falling leaves' colour */
export const speciesTurn = (s, d) => { const T = timing(s); return sm(T.turn[0], T.turn[1], d); };
/** the thinning of a crown of species s on day d, shifted by `shift` days (outer / early trees: > 0) */
export const speciesThin = (s, d, shift = 0) => { const T = timing(s); return Math.max(sm(T.drop[0], T.drop[1], d + shift), sm(LATE[0], LATE[1], d)); };
/** the ramp (15 Jul + 30 days) of a species' own summer colour on the crown (ownGreen: the copper beech) */
export const OWN = [196, 226];

/** the per-card shifts (days) and constants, the shader's twin (crownLook.js cardNodes) */
export const SHIFT = { tree: 10, expo: 12, thinTree: 6, thinExpo: 10, brownLate: 0.35, minerBrown: 0.6, lean: 0.4 };
/** a card's exposure (0 inner / low .. 1 outer / top) from its height in the crown hA and its occlusion ao */
export const exposure = (hA, ao) => clamp01(hA * 0.55 + (ao - 0.35) * 0.65);

/** luminance (linear Rec. 709) */
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** a colour as a hue at the crown mean's luminance: crown colour C turned = G x lum(C) (G = target / lum(REF)), so the
 *  summer crown's light and shade (top / bottom, occlusion, tint) carry over and only the hue changes (a per-channel
 *  factor turned the shaded undersides green: their summer colour is bluer than the mean) */
export const LUM_REF = lum(REF);
export const hueOf = (c) => c.map((v) => v / LUM_REF);
/** a summer crown colour C (linear) through a card's look { G, t } (t < 0: twigs only, the bare crowns' C x WINTER_F) */
export function applyLook(C, L) {
  if (L.t < 0) return C.map((v, i) => v * WINTER_F[i]);
  const l = lum(C);
  return C.map((v, i) => v + (L.G[i] * l - v) * L.t);
}

/**
 * THE CARD MODEL (JS twin of crownLook.js): species code s, day d, the tree's hashes (h1 timing, h2 palette lean), the
 * card's height hA / occlusion ao and its hashes (t timing, r turn, m mix, k drop, n miner) -> { G: [r, g, b] the
 * turned hue, t: how far the card has turned (0..1; -1 = its leaves are gone: twigs only), tl: the turn its leaves
 * have (also when gone), leafy, turn, thin }
 */
export function cardLook(s, d, tree, card) {
  const T = timing(s), e = exposure(card.hA, card.ao);
  const shift = (tree.h1 - 0.5) * SHIFT.tree + (e - 0.5) * SHIFT.expo + (card.t - 0.5) * T.patch;
  const turn = s === OTHER ? 0 : turnOf(sm(T.turn[0], T.turn[1], d + shift), card.r);
  const thin = speciesThin(s, d, (tree.h1 - 0.5) * SHIFT.thinTree + (e - 0.5) * SHIFT.thinExpo);
  const leafy = card.k >= thin && thin < 1 ? 1 : 0;
  const mAB = card.m * (1 - SHIFT.lean) + tree.h2 * SHIFT.lean;
  let G = hueOf(T.A.map((a, i) => a + (T.B[i] - a) * mAB));
  const gd = hueOf(T.D);
  G = G.map((v, i) => v + (gd[i] - v) * thin * SHIFT.brownLate);
  let t = turn;
  const mined = T.miner > 0 && card.n < T.miner * sm(CROWN_FIRST, 245, d) * (1.25 - e) ? SHIFT.minerBrown : 0;
  if (mined) { G = G.map((v, i) => v + (gd[i] - v) * mined); t = Math.max(t, mined); }
  // the species' own summer colour under the turn (copper beech purple): mix(mix(C, Gb l, a), G l, t) = mix(C, G' l, t')
  const a = T.own * sm(OWN[0], OWN[1], d);
  if (a > 0) { const gb = hueOf(T.Gr), t2 = 1 - (1 - a) * (1 - t); G = G.map((v, i) => (gb[i] * a * (1 - t) + v * t) / Math.max(t2, 1e-6)); t = t2; }
  return { G, t: leafy ? t : -1, tl: t, leafy, turn, thin };
}
/** a falling / ground leaf of species s on day d (leafSystem.js colour, its mean over the atlas detail): linear rgb */
export function leafLook(s, d, r, m) {
  const p = SPECIES[s], g = lin(p.green), A = lin(p.turnA), B = lin(p.turnB), t = turnOf(speciesTurn(s, d), r);
  return g.map((v, i) => v + ((A[i] + (B[i] - A[i]) * m) - v) * t);
}

/** the impostor's per-tree mean (crownLook.js crownImpostorLook): 4 fixed sample cards -> { G (the leafy cards' mean
 *  hue x turn: G t), t (their mean turn), thin } */
// 8 stratified cards (hA, occlusion, timing, turn, mix): the crown's spread of heights / exposures / timings / turns
export const IMP_SAMPLES = Array.from({ length: 8 }, (_, i) => {
  const f = (k) => (((i + 0.5) * k) % 1);
  return [(i + 0.5) / 8, 0.3 + 0.7 * f(0.618034), f(0.414214), f(0.732051), f(0.236068)].map((v) => +v.toFixed(4));
});
export function treeMean(s, d, tree) {
  const Gt = [0, 0, 0];
  let t = 0, thin = 0;
  for (const [hA, ao, ct, r, m] of IMP_SAMPLES) {
    const c = cardLook(s, d, tree, { hA, ao, t: ct, r, m, k: 1, n: m });   // (k 1: the leafy look; the thinning by `thin`)
    for (let i = 0; i < 3; i++) Gt[i] += (c.G[i] * c.tl) / IMP_SAMPLES.length;
    t += c.tl / IMP_SAMPLES.length;
    thin += c.thin / IMP_SAMPLES.length;
  }
  return { G: Gt.map((v) => v / Math.max(t, 1e-4)), t, thin };
}
/** the impostor's look for a tree: { G, t } on its leaves (the mean card), tw = the twig share of what is still drawn,
 *  alpha = its coverage x (the leafy share + the twigs' TWIG_COVER of the rest) */
export function impostorLook(s, d, tree) {
  const { G, t, thin } = treeMean(s, d, tree), leaf = 1 - thin, twc = thin * TWIG_COVER, a = leaf + twc;
  return { G, t, tw: twc / a, alpha: a };
}
/** a summer crown colour through the impostor look (the leaves' share turned, the twigs' share x WINTER_F) */
export function applyImpostor(C, L) {
  const leaf = applyLook(C, { G: L.G, t: L.t }), tw = applyLook(C, { t: -1 });
  return leaf.map((v, i) => v + (tw[i] - v) * L.tw);
}

/** Uccle's crowns by species (the street-tree inventory + Uccle's mix: the far orthophoto's mean canopy) */
export const CITY_MIX = [[0, 0.08], [1, 0.14], [2, 0.16], [3, 0.14], [4, 0.2], [5, 0.16], [6, 0.12]];
/** the city's mean crown look on day d (the far orthophoto's canopy): { G, t, tw, alpha } */
export function cityLook(d) {
  const Gt = [0, 0, 0];
  let t = 0, tw = 0, alpha = 0;
  for (const [s, w] of CITY_MIX) {
    const L = impostorLook(s, d, { h1: 0.5, h2: 0.5 });
    for (let i = 0; i < 3; i++) Gt[i] += L.G[i] * L.t * w;
    t += L.t * w; tw += L.tw * w; alpha += L.alpha * w;
  }
  return { G: Gt.map((v) => v / Math.max(t, 1e-4)), t, tw, alpha };
}
/** how much a linear orthophoto texel is tree canopy (dark, green-dominated; lawns are lighter, roofs and roads grey) */
export function canopyWeight([r, g, b]) {
  const gr = g / Math.max(r, 1e-3), gb = g / Math.max(b, 1e-3), l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return sm(1.06, 1.3, gr) * sm(1.3, 2.0, gb) * (1 - sm(0.07, 0.16, l));
}
/** the orthophoto's texel (linear) through the city's crown look, by how much it is canopy */
export function orthoTint(c, L) {
  const w = canopyWeight(c), o = applyImpostor(c, L);
  return c.map((v, i) => v + (o[i] - v) * w);
}

/** the rows of the shader's table: 5 vec4 a species code (0..7): [hue(turnA), turn0], [hue(turnB), turn1],
 *  [hue(dead), drop0], [drop1, patch, miner, 0], [hue(own green), own] */
export function crownRows() {
  const rows = [];
  for (let s = 0; s <= OTHER; s++) {
    const T = timing(s), fa = hueOf(T.A), fb = hueOf(T.B), fd = hueOf(T.D);
    rows.push([...fa, T.turn[0]], [...fb, T.turn[1]], [...fd, T.drop[0]], [T.drop[1], T.patch, T.miner, 0], [...hueOf(T.Gr), T.own]);
  }
  return rows;
}

// ------------------------------------------------------------------ the crowns' species (the leaves' own lookup)
/** the labelled trees (data/leaves/leaf_species.json) by a 10 m grid: loaded once (loadCrownSpecies), shared by the
 *  crowns (treesStylized.js, treeKitCity.js) and the falling leaves (cityLeaves.js): ONE answer per crown */
let grid = null, loading = null;
export function loadCrownSpecies(url = new URL("../../data/leaves/leaf_species.json", import.meta.url)) {
  return (loading ??= fetch(url).then((r) => r.json()).then((doc) => setCrownSpecies(doc)).catch(() => { grid ??= new Map(); return grid; }));
}
export function setCrownSpecies(doc) {
  grid = new Map();
  for (const [x, z, s] of doc?.trees ?? []) { const k = `${Math.floor(x / 10)},${Math.floor(z / 10)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push([x, z, s]); }
  return grid;
}
export const crownSpeciesReady = () => grid != null;
/** SPECIES index of the crown at (x, z): the labelled tree within SNAP (4.5 m), else Uccle's mix by a stable hash; -1 =
 *  a labelled tree with no leaf of ours */
export function speciesAt(x, z, SNAP = 4.5, byHash = speciesByHash) {
  let best = SNAP, s = null;
  const gx = Math.floor(x / 10), gz = Math.floor(z / 10);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const p of grid?.get(`${gx + i},${gz + j}`) ?? []) {
    const dd = Math.hypot(p[0] - x, p[1] - z); if (dd < best) { best = dd; s = p[2]; }
  }
  return s ?? byHash(crownHash(x, z));
}
/** the instances' species code (1..8; 0 = not a tree) of a crown */
export const crownCode = (s) => (s >= 0 && s < SPECIES.length ? s : OTHER) + 1;

/** the page's crowns (read once at boot) */
export const CROWNS = typeof location !== "undefined" ? crownsMode() : crownsMode(new URLSearchParams(""));
/** the autumn crowns are drawn: the city tree pool's path only (?treepool=old / ?prepass=0: the summer crowns) */
const QS = typeof location !== "undefined" ? location.search : "";
export const CROWNS_POOL = CROWNS.on && !/[?&]treepool=old(&|$)/.test(QS) && !/[?&]prepass=0(&|$)/.test(QS);
