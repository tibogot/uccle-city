---
status: provisional
added: 2026-12-03
check: `falconnormals` (tools/audit/falconNormalsCheck.mjs N1-N5)
---
**Rule.** A shipped skinned model's vertex normals agree with the faces they belong to: no vertex normal more than
60 deg off the area-weighted normal of its own faces (a smooth normal on a 90 deg crease is 45 deg off: allowed), and on
the surfaces the game's camera looks at (the falcon's back) no normal turned away from the camera's side while its faces
look at it. The fix is in the ASSET's build, not its loader. A Blender step that bakes a mesh into a new pose
(new_from_object of an evaluated, deformed mesh) does not trust the source's custom split normals blindly: after the
bake (and every later edit of the shape), every vertex with a corner more than 45 deg off its own face gets all its
corners recomputed from the geometry (Blender's corner normals with the edges sharper than 60 deg split, the face's own
normal on a fold); the others keep the source's authored shading. A decimation step (a LOD) checks the kept normals
against their NEW faces the same way. The gate reads the shipped files themselves, with the files before the fix as
its self-test.

**Why.** The v2 falcon (models/bird/v2 and v2p, one mesh from tools/blender/falconV2b.py on Hector Bonada's download)
shipped 144 body vertices whose normal pointed away from their faces, 79 of them INTO the body, most in a row across
the back between the wing roots. Under the sun those pixels got no direct light, only the blue sky: the owner saw a
dark-blue band across the falcon's back in the chase camera, in both looks (wider in the glide, where the wing bones
turn the row further). Not a material slot, the env map, the normal map or a shadow: with the colour map, the normal
map, shadows and back faces each turned off the band stayed; a normals view showed it in the geometry's own normals.
The root cause (claude/falconnormals): the download stores its normals as custom split normals, which Blender keeps
ENCODED per corner in that corner's auto-normal space; its glTF mesh sits in a crumpled rest (727 of the body's 18,240
corners already > 60 deg off their faces there), and the bind bake (step 5, new_from_object(preserve_all_data_layers)
at frame 48) re-decodes every corner in its POSED space: 1,060 corners > 60 deg off. claude/smallfix2 first repaired
them at load (viewer/falconGym/normalRepair.js); the asset fix (falconV2b.py fix_normals, falconV2far.mjs farNormals)
retired that repair. The trust angle is 45, not 60: at 60 one back vertex 53 deg off a face turned toward the camera
still faced away from it. The same normals also feed the build's plumage paint (the peregrine hood / upperparts masks,
the juvenile's upper / under split read on the vertex normals), which the bad normals had misplaced on those texels.
