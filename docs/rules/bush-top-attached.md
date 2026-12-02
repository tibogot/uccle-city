---
status: provisional
added: 2026-12-02
check: `bushtop` (tools/audit/bushTopCheck.mjs: joined, neck, wind, old-fails)
---
**Rule.** A bush is one piece from every side, at every LOD and through the whole card morph. Every leaf card of a
bush shape (viewer/plants/bushes.js, built by the vendor's own builder as the city builds it) reaches the bush's foot
through cards that touch (a camera-facing card covers its sphere, centre +- 0.7 x its half size, from any view, so the
union of those spheres is the silhouette); seen from 8 sides, the silhouette under a top clump is never narrower than
half the top clump's width. A top clump is joined to the core by neck clumps on the axis (bushes.js topNeck: no random
draw, so the other clumps keep their cards). The bushes' wind reads no camera input (one offset per card from its
centre, its foot and the time) and stays a lean, not a throw. A new shape, a card count or a card-size change is
checked by the same rows. `?bushtop=old` = the shapes of before.

**Why.** The owner (2026-11-29/30) saw a green blob "moving, doing some psychedelic movement" in the police and falcon
games. The tall shapes (laurel's clipped-tall, tall, the box ball's round-fine) put the top clump on the axis above a
ring of clumps pushed to the crown's rim, whose cards lean OUTWARD (vendor buildTree): over the core the axis was
empty. The top clump was a lighter ball (its cards at the crown's top colour and lit through) on a thin neck at LOD 0
(silhouette 0.08-0.30 x its width) and DETACHED at LOD 1 (width 0). The card morph, 26-40 m from the view camera,
shrinks the LOD-0-only cards that made the neck, so driving or flying past, the ball came loose, floated over the bush
and changed shape. The bushes gate checked the foot and the top height, never that a crown is one piece; the means it
compared do not see a gap.

**Check.** Gate row `bushtop`: the 8 shapes at LOD 0 (morph t1 0, 0.25, 0.5, 0.75, 0.95) and LOD 1 (t1 1): no card
not joined to the foot (a card shrunk below half its size may bridge but need not be joined), the narrowest silhouette
under a top >= 0.5 x its width; the sway graph without camera / view / instance-index inputs, its lean at a 20 m/s
gust <= 35 % of the height; the same rows on `?bushtop=old` (a child process) must fail.
