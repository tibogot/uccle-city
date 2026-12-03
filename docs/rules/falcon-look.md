---
status: provisional
added: 2026-12-03
check: `falconlook` (tools/falconLookTest.mjs: the shipped glb's rig / clips / slots / budget against the approved v2, its plumage read from the KTX2 texels and its silhouette from the skinned poses in Node; self-tests: the approved v2 fails the look checks, a glb without Stoop fails the clip check)
---
**Rule.** The player's falcon reads as a PEREGRINE at chase-cam distance and close up, never as a pigeon. The look is
scripted in `tools/blender/falconV2b.py --look peregrine` (default; `--look old` rebuilds the approved v2) on the same
mesh, rig, clips, UVs and texture sizes, and ships as `models/bird/v2p/` (`?falconlook=old`: `models/bird/v2/`).

- **The plumage** (painted on the model's own UVs from the download's pixels, the texture's detail kept): a BLACK hood
  (crown luminance < 0.20) down to just under the eye; a thick tapering MALAR stripe beside a white cheek patch on both
  cheeks alike; a white throat and upper breast; the upperparts dark SLATE blue-grey (mantle 0.18-0.45, a pigeon's grey
  is ~0.58), the rump only a little paler (a pale rump in the chase cam reads as a feral pigeon's); the primaries
  blackish, the tail barred with a darker band; the yellow cere, eye ring and feet kept. The juvenile (the alpha flock)
  the same face in browns (dark-brown hood and malar, buff cheek).
- **The face is read on the PERCH** (frame 1, the head straight over the body), in the head bone's frame there. The
  bind is the idle's frame 48 with the head turned: cheek vertices skinned partly to the neck lay skewed in the head's
  frame, and the first paint put the malar on one cheek only (the other a broad dark patch).
- **The silhouette**: perched, the folded wing tips reach near the tail's tip (<= 3.5 cm short; the tail's free part is
  squeezed 4 cm toward its base, `TAIL_CUT`); in the Glide and the Flap the hand's primaries closed to a point
  (`--hand 8,11,9,7` deg per feather bone: the slits between them from below <= 20 cm2, the old 30 cm2 read as
  fingers) and the tail closed (`--tailclose 13`) and lifted 18 deg (a wedge, not a fan; the old tail drooped).
- **The budget**: triangles and texture pixels / bytes within +20 % of the approved v2 (this round: the same 7268
  triangles, 4.26 Mpx, 4.08 vs 4.14 MB). The rig, its joint order, the clips and the material slot names stay those of
  the approved v2 (the far LOD, the plumage variants, the layers and the held prey bind by them).
- **Compare by rendering**: `tools/blender/falconLookSheet.py` renders raw glbs from the same Cycles (OptiX) cameras
  (perched side / front / back / above, face side / front, glide below / above / side, stoop, chase angle) per plumage.

**Why.** Owner feedback on falcon v2: the bird still read like a pigeon. Measured on the approved v2: light saturated
blue-grey upperparts (luminance ~0.58, feral-pigeon grey), the head the same grey (no hood), a faint malar, the tail 5.6
cm past the folded wing tips (a pigeon's long tail spike perched and in the stoop), and in flight a widely fanned,
drooping tail and primaries spread like fingers (30 cm2 of slits from below). A peregrine's field marks are exactly the
opposite: the dark hood and moustache on a white face, dark slate back, long pointed wings reaching the short tail.
