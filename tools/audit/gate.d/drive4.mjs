// gate row `drive4` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "drive4",
  script: "tools/audit/drive4Check.mjs",
  node: ["--import", "./tools/road_audit/register.mjs", "--import", "./tools/heap/register.mjs"],
  args: ["--quiet", "--self-test", "--maxpost", "8"],
  guards: "the traffic lanes / turns keep clear of the surveyed bollards on the carriageway (rule bollards-bound-lanes, claude/drive4, docs/DRIVECHECK.md round 4): bollard runs are street edges for the street-model lanes and the old fit, every bollard a post for the turn repair (viewer/street/lanes.js, viewer/traffic/trafficGraph.js, net.streetBollards from viewer/roadBuild.js); the helpers, the wiring and ?drive4=old checked, then driveCheck over F1 G1 E1 C7 D7 E5 D1: at most 8 bollard places (2026-12-05: 25 -> 8; left: 4 closures where a bollard run crosses the street (C7 Rue Keyenbempt's mouth, D1 Rue du Mystere at Av. Victor Rousseau, D7 Rue Zandbeek x 2: routing, not lanes) and 4 junction connectors grazing one bollard (F1 Av. Moliere's roundabout ring, E1 / F1 continuations)); self-test: under --set drive4=false the same tiles have 25 > 8",
  timeout: 600,
  deps: ["viewer/street/lanes.js", "viewer/traffic/trafficGraph.js", "viewer/traffic/tileTraffic.js", "viewer/roadBuild.js", "viewer/tileData.js", "viewer/main.js", "viewer/features.js", "tools/audit/drive4Check.mjs", "tools/audit/driveCheck.mjs", "data/tiles/F1/", "data/tiles/G1/", "data/tiles/E1/", "data/tiles/C7/", "data/tiles/D7/", "data/tiles/E5/", "data/tiles/D1/"],
};
