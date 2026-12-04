# Visual regression tour (run before every merge)

WHY: a merge hollowed out whole rows of buildings across the city (the wall repair's walls wound inward, culled:
`claude/holes`, docs/HOLES.md) and nobody saw it, because the merge checks looked at one spot. The tour boots ~20 fixed
viewpoints spread over Uccle, captures each one with deterministic settings, and compares them with a baseline taken
on `claude/foundation`. Anything that changes the picture shows up as a flagged view with a diff image.

Files (in git): `tools/tour/views.json` (the views + thresholds), `debug/tour.html` + `debug/tour.js` (the page that
runs the tour in ONE page load), `tools/tour/serve.mjs` (static server + saves the images), `tools/tour/compare.mjs`
(+ `png.mjs`). serve.mjs serves debug/tour.html, debug/tour.js and every tools/tour/views*.json from ITS repo whatever
`--root` is, so a baseline of another checkout runs today's views and pins. Images go to `.tour/<run>/` (git-ignored), never into git.

## When the tour runs (owner, 2026-11-28)

- **Per branch, before its merge**, only for a change that touches the city: city data or the pipeline, roads,
  buildings, the ground, lighting, weather, shared shaders or the renderer, the tile worker (anything
  `viewer/tileWorker.js` imports).
- **Lab, character and HUD-only changes skip it.** They get ONE batched tour on main afterwards (a full tour of
  `claude/foundation` with them merged, against the latest baseline), not one each.
- When in doubt (a shared module both sides import), run it.

## The views (`tools/tour/views.json`)

