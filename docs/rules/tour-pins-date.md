---
status: provisional
added: 2026-12-03
check: `tourpins` (tools/tour/tourPins.mjs: the pins, `peds=0`, the switch the city reads, self-tests)
---
**Rule.** A tour view (tools/tour/views*.json) never depends on the date, the day of the week or the clock the tour
runs at. Every view URL (common + the view's q, as debug/tour.js builds it) pins: `day` (the day of the year: the sun,
the leaves, the crowns, the clothes' month; 200 for the summer tours, 355 + `snowsched=old` for the Christmas tour),
`xmas`, `weekday=1` (the crowds and the traffic mix: a Wednesday), `pedhour` (the crowds' hour: 17, 23 on night views,
18 at twilight; a quick boot has no tram clock, so the crowd read the visitor's clock), `time`, `still`, and
`peds=0` (claude/tourpeds: no city crowd in the tour at all; the crowd keeps its own gate rows `pedsgraph`, `pedssim`). The city's
date-driven systems read ONE calendar (Brussels): the day of the week through viewer/seasons/cityWeekday.js
(`?weekday=`, else the Brussels day: the pedestrians and the traffic mix; before, the visitor's local day). The gate
resolves every URL with the city's own resolvers over 29 instants (the year, the week, the clock): one answer.
Not pinned, on purpose (off in the tour's quick boots or not date-driven): the trams' / trains' timetable day + clock,
the weather (off in quick mode; the snow schedule off under xmas=0 / snowsched=old), the traffic lights' cycle, sound.

**Why.** A Sunday baseline vs a Wednesday run flagged stjob-shops, ham-terrace and lycee-front twice in the week of
2026-11-30 (the crowds' weekend density: cityPeds read the visitor's `getDay()`); the crowds' hour followed the clock
the tour ran at, the clothes followed the real month (December coats vs a July baseline), and the Christmas tour's
leaves, sun day and snow followed the real date once the season began. With the date pinned, 6-8 of 22 views still
flagged on every run, every diff a PEDESTRIAN somewhere else: the crowd is seeded but steps on the frame time and
spawns as tiles land, so where each person stands at the capture follows the boot's length (claude/tourpeds: `peds=0`).
