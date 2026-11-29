---
status: provisional
added: 2026-11-29
check: `leaves` (tools/audit/leavesCheck.mjs "trees" rows), `crowns` (tools/audit/crownsCheck.mjs "agree" rows)
---
**Rule.** The leaves agree with the crowns they come from. Falling leaves leave only the crowns near the camera
(features.json trees, with their species: the street-tree inventory / OSM within 4.5 m, else Uccle's mix by a stable
hash; data/leaves/leaf_species.json) and only while the crowns carry leaves: on every day the season mode makes the
city's crowns bare (viewer/seasons/seasonMode.js winter, rule bare-winter-trees; treesStylized.js BARE) nothing falls
and no crown is handed to the falling pool, the ground keeps its old browned litter. On the snow days (rule
snow-schedule) the live snow cover x depth hides the ground leaves, the piles and the far splat (they never lie on the
snow). Conifers (species -1) drop none. (claude/autumncrowns, rule autumn-crowns) In October / November the crowns turn with
the leaves they drop: the same species per crown (one lookup, viewer/leaves/crownSeason.js speciesAt), the same timing
and turn curve per species, the crown's hue the leaves' once turned.

**Why.** December's bare twig crowns over a shower of falling leaves would contradict each other on screen (owner brief
2026-11-29: "make sure the bare winter trees and the leaves agree"); leaves lying on fresh snow on Place Saint-Job's
Christmas market days the same.
