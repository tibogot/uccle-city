// THE PLAY LOADER'S SEASONAL CARD (claude/wintercard, owner 2026-12-03: "switch to a winter card"; rule
// game-card-matches-season). The falcon game's card is Place Saint-Job; the July (green) picture under a December
// game with the Christmas tree and, from 15 Dec, the snow was a mismatch. Three-free: the SAME resolvers the city
// boots with decide (one calendar, Brussels: rule xmas-season-date), so the card shows what the game will render:
//
//   summer (seasonMode: outside the Christmas season)                  -> stjob       (July, golden hour)
//   winter, the start weather dry (1-14 Dec, 27 Dec - 6 Jan, ?wx=clear) -> stjob_xmas  (bare trees, the fir + garlands)
//   winter, the start weather snowy (snowSchedule 15-26 Dec, or ?wx=snow_cover / snowfall) -> stjob_snow (+ snow cover)
//
// ?day= / ?xmas= / ?season= / ?wx= / ?snowsched=old / ?weather=old are respected because the resolvers read them.
// (claude/seasoncovers, rule cover-matches-season) EVERY still has its seasonal versions: Saint-Job, the observatory and
// the town hall, for the play loader (a game start, "Go to", a map teleport: this module) and the boot cover
// (viewer/index.html's inline coverSeason script, the same table before any module runs: gate row gamecard runs it
// against cardSeason). ?cardseason=old: the play loader's July stills always, as before; ?coverseason=old: the boot
// cover's.
import { seasonMode } from "../seasons/seasonMode.js";
import { snowSchedule } from "../seasons/snowSchedule.js";

/** the stills with seasonal versions: { summer, xmas (winter, dry), snow (winter, snow cover) } */
export const SEASON_STILLS = {
  stjob: { summer: "stjob", xmas: "stjob_xmas", snow: "stjob_snow" },
  observatory: { summer: "observatory", xmas: "observatory_xmas", snow: "observatory_snow" },
  townhall: { summer: "townhall", xmas: "townhall_xmas", snow: "townhall_snow" },
};
const SNOW_WX = ["snow_cover", "snow cover", "snowfall"];

/** "summer" | "xmas" | "snow": the look the city will start with for these URL params at the instant `now` */
export function cardSeason(params = new URLSearchParams(typeof location !== "undefined" ? location.search : ""), now = new Date()) {
  const S = seasonMode(params, now);
  if (!S.winter) return "summer";
  const wx = params.get("wx");
  if (wx != null) return params.get("weather") !== "old" && SNOW_WX.includes(wx) ? "snow" : "xmas";
  return snowSchedule(params, now).on ? "snow" : "xmas";
}

/** the still file (no extension) to show for `name` */
export function cardStill(name, params = new URLSearchParams(typeof location !== "undefined" ? location.search : ""), now = new Date()) {
  const v = SEASON_STILLS[name];
  if (!v || params.get("cardseason") === "old") return name;
  return v[cardSeason(params, now)];
}
