// gate row `leaves` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "leaves",
  script: "tools/audit/leavesCheck.mjs",
  node: ["--import", "./tools/christmas/hook.mjs"],
  args: ["--quiet"],
  guards: "the autumn leaves (claude/leaves, owner 2026-11-17 / 24; rules autumn-leaves, leaves-agree-trees): on 1 Oct - 31 Dec on the Brussels calendar (UTC instants round the midnights, the visitor's Date getters poisoned), ?leaves=0 / 1, ?day= decides; nothing falls from the season mode's bare crowns any day, the snow cover hides the ground leaves / piles / far splat; the leaf field on a synthetic street: none on roofs or car tops, the gutter >> the swept carriageway, wall foot > open paving, more under a crown, no pile in the traffic's path; the gutter band along a diagonal kerb at 8 angles within 2.5 cm of its 1 m running mean (--old: a raster read, ~15 cm, fails); structural budget: ONE indirect draw a pass for every leaf, none in the shadow pass, 4 triangles a leaf, the draw list's cap, <= 6 compute dispatches, no light / DynamicDrawUsage / local month read in viewer/leaves/, the ground's far splat texture-free behind its uniform branch; the leaf atlas (8 tiles inside their cells) and the species data (buildLeafSpecies --check); (claude/leafz, rule park-leaf-piles) the parks' raked piles: data/leaves/piles.json current (tools/leaves/buildPiles.mjs), Wolvendael >= 150 / the Sauvagere >= 60 (round 1's empty file fails), the field keeps a scripted pile only on ground, off the carriageway and steep banks, ?leafz=old none",
  timeout: 90,
  meta: {
    features: [{ key: "leaves", type: "select", group: "world" }, { key: "leafz", type: "old" }],
    clean: ["viewer/leaves/"],
  },
};
