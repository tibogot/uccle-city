// ONE PHYSICAL STOP, ONE POLE: the merge pass over data/stops (rule one-stop-one-pole, claude/heros). Run by
// tools/stops/build_stops.py after it places every STIB record; also on its own over the files as they are:
//
//   node tools/stops/mergeStops.mjs [--dir data/stops] [--raw data/raw] [--dry]
//
// The records one OSM platform names together (ref:STIB_MIVB "5058;5058F"), or of one STIB code family (5722 / 5722F),
// with the same name, poles within 25 m facing the same way, become one pole carrying every code and line
// (viewer/stops/stopMerge.js). Idempotent: a merged file is restored to its records first. Writes only the tiles whose
// stops change (compact JSON, keys sorted, as the builder writes) and the summary's counts + stats.merged_away.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mergeStops, osmRefGroups } from "../../viewer/stops/stopMerge.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const DIR = path.resolve(arg("--dir", path.join(ROOT, "data/stops")));
const RAW = path.resolve(arg("--raw", path.join(ROOT, "data/raw")));
const DRY = process.argv.includes("--dry");

/** JSON with sorted keys (python json.dumps(sort_keys=True)) */
export function sortedJSON(v, indent = null) {
  const s = (x) => (Array.isArray(x) ? x.map(s) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, s(x[k])])) : x);
  return indent == null ? JSON.stringify(s(v)) : JSON.stringify(s(v), null, indent);
}

const osm = osmRefGroups(JSON.parse(fs.readFileSync(path.join(RAW, "osm/area.json"), "utf8")).elements);
const docs = {}, before = {};
for (const f of fs.readdirSync(DIR).sort()) {
  if (!/^[A-Z]\d+\.json$/.test(f)) continue;
  const t = f.slice(0, -5);
  before[t] = fs.readFileSync(path.join(DIR, f), "utf8");
  docs[t] = JSON.parse(before[t]);
}
const rep = mergeStops(docs, osm);
let written = 0;
for (const [t, d] of Object.entries(docs)) {
  if (sortedJSON(JSON.parse(before[t])) === sortedJSON(d)) continue;
  written++;
  if (!DRY) fs.writeFileSync(path.join(DIR, `${t}.json`), sortedJSON(d), "utf8");
}
const sp = path.join(DIR, "summary.json");
if (fs.existsSync(sp)) {
  const S = JSON.parse(fs.readFileSync(sp, "utf8"));
  for (const [t, d] of Object.entries(docs)) if (S.perTile?.[t] && d.counts) S.perTile[t] = { ...S.perTile[t], stops: d.counts.stops, shelters: d.counts.shelters };
  S.stats = { ...S.stats, merged_away: rep.mergedAway, stops_drawn: Object.values(docs).reduce((n, d) => n + (d.stops?.length || 0), 0) };
  S.stats = Object.fromEntries(Object.keys(S.stats).sort().map((k) => [k, S.stats[k]]));
  if (!DRY) fs.writeFileSync(sp, JSON.stringify(S, null, 1), "utf8");
}
for (const g of rep.groups) console.log(`  ${g.fr}: ${g.ids.join(" + ")} -> ${g.kept} (${g.why.join(", ")}, ${g.spread} m apart, lines ${g.lines.join(" ")})`);
console.log(`stops merge: ${rep.groups.length} stops drawn twice -> one pole each (${rep.mergedAway} records merged away), ${written} tile file(s) ${DRY ? "would change" : "written"}`);
