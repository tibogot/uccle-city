---
status: provisional
added: 2026-12-03
check: `gamecard` (tools/christmas/gameCardCheck.mjs)
---
**Rule.** A game's loading card shows the city the game will render: the same season, the same Christmas layer, the
same snow. The card is chosen by the SAME three-free resolvers the city boots with (viewer/loader/seasonCard.js over
seasonMode.js + snowSchedule.js: one calendar, Brussels' date and hour, rule xmas-season-date), never a calendar of its
own, so `?day=` / `?xmas=` / `?season=` / `?wx=` / `?snowsched=old` / `?weather=old` move the card with the city. The
falcon game's card (Place Saint-Job) has three versions, all rendered by the city itself (debug/loaderShots.js +
tools/loader_stills.py: 1920 x 1080, AVIF + JPG, <= ~300 KB): `stjob` (July, golden hour) outside the Christmas season,
`stjob_xmas` in the season when the start weather is dry (1-14 December, 27 December - 6 January: bare trees, the fir,
the market chalets, no snow), `stjob_snow` when the city starts under snow (the schedule's 15-26 December, or a snowy
`?wx=`). A seasonal card is framed so its season reads (the Christmas versions look across the square at the fir; the
July framing has it hidden behind the church's block). When the city's look changes a lot, re-shoot all versions.
`?cardseason=old`: the July card always, as before.

**Why.** The owner (2026-12-03, "switch to a winter card"): the falcon game's loading card was a July (green) picture
of Saint-Job held over a December game with the Christmas tree and, on the snow days, a white city (listed open in
docs/CHRISTMAS.md, the xmaslive review). The Christmas season is not always white (1-14 December and after Boxing Day
are dry), so one winter picture would mismatch half the season: the snow-free card is the one the live site shows on
those days. (claude/seasoncovers: the boot cover's three stills and the play loader's rotation, the observatory and
the town hall, follow the season too: rule cover-matches-season.)
