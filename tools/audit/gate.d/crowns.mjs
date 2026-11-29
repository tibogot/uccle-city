// gate row `crowns` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "crowns",
  script: "tools/audit/crownsCheck.mjs",
  node: ["--import", "./tools/christmas/hook.mjs"],
  args: ["--quiet"],
  guards: "the autumn crowns (claude/autumncrowns, owner 2026-11-29; rules autumn-crowns, leaves-agree-trees): on 15 Jul - 30 Nov on the Brussels calendar (the visitor's Date getters poisoned), off every day of the Christmas season (the bare crowns), ?crowns=summer / ?day=; per species and day the crown's turned share and hue agree with the falling leaves' (leaf_species timing, one turn curve), Uccle's order and hues (chestnut / lime early, plane / oak late, maple to orange-red, beech copper, the chestnut's leaf-miner browning); no colour / coverage jump LOD 0 -> 1 -> 2 -> the far impostor, the orthophoto canopy on the city's mean; the thinning monotonic, none before the RG mask day, every crown bare on 30 Nov (the December hand-over); the --old summer crowns fail the agree rows; no draw / light / texture / DynamicDrawUsage / local month read; the wiring (pool LOD sets + shadow pass, impostor shade + coverage, far tiles + ground blend, the leaves' species timing, features.js row, the tour's ?crowns=summer)",
  timeout: 120,
  meta: {
    features: [{ key: "crowns", type: "select", group: "world" }],
    clean: ["viewer/leaves/crownSeason.js", "viewer/leaves/crownLook.js"],
  },
};
