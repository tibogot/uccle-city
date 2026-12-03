// gate row `falconlook` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
export default {
  name: "falconlook",
  script: "tools/falconLookTest.mjs",
  args: ["--quiet"],
  guards: "the falcon reads as a PEREGRINE, not a pigeon (rule falcon-look, claude/falconB2): models/bird/v2p/falcon_v2.glb (tools/blender/falconV2b.py --look peregrine) keeps the approved v2's rig (our 55 bone names, the same 100 joints in the same order), its 11 clips and its three named material slots, triangles and texture pixels / bytes within +20 % of models/bird/v2/; its plumage read from the KTX2 texels in Node: a BLACK hood (crown < 0.20), dark SLATE upperparts (the Glide's mantle 0.18-0.45, not a pigeon's light grey), the MALAR stripe beside white cheeks on BOTH cheeks alike (read on the perch: painted on the bind's turned head one cheek had a broad dark patch), a white throat, the juvenile the same face in browns, the primaries darker than the back; its silhouette: perched the folded wing tips <= 3.5 cm from the tail's tip (the old tail 5.6 cm past: a pigeon's spike), gliding the tail a closed wedge (tip half <= 24 cm), in flight the hand POINTED (the slits between the primaries from below <= 20 cm2 in the Glide and mid-beat: no fingers); gymBird.js / ringsView.js load v2p and ?falconlook=old the approved v2; self-tests: the approved v2 fails >= 5 look checks, a glb without its Stoop clip fails",
  meta: {
    features: [{ key: "falconlook", type: "old", group: "ab" }],
    clean: ["tools/falconLookTest.mjs", "viewer/falconGym/gymBird.js", "viewer/falconGame/ringsView.js"],
  },
};
