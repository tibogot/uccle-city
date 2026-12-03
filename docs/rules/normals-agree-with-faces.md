---
status: provisional
added: 2026-12-03
check: `falconnormals` (tools/audit/falconNormalsCheck.mjs N1-N4)
---
**Rule.** A shipped skinned model's vertex normals agree with the faces they belong to: no vertex normal more than
60 deg off the area-weighted normal of its own faces (a smooth normal on a 90 deg crease is 45 deg off: allowed). A
Blender step that bakes a mesh into a new pose (new_from_object of an evaluated, deformed mesh) recomputes the normals
it cannot trust instead of carrying the source's custom split normals over. Until an asset is rebuilt, its loader
repairs them once per geometry (viewer/falconGym/normalRepair.js: the welded smooth normal, or the vertex's own faces'
one); `?smallfix2=old` = as shipped.

**Why.** The v2 falcon (models/bird/v2 and v2p, one mesh from tools/blender/falconV2b.py on Hector Bonada's download)
ships 144 body vertices whose normal points away from their faces, 79 of them INTO the body, most in a row across the
back between the wing roots. Under the sun those pixels got no direct light, only the blue sky: the owner saw a
dark-blue band across the falcon's back in the chase camera, in both looks (wider in the glide, where the wing bones
turn the row further). Not a material slot, the env map, the normal map or a shadow: with the colour map, the normal
map, shadows and back faces each turned off the band stayed; a normals view showed it in the geometry's own normals.
The source's custom split normals were carried through falconV2b.py's bind bake (step 5,
new_from_object(preserve_all_data_layers)) onto a frame-48 pose they were not authored for.