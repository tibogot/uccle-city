// THE LEAF SPECIES DATA (claude/leaves, docs/LEAVES.md): data/leaves/leaf_species.json, the labelled trees the leaves
// take their species from, in the city frame (x east, z south: CONTRACT 2.1, local = (E - 148643, -(N - 165394))):
//   1. the street-tree inventory of the regional roads (Bruxelles Mobilite bm_public_space:trees, CC0; the raw WFS dump
//      data/raw/trees/bm_trees_uccle.json is git-ignored, docs/trees/SPECIES_DATA.md), live trees only;
//   2. the OSM trees with a genus / species the tiles keep (data/tiles/*/features.json `genus`, ODbL).
// Each tree: [x, z, species] (viewer/leaves/leafSpecies.js speciesOf; -1 = no leaf of ours, kept: a conifer drops none).
//     node tools/leaves/buildLeafSpecies.mjs [--check]     (--check: no write, exit 1 when the file is stale or bad)
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { speciesOf, SPECIES } from "../../viewer/leaves/leafSpecies.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "data/leaves/leaf_species.json");
const OE = 148643.0, ON = 165394.0;
const trees = [], seen = new Set();
const add = (x, z, s, src) => {
  const k = `${Math.round(x)},${Math.round(z)}`;
  if (seen.has(k)) return; seen.add(k);
  trees.push([+x.toFixed(2), +z.toFixed(2), s]); counts[src] = (counts[src] ?? 0) + 1;
};
const counts = {};
const raw = path.join(ROOT, "data/raw/trees/bm_trees_uccle.json");
if (existsSync(raw)) {
  for (const f of JSON.parse(readFileSync(raw, "utf8")).features) {
    const p = f.properties; if (p.status !== "en vie") continue;
    const [e, n] = f.geometry.coordinates;
    add(e - OE, -(n - ON), speciesOf(p.essence), "inventory");
  }
}
for (const t of readdirSync(path.join(ROOT, "data/tiles"))) {
  const fp = path.join(ROOT, "data/tiles", t, "features.json");
  if (!existsSync(fp)) continue;
  for (const tr of JSON.parse(readFileSync(fp, "utf8")).trees ?? []) if (tr.genus || tr.species) add(tr.x, tr.z, speciesOf(tr.species || tr.genus), "osm");
}
trees.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const bySp = Object.fromEntries(SPECIES.map((s, i) => [s.id, trees.filter((t) => t[2] === i).length]));
bySp.none = trees.filter((t) => t[2] < 0).length;
const doc = { source: "Bruxelles Mobilite street-tree inventory bm_public_space:trees (CC0, live trees, Uccle) + OpenStreetMap trees with a genus (ODbL), via tools/leaves/buildLeafSpecies.mjs", frame: "city metres: x = E - 148643, z = -(N - 165394) (EPSG:31370)", fields: ["x", "z", "species (viewer/leaves/leafSpecies.js SPECIES index; -1 none)"], species: SPECIES.map((s) => s.id), counts: { ...counts, bySpecies: bySp }, trees };
const text = JSON.stringify(doc);
if (process.argv.includes("--check")) {
  // without the raw inventory (a fresh clone) the shipped file is checked as it is
  const cur = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : null;
  const ok = cur && cur.trees?.length > 1500 && cur.trees.every((t) => t.length === 3 && isFinite(t[0]) && isFinite(t[1]) && t[2] >= -1 && t[2] < SPECIES.length) && (!existsSync(raw) || JSON.stringify(cur) === text);
  console.log(ok ? `leaf species: ${cur.trees.length} trees OK` : "leaf species: data/leaves/leaf_species.json stale or bad (node tools/leaves/buildLeafSpecies.mjs)");
  process.exit(ok ? 0 : 1);
}
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, text);
console.log(`leaf species: ${trees.length} trees (${JSON.stringify(counts)}), by species ${JSON.stringify(bySp)} -> ${path.relative(ROOT, OUT)} (${(text.length / 1024).toFixed(0)} KB)`);
