// THE LEAF SPECIES (claude/leaves, docs/LEAVES.md): the six leaf shapes of Uccle's trees in the leaf atlas
// (textures/leaves/leaf_atlas.png, made by tools/leaves/makeLeafAtlas.mjs) and their autumn colours. Three-free: the
// atlas tool, the species data tool (tools/leaves/buildLeafSpecies.mjs) and the field worker read it too.
//
// Which tree has which leaf: the street-tree inventory (Bruxelles Mobilite, CC0: 1,597 live trees on the regional
// roads, docs/trees/SPECIES_DATA.md) + the OSM trees with a genus the tiles keep, both in data/leaves/leaf_species.json;
// a LiDAR crown takes the species of the labelled tree within SNAP m, else one drawn by a stable hash from Uccle's mix.
//
// Colours are sRGB hex (converted to linear where they are used). green: the leaf before it turns; turnA / turnB: its
// autumn colours (a per-leaf mix); dead: the dried, browned leaf (the browning mask of the atlas eats into the blade
// with the litter's age); size: the leaf's length (m, blade + stalk) range.
// (claude/autumncrowns, rule autumn-crowns) THE TIMING of each species in Uccle (days of the year, no leap day; the crowns,
// the falling and the ground leaves all read it through viewer/leaves/crownSeason.js): turn = the share of its leaves that
// has turned rises over [turn0, turn1]; drop = the crown thins over [drop0, drop1] (every crown is bare by 1 Dec, the
// season mode's winter); patch = the spread (days) of the turn between the cards of one crown (planes: patchy); miner =
// the horse chestnut's leaf-miner browning (Cameraria ohridella) from late July, lower / inner leaves first; ownGreen = the
// crown takes the species' own summer colour from 15 July (the copper beech's purple: its leaves on the ground are purple too).
export const SPECIES = [
  // 0 London plane (Platanus x acerifolia): big palmate 3-5 lobed leaves, dull ochre / tan, they brown and curl early
  { id: "plane", tiles: [0, 6], size: [0.17, 0.26], green: "#5f6f2e", turnA: "#b89242", turnB: "#93682f", dead: "#6e5032", fall: 1.25, curl: 0.55, turn: [288, 322], drop: [298, 334], patch: 16, miner: 0 },
  // 1 maple / sycamore (Acer pseudoplatanus, platanoides, Liquidambar): pointed 5 lobes, bright yellow to orange-red
  { id: "maple", tiles: [1], size: [0.12, 0.19], green: "#5b7a2b", turnA: "#e2a823", turnB: "#cf5a1f", dead: "#7c4b27", fall: 1.15, curl: 0.4, turn: [276, 304], drop: [290, 328], patch: 7, miner: 0 },
  // 2 horse chestnut (Aesculus hippocastanum): 5-7 leaflets from one point; leaf-miner blotches brown them early
  { id: "chestnut", tiles: [2, 7], size: [0.2, 0.3], green: "#4f6b27", turnA: "#c98f2f", turnB: "#a8542b", dead: "#6b3d23", fall: 1.5, curl: 0.45, turn: [258, 290], drop: [278, 318], patch: 9, miner: 0.42 },
  // 3 oak (Quercus robur): rounded lobes, leathery, olive-brown to russet; stays on the ground long
  { id: "oak", tiles: [3], size: [0.08, 0.12], green: "#57682b", turnA: "#a9822f", turnB: "#8b5b2b", dead: "#6c4b2d", fall: 1.05, curl: 0.5, turn: [292, 322], drop: [308, 334], patch: 8, miner: 0 },
  // 4 beech (Fagus sylvatica; hornbeam Carpinus is close): oval, wavy edge, straight parallel veins; golden to copper
  { id: "beech", tiles: [4], size: [0.065, 0.1], green: "#5d7529", turnA: "#d49b2f", turnB: "#b9632b", dead: "#8b5b31", fall: 0.95, curl: 0.35, turn: [280, 308], drop: [298, 332], patch: 6, miner: 0 },
  // 5 lime (Tilia x euchlora, cordata, platyphyllos; the small-leaved street trees as birch, cherry, pear, robinia):
  //   heart-shaped, finely toothed; lemon yellow
  { id: "lime", tiles: [5], size: [0.065, 0.1], green: "#7a8b2f", turnA: "#d9c143", turnB: "#c79f39", dead: "#8b6b33", fall: 0.95, curl: 0.3, turn: [262, 290], drop: [280, 322], patch: 6, miner: 0 },
  // 6 copper beech (Fagus sylvatica 'Atropunicea', Uccle's commonest street tree: 33 % of the inventory): the beech's
  //   leaf, purple-brown in summer, copper / rust in autumn
  { id: "copper", tiles: [4], size: [0.065, 0.1], green: "#4b2c25", turnA: "#8f4d2b", turnB: "#ab622f", dead: "#7b4b2d", fall: 0.95, curl: 0.35, turn: [282, 310], drop: [298, 332], patch: 6, miner: 0, ownGreen: 1 },
];
export const N_SPECIES = SPECIES.length;
/** atlas layout: 4 x 2 tiles of 256 px. 0 plane, 1 maple, 2 chestnut, 3 oak, 4 beech, 5 lime, 6 plane (3-lobed, older),
 *  7 chestnut leaflets (a broken-up leaf: what lies on the ground) */
export const ATLAS = { cols: 4, rows: 2, tile: 256 };

/** a genus / species name (inventory `essence`, OSM `genus`) -> species index, or -1: no leaf of ours (conifers, ginkgo) */
export function speciesOf(name) {
  const s = String(name || "").toLowerCase();
  if (!s) return -1;
  if (s.includes("atropunicea") || s.includes("purpurea")) return 6;
  if (s.startsWith("platanus")) return 0;
  if (s.startsWith("acer") || s.startsWith("liquidambar")) return 1;
  if (s.startsWith("aesculus")) return 2;
  if (s.startsWith("quercus")) return 3;
  if (s.startsWith("fagus") || s.startsWith("carpinus")) return 4;
  if (/^(tilia|betula|prunus|pyrus|robinia|fraxinus|parrotia|tetradium|cercis|sophora|magnolia|ailanthus|ulmus|sorbus|malus|alnus|populus|salix|crataegus|castanea)/.test(s)) return s.startsWith("castanea") ? 2 : 5;
  return -1;                       // ginkgo, swamp cypress, dawn redwood, cedar, pines: no autumn leaf of ours
}

/** a labelled tree's species reaches a LiDAR crown within this distance (m): the inventory's positions and the canopy
 *  peaks differ by 1-3 m */
export const SNAP = 4.5;
/** the species of an unlabelled crown by a stable hash (0..1): Uccle's mix outside the regional roads (parks, gardens,
 *  communal streets: beech, oak, chestnut, maple, lime, plane, copper beech) */
const MIX = [[4, 0.24], [3, 0.16], [2, 0.14], [1, 0.16], [5, 0.14], [0, 0.08], [6, 0.08]];
export function speciesByHash(h) {
  let a = 0;
  for (const [s, w] of MIX) { a += w; if (h < a) return s; }
  return MIX[MIX.length - 1][0];
}
/** a stable 0..1 hash of a crown position (the same in every tool, worker and page) */
export function crownHash(x, z) {
  let h = Math.imul(Math.round(x * 4) | 0, 73856093) ^ Math.imul(Math.round(z * 4) | 0, 19349663);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** sRGB hex -> linear [r, g, b] */
export function lin(hex) {
  const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  return c.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
}
