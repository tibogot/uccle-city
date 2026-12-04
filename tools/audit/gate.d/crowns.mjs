// gate row `crowns` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "crowns",
  script: "tools/audit/crownsCheck.mjs",
  node: ["--import", "./tools/christmas/hook.mjs"],
  args: ["--quiet"],
  guards: "the autumn crowns (claude/autumncrowns, owner 2026-11-29; rules autumn-crowns, leaves-agree-trees): on 15 Jul - 30 Nov on the Brussels calendar (the visitor's Date getters poisoned), off every day of the Christmas season (the bare crowns), ?crowns=summer / ?day=; per species and day the crown's turned share and hue agree with the falling leaves' (leaf_species timing, one turn curve), Uccle's order and hues (chestnut / lime early, plane / oak late, maple to orange-red, beech copper, the chestnut's leaf-miner browning); no colour / coverage jump LOD 0 -> 1 -> 2 -> the far impostor, the orthophoto canopy on the city's mean; the thinning monotonic, none before the RG mask day, every crown bare on 30 Nov (the December hand-over); the --old summer crowns fail the agree rows; (claude/foliageblob, rule crown-thin-by-leaf) no moving blobs: a slow approach through both LOD morph bands flips <= 6 % of ~1.5 m blocks of a turning / thinning crown per step over the summer crown's, the crowns of before (whole cards, one hash per card: ?crownthin=old) fail it, the leaf levels monotonic with the leaf share 1 - thin, the patch field uniform, the wiring (RGBA leaf levels in the depth + shadow passes, the field at the drawn corners); no draw / light / texture / DynamicDrawUsage / local month read; the wiring (pool LOD sets + shadow pass, impostor shade + coverage, far tiles + ground blend, the leaves' species timing, features.js row, the tour's ?crowns=summer)",
  // 300 s: a pure-CPU check, 60-97 s on a cool laptop but 157-190 s on the same tree with the CPU throttled (2026-12-04,
  // the merge queue: every check ok, the row failed on its 120 s limit alone); 300 s still catches a hang
  timeout: 300,
  meta: {
    features: [{ key: "crowns", type: "select", group: "world" }, { key: "crownthin", type: "old", group: "world" }],
    clean: ["viewer/leaves/crownSeason.js", "viewer/leaves/crownLook.js"],
  },
};
