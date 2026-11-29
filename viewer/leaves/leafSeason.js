// THE LEAVES' CALENDAR (claude/leaves, docs/LEAVES.md, rule autumn-leaves): ONE resolver, three-free, for the falling
// leaves, the ground leaves, the piles and the ground shader's far splat. On by default from 1 October to 31 December
// on the BRUSSELS calendar (rule xmas-season-date: never the visitor's clock); ?leaves=0 off, ?leaves=1 on (outside the
// season: the day pinned by ?day=, else 1 November). A pinned ?day= (the tours, the dev panel's day slider) decides.
//
// It agrees with the trees (rule leaves-agree-trees): the city's crowns are bare exactly while the season mode is winter
// (viewer/seasons/seasonMode.js; treesStylized.js BARE): then NOTHING falls (fall = 0) and the ground keeps December's
// old, browned litter; on the snow days (15-26 Dec, viewer/seasons/snowSchedule.js) the live snow cover hides the ground
// leaves (cityLeaves.js reads the weather each frame: uHide).
import { seasonMode, yearDay } from "../seasons/seasonMode.js";
import { brusselsDate } from "../christmas/xmasDate.js";

export const LEAF_FIRST = yearDay({ month: 9, day: 1 });       // 274: 1 October
export const LEAF_LAST = 365;                                  // 31 December
export const FORCED_DAY = yearDay({ month: 10, day: 1 });     // 305: ?leaves=1 outside the season

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** the curves of a day of the year (pure; Brussels phenology, docs/WEATHER_RESEARCH.md 5: colour from late September,
 *  peak late October, leaves down through November, bare in December). bare: the city's crowns are bare (winter mode) */
export function leafCurves(day, bare = false) {
  // the share of the leaves that has turned (the falling and the fresh ground leaves' colour)
  const autumn = sm(262, 306, day);
  // leaves coming down: from early October, most in the second half of October / the first half of November
  const fall = bare ? 0 : Math.max(0, sm(272, 292, day) - sm(326, 345, day));
  // on the ground: builds up from October, stays (swept streets, full parks) through December
  const litter = sm(276, 312, day) * (1 - 0.35 * sm(340, 365, day));
  // how old the ground litter is (0 fresh .. 1 brown, dried, broken): browns through November / December
  const age = 0.9 * sm(285, 365, day);
  return { autumn, fall, litter, age };
}

/** { on, day, why, autumn, fall, litter, age, bare } for the URL params and the instant `now` */
export function leavesMode(params = new URLSearchParams(typeof location !== "undefined" ? location.search : ""), now = new Date()) {
  const q = params.get("leaves");
  const pinned = params.has("day") && isFinite(+params.get("day")) ? Math.min(365, Math.max(1, Math.round(+params.get("day")))) : null;
  const S = seasonMode(params, now);
  // the date the leaves live on: a pinned day, else the BRUSSELS day of the year (not the season mode's July day 200)
  const real = yearDay(brusselsDate(now));
  let day = pinned ?? real, on, why;
  const inSeason = (d) => d >= LEAF_FIRST && d <= LEAF_LAST;
  if (q === "0") { on = false; why = "?leaves=0"; }
  else if (q === "1") { on = true; why = "?leaves=1"; if (!inSeason(day) && pinned == null) day = FORCED_DAY; }
  else { on = inSeason(day); why = on ? `day ${day}: the leaves' season (1 Oct - 31 Dec, Brussels)` : `day ${day}: outside the leaves' season`; }
  // the season mode's winter (bare crowns) wins over a forced leafy day: nothing falls from a bare tree
  const bare = S.winter && params.get("baretrees") !== "0";
  return { on, day, why, bare, ...leafCurves(day, bare) };
}

/** the page's calendar (read once at boot) */
export const LEAVES = typeof location !== "undefined" ? leavesMode() : leavesMode(new URLSearchParams(""));