Each view is a quick boot (docs/QUICKTEST.md: `?quick=1&place=..` or `&at=x,z,h&look=x,z,h&radius=..`) with the common
switches `quality=native&rscale=1&dynres=0` (full resolution, no dynamic resolution), `still=1` (below), `time=golden`
unless the view says otherwise, no traffic / birds / weather / trams (quick mode's defaults) unless the view needs them.

| id | covers |
|---|---|
| stjob-shops | Place Saint-Job shop fronts, the corner block (557601, hollow in the bug) |
| stjob-60m | Saint-Job from 60 m: roofs, church, square, gardens |
| ham-terrace | Rue du Ham, ordinary terraced street |
| vanderkindere-terrace | Rue Vanderkindere, 1920s-30s red-brick fronts, oriels, shops (midday) |
| brugmann-maisons | Avenue Brugmann townhouses |
| coghen-blocks | Avenue Coghen red-brick blocks with long balconies |
| churchill-blocks | Avenue Churchill apartment blocks (midday) |
| f3-loggia-blocks | F3 block 538418 from 25 m (loggia fronts: the hollow-front case) |
| orange-villas | Avenue du Prince d'Orange villas, hedges, gardens, piers (midday) |
| defre-villas | Avenue De Fré villas behind garden walls / piers |
| waterloo-fortjaco | Chaussée de Waterloo shops at Fort-Jaco |
| vivier-bridge | Chaussée de Waterloo over the railway at Vivier d'Oie, from 30 m |
| stjob-station | Saint-Job station: the road deck over the platforms, tram stop |
| stjob-railbridge | the Saint-Job hero rail bridge, from 28 m |
| stpierre-parvis | Parvis Saint-Pierre setts + the church (landmark, cobbles) |
| cortenbosch-lane | Cortenbosch herringbone lane, 1990s houses, painted words |
| lycee-front | Lycée Français front (curtain wall, railings) |
| police-station | the police station from 30 m (the `police` place puts the camera inside a house) |
| wolvendael-park | Parc de Wolvendael from 70 m |
| far-300m | from 300 m: far ring tiles (`far=2`), impostors |
| night-vanderkindere | Rue Vanderkindere shops at night (`time=night`) |
| traffic-alsemberg | Chaussée d'Alsemberg with traffic + parked cars (looser thresholds: moving cars) |

Add a view: one entry `{ id, what, q: { ...URL switches }, tol? }`. Take a new baseline afterwards (below).

## Determinism

- `?xmas=0` in the common switches (claude/christmas): the Christmas layer is date-driven (1 Dec - 6 Jan); without it
  every view at Saint-Job / Saint-Pierre / the shopping streets would change on 1 December. The layer has its own run:
  `debug/tour.html?run=<name>&views=/tools/tour/views_xmas.json` (the same views with `?xmas=1`).

- **The date is pinned** (claude/seasoncovers, rule tour-pins-date, gate row `tourpins`): a tour must not depend on the
  day, the weekday or the clock it runs at (a Sunday baseline vs a Wednesday run flagged stjob-shops, ham-terrace and
  lycee-front twice in the week of 2026-11-30: the crowds' weekend density). Every views*.json `common` carries:

  | switch | value | what it pins |
  |---|---|---|
  | `day` | 200 (views_xmas: 355 + `snowsched=old`) | the day of the year: the sun, the leaves, the crowns, the clothes' month (calendarMonth); the Christmas tour's forced 21 Dec look, dry, whatever the real date (before: the real day once the season began, the leaves of December, snow from 15 Dec) |
  | `xmas` | 0 (views_xmas: 1) | the Christmas layer |
  | `weekday` | 1 (a Wednesday) | the crowds (cityPeds) and the traffic mix (trafMix), both through viewer/seasons/cityWeekday.js |
  | `pedhour` | 17 (night views 23, twilight 18) | the crowds' hour (a quick boot has no tram clock: the crowds read the visitor's clock) |
  | `time` | golden (per view: midday / night / twilight) | the sun |
  | `still` | 1 | the clouds, the parked-car pull-outs (below) |
  | `peds` | 0 | no city crowd (claude/tourpeds): the crowd is seeded, but it steps on the frame time and spawns as tiles land, so where each person stood at the capture followed the boot's length: 6-8 of 22 views flagged on every run, every diff a pedestrian. The crowd keeps its own gate rows `pedsgraph` (the walk graph) and `pedssim` (the city sim headless: density, crossings, no alloc); `weekday` / `pedhour` stay pinned for a view that turns it back on |

  NOT pinned (off in the tour's quick boots, or not date-driven): the trams' / trains' timetable day and clock (trams
  off unless `&with=`; `?clock=` exists), the weather (off in quick mode; the snow schedule off under `xmas=0` /
  `snowsched=old`), the traffic lights' cycle (performance.now), the city sound (muted). The gate row resolves every
  view URL with the city's own resolvers on 29 instants (the year, the week, the clock) and wants one answer.
- `?still=1` (viewer/lighting.js): the clouds, cirrus and volumetric fog do not drift (Firmament's wind 0 from the
  first frame). Without it the cloud field and its shadows depend on how long the boot took.
  It also sets the traffic sim's parking rate to 0 (viewer/traffic/trafficSim.js `parkRateFor`, claude/deckrail): no
  random parked-car pull-outs / reverse-ins. The sim pulls out a VISIBLE parked car 20-150 m from the orbit target now
  and then, so whether a car in view was still parked at the capture depended on the boot's length (traffic-alsemberg's
  van at the left kerb: missing in mdraw / xmasfir / falconstutter / curvedroads / collisions / lycee, present in the
  others). Normal play (no `still=1`) is unchanged. Check: gate row `tourdet` (tools/tour/tourDeterminism.mjs).
- The tour holds three's TSL clock (`renderer._nodes.nodeFrame.time`) at a fixed value before settling: tree wind,
  water, flags give the same frame whatever the boot length.
