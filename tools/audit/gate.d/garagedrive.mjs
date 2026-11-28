// gate row `garagedrive` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "garagedrive",
  script: "tools/audit/garageDriveCheck.mjs",
  args: ["--quiet", "--max", "E=61,K=4"],
  guards: "(claude/reality2, rule garage-has-drive, class C5) every garage door the facade paints (tools/gardens/faces.mjs garageAt) has a paved drive to the street line in data/gardens/<T>.json drives, or stands on the sidewalk line (noRun); every drive square to its door (door width + 0.3 m a side), its end on the drawn sidewalk edge (gap <= 0.2 m), a 1-140 m2 quad with no wall / railing segment, pier, gate post or hedge point in it; ceilings E 61 (2 %: a corner ray meeting another street surface first, private lanes) of 3,136 drives; viewer/main.js draws them (?garagedrive=old none); K (claude/kerbs, rule drive-drops-kerb): every drive whose axis crosses a sidewalk to a kerb meets a dropped kerb (a ramp, class 8, on the axis), pipeline/build_surfaces.py taking the drives as driveway input: 1,833 full kerbs -> 4 (ceiling 4: C6 (-1645.7, 502.6), D4 (-1145.5, -94.6), G4 (2.1, -365.1), I7 (1499.1, 1313.9): the sidewalk on the axis ends in a gap with no measured surface before the kerb, so the drop is not cut on that kerb piece; left as data cases), 21 drives that meet the roadway at grade counted apart",
  timeout: 600,
  deps: ["data/gardens/", "pipeline/build_surfaces.py", "tools/gardens/build_gardens.py", "tools/gardens/faces.mjs", "viewer/main.js", "viewer/grounds.js", "tools/gardens/drawnSurfaces.mjs", "data/tiles/"],
  meta: { features: [{ key: "garagedrive", type: "old" }] },
};
