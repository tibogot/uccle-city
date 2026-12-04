// gate row `plates` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "plates",
  script: "tools/audit/platesCheck.mjs",
  node: ["--import", "./tools/road_audit/register.mjs"],
  args: ["--quiet"],
  guards: "street-name plates on their mount and along the street they name (claude/nodefix, rule plate-on-mount-along-street; owner 2026-11-18 'a plate floating away from its pole, signs in the wrong rotation'): viewer/streetlife/plateFit.js on a toy doc (the named street's axis, the face toward it, plateOld / drawnPlates), the census tools/audit/census/plates.mjs on E6 (Rue Papenkasteel: the wall plate on the hidden hero solid) E3 D7 H7 E8 C7: post plate on its kit post, wall plate on the DRAWN wall (5 rays, 8 cm behind / 4 mm in front), every plate within 30 deg of its street and looking at it, all 0; ?nodefix=old must fail (wallGap, facing > 0); tools/streetlife/plateFit.mjs --dry changes nothing (the data current)",
  timeout: 900,
  deps: ["data/streetlife/", "data/streetkit/", "data/tiles/"],
  meta: {
    features: [{ key: "nodefix", type: "old" }],
    text: [
      { file: "viewer/streetlife/streetlifeWorker.js", what: "draws the plates through plateFit.js (?nodefix=old: plateOld, else drawnPlates)", test: (s) => /if \(nodefixOld\) plateOld\(doc, null\); else doc\.plates = drawnPlates\(doc\.plates\)/.test(s) },
      { file: "viewer/streetkit/cityStreetKit.js", what: "?nodefix=old puts the plate posts back (plateOld)", test: (s) => /NODEFIX_OLD && d \? plateOld\(null, d\)\.sk : d/.test(s) },
      { file: "tools/streetkit/build_streetkit.py", what: "runs tools/streetlife/plateFit.mjs after the posts are written", test: (s) => /if not a\.no_snap and not a\.no_platefit: plate_fit\(docs\)/.test(s) },
    ],
  },
};