- **The capture lands on ONE phase of the TAA cycle** (claude/treeround, rule capture-taa-phase, gate row `tourphase`,
  debug/tourPhase.js): the city renders through the TAAU even at `quality=native`, so the camera jitter (Halton, 16
  frames) and the alpha cards' stochastic coverage (ditherNoise) move every frame and a still view is a loop of 16
  pictures. Thin detail shows it: in the Christmas tour's bare winter crowns two consecutive frames differ by ~0.2 % of
  the pixels, frames 16 apart by 0, and the tour captured whatever frame its settle ended on (it follows the boot), so
  coghen-blocks / orange-villas / defre-villas / stjob-railbridge flagged against the same build (0.03-1 %). Now
  `capture()` pauses the city loop, steps it (fixed dt, `viewer.step`) at least two cycles until the next frame is
  phase 0 (`viewer.upscale().phase()`), renders that frame and reads it in one task, then resumes. run.json `pin` says
  per view whether it was pinned (an older checkout without `viewer.upscale` keeps the old capture, said in the
  status). `debug/tour.html?...&crownpin=old` = the capture before. debug/quick.js `shot(.., { data: true })` uses
  the same capture (`{ phase: false }` = any phase).
  Measured (claude/treeround, 2026-12-03): the Christmas tour twice on the branch, `treeround_1203_xmas_a` vs
  `treeround_1203_xmas_b`: **0 of 27 flagged** (pixels <= 0.01 % outside traffic-alsemberg's 0.06 %, worst cell 1.1 %;
  the four crown views 0-0.4 %). Against the old `foundation_4be45587_xmas_nopeds` (any-phase captures) both runs flag
  the SAME 5 views with the same numbers (stjob-shops 0.58-0.60 %, coghen-blocks 0.54-0.55, orange-villas 0.94-0.95,
  defre-villas 0.74, stjob-railbridge 0.58-0.59 %: every diff in the bare crowns, the Christmas tree and a number
  plate): the baseline's phase, not a change. **Take new baselines** (both tours) after this merge. Summer tour
  `treeround_1203` vs `foundation_4be45587_nopeds`: 0 of 22 flagged.
- Build wait (rule ready-wait-adaptive, viewer/readyWait.js): each view waits for the quick boot's ready signal.
  Its base limit is 90 s after the cover; past it the wait goes on ONLY while the build still progresses (a tile
  landed, a compile job / fade / async pipeline / missing landmark finished within the last 20 s), up to a 240 s cap.
  The view then reads "ok", "ok (SLOW: built in N s ...)" (a loaded machine: not a flag, compare.mjs notes it), or
  "NOT fully built" with the reason: **STUCK** (no progress for 20 s: a real fault, flagged, and failing at the base
  limit as before) or **cap** (still progressing at 240 s: the machine is overloaded, re-run the view when it is quiet).
  The tour's own outer limit (`readyLimitMs` 330 s) is over the cap. Why: far-300m came back "not fully built" twice
  on 2026-11-28 while a merge gate ran in parallel (boot 117 s, 66 s on a quiet machine, every tile still landing).
  Check: gate row `readywait`.
- Settle: at least `minFrames` frames and `minMs`, until the eye adaptation is converged (exposure within 0.4 % of its
  target for 10 frames), at most `maxMs`. Then `renderFrame()` + `drawImage` in one task (as debug/quick.js `shot()`),
  scaled to views.json `size` (1280 x 720) whatever the devicePixelRatio.
- Fixed CSS size of the city frame (an iframe of 1280 x 720, scaled to fit the window), one Chrome tab, same machine.
  compare.mjs warns when the two runs' devicePixelRatio or GPU differ.

## Running it (coordinator, before a merge)

Browser rules: ONE Chrome tab (reuse it), nothing else heavy on the GPU. Server port 8837.

1. **Baseline** (once per foundation commit; reuse it while foundation does not move):
   ```
   node tools/tour/serve.mjs --root C:/Users/tibog/Downloads/uccle-city      (foundation checked out there)
   ```
   open `http://localhost:8837/debug/tour.html?run=foundation` and poll `window.__tour` every 10 s
   (`{ state, i, n, current, results }`; `state` becomes `done` / `done-with-failures`). The server prints every image.
2. **The branch**: run the tour on the MERGE RESULT (foundation + the branch, e.g. a temp worktree where the branch was
   merged without committing, or the branch after merging foundation into it): it must contain the tour (`still=1`)
   or its clouds drift. Stop the server, restart it with `--root <that checkout>`, open
   `.../debug/tour.html?run=<branch>`.
