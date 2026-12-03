// WHO USES WHICH TEXTURED MATERIAL (claude/bikemat, docs/MATERIALS.md "Inventory"): one list for the Material Lab's
// badges (labs/material-catalog.js), the docs table and the gate row `bikemat` (tools/bike/matTest.mjs checks that
// every shipped set is listed here and has a licence record). Pure data, no three.
//   group: "pbr"  viewer/materials/textures/pbr/ (pbrSets.js, the shared CC0 PBR sets, 2026-12-03)
//          "scan" viewer/materials/textures/ (scans.js: the library's shipped sets, textures/scans.json)
//          "ground" viewer/materials/textures/ground/ (groundTex.js: the terrain's cover arrays)
//   city:  where the city draws it today ("" = not in the city); bike: the bike lab (new materials; "old" = only on
//   ?bikemat=old); candidate: where it could serve the city next (not switched by claude/bikemat)
export const MATERIAL_USE = {
  "pbr:asphalt_worn": { city: "", bike: "plaza asphalt", candidate: "streets' asphalt layer (paving.js layer 0: tf_asphalt_a at 0.083 linear, dark at a low sun)" },
  "pbr:concrete_cast": { city: "", bike: "quarter pipe, ledges, manual pad, stairs, plaza slab, graffiti wall, garden paths", candidate: "kerb faces, retaining walls, bridge decks, skate / playground concrete" },
  "pbr:plywood": { city: "", bike: "funbox, kickers (painted plywood, worn)", candidate: "hoardings, site fences, boarded shopfronts" },
  "pbr:steel_scratched": { city: "", bike: "rails, coping, posts", candidate: "worn railing tops, bollards, tram rail heads" },
  "pbr:dirt_packed": { city: "", bike: "pump track, dirt table, whoops, worn edges", candidate: "park paths' worn edges, Kauwberg / quarry tracks (kid game)" },
  "scan:asphalt": { city: "streets: carriageway asphalt (paving.js layer 0)", bike: "old", candidate: "" },
  "scan:paving_concrete": { city: "streets: 30 cm sidewalk slabs (paving.js layer 3)", bike: "old", candidate: "" },
  "scan:cobbles": { city: "streets: setts (paving.js layer 1), squares (plazas.js)", bike: "", candidate: "" },
  "scan:brick_red_brussels": { city: "heroes / façade kit (shipped.js: library ON)", bike: "lab houses, street corner", candidate: "" },
  "scan:brick_dark": { city: "heroes / façade kit", bike: "", candidate: "" },
  "scan:brick_yellow": { city: "heroes / façade kit", bike: "", candidate: "" },
  "scan:render_white": { city: "heroes / façade kit", bike: "lab houses", candidate: "" },
  "scan:stone_white": { city: "heroes (ashlar, bands)", bike: "", candidate: "" },
  "scan:stone_blue": { city: "heroes (plinths, sills), façade kit", bike: "", candidate: "" },
  "scan:slate": { city: "heroes' roofs", bike: "lab houses' roofs", candidate: "" },
  "scan:roof_tiles_red": { city: "heroes' roofs", bike: "lab houses' roofs", candidate: "" },
  "scan:copper_patina": { city: "heroes (domes)", bike: "", candidate: "" },
  "ground:lawn": { city: "terrain cover (ground.js)", bike: "grass", candidate: "" },
  "ground:rough": { city: "terrain cover", bike: "", candidate: "" },
  "ground:dry": { city: "terrain cover", bike: "dry grass patches", candidate: "" },
  "ground:forest": { city: "terrain cover", bike: "", candidate: "" },
  "ground:gravel": { city: "terrain cover", bike: "gravel drift pad", candidate: "" },
  "ground:soil": { city: "terrain cover", bike: "bare earth, dirt clods", candidate: "" },
  "ground:sand": { city: "terrain cover", bike: "", candidate: "" },
};
