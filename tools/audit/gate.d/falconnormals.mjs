// gate row `falconnormals` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "falconnormals",
  script: "tools/audit/falconNormalsCheck.mjs",
  args: ["--quiet"],
  guards: "the dark-blue band across the falcon's back (claude/smallfix2 -> claude/falconnormals, rule normals-agree-with-faces), on the ASSETS: every v2 falcon glb (v2 = ?falconlook=old, v2p; near + far) has 0 vertices whose normal is > 60 deg off their own faces, and on the back (the body facing up / back: what the chase camera sees) every normal within 45 deg of the welded smooth reference, at most 2 % past 25 deg (no band, no faceting); self-test: the glbs at 24956a69 (before falconV2b.py's step-5 fix) fail both (144 body vertices, the band); the synthetic detector cases (a flipped normal found, a sphere / split crease not); the load-time repair (normalRepair.js) retired and falconV2b.py running fix_normals",
  timeout: 120,
  deps: ["models/bird/v2/", "models/bird/v2p/", "tools/blender/falconV2b.py", "viewer/falconGym/gymBird.js"],
};
