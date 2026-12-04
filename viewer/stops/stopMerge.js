// ONE PHYSICAL STOP, ONE POLE (claude/heros, rule one-stop-one-pole). Pure JS: the viewer (?herostops=old), the merge pass
// (tools/stops/mergeStops.mjs, run by tools/stops/build_stops.py) and the gate row `heros` share it.
//
// Why: the STIB stops layer (Brussels Mobility WFS) has one record per MODE and code, so one physical stop served by
// trams and buses is two records: a tram code and a bus code (5722F / 5722, 5723G / 5723B) or two codes one OSM
// platform lists (Square des Heros: the island `ref:STIB_MIVB=5058;5058F`, one pole "T B" with 4 43 75 92 on it).
// tools/stops/build_stops.py placed every record on its own: the tram record on the tram island, the bus record walked
// to the nearest sidewalk, so the city drew two poles (two flags, two name boards) for one stop: on top of each other
// (Merlo 0.12 m), side by side (Jeanne Herreman 0.44 m), or the bus one across the car lane from the island where
// another line's real kerb stop already stands (Heros 5058 0.63 m from 1643).
// What: records are ONE stop when the data says so (evidence, never distance alone):
//   - "osm":  one OSM platform (node or way) lists both codes in ref:STIB_MIVB;
//   - "code": STIB's code family: the same digits, only the letter suffix differs (5722 / 5722F, 1926B / 1926G);
// AND they carry the same name AND their poles are within MERGE_R m AND face the same way (the two directions of a
// street face opposite ways: a real pair, never merged). The group keeps ONE pole: the one on a tram platform, else the
// one an OSM platform names, else the tram record, else the lowest code; it carries every code (`ids`) and every line
// (in STIB order), and a shelter moves to it from a merged kerb record when it has none. The merged-away records stay in
// their tile's doc under `mergedAway` and the kept one keeps `was` (its id / mode / lines / shelter as built), so
// stopsAsBuilt() gives the city as before (?herostops=old).

export const MERGE_R = 25;          // m between the poles of one stop's records (Egide Van Ophem's bus / tram poles: 6.5 m)
export const SAME_FACING = 0.5;     // cos of the angle between the two poles' road normals

const code = (id) => String(id).replace(/^stib:/, "");
/** "5722F" -> "5722", "1926B" -> "1926"; null when the code is not digits + letters */
export const stem = (id) => { const m = /^(\d+)[A-Z]*$/.exec(code(id)); return m ? m[1] : null; };

/** STIB line order (tools/stops/build_stops.py line_key): plain numbers first, by number, then lettered (N10 ...) */
function lineKey(s) {
  const m = /^([A-Za-z]*)(\d+)/.exec(s);
  return [m && m[1] ? 1 : 0, m ? +m[2] : 999, s];
}
const byLine = (a, b) => { const p = lineKey(a.n), q = lineKey(b.n); return p[0] - q[0] || p[1] - q[1] || (p[2] < q[2] ? -1 : p[2] > q[2] ? 1 : 0); };

/**
 * OSM evidence from an Overpass dump's elements: Map code -> Set of every code an OSM platform lists with it.
 */
export function osmRefGroups(elements) {
  const g = new Map();
  for (const e of elements || []) {
    const t = e.tags || {};
    const plat = t.public_transport === "platform" || t.highway === "bus_stop" || t.railway === "platform" || t.railway === "tram_stop";
    if (!plat || !t["ref:STIB_MIVB"]) continue;
    const refs = t["ref:STIB_MIVB"].split(/[;,]/).map((s) => s.trim()).filter(Boolean);
    if (refs.length < 2) continue;
    for (const r of refs) { if (!g.has(r)) g.set(r, new Set()); for (const q of refs) g.get(r).add(q); }
  }
  return g;
}
const osmNamed = (osm, id) => osm.has(code(id));

/** why two stop records are one physical stop, or null */
export function sameStop(a, b, osm) {
  if (!a?.pole || !b?.pole || a.id === b.id) return null;
  if ((a.fr || "") !== (b.fr || "")) return null;
  const d = Math.hypot(a.pole.x - b.pole.x, a.pole.z - b.pole.z);
  if (d > MERGE_R) return null;
  if (Math.cos(a.pole.yaw - b.pole.yaw) < SAME_FACING) return null;
  if (osm.get(code(a.id))?.has(code(b.id))) return "osm";
  const sa = stem(a.id), sb = stem(b.id);
  if (sa && sa === sb) return "code";
  return null;
}

