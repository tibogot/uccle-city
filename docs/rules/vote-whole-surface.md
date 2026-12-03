---
status: provisional
added: 2026-12-03
check: `wxroadedge` (tools/audit/wxRoadEdgeCheck.mjs "seams")
---
**Rule.** A decision about one real-world thing that the tile grid cuts (a measured street surface, a building, a park)
is made once over the WHOLE thing, never per tile from the part a tile holds: a street surface the grid cuts votes its
paving from the evidence of all its pieces summed (tools/surfaceWhole.mjs, written into data/roads/streetVote.json
`bySurface` by tools/build_street_vote.mjs, read by viewer/streetNames.js surfaceVote), so every piece draws the same
paving and the same weather (salting). Every named carriageway surface the grid cuts votes one code in all its tiles;
the table is current with the tiles. `?xmasfix=old` = each piece alone.

**Why.** The Chaussee d'Alsemberg's junction box at Rue Xavier De Bue (UrbIS streetsurface/11433) is cut by the tile
seam at z -500. Each tile voted its piece by the OSM roads inside that piece only: E3 held the sett way, E4 the first
8 m of a 25 m paving_stones way, so E4 drew a triangle of pavers in a sett street. Pavers are salted (roadPaint saltMask
1) and setts hardly (0.15): on the snow days a sharp bare triangle lay in the white road (xmaslive shot
`debue_garlands_d350_day`, 2026-11-28). 6 of the city's 479 cut carriageway surfaces voted apart.
