// gate row `spawnboot` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "spawnboot",
  script: "tools/audit/spawnBootCheck.mjs",
  args: ["--quiet"],
  guards: "the kit's third-person spawn awaits only the spawn place's needs (rule spawn-boot-lazy, claude/policespawn): the character boot is lazy (no wait for the colliders of every loaded tile, 5-11 s), the collision world builds nearest-first round the camera target and only the spawn's tiles under the play loader, the teleport waits for collidersNear after its area hold and before the loader closes, then stands the character again; the character code is fetched during a ?game=police boot cover; ?spawnboot=old",
  timeout: 60,
  meta: {
    features: [{ key: "spawnboot", type: "old", group: "streaming", sub: "Boot & loading" }],
  },
};
