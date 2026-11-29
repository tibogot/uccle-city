---
status: provisional
added: 2026-11-28
check: `readywait` (tools/tour/readyWaitCheck.mjs)
---
**Rule.** A build wait in a check (the quick boot's ready signal, the tour, a gate's browser step) never decides on one fixed time limit alone. Past its base limit it goes on only while the build still progresses (a tile landed, a compile job, a fade, an async pipeline or a missing landmark finished within the last 20 s), up to a hard cap; it reports which of the three it was: built (and `slow` when past the base limit), `stuck` (no progress for the stall window: a real fault, failing at the base limit as before) or `cap` (still progressing at the cap: an overloaded machine). The outer wait of a page that drives it (debug/tour.js `readyLimitMs`) is longer than the inner cap.

**Why.** On 2026-11-28 the tour's far-300m view came back "not fully built" twice while a merge gate ran in parallel: its quick boot took 117 s (66 s on a quiet machine), every tile was still landing and none was stuck, but `viewer/quick.js` gave up at a fixed 90 s and the tour read it as a build fault. Two tour rounds went into a false alarm.
