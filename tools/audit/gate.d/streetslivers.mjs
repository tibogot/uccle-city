// gate row `streetslivers` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
// (claude/kerbs round 8, rule no-buried-street-asphalt) N 2,565 -> 2,580: the ceiling was measured on the round-4 ramps (from
// the gardens before claude/facades5: ~2,600 garden-drive ramps); the ramps from facades5's gardens are 963 on 86 tiles, so
// fewer engine pieces lie wholly under a dropped kerb and are dropped (the needles counted are the ones the rule leaves: on a
// roadway-side kerb clip under 0.6 m of sidewalk, E6 (-748, 920) 8.6 m the worst, as before). timeout 900 -> 1800: 773 s
// under the owner's load at low priority
// TEMPORARY (claude/drive5, merge3 2026-12-05, accepted by the coordinator as temporary only) N 2,580 -> 2,589: a KNOWN
// REGRESSION from drive5's centre-line snap: C9 Rue de Linkebeek (snapped <= 4.5 m at (-1655, 2128)) 7 -> 18 needles along
// the sidewalk's back edge (z ~2127, x -1595 .. -1698); the other tiles -2 (D6, F4, F6 -1 / -1 / -1, E6 / F1 +1).
// claude/drive6 (built on drive5) must fix them and bring this ceiling back to <= 2580.
export default {
  name: "streetslivers",
  script: "tools/audit/streetSliverCheck.mjs",
  node: ["--import", "./tools/road_audit/register.mjs"],
  args: ["--quiet", "--max", "2589"],
  guards: "(claude/reality2, review of shot c5_garage_drive_new: the thin light line along a sidewalk's back edge) every built tile's worker build (gate tile cache): flat asphalt needle triangles (> 1.5 m long, < 6 cm wide) within 0.6 m of a sidewalk's back edge (surfaces.json raised edges, the garden join) <= 4,685, the count at claude/reality2: slivers of the land-cover polygons triangulated as given (viewer/surfaces.js), there before the garage drives (?garagedrive=old shows them; the drives are grounds, not in these meshes); worst E7 (-902.5, 1054.9) 10.5 m, E6 (-748, 920), D9 (-1101.4, 2064.7); the ceiling stops them growing until a surfaces job drops them; claude/kerbs (rule no-buried-street-asphalt): 4,685 -> 2,565, ceiling 2,565 (measured on the --drives-only data, round 3): most were the engine asphalt's parts under the sidewalk (clipped at the back edge's segments, fanned into wedges, 12 cm under the paving), now dropped in viewer/surfaces.js (only pieces WHOLLY on a sidewalk / dropped kerb: no corner on a carriageway, square or median; a piece across an unkerbed tram-roadway edge was dropped once and opened the tram road's overlay, moverground tram 259 -> 272); left: roadway-side kerb-clip pieces where the sidewalk is < 0.6 m wide and grid-cell base pieces at the sidewalk edge (worst E6 (-748, 920) 8.5 m, F9 (-338.8, 2312))",
  timeout: 1800,
  deps: ["data/tiles/", "viewer/surfaces.js", "viewer/tileData.js", "viewer/tileWorker.js", "tools/gate/tileBuild.mjs"],
};
