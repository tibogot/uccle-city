// gate row `streetlanes` (docs/WORKFLOW.md): the traffic lanes and turns from the street model (rule street-lanes)
// (claude/drive5, rules centre-line-drawn / centre-line-corridor) class-c carriage 105 -> 101.5, kerb 369 -> 358: the stale lines moved into the open corridor (D6 Ancien Dieweg's lane-dragged 8.5 m kerb gone) and the passages / Carre Cassimans off the car graph (5 building entries stale); register rewritten: ids renamed where a lane end moved (F1 Av. Albert, C9 Rue de Linkebeek, F4 Av. De Fre, F6 Rue Geleytsbeek, D6 Rue Engeland 6.5 -> 7 m), 7 far-tile entries (A5 / B8 / D10 / E10 / K12) no longer found; the full OSM band keeps the PI polygon beside the drawn arc (with the arc alone: carriage 138 m, the model lanes of unmeasured streets follow their OSM polyline)
// (claude/chenaie) class-c kerb 362.5 -> 364.5: the same abutment joints (lane-end 45.5 -> 47 m, lane-fit 18 -> 18.5 m in the A/B with bridgeWidths emptied); the new place registered in data/gaps.json (streetlanes.kerb:r28030786_0:1-2)
// (claude/kerbs round 8, rule drive-drops-kerb) class-c carriage 104 -> 105 m, kerb 364.5 -> 369 m, register 5 new / 6 stale
// rewritten: the garden-drive ramps (963 on 86 tiles, from claude/facades5's gardens) re-draw the parked cars of the tiles
// where a raster cell changes at a cut (parkPlace.js occupancy hash with a running count: one slot more or less re-draws
// the tile; 17 tiles +281 / -277 cars, A/B against the foundation surfaces) and the model lanes keep clear of them. Per
// point: H10 Av. Rene Lyr (986.8, 2696.1) carriage lane-fit 1.5 m (H10 1 car moved); C3 Rue du Bambou (-1739.1, -646.1)
// kerb lane-fit 5 m (C3 +74 / -62); H7 Av. du Directoire (778.6, 1190.4) kerb 3.5 m replaces 107-116 carriage 16.5 m + kerb
// 2 + 2 m + 312-313 1 m (H7 +30 / -27: smaller); C3 Dreve de Touraine (-1624.8, -681.9) 4-5 replaces 4-6 (same place,
// 0.5 m shorter); I3 Av. De Fre (1253.8, -621.5) kerb 1 m (I3 +22 / -25); G5 (492.2, 496.8) kerb 2 m gone. No lane on a
// sidewalk, no turn through a kerb among them (the C8 Molensteen turns came only with ?subcurve=1, now opt-in)
export default {
  name: "streetlanes",
  script: "tools/audit/census/streetLanes.mjs",
  node: ["--import", "./tools/road_audit/register.mjs"],
  args: ["--all", "--quiet", "--worst", "0", "--jobs", "4", "--register", "--maxc", "building=1.5,carriage=101.5,kerb=358,turn=160.5"],
  guards: "the traffic lanes and junction turns built from the street model (viewer/street/lanes.js, docs/STREET_MODEL_PLAN.md job 4, invariant 3), all tiles, on the graph the worker drives (viewer/traffic/tileTraffic.js): every model lane point (0.5 m) on the measured carriageway (else off the drawn street) and >= 1.0 m from a measured kerb / street-edge line (a carriageway narrower than 2.3 m: one centred lane), every G2 junction turn inside its junction polygon / floor disc (+ 0.3 m), no lane or turn body (+- 0.9 m) in a building footprint; every finding by its stable id in the gap register data/gaps.json (rule gap-register: a new one fails, a fixed one left registered fails) (claude/street4, rule street-lanes provisional); claude/lanes5 (job 4b): each finding classified from its evidence (tools/audit/census/laneCause.mjs: a source data, b the measure, c our builder), its register cause from that, and our builder's metres per check ceilinged (--maxc: building 1.5 m (one 1.5 m place below the 2 m roof grid), carriage 104, kerb 362.5, turn 160.5 (after merging claude/parking1 and leaving parked-car needs uncapped: kerb c +64 m where a lane holds its clearance from a parked car toward the far kerb, trafmix parkClamped 2,796 -> 415); before job 4b: 5.5 / 345.5 / 715.5 / 330)",
  deps: ["data/gaps.json"],
  meta: {
    features: [{ key: "streetlanes", type: "old" }],
    text: [
      { file: "viewer/main.js", what: "hands ?streetlanes to the tile worker", test: (s) => /streetLanes:\s*params\.get\("streetlanes"\) !== "old"/.test(s) },
      { file: "viewer/traffic/tileTraffic.js", what: "the one builder takes the model's lanes (entry.streetLanes)", test: (s) => /entry\.streetLanes !== false/.test(s) && /net\.streetModel/.test(s) },
      { file: "viewer/roadBuild.js", what: "hands the street model to the traffic graph", test: (s) => /net\.streetModel = streetModel/.test(s) },
    ],
    clean: ["viewer/street/"],
  },
};
