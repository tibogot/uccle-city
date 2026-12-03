// THE WHOLE-SURFACE VOTES (claude/xmasfix, rule vote-whole-surface): data/roads/streetVote.json bySurface, written by
// tools/build_street_vote.mjs; also read by the gate row's check (tools/audit/surfWholeCheck.mjs).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SURFACE } from "../viewer/roadData.js";
import { surfaceVote } from "../viewer/streetNames.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// (claude/xmasfix, rule vote-whole-surface) the measured carriageways the tile grid CUTS: each tile votes its piece by the
// roads inside that piece only, so one street surface could draw setts on one side of a tile seam and pavers on the other
// (Chaussee d'Alsemberg x Rue Xavier De Bue, streetsurface/11433 at z -500). The pieces' evidence (the length of each
// surface code's roads inside, else the street's length in the tile) summed over the tiles, as the worker has them (the
// overrides of viewer/tileData.js before the vote); only the surfaces whose pieces disagree are written (bySurface: id ->
// code), the rest vote as before.
export function wholeSurfaceVotes(cityPlain, root = ROOT, opts = {}) {
  const ovr = JSON.parse(fs.readFileSync(path.join(root, "data/overrides.json"), "utf8"));
  const TILES = path.join(root, "data/tiles"), per = new Map();      // id -> [{ tile, vote, inside, all }]
  const sOf = (o) => (o.pattern === "herringbone" && o.surface === "paving_stones" ? "paving_herringbone" : o.surface);
  const byRoad = new Map(Object.values(ovr.streetSurfaces ?? {}).flatMap((o) => (o?.roads || []).map((id) => [id, sOf(o)])));
  for (const t of fs.readdirSync(TILES).sort()) {
    const sf = path.join(TILES, t, "surfaces.json"), rf = path.join(TILES, t, "roads.json");
    if (!fs.existsSync(sf) || !fs.existsSync(rf)) continue;
    const surf = JSON.parse(fs.readFileSync(sf, "utf8")), roads = JSON.parse(fs.readFileSync(rf, "utf8"));
    for (const r of roads.roads) {
      const s = ovr.roadSurface?.[r.id] || ovr.surfvoteRoads?.[r.id]?.surface || byRoad.get(r.id);
      if (s) (r.meta ??= {}).surface = s;
    }
    for (const s of surf.surfaces) { const o = ovr.streetSurfaces?.[s.id]; if (o?.surface) s.surface = sOf(o); }
    const v = surfaceVote(surf, roads, SURFACE, cityPlain, { whole: !!opts.whole });
    for (const s of surf.surfaces) {
      if (s.c > 3 || s.surface != null || !s.id || !s.name) continue;       // carriageway classes, not curated
      const e = v.evidence(s);
      if (!e) continue;
      let a = per.get(s.id); if (!a) per.set(s.id, (a = []));
      a.push({ tile: t, vote: v.of(s), inside: e.inside, all: e.all });
    }
  }
  const pick = (m) => [...m].sort((p, q) => q[1] - p[1] || p[0] - q[0])[0]?.[0] ?? null;
  const add = (to, m) => { for (const [k, x] of m) to.set(k, (to.get(k) || 0) + x); return to; };
  const bySurface = {}, split = [];
  for (const [id, a] of per) {
    if (a.length < 2) continue;
    if (new Set(a.map((p) => p.vote)).size < 2) continue;
    const inside = a.reduce((m, p) => add(m, p.inside), new Map());
    const code = inside.size ? pick(inside) : pick(a.reduce((m, p) => add(m, p.all), new Map()));
    if (code == null) continue;
    bySurface[id] = code;
    split.push({ id, tiles: a.map((p) => `${p.tile}:${p.vote}`).join(" "), code });
  }
  return { bySurface, split, per, cut: [...per.values()].filter((a) => a.length > 1).length };
}
