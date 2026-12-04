// gate row `roadbumps` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "roadbumps",
  script: "tools/audit/roadBumpsCheck.mjs",
  node: ["--import", "./tools/road_audit/register.mjs"],
  args: ["--quiet"],
  guards: "the drawn road along the driven centre lines against the real street's long profile (claude/nodefix, rule road-profile-follows-ground; owner 2026-11-18 'Rue du Repos: weird sharp bumps in the road'): Rue du Repos F5 / F6 walked on the drawn asphalt against the DTM, the default 6 m street cell under its no-regression ceilings (mean over the DTM 3.5 cm, 1 m second difference RMS 0.95 / worst 9.5 cm) and the detector still finding the owner's bumps there (>= 5 places); the opt-in 3 m cell (?roadcell=1, viewer/surfaces.js CELL_FINE) worst >= 3 cm lower; the census tools/audit/census/roadBumps.mjs on F5 F6 G4 E8 G7: default <= 52 places, ?roadcell=1 <= 38",
  timeout: 1200,
  deps: ["viewer/surfaces.js", "viewer/roadBuild.js", "viewer/tileData.js", "viewer/heightmap.js", "tools/audit/census/roadBumps.mjs", "data/tiles/"],
  meta: {
    features: [{ key: "roadcell", type: "opt" }],
    text: [
      { file: "viewer/main.js", what: "the entry's roadCell switch (?roadcell=1)", test: (s) => /roadCell: params\.get\("roadcell"\) === "1"/.test(s) },
      { file: "viewer/tileData.js", what: "the street cell from the entry (3 m only with roadCell)", test: (s) => /streetCell: entry\.roadCell === true \? 3 : 6/.test(s) },
      { file: "viewer/roadBuild.js", what: "prepareSurfaces gets the entry's street cell", test: (s) => /cell: o\.streetCell \?\? 6 \}/.test(s) },
      { file: "viewer/surfaces.js", what: "prepareSurfaces sets the cell, fitRoadWidths / buildSurfaceRoads read it back from prep, jointFit scales its weights by it", test: (s) => /CELL = opts\.cell === CELL_FINE \? CELL_FINE : CELL_OLD;/.test(s) && (s.match(/if \(prep\?\.cell\) CELL = prep\.cell;/g) || []).length === 2 && /const s6 = \(CELL \/ CELL_OLD\) \*\* 2/.test(s) },
    ],
  },
};
