// THE CITY'S DAY OF THE WEEK (claude/seasoncovers, rule tour-pins-date: one calendar, Brussels). Three-free. Who reads
// it: the pedestrians (viewer/pedestrians/cityPeds.js: weekend crowds, no school run) and the traffic mix
// (viewer/traffic/trafMix.js: bin lorries, delivery rounds, bus headways, the Noctis nights).
//
//   ?weekday=1  a weekday (Wednesday): the visual tour pins it (tools/tour/views*.json common), so the crowds do not
//               follow the date the tour runs on (a Sunday baseline vs a Wednesday run flagged stjob-shops,
//               ham-terrace and lycee-front twice in the week of 2026-11-30)
//   ?weekday=0  a weekend day (Sunday)
//   absent      the BRUSSELS day of the week of `now` (never the visitor's clock: a Tokyo visitor on Friday 20:00
//               Brussels is in Friday), as the Christmas season (viewer/christmas/xmasDate.js)
// (The trams' / trains' timetable day, viewer/tramline.js + viewer/rail/trains.js, stays the real Brussels one: they
//  are off in the quick boots the tour runs.)
import { XMAS_TZ } from "../christmas/xmasDate.js";

let fmt = null;
const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
/** 0 (Sunday) - 6 (Saturday) of `now` in Brussels */
export function brusselsDow(now = new Date()) {
  try {
    fmt ??= new Intl.DateTimeFormat("en-GB", { timeZone: XMAS_TZ, weekday: "short" });
    const d = DOW[fmt.format(now)];
    if (d != null) return d;
  } catch { /* (no time-zone data: the local day) */ }
  return now.getDay();
}

/** { weekday: boolean, dow: 0-6, why } for the URL params and the instant `now` */
export function cityWeekday(params = new URLSearchParams(typeof location !== "undefined" ? location.search : ""), now = new Date()) {
  const q = params.get("weekday");
  if (q === "1") return { weekday: true, dow: 3, why: "?weekday=1 (a Wednesday)" };
  if (q === "0") return { weekday: false, dow: 0, why: "?weekday=0 (a Sunday)" };
  const dow = brusselsDow(now);
  return { weekday: dow >= 1 && dow <= 5, dow, why: "the Brussels day of the week" };
}
