---
status: provisional
added: 2026-12-03
check: `gamecard` (tools/christmas/gameCardCheck.mjs)
---
**Rule.** Every loading picture shows the season the city will start in, in every place it is shown: the boot cover's
three stills (viewer/index.html: Saint-Job, the observatory, the town hall), the play loader's rotation (police game,
Go to, map teleports) and the game cards (rule game-card-matches-season). Each still has three versions, rendered by
the city (debug/loaderShots.js + tools/loader_stills.py, 1920 x 1080, AVIF + JPG, <= 310 kB): `<name>` (July),
`<name>_xmas` (the Christmas season, dry start), `<name>_snow` (the snow schedule's start). ONE answer: the play loader
asks viewer/loader/seasonCard.js (seasonMode + snowSchedule, Brussels calendar); the boot cover, which must pick its
files before any module runs (the preload and the `<img>` are fetched while the HTML is parsed), asks a classic inline
script in index.html (`<script id="coverSeason">`, `coverSeasonOf`) that mirrors cardSeason, and the gate runs THAT
text in a sandbox against cardSeason on the go-live calendar's 17 instants + the URL overrides. The HTML holds no
hard-coded still (no `src` / `srcset` / preload naming a file); a plain-cover boot (`?quick=1`, `?loader=0`,
`?loader=flight`) fetches none. `?coverseason=old`: the boot cover's July stills; `?cardseason=old`: the play loader's.

**Why.** The owner chose a winter card on 2026-12-03; claude/wintercard did the falcon game's card only, so every
December boot still opened on a green July Saint-Job, observatory and town hall (the HTML preloaded stjob.avif before
any script), and the police game / Go to / teleports rotated July pictures over a bare-tree, snowy city. A calendar
in the HTML of its own would drift from the city's: the mirror is checked against the city's resolvers instead.
