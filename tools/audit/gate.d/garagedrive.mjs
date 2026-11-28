// gate row `garagedrive` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
// (claude/kerbs round 8, rule drive-drops-kerb) K 6 -> 5: the ramps rebuilt from claude/facades5's gardens (rule
// garage-needs-drive: 2,937 -> 1,872 drives; 963 garden-drive ramps on 86 tiles): 1,777 drives over a dropped kerb, 5 over a
// full kerb (C6 (-1645.7, 502.6), D4 (-1145.5, -94.6), D8 (-1168.1, 1653.8), F7 (-222.0, 1050.8), G4 (2.1, -365.1): a drive whose kerb walk meets no kerb
// piece the drop can follow), 15 at grade, 75 with no kerb within 8 m
export default {
  name: "garagedrive",
  script: "tools/audit/garageDriveCheck.mjs",
  args: ["--quiet", "--max", "E=61,K=5"],
  guards: "(claude/reality2, rule garage-has-drive, class C5) every garage door the facade paints (tools/gardens/faces.mjs garageAt) has a paved drive to the street line in data/gardens/<T>.json drives, or stands on the sidewalk line (noRun); every drive square to its door (door width + 0.3 m a side), its end on the drawn sidewalk edge (gap <= 0.2 m), a 1-140 m2 quad with no wall / railing segment, pier, gate post or hedge point in it; ceilings E 61 (2 %: a corner ray meeting another street surface first, private lanes) of 3,136 drives; viewer/main.js draws them (?garagedrive=old none); K (claude/kerbs, rule drive-drops-kerb): every drive whose axis crosses a sidewalk to a kerb meets a dropped kerb (a ramp, class 8, on the axis), pipeline/build_surfaces.py taking the drives as driveway input: 1,833 full kerbs -> 6 (ceiling 6: C6 (-1645.7, 502.6), D4 (-1145.5, -94.6), G4 (2.1, -365.1), I7 (1499.1, 1313.9): the sidewalk on the axis ends in a gap with no measured surface before the kerb, so no drop is cut on that kerb piece; D8 (-1168.1, 1653.8), F7 (-222.0, 1050.8): 86-94 % of the drive's drop already lies on an UrbIS driveway ramp beside its axis, the rest a sliver under RAMP_MIN that stays sidewalk: served, the axis just misses the ramp), 21 drives that meet the roadway at grade counted apart",
  timeout: 600,
  deps: ["data/gardens/", "pipeline/build_surfaces.py", "tools/gardens/build_gardens.py", "tools/gardens/faces.mjs", "viewer/main.js", "viewer/grounds.js", "tools/gardens/drawnSurfaces.mjs", "data/tiles/"],
  meta: { features: [{ key: "garagedrive", type: "old" }] },
};
