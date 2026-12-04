// gate row `heros` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "heros",
  script: "tools/audit/herosCheck.mjs",
  args: ["--quiet"],
  guards: "one physical STIB stop is ONE pole (rule one-stop-one-pole, claude/heros): the records one OSM platform names together (ref:STIB_MIVB 5058;5058F) or of one STIB code family (5722 / 5722F), same name, <= 25 m, same facing, are merged into one pole with every code and line (tools/stops/mergeStops.mjs, viewer/stops/stopMerge.js); census on data/stops 0 stops drawn twice (as built: 20, the self-test), Square des Heros: the island pole lists 4 43 75 92 and the square's kerb has bus 37 only, no two poles of one name within 3 m, the files are the pass's output, ?herostops=old gives back all 278 records; synthetic real pairs (opposite directions, 30 m apart, no evidence) stay apart; the traffic's buses (data/transit/trafmix.json, build_trafmix.py --repole) stop at no merged-away pole (the old file trafmix_old.json = ?herostops=old: 22, the self-test), every STIB pole they stop at is drawn, bus 75 at the Heros island, nothing but the stops changed",
  deps: ["data/stops/", "data/raw/osm/area.json", "data/transit/trafmix.json", "data/transit/trafmix_old.json"],
  meta: {
    features: [{ key: "herostops", type: "old" }],
    text: [
      { file: "tools/stops/build_stops.py", what: "the builder runs the merge pass", test: (s) => /mergeStops\.mjs/.test(s) },
      { file: "viewer/stops/cityStops.js", what: "the stop kit reads the merged doc, ?herostops=old the records as built", test: (s) => /HEROS_OLD \? stopsAsBuilt\(d\)/.test(s) },
      { file: "viewer/streetlife/streetlifeWorker.js", what: "the stop text follows the same switch", test: (s) => /herosOld && stops\) stops = stopsAsBuilt\(stops\)/.test(s) },
      { file: "viewer/traffic/trafMix.js", what: "the traffic reads the old bus stops under ?herostops=old", test: (s) => /herostops=old/.test(s) && s.includes("data/transit/trafmix_old.json") },
      { file: "viewer/streetlife/streetlife.js", what: "the street life passes ?herostops=old to its worker", test: (s) => /herosOld: this\.herosOld/.test(s) },
    ],
  },
};
