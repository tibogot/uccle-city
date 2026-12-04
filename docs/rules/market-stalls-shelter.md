---
status: provisional
added: 2026-12-04
check: `xmas3` (tools/audit/xmas3Check.mjs M1)
---
**Rule.** A temporary market stall (the Christmas chalets, viewer/christmas/xmasCity.js `xmas chalet lod<k> <slot>`) is
baked into the weather's overhead map as SHELTER, like street furniture and bus shelters (viewer/weather/cityWeather.js
`STALL_RE`): the snow runs on to its walls, thinner under its shutter. Only its roof (roof_felt, snow_fake) stays solid,
so the snow layer still lies on it. `?xmas3=old`: the whole chalet solid.

**Why.** Baked as solid, a chalet's propped shutter (2.2 m up, 1.1 m out) and roof edges read as eaves: the ground under
them got 0.17 exposure and the snow layer stopped at their outline, so a hard-edged strip of bare cobbles lay along every
chalet front and round its foot on the snow days (Place Saint-Job, day 356; xmasfix shot chalet-356-wide-after).
