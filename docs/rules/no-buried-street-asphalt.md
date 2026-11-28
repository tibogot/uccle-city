---
status: provisional
added: 2026-11-28
check: `streetslivers` (tools/audit/streetSliverCheck.mjs N: flat asphalt needles within 0.6 m of a sidewalk's back edge: 4,685 -> 1,473, the new ceiling)
---
**Rule.** The engine's asphalt overlay (viewer/surfaces.js buildSurfaceRoads, the mapped-road branch) is drawn only where
it can be seen: each engine triangle, clipped to the outer street edges and split at the measured kerbs (opts.lineClip,
the default), drops every part lying wholly on a sidewalk or a dropped kerb (its centre and every corner pulled 10 % in: a piece the
kerb split did not cut, where no kerb is measured between a tram roadway and its sidewalk (E2, Av. Brugmann), spans
both and stays: dropping it opened the tram road's overlay, moverground tram 259 -> 272) (not a median or square: the tour's churchill-blocks roundabout median
showed its setts once the asphalt over it went, so those keep it). Those parts used to be
drawn LIFT over the street height field, 12 cm under the raised surface, so nothing could see them; the raised top and
its kerb face cover the spot. `stats.underRaisedDropped` counts them per tile. `?roadlines=old` (no kerb split) keeps the
old behaviour.

**Why.** Row streetslivers (claude/reality2) counted 4,685 flat asphalt needles (> 1.5 m long, < 6 cm wide) along the
sidewalks' back edges. They were not slivers of the UrbIS polygons: they were the engine road strips' triangles, which
reach over the sidewalk, clipped against the many short segments of the back edge (clipHalf per segment) and fanned
from one corner into long thin wedges, all buried 12 cm under the sidewalk (probed on E7: 293 of 410 had paving over
them at every sample). Dead geometry (the tile meshes lose about 3 % of their triangles), at the place a reviewer then looked for the light
line; whether the light line itself came from them is not proven (they could not be seen). Still counted (1,473): engine
pieces on the ROADWAY side of a kerb clip where the sidewalk is under 0.6 m wide (flat, coplanar with the road), and
pieces of the measured base's 6 m grid cells clipped at a sidewalk edge with no paving over them (E6 (-748, 920): a
separate class for a later job).