3. **Compare**: `node tools/tour/compare.mjs foundation <branch>` prints the table and exits 1 when a view is flagged.
   Open `.tour/<branch>/_vs_foundation/report.html` and LOOK at every flagged view (baseline | run | diff: changed
   pixels in red, the grid cells over the cell threshold boxed in yellow). A flagged view the branch did not mean to
   change = do not merge. Console errors in a view are flagged too, and so is any request the server answered 404
   during the run (rule boot-no-404: serve.mjs prints each one and writes the run's into run.json `server404`).
4. Only some views: `...tour.html?run=x&only=stjob-shops,far-300m` (`&skip=` too); compare reports the missing ones as
   flagged.

`node tools/audit/mergeGate.mjs` lists this as its manual browser step.

## Thresholds (views.json "thresholds", a view's "tol" overrides)

| metric | what | flag when |
|---|---|---|
| pixel | per-pixel change counts when its largest channel difference is over this (0-255) | (24) |
| pixels | % of the image's pixels changed | > 1.0 % |
| cell | worst cell of a 16 x 9 grid (80 x 80 px): % of its pixels changed: catches LOCAL changes (one hollow front) | > 8 % |
| ssim | mean SSIM of luma over 8 x 8 blocks | < 0.985 |

Per-view: traffic-alsemberg pixels 6 %, cell 40 %, ssim 0.93 (moving cars; measured noise was low, the view rarely
has a car moving at the capture). The global thresholds are ~3x the measured noise (below).

lycee-front is strict again (claude/tourfix, 2026-11-28; it had cell 30 %, "source not found"). Its "lit / dark"
surface was the low brick retaining wall under the railing near (-300, 1150): not lighting, its brick TONE (red-brown
vs sand). The wall's look was hashed from its run's first edge in the list, and a sidewalk change elsewhere in the tile
(claude/kerbs' garden-drive cuts) re-ordered the edges. On one build it never changed (21 foundation runs, the same
colour, worst cell under 3.5 %); it flipped between branches. Now keyed by the run's lowest end point (rule
wall-look-stable-key, row `wallkey`, `?walllook=old` in offline builds). The fix re-keys every retaining wall in the
city once: many walls change tone at that merge (an intended, one-time change; baseline taken after it).

## Updating the baseline after an intended change

After the merge of a branch whose flagged views were checked and meant: take a new baseline on the new foundation
(step 1, `run=foundation`, overwrites the folder), or keep dated ones (`run=foundation-<commit>`) and compare against
the right one. Never "fix" a flagged view by loosening a threshold without saying why in the merge message.

## Measured (2026-11-17, RTX 4050 laptop, one Chrome tab, devicePixelRatio 1, warm caches)

Code: claude/tour at 76c4b064 + the tour commits (= claude/foundation with sharp + carctl merged, plus the tour).

| | |
|---|---|
| whole tour, 22 views | **578 s and 576 s** (9.6 min); views 17-33 s each, far-300m 47 s (the far ring) |
| first run after a worker-bundle change | ~24 min (every tile rebuilt once: views up to 100-150 s); a second run is warm |
| errors | 0 console errors, 22/22 ready, in both baseline runs |
| page memory | 0.4-1.1 GB JS heap, falls back after each view |
| noise between two runs (same code) | pixels 0.01-0.14 %, worst cell 0.2-3.6 % (lycee-front 16.2 %), SSIM 0.9956-0.9992 |

**Current baselines (2026-12-04 evening, claude/tourbase2), pinned TAA phase, no crowd** in
C:/Users/tibog/Downloads/uccle-jobs/tour, both claude/foundation at 68fd5f55 (heros, smallfix2, collide3, nodefix, perf8,
xmas3, crownslow, spawn3 merged since 98125154), served from the main checkout (`node tools/tour/serve.mjs --root
C:/Users/tibog/Downloads/uccle-city --port 8840 --out C:/Users/tibog/Downloads/uccle-jobs/tour`), each run in its own
muted Chrome under browser.lock. Why new ones: heros changed the traffic mix (traffic-alsemberg's worst cell went to
11-20 % against 98125154 from passing cars) and nodefix / collide3 changed the door steps.

