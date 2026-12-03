// THE TOUR PINS THE DATE (claude/seasoncovers, rule tour-pins-date, gate row `tourpins`, docs/TOUR.md "Determinism").
// Node only. A tour view must look the same whatever day and hour the tour runs: a Sunday baseline vs a Wednesday run
// flagged stjob-shops, ham-terrace and lycee-front twice in the week of 2026-11-30 (the crowds' weekend density).
// For every tools/tour/views*.json, every view's URL (built as debug/tour.js builds it: common + the view's q):
//   (a) carries the pins: day (the day of the year: the season's sun, the leaves, the crowns, the clothes' month),
//       xmas (the Christmas layer), weekday (the crowds + the traffic mix), pedhour (the crowds' hour: quick boots have
//       no tram clock, the crowd read the visitor's clock), time (the sun), still (clouds, parked-car pull-outs),
//       peds=0 (claude/tourpeds: no crowd; its positions followed the boot's length, 6-8 views flagged on people only);
//   (b) the city's own date resolvers give ONE answer over instants across the year, the week and the clock (the
//       go-live calendar's 17 instants + Sundays / Wednesdays / Saturdays at 03:00, 09:00, 15:00, 21:00):
//       seasonMode, xmasActive (the December windows: xmasWinOn = xmasActive), snowSchedule, leavesMode, crownsMode, calendarMonth, cityWeekday;
//   (c) debug/tour.js builds the URL that way (common + view.q, nothing date-driven added).
// Self-test: the same views without weekday / day / pedhour must FAIL (b) / (a); without peds or with peds=1, (a).
// Not pinned (off in the tour's quick boots, or not date-driven): the trams' / trains' timetable day and clock
// (?clock=, trams off unless &with=), the weather (quick mode: off; the snow schedule: off under xmas=0 / snowsched=old),
// the traffic lights' cycle (performance.now), the city sound (muted).
//   node tools/tour/tourPins.mjs [--quiet]
globalThis.location ??= { search: "", href: "http://localhost/viewer/index.html" };
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet");
let fails = 0;
const out = (ok, msg) => { if (!ok) fails++; if (!ok || !QUIET) console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };

const { seasonMode, calendarMonth } = await import("../../viewer/seasons/seasonMode.js");
const { snowSchedule } = await import("../../viewer/seasons/snowSchedule.js");
const { xmasActive } = await import("../../viewer/christmas/xmasDate.js");
const { leavesMode } = await import("../../viewer/leaves/leafSeason.js");
const { crownsMode } = await import("../../viewer/leaves/crownSeason.js");
const { cityWeekday } = await import("../../viewer/seasons/cityWeekday.js");

/** the pins every tour URL carries (the key, why) */
export const PINS = [
  ["day", "the day of the year: the sun, the leaves, the crowns, the clothes' month (calendarMonth)"],
  ["xmas", "the Christmas layer (on 1 Dec - 6 Jan by the date)"],
  ["weekday", "the crowds' + the traffic mix's day of the week"],
  ["pedhour", "the crowds' hour (no tram clock in a quick boot: the visitor's clock)"],
  ["time", "the sun's time of day"],
  ["still", "the clouds / the parked-car pull-outs do not depend on the boot's length"],
  ["peds", "0: no city crowd (claude/tourpeds): seeded, but it steps on the frame time and spawns as tiles land, so where each person stands at the capture follows the boot's length (6-8 of 22 views flagged on people only)"],
];
/** pins that must hold one value (the key, the value) */
export const PIN_VALUES = [["peds", "0"]];

// a Brussels wall-clock time as an instant (CET from November to March, CEST from April to October)
const B = (y, mo, d, h, mi = 0) => new Date(Date.UTC(y, mo, d, h - (mo >= 3 && mo <= 9 ? 2 : 1), mi));
const INSTANTS = [
  B(2027, 0, 15, 12), B(2026, 3, 1, 12), B(2026, 6, 15, 12), B(2026, 9, 31, 18), B(2026, 10, 30, 23, 59), B(2026, 11, 1, 0),
  B(2026, 11, 3, 12), B(2026, 11, 14, 20), B(2026, 11, 15, 0), B(2026, 11, 15, 12), B(2026, 11, 24, 20), B(2026, 11, 25, 12),
  B(2026, 11, 26, 23), B(2026, 11, 27, 12), B(2027, 0, 1, 12), B(2027, 0, 6, 23, 59), B(2027, 0, 7, 0),
];
// + a Sunday, a Wednesday and a Saturday at four clock hours (29 Nov 2026 is a Sunday)
for (const d of [29, 25, 28]) for (const h of [3, 9, 15, 21]) INSTANTS.push(B(2026, 10, d, h));

