// gate row `falconnormals` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "falconnormals",
  script: "tools/audit/falconNormalsCheck.mjs",
  args: ["--quiet"],
  guards: "the dark-blue band across the falcon's back (claude/smallfix2, rule normals-agree-with-faces): the v2 falcon glbs (v2 = ?falconlook=old, v2p; near + far) ship 156 vertices whose normal is > 60 deg off their own faces (84 past 90 deg, 144 on the body: a row across the back between the wing roots, lit by the sky only); viewer/falconGym/normalRepair.js leaves 0 in every glb (a synthetic flipped normal found, a sphere / split crease not), gymBird.js runs it on the loaded v2 + far LOD unless ?smallfix2=old; the asset still carries the class until falconV2b.py's fix runs (reported)",
  timeout: 120,
  deps: ["models/bird/v2/", "models/bird/v2p/"],
  meta: { features: [{ key: "smallfix2", type: "old" }] },
};