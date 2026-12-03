// gate row `zfight` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it)
// (claude/reality2) pairs 636 -> 674: rule bldclass-evidence round 4 (a solid on a commercial row is a shop house, not a
// balcony block) turns E3 Rue Xavier De Bue 72B (UrbIS building 1780981, one solid, an 18-corner footprint) into a maison
// de maitre: the facade kit's details on its short near-straight wall runs overlap each other, 22 -> 95 details+details
// pairs (1.65 -> 8.94 m2); A/B with the rule off: 601 pairs / 62 m2, every other building unchanged; m2 70 stays under 79.
// The kit's details at near-straight wall joints are the defect (Rue de Stalle 73 and Alsemberg 739 show the same class):
// left for a facade-kit job
// (claude/facades5, rule strip-square-to-edge) that job: the class was the DETAIL strips, not the kit's opening pieces:
// strips took their face's mean normal (edges ~1-2 deg off it) so collinear cornice pieces did not merge; one cornice's
// faces a few cm apart in height split by the 1 cm key; strips facing each other across a slot / notch ran through each
// other; one ridge given twice drew two beams. Gate tiles 674 / 70 m2 -> 422 / 33 m2 (details+details 580 -> 319);
// city-wide --all 4,903 / 597 m2 -> 3,094 / 278 m2 (details+details 4,157 -> 2,337; buildings >= 1 m2 109 -> 42);
// BUILD_OVER='{"stripFit":false}' (= ?stripfit=old) gives 674 / 70 / 580 and fails
// (claude/leafz, rules strip-merge-whole-span, one-parapet-per-edge, one-buttress-per-spot) + D6 H1 C5 (the owner's
// flicker spots Ch. d'Alsemberg 1033A, Rue Gabrielle 48, Rue Baron Guillaume Van Hamme 56: 16-22 m2 each, on tiles this
// row did not build, under tile-wide ceilings that could not see one building) and worstDetails=2: no building's detail
// mesh with more than 2 m2 of its own coplanar pairs (now 1.74, Rue du Wagon 12; ?leafz=old 21.95 fails: row leafzfacade C1).
// 11 tiles: 589 pairs / 42 m2 / details 426 (the 8 tiles alone unchanged: 422 / 33 / 319)
// (claude/smallfix2, rule coplanar-gap-over-overlap) the clean-up's gap measured over the overlap, not at the corners, and
// worstRoofs=2: no building with more than 2 m2 of roofs+roofs pairs (?smallfix2=old: Av. Maxime Van Praag 1, F2, 9.16 m2,
// row coplanargap C1). 11 tiles: 567 pairs / 29 m2 / details 426, roofs+roofs 0 (was 589 / 42)
export default {
  name: "zfight",
  script: "tools/audit/census/zfight.mjs",
  node: ["--import","./tools/road_audit/register.mjs"],
  args: ["G2","F2","E3","G3","E4","D5","J5","E9","D6","H1","C5","--heroes","--ivy","--jobs","4","--quiet","--max","pairs=600,m2=45,details=440,worstDetails=2,worstRoofs=2,heroNew=842,ivyShop=0"],
  meta: { features: [{ key: "zfight", type: "old" }, { key: "stripfit", type: "old" }, { key: "leafz", type: "old" }] },
  guards: "census class G (z-fighting): coplanar same-facing overlapping faces on the 11 tiles with the worst spots (+ D6 H1 C5, claude/leafz: no building whose detail mesh has > 2 m2 of its own pairs, worstDetails; claude/smallfix2: none with > 2 m2 of roofs+roofs pairs, worstRoofs, rule coplanar-gap-over-overlap: Av. Maxime Van Praag 1 9.16 m2 under ?smallfix2=old) (Av. Hamoir 8 twice-given solid, Rue de Stalle 73 overlapping roof fans, Av. Adolphe Dupuich 24 doubled wall, the door steps' buried soffits) <= 600 pairs / 45 m2 (the 8 tiles of before 422 / 33), the detail strips' own pairs <= 440 (claude/facades5, rule strip-square-to-edge: cornice pieces square to their edge and merged, facing strips cut back, one ridge one beam; ?stripfit=old 674 / 70 / 580 fails) (?zfight=old: 6,137 / 8,212 m2 fails; city-wide --all 32,001 / 33,117 m2 -> 4,825 / 634 m2); every landmark LOD1 / LOD2 coplanar pair LOD0 lacks there (faces collapsed by meshopt) <= 842 m2 (before ~2,410; left: the town hall LOD1 134 + LOD2 26 (needs its Blender export), the far levels (observatory 542, Saint-Pierre 71), one-slot folds (Saint-Pierre LOD1 18, Rosaire 27)); 0 ivy leaves on a street-life shopfront (old: 4,518 on 19 walls, Maison Dandoy); the façade kit's packed attribute codes decoded in the vertex stage / rounded (the window shimmer, images 87 / 93) (claude/zfight, rule 34 provisional, docs/CENSUS.md G)",
};