/** what the city's date resolvers start with for these params at `now` (JSON: comparable) */
function resolved(p, now) {
  return JSON.stringify({
    season: seasonMode(p, now), xmas: xmasActive(p, now), snow: snowSchedule(p, now),
    leaves: leavesMode(p, now), crowns: crownsMode(p, now), month: calendarMonth(p, now), week: cityWeekday(p, now).weekday,
    pedhour: p.has("pedhour") && isFinite(+p.get("pedhour")) ? +p.get("pedhour") : `the clock ${now.getUTCHours()}`,
  });
}
/** the view's URL params as debug/tour.js builds them */
const urlOf = (cfg, v) => new URLSearchParams({ ...cfg.common, ...v.q });
/** [missing pins, the instants that disagree] for one view */
function audit(cfg, v) {
  const p = urlOf(cfg, v);
  const missing = [...PINS.map(([k]) => k).filter((k) => !p.has(k) || p.get(k) === ""),
    ...PIN_VALUES.filter(([k, val]) => p.has(k) && p.get(k) !== "" && p.get(k) !== val).map(([k, val]) => `${k}=${val} (has ${k}=${p.get(k)})`)];
  const first = resolved(p, INSTANTS[0]);
  const differ = INSTANTS.filter((t) => resolved(p, t) !== first);
  return { missing, differ, p };
}

const FILES = fs.readdirSync(path.join(ROOT, "tools/tour")).filter((f) => /^views.*\.json$/.test(f)).sort();
out(FILES.includes("views.json") && FILES.includes("views_xmas.json"), `the tour's views files: ${FILES.join(", ")}`);
for (const f of FILES) {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/tour", f), "utf8"));
  let bad = 0;
  for (const v of cfg.views || []) {
    const { missing, differ } = audit(cfg, v);
    if (missing.length || differ.length) {
      bad++;
      out(false, `${f} ${v.id}: ${missing.length ? `lacks ${missing.join(", ")}` : ""}${missing.length && differ.length ? "; " : ""}${differ.length ? `the city starts differently on ${differ.length} / ${INSTANTS.length} instants (e.g. ${differ[0].toISOString()})` : ""}`);
    }
  }
  out(bad === 0, `${f}: ${(cfg.views || []).length} views, every URL pins ${PINS.map(([k]) => k).join(" / ")} and starts the same on ${INSTANTS.length} instants (year, week, clock)`);
}

// (c) debug/tour.js builds the URL from common + the view's q, nothing else
const tj = fs.readFileSync(path.join(ROOT, "debug/tour.js"), "utf8");
out(/new URLSearchParams\(\{ \.\.\.cfg\.common, \.\.\.view\.q \}\)/.test(tj) && /`\/viewer\/index\.html\?\$\{q\}`/.test(tj), "debug/tour.js: a view's URL = the common switches + its q (what this check resolves)");

// the switches the pins rely on are read by the city
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
out(/cityWeekday\(\)\.weekday/.test(rd("viewer/pedestrians/cityPeds.js")) && /qs\.get\("pedhour"\)/.test(rd("viewer/pedestrians/cityPeds.js")), "cityPeds.js reads ?weekday= (cityWeekday) and ?pedhour=");
out(/cityWeekday\(\)/.test(rd("viewer/traffic/trafMix.js")) && !/new Date\(\)\.getDay\(\)/.test(rd("viewer/traffic/trafMix.js")), "trafMix.js reads the same ?weekday= / Brussels day (cityWeekday), not the visitor's clock");
{
  const W = (q, t) => cityWeekday(new URLSearchParams(q), t).weekday;
  out(W("weekday=1", B(2026, 10, 29, 12)) === true && W("weekday=0", B(2026, 10, 25, 12)) === false && W("", B(2026, 10, 29, 12)) === false
    && W("", B(2026, 10, 25, 12)) === true && W("", new Date(Date.UTC(2026, 11, 4, 23, 30))) === false,
    "cityWeekday: ?weekday=1 / 0 win; else the Brussels day (Sat 5 Dec 00:30 Brussels = Fri 23:30 UTC: a weekend)");
}

// the crowd switch the tour pins is the one the city reads (viewer/main.js PEDS, cityPeds.js on)
out(/const PEDS = params\.get\("peds"\) !== "0"/.test(rd("viewer/main.js")) && /on: qs\.get\("peds"\) !== "0"/.test(rd("viewer/pedestrians/cityPeds.js")),
  "?peds=0 is the city's crowd switch (viewer/main.js PEDS + cityPeds.js on): the tour's peds=0 turns the crowd off");

// self-test: the main views without the new pins must be caught
{
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/tour/views.json"), "utf8"));
  const strip = (k) => ({ ...cfg, common: Object.fromEntries(Object.entries(cfg.common).filter(([key]) => key !== k)) });
  const v = cfg.views.find((x) => x.id === "stjob-shops");
  const r = Object.fromEntries(["weekday", "day", "pedhour"].map((k) => { const a = audit(strip(k), v); return [k, [a.missing.includes(k), a.differ.length]]; }));
  out(Object.values(r).every(([m, d]) => m && d > 0), `self-test: stjob-shops without weekday / day / pedhour is caught (missing + differs on ${Object.values(r).map(([, d]) => d).join(" / ")} instants)`);
  // the crowd: absent, or on (peds=1), must be caught too
  const on = { ...cfg, common: { ...cfg.common, peds: "1" } };
  out(audit(strip("peds"), v).missing.includes("peds") && audit(on, v).missing.some((m) => m.startsWith("peds=0")),
    "self-test: stjob-shops without peds, or with peds=1, is caught");
}

console.log(fails ? `tourpins: ${fails} FAIL` : "tourpins: all PASS");
process.exit(fails ? 1 : 0);
