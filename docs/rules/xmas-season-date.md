---
status: provisional
added: 2026-11-26
check: `xmastest` (tools/christmas/xmasTest.mjs: the date switch rows, instants in UTC round the Brussels midnights) + `xmasgolive` (tools/christmas/goLiveCheck.mjs: every date-driven part on one instant, the visitor's clock poisoned)
---
**Rule.** A date-driven layer of the commune (the Christmas layer: 1 December - 6 January) follows the BRUSSELS
calendar (Europe/Brussels through Intl, viewer/christmas/xmasDate.js `brusselsDate`), not the visitor's clock;
`?xmas=1` / `?xmas=0` force it, a simulated `?day=` (day of the year) decides when given. One function
(`xmasActive`) for every part of the layer (main.js, the December windows, the city code). The tests use UTC instants
on both sides of the Brussels midnights, so they hold on a machine in any time zone.

**Why.** `xmasActive` read the visitor's LOCAL date (`getMonth` / `getDate`): a player in Montreal would see the square
switch on six hours after Uccle, one in Tokyo on 30 November. The tests built their dates in the machine's local time,
so they could never see it (and would have failed on a machine east of Brussels at midnight dates).

**Go-live (claude/xmaslive, 2026-11-28).** ONE calendar: every part of the city that depends on the date asks a
resolver of viewer/seasons/ or viewer/christmas/xmasDate.js, never `new Date().getMonth()`: the layer (`xmasActive`),
the December windows (`xmasWinOn`), the season (`seasonMode`), the start weather (`snowSchedule`), and the month the
people dress for and the birds sing in (`calendarMonth`: the season's day in winter or under a pinned `?day=`, else the
Brussels month). Why: the people's clothes (viewer/pedestrians/cityPeds.js) and the birds (viewer/audio/citySound.js)
read the visitor's local month, so `?day=350` / `?xmas=1` in another month dressed the Christmas square for that month,
and a visitor east of Brussels on 30 November got December's people before the square switched on. Check `xmasgolive`:
the go-live calendar (30 Nov - 7 Jan, noon / 20:00 / the Brussels midnights) gives the same answers for all parts with
Date's local getters poisoned to Tokyo, Montreal and UTC, and no viewer file outside the resolvers calls getMonth /
getDate.