| baseline | views | result |
|---|---|---|
| `foundation_68fd5f55_nopeds` | tools/tour/views.json | 22/22 ok, 741 s, no 404, none slow |
| `foundation_68fd5f55_xmas_nopeds` | tools/tour/views_xmas.json | 27/27 ok, 975 s, no 404, none slow |

Against the 98125154 baselines: 0 of 22 / 0 of 27 flagged (traffic-alsemberg worst cell 11.1 % / 7.5 %). Self-check (the
same build, four views run again, `&only=`): `selfcheck_68fd5f55` (coghen-blocks, orange-villas, stjob-railbridge,
traffic-alsemberg) 0 of 4 flagged (pixels 0 %, worst cell 0 %); `selfcheck_68fd5f55_xmas` (coghen-blocks, defre-villas,
stjob-railbridge, traffic-alsemberg) 0 of 4 (pixels <= 0.01 %, worst cell 1.9 % traffic-alsemberg); compare.mjs lists the
views a partial run did not capture as flagged: ignore those. Compare a branch with
`node tools/tour/compare.mjs C:/Users/tibog/Downloads/uccle-jobs/tour/foundation_68fd5f55_nopeds C:/Users/tibog/Downloads/uccle-jobs/tour/<run>`
(the Christmas tour: `... foundation_68fd5f55_xmas_nopeds .../<run> --views tools/tour/views_xmas.json`).

Before: **(2026-12-04, the merge queue), pinned TAA phase, no crowd** in C:/Users/tibog/Downloads/uccle-jobs/tour
(serve with `--out C:/Users/tibog/Downloads/uccle-jobs/tour`), both claude/foundation at 98125154 (treeround + leafz
merged), served from the main checkout (`node tools/tour/serve.mjs --root C:/Users/tibog/Downloads/uccle-city --port 8840`):

| baseline | views | result |
|---|---|---|
| `foundation_98125154_nopeds` | tools/tour/views.json | 22/22 ok, 769 s, no 404 |
| `foundation_98125154_xmas_nopeds` | tools/tour/views_xmas.json | 27/27 ok, 1122 s, no 404 |

Self-check (the same build, the four thin-crown views coghen-blocks, orange-villas, defre-villas, stjob-railbridge run
again): `selfcheck_98125154` 0 of 4 flagged (pixels 0 %, worst cell 0.1 %), `selfcheck_98125154_xmas` 0 of 4 (pixels
<= 0.03 %, worst cell 2.6 % defre-villas). Compare a branch with
`node tools/tour/compare.mjs C:/Users/tibog/Downloads/uccle-jobs/tour/foundation_98125154_nopeds C:/Users/tibog/Downloads/uccle-jobs/tour/<run>`
(the Christmas tour: `... foundation_98125154_xmas_nopeds .../<run> --views tools/tour/views_xmas.json`).

Before: **(2026-12-03, claude/tourpeds), no crowd (`peds=0`)**, both claude/foundation at 4be45587 (falconB2 merged),
served read-only from the main checkout with the tour files (views*.json with `peds=0`) from the tourpeds worktree:

| baseline | views | result |
|---|---|---|
| `foundation_4be45587_nopeds` | tools/tour/views.json | 22/22 ok, 722 s |
| `foundation_4be45587_xmas_nopeds` | tools/tour/views_xmas.json (`&views=/tools/tour/views_xmas.json`) | 27/27 ok, 874 s: the first Christmas-tour baseline (chimney smoke, the Christmas layer) |

