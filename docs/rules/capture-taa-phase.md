---
status: provisional
added: 2026-12-03
check: `tourphase` (tools/tour/tourPhaseCheck.mjs: the pinned capture over a fake 16-phase city with a crownpin=old self-test, the real sources' one cycle and wiring)
---
**Rule.** A capture that is compared with another (the visual tour, a quick shot's before / after, a perf A/B picture)
is taken on ONE fixed phase of the TAA's frame cycle: the city loop is paused, stepped with a fixed dt for at least two
cycles until the next frame is phase 0, and that frame is rendered and read in one task (debug/tourPhase.js
`capturePinned`). The jitter and every per-frame dither phase step on the one `TAA_CYCLE` of viewer/upscale.js; a new
per-frame pattern (a noise phase, a stochastic coverage, a blue-noise index) takes its index from that cycle, never
from its own counter or the clock. `?crownpin=old` on debug/tour.html = the capture before (any phase).

**Why.** The Christmas tour flagged coghen-blocks, orange-villas, defre-villas and stjob-railbridge against the same
build (0.03-1 %, the bare winter crowns only). The city renders through the TAAU even at quality=native: the camera
jitter (Halton, 16 frames) and the alpha cards' stochastic coverage (ditherNoise) move every frame, so a still view's
picture is a loop of 16 frames. Thin twigs are sub-pixel detail everywhere: two consecutive frames of coghen-blocks
differ by 0.2 % of the pixels (over 24/255), frames 16 apart by 0. The tour captured whatever frame its settle ended on,
which follows the boot's length. Pinned, five captures of one page after 30-41 extra frames differed by 0-0.001 %;
the old capture by 0.49-0.67 %.