/** groups of records (over the tiles' docs: [{ tile, rec }]) that are one stop -> [{ members: [{tile, rec}], why }] */
export function stopGroups(items, osm) {
  const parent = items.map((_, i) => i), edges = [];
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < items.length; i++) for (let k = i + 1; k < items.length; k++) {
    const a = items[i].rec, b = items[k].rec;
    if (Math.abs(a.pole.x - b.pole.x) > MERGE_R || Math.abs(a.pole.z - b.pole.z) > MERGE_R) continue;
    const w = sameStop(a, b, osm);
    if (!w) continue;
    edges.push([i, w]);
    const ra = find(i), rb = find(k);
    if (ra !== rb) parent[rb] = ra;
  }
  const out = new Map(), why = new Map();
  for (let i = 0; i < items.length; i++) { const r = find(i); if (!out.has(r)) out.set(r, []); out.get(r).push(items[i]); }
  for (const [i, w] of edges) { const r = find(i); if (!why.has(r)) why.set(r, new Set()); why.get(r).add(w); }
  return [...out.entries()].filter(([, m]) => m.length > 1).map(([r, members]) => ({ members, why: [...(why.get(r) || [])] }));
}

/** the record a group keeps (its pole stays where it is) */
function keeper(members, osm) {
  const rank = ({ rec }) => [rec.pole.platform ? 0 : 1, osmNamed(osm, rec.id) ? 0 : 1, rec.mode === "Tram" ? 0 : 1, code(rec.id)];
  return members.slice().sort((p, q) => {
    const a = rank(p), b = rank(q);
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0;
  })[0];
}

/**
 * docs: { tile: data/stops doc } (as built, or merged before: they are restored first, so the pass is idempotent).
 * Merges in place; -> { groups: [{ kept, ids, why, tiles, spread }], mergedAway }
 */
export function mergeStops(docs, osm) {
  for (const t of Object.keys(docs)) docs[t] = stopsAsBuilt(docs[t]);
  const items = [];
  for (const [tile, doc] of Object.entries(docs)) for (const rec of doc.stops || []) items.push({ tile, rec });
  const groups = stopGroups(items, osm), report = { groups: [], mergedAway: 0 };
  for (const g of groups) {
    const k = keeper(g.members, osm), K = k.rec;
    const others = g.members.filter((m) => m !== k);
    K.was = { id: K.id, mode: K.mode, lines: K.lines, shelter: K.shelter ?? null };
    const lines = new Map();
    for (const m of g.members) for (const l of m.rec.lines || []) if (!lines.has(l.n)) lines.set(l.n, l);
    K.lines = [...lines.values()].sort(byLine);
    K.ids = g.members.map((m) => m.rec.id).sort();
    K.modes = [...new Set(g.members.map((m) => m.rec.mode))].sort();
    K.merged = g.why.slice().sort();
    if (!K.shelter && !K.pole.platform) { const s = others.find((m) => m.rec.shelter); if (s) K.shelter = s.rec.shelter; }
    let spread = 0;
    for (const m of others) {
      spread = Math.max(spread, Math.hypot(m.rec.pole.x - K.pole.x, m.rec.pole.z - K.pole.z));
      const d = docs[m.tile];
      d.stops = d.stops.filter((s) => s !== m.rec);
      (d.mergedAway ||= []).push({ ...m.rec, into: K.id });
      report.mergedAway++;
    }
    report.groups.push({ kept: K.id, fr: K.fr, ids: K.ids, why: K.merged, tiles: [...new Set(g.members.map((m) => m.tile))], spread: +spread.toFixed(2), lines: K.lines.map((l) => l.n) });
  }
  for (const doc of Object.values(docs)) if (doc.counts) { doc.counts.stops = doc.stops.length; doc.counts.shelters = doc.stops.filter((s) => s.shelter).length; }
  report.groups.sort((a, b) => (a.kept < b.kept ? -1 : 1));
  return report;
}

/** a data/stops doc as the builder placed it, every record on its own (?herostops=old): a new doc, the input untouched */
export function stopsAsBuilt(doc) {
  if (!doc || (!doc.mergedAway && !(doc.stops || []).some((s) => s.was))) return doc;
  const out = { ...doc, stops: [] };
  delete out.mergedAway;
  for (const s of doc.stops || []) {
    if (!s.was) { out.stops.push(s); continue; }
    const r = { ...s, id: s.was.id, mode: s.was.mode, lines: s.was.lines, shelter: s.was.shelter };
    delete r.was; delete r.ids; delete r.modes; delete r.merged;
    out.stops.push(r);
  }
  for (const s of doc.mergedAway || []) { const r = { ...s }; delete r.into; out.stops.push(r); }
  out.stops.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (out.counts) out.counts = { ...out.counts, stops: out.stops.length, shelters: out.stops.filter((s) => s.shelter).length };
  return out;
}
