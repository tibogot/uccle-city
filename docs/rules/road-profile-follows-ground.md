---
status: provisional
added: 2026-12-04
check: `roadbumps` (tools/audit/roadBumpsCheck.mjs: Rue du Repos F5 / F6 against the DTM, the default 6 m street cell under its no-regression ceilings and the detector still finding the owner's bumps; the opt-in 3 m cell ?roadcell=1 better; the census tools/audit/census/roadBumps.mjs on F5 F6 G4 E8 G7: default <= 52 places, ?roadcell=1 <= 38)
---
**Rule.** Where a car drives, the drawn road follows the real street's long profile: along every driven OSM centre line
(not footways / paths / steps / tracks, not bridges / tunnels) the drawn asphalt has no hump, dip or step the DTM does
not have (tools/audit/census/roadBumps.mjs: second difference over 1 m / 2 m > 5 cm and > 4 cm off the DTM's, or a
> 6 cm step per 0.5 m). A real hump (OSM traffic_calming=hump / table) is modelled as such, never left to the height
field. The street height field's grid (viewer/surfaces.js CELL) must be fine enough for a narrow street on a cross
slope: 3 m clears the ripple; the 6 m default still has it, so no change may add places (gate ceilings), and the 3 m cell
(?roadcell=1, jointFit's weights scaled by (CELL / 6)^2) is the fix to make default once its open points are closed.

**Why.** Owner 2026-11-18: "Rue du Repos (and others): weird sharp bumps in the road". Profiled against the DTM: on Rue
du Repos (F5 / F6) the drawn road sat 0.13-0.53 m over the DTM and rippled 7-14 cm with a 6 m period; OSM has no traffic
calming there (460 traffic_calming features in Uccle, none on it). Cause: the 6 m piecewise-planar street field, fitted to
every street sample round a corner (both levelled sidewalks of a narrow street on a cross slope, the gutter), puts its
corners where the sidewalks want them; the centre line crosses the half-cells' creases and bends at each one. Tried in
the 6 m field (census 2026-12-04): the centre lines' smoothed DTM as heavy samples, a bend penalty along them, a looser
corner clamp: road places 445 -> 398 city-wide but the ripple moved to the sidewalks (saw-tooth 329 -> 352, gate
failed). The 3 m cell: road-bump places 51 -> 35 on F5 F6 G4 E8 G7 (Rue du Repos worst 14 -> 9 cm), saw-tooth 329 -> 228
city-wide (sidewalk 77 -> 28, road 119 -> 77); open before it is default: ground tilt groups 610 -> 1070 and roadTilt
284 -> 385 (finer triangles: areas 3,624 -> 3,494 and 6,665 -> 6,210 m2), (bareBank area 1,304 -> 1,880 m2 was the census's per-triangle probe: stepped along the wall it is 2,457 -> 2,338 m2), the tilted groups real (sidewalk back corners lifted toward the bank behind, e.g. Av. de la Pinede 4: 21 -> 30 cm; groups >= 5 m2 fewer: 197 -> 138), a gate without
steps (Av. Hellevelt 15, E6) and a 3 m2 hole (Av. Bourgmestre Jean Herinckx 20, F2), +29 % road triangles city-wide (6.47 M -> 8.36 M; F6 73k ->
98k) to GPU-time. City census, default 6 m: 445 places over 262 km (engine 283, grid 101, kerb 42, data 19).