Compare a branch with `node tools/tour/compare.mjs C:/Users/tibog/Downloads/uccle-jobs/tour/foundation_4be45587_nopeds C:/Users/tibog/Downloads/uccle-jobs/tour/<run>`
(the Christmas tour: `... foundation_4be45587_xmas_nopeds .../<run> --views tools/tour/views_xmas.json`). Both baseline
run.json files list the 36-37 requests foundation still answered 404 then (rule boot-no-404, fixed by claude/tourpeds):
compare.mjs flags only the RUN's 404s.
claude/tourpeds (merged with foundation 4be45587) against it, twice: `tourpeds_1203a` 22/22 ok in 698 s, **0 of 22
flagged** (worst cell 2.4 % outside traffic-alsemberg, pixels <= 0.16 %, SSIM >= 0.9927), no 404; `tourpeds_1203b` 22/22
ok in 719 s, 1 flagged: traffic-alsemberg (cell 51.4 % > 40), a white car driving down the middle of the street in
the run and not in the baseline: the one view that turns the traffic on (`with=traffic`), whose moving cars depend on
the boot's length the same way the crowd did (seeded, but stepped on the frame time and spawned as tiles land). Not
pinned: a deterministic traffic sim (fixed steps from a fixed start) is not cheap, and turning it off would empty the
view; a flag there whose diff is one moving car is noise (look at it). The other 21 views: worst cell 4.3 %.

Before: **`foundation_c4a27dd4_pinned`** (2026-12-03, claude/seasoncovers, the crowd on) in
C:/Users/tibog/Downloads/uccle-jobs/tour (serve with `--out C:/Users/tibog/Downloads/uccle-jobs/tour`): claude/foundation
at c4a27dd4 (falconB1, wintercard and the bike lab rounds included, which skipped the tour) with the pinned date
(`day=200&weekday=1&pedhour=17`, above), 22/22 views ok in 872 s. Taken on a Thursday: foundation's crowds did not
read `?weekday=` yet, the real day was a weekday too, so it equals the pinned run. Compare a branch with
`node tools/tour/compare.mjs C:/Users/tibog/Downloads/uccle-jobs/tour/foundation_c4a27dd4_pinned C:/Users/tibog/Downloads/uccle-jobs/tour/<run>` (a baseline taken before the pins followed the date).
claude/seasoncovers against it (`seasoncovers_1203`, 22/22 ok, 776 s): 6 views flagged (stjob-shops, churchill-blocks,
orange-villas, defre-villas, waterloo-fortjaco, stjob-station), every changed cell a PEDESTRIAN (other people, other
places) plus a few leaf-edge speckles: the pins fix the crowd's density, not where each person is at the capture (the
crowd is seeded, but it steps on the frame time and spawns as tiles land, so the boot's length moves it). Done since: `peds=0` (claude/tourpeds).

Older: **Baseline**: `.tour/foundation/` and `.tour/foundation-2/` in the claude/tour worktree (C:/Users/tibog/Downloads/uccle-tour);
`node tools/tour/compare.mjs foundation foundation-2` flags 0 of 22. To compare a branch against it, run the server with
`--out C:/Users/tibog/Downloads/uccle-tour/.tour` (or copy the folder): then `node tools/tour/compare.mjs foundation <run>`.
`claude/holes` (the hollow-building fix) should flag stjob-shops and f3-loggia-blocks against it.

Found while building it (fixed in the tour):
- **Determinism**: without `still=1` the clouds drift by the boot's length; without freezing the foliage wind
  (`viewer/foliage/wind.js` `frozen` + `uTime`, done in the settle step) the grass gave 17 % of a cell between runs
  (Cortenbosch); TSL `time` held too. With all three: the table above.
- **Memory**: keeping ANY object of a view's iframe (even the array in `__quickReady.tiles`) kept the whole removed
  iframe alive: 14 GB of JS heap after 22 views, then "Array buffer allocation failed". Everything read from the
  iframe is now copied through JSON. The tour page is never put in the back-forward cache (`no-store` + an unload
  handler): a finished tour in the bfcache held its renderer (15 GB) for 10 minutes after navigating away.
- **Cameras**: the `police` place puts the camera inside a house (the view through its culled walls); the tour's police
  view is from 30 m.
