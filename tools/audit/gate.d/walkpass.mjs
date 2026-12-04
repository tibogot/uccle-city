// gate row `walkpass` (docs/WORKFLOW.md: one file per row; mergeGate.mjs runs it): rules field-hole-no-rim, open-doors-pass, stairs-climbable (claude/collide3)
export default {
  name: "walkpass",
  script: "tools/audit/walkPassCheck.mjs",
  node: ["--preserve-symlinks", "--import", "./tools/road_audit/register.mjs", "--import", "./tools/characters/threeHook.mjs"],
  args: ["--quiet"],
  guards: "the walker goes where a model is drawn open and up its drawn stairs (owner playtest 2026-12-04: stuck at / inside Stalle's open west door, blocked on a villa's entrance stairs): the third-person CharacterController over the real geometry: a field with a -1e4 hole and a slab crossed in and out; every layer in viewer/ that cuts the walker's field returns <= HOLE (census); Stalle's west door walked in and out (LOD0 through heroTriangles, the door leaves marked, the interior Collider, tile D5's terrain cut under the room); the hero villa of tile H9: street -> gate -> drive -> forecourt -> entrance stairs -> door and back, the entrance stairs / terrace steps / interior stair walked up and down in lanes from wall to wall, each walk ending on the other level's floor, the steps' rise under stepHeight; (phase 1b) every door-step flight the tiles D5 / I6 draw (the façade kit's, the maison de maître's: viewer/character/stepColliders.js prisms) climbed from 1.2 m before it to its top tread, its first riser <= 0.25 m (D5 108 flights, I6 117; before: no collider, 16 of D5's with a 0.28-0.44 m first riser); every hero's stair flights found in its LOD0 (tools/audit/stairFlights.mjs: 20 in 15 heroes) walked up and down in lanes across their width, the model defects listed in tools/audit/walkPass.allow.json (Saint-Job, Van Buuren, Rosaire), a stale entry fails; self-test: ?collide3=old fails the hole, the door, the route and the door steps",
  timeout: 420,
  deps: ["viewer/character/", "viewer/heroTris.js", "viewer/stalleCity.js", "viewer/villa/", "viewer/interior/cityInterior.js", "models/stalle/", "models/villa/", "data/tiles/D5/terrain.json", "data/tiles/H9/terrain.json", "tools/mesh_audit/glb.mjs", "tools/audit/stairFlights.mjs", "tools/audit/walkPass.allow.json", "tools/audit/census/openMeshes.mjs", "tools/audit/census/lib_mesh.mjs", "models/", "viewer/facadeKit/", "viewer/facadeGeom.js", "viewer/tileData.js", "viewer/drive/colliders.js", "data/tiles/D5/", "data/tiles/I6/", "tools/gate/tileBuild.mjs"],
  meta: {
    features: [{ key: "collide3", type: "old" }],
    clean: ["viewer/character/world.js", "viewer/heroTris.js", "viewer/character/stepColliders.js"],
  },
};
