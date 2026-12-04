// gate row `crowns` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "crowns",
  script: "tools/audit/crownsCheck.mjs",
  node: ["--import", "./tools/christmas/hook.mjs"],
  args: ["--quiet"],
  guards: "the autumn crowns (claude/autumncrowns, owner 2026-11-29; rules autumn-crowns, leaves-agree-trees): on 15 Jul - 30 Nov on the Brussels calendar (the visitor's Date getters poisoned), off every day of the Christmas season (the bare crowns), ?crowns=summer / ?day=; per species and day the crown's turned share and hue agree with the falling leaves' (leaf_species timing, one turn curve), Uccle's order and hues (chestnut / lime early, plane / oak late, maple to orange-red, beech copper, the chestnut's leaf-miner browning); no colour / coverage jump LOD 0 -> 1 -> 2 -> the far impostor, the orthophoto canopy on the city's mean; the thinning monotonic, none before the RG mask day, every crown bare on 30 Nov (the December hand-over); the --old summer crowns fail the agree rows; (claude/foliageblob, rule crown-thin-by-leaf) no moving blobs: a slow approach through both LOD morph bands flips <= 6 % of ~1.5 m blocks of a turning / thinning crown per step over the summer crown's, the crowns of before (whole cards, one hash per card: ?crownthin=old) fail it, the leaf levels monotonic with the leaf share 1 - thin, the patch field uniform, the wiring (RGBA leaf levels in the depth + shadow passes, the field at the drawn corners); no draw / light / texture / DynamicDrawUsage / local month read; the wiring (pool LOD sets + shadow pass, impostor shade + coverage, far tiles + ground blend, the leaves' species timing, features.js row, the tour's ?crowns=summer)",
  // timing (claude/crownslow, 2026-12-04): a pure single-thread CPU check. The 157-264 s runs of 2026-12-04 afternoon
  // (and the 120 s FAILs) were the SAME code as the 63 s morning run (crowns code untouched since 98125154; HEAD and
  // 98125154 both 50-56 s on a quiet machine): the machine, i.e. the row's one thread on an E-core (i7-12650H: 4 of its
  // 16 threads; pinned to CPU 12 it took 200 s, 4x a P-core) while Chrome / tour / A-B jobs held the P-cores. Fix of
  // our side (rule pure-tables-memo): crownSeason timing(s) memoized, the row 47.6 -> 16.4 s on a P-core, the output
  // identical line for line; ~65 s worst case on an E-core, so back to the 120 s limit (300 s was the stopgap 57f1cdba)
  timeout: 120,
  meta: {
    features: [{ key: "crowns", type: "select", group: "world" }, { key: "crownthin", type: "old", group: "world" }],
    clean: ["viewer/leaves/crownSeason.js", "viewer/leaves/crownLook.js"],
  },
};
