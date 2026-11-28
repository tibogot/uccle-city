// THE CHRISTMAS GO-LIVE CHECK (claude/xmaslive, 2026-11-28, three days before 1 December; gate row `xmasgolive`,
// rule xmas-season-date). Node only. The live site has NO URL switch: the real date must drive every date-driven part
// of the city together, on the same instant: the layer (xmasActive: main.js imports xmasCity.js only when on), the
// December windows (xmasWinOn), the season (seasonMode: bare trees, a December sun), the snow schedule (snowSchedule:
// the start weather) and the calendar month of the people and the sounds (calendarMonth). For each date of the go-live
// calendar (30 Nov, 1 Dec, 14 / 15 Dec, 24 / 25 / 26 / 27 Dec, 6 / 7 Jan) at a Brussels noon and 20:00, round the Brussels
// midnights (UTC instants: CET = UTC + 1 in December / January), and with the visitor's clock POISONED (Date's local
// getters return a Tokyo or a Montreal clock): the same answers, so the switch flips at midnight in Uccle, not an hour
// (UTC) or nine (Tokyo) early. Then ?day= against the real date, and the wiring (no viewer code reads the local month).
//   node --import ./tools/christmas/hook.mjs tools/christmas/goLiveCheck.mjs [--quiet]
globalThis.location ??= { search: "", href: "http://localhost/viewer/index.html" };
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet");
let fails = 0;
const out = (ok, msg) => { if (!ok) fails++; if (!ok || !QUIET) console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };

const { xmasActive } = await import("../../viewer/christmas/xmasDate.js");
const { seasonMode, calendarMonth } = await import("../../viewer/seasons/seasonMode.js");
const { snowSchedule } = await import("../../viewer/seasons/snowSchedule.js");
const { xmasWinOn } = await import("../../viewer/christmas/xmasWindows.js");
const P = (s) => new URLSearchParams(s);
// a Brussels wall-clock time in December / January (CET, UTC + 1) as an instant
const B = (y, mo, d, h, mi = 0) => new Date(Date.UTC(y, mo, d, h - 1, mi));

/** every date-driven answer of the city for the URL `q` at the instant `t` */
const state = (q, t) => {
  const p = P(q), S = seasonMode(p, t), W = snowSchedule(p, t);
  return { xmas: xmasActive(p, t), win: xmasWinOn(p, t), winter: S.winter, day: S.day, snow: W.preset ?? "dry", month: calendarMonth(p, t) };
};
const fmt = (s) => `xmas ${s.xmas ? "on" : "off"}, windows ${s.win ? "on" : "off"}, ${s.winter ? "winter" : "summer"} day ${s.day}, ${s.snow}, month ${s.month + 1}`;
const want = (s, w) => Object.entries(w).every(([k, v]) => s[k] === v);

// ---- the go-live calendar, no URL switch: [label, instant, expected]
const OFF = { xmas: false, win: false, winter: false, day: 200, snow: "dry" };
const CAL = [
  ["30 Nov 12:00", B(2026, 10, 30, 12), { ...OFF, month: 10 }],
  ["30 Nov 23:59", B(2026, 10, 30, 23, 59), { ...OFF, month: 10 }],
  ["1 Dec 00:00 (30 Nov 23:00 UTC)", B(2026, 11, 1, 0), { xmas: true, win: true, winter: true, day: 335, snow: "dry", month: 11 }],
  ["1 Dec 12:00", B(2026, 11, 1, 12), { xmas: true, win: true, winter: true, day: 335, snow: "dry", month: 11 }],
  ["1 Dec 20:00", B(2026, 11, 1, 20), { xmas: true, winter: true, day: 335, snow: "dry" }],
  ["14 Dec 20:00", B(2026, 11, 14, 20), { xmas: true, winter: true, day: 348, snow: "dry" }],
  ["15 Dec 00:00 (14 Dec 23:00 UTC)", B(2026, 11, 15, 0), { xmas: true, day: 349, snow: "snowfall" }],
  ["15 Dec 12:00", B(2026, 11, 15, 12), { xmas: true, day: 349, snow: "snow cover" }],
  ["15 Dec 20:00", B(2026, 11, 15, 20), { xmas: true, day: 349, snow: "snowfall" }],
  ["24 Dec 12:00", B(2026, 11, 24, 12), { xmas: true, win: true, day: 358, snow: "snow cover" }],
  ["24 Dec 20:00", B(2026, 11, 24, 20), { xmas: true, win: true, day: 358, snow: "snowfall" }],
  ["25 Dec 12:00", B(2026, 11, 25, 12), { xmas: true, day: 359, snow: "snow cover" }],
  ["25 Dec 20:00", B(2026, 11, 25, 20), { xmas: true, day: 359, snow: "snowfall" }],
  ["26 Dec 12:00", B(2026, 11, 26, 12), { xmas: true, day: 360, snow: "snow cover" }],
  ["27 Dec 12:00", B(2026, 11, 27, 12), { xmas: true, day: 361, snow: "dry" }],
  ["1 Jan 12:00", B(2027, 0, 1, 12), { xmas: true, winter: true, day: 1, snow: "dry", month: 0 }],
  ["6 Jan 23:59", B(2027, 0, 6, 23, 59), { xmas: true, win: true, winter: true, day: 6, snow: "dry", month: 0 }],
  ["7 Jan 00:00 (6 Jan 23:00 UTC)", B(2027, 0, 7, 0), { ...OFF, month: 0 }],
];
const real = CAL.map(([l, t, w]) => { const s = state("", t); out(want(s, w), `real date ${l} Brussels: ${fmt(s)}`); return s; });

// ---- the visitor's clock does not matter: Date's local getters poisoned to Tokyo (UTC + 9) and Montreal (UTC - 5)
{
  const G = ["getFullYear", "getMonth", "getDate", "getDay", "getHours", "getMinutes"], keep = Object.fromEntries(G.map((g) => [g, Date.prototype[g]]));
  for (const [zone, off] of [["Tokyo", 9], ["Montreal", -5], ["UTC", 0]]) {
    for (const g of G) Date.prototype[g] = function () { return new Date(this.getTime() + off * 3600e3)[`getUTC${g.slice(3)}`](); };
    const same = CAL.every(([, t], i) => JSON.stringify(state("", t)) === JSON.stringify(real[i]));
    for (const g of G) Date.prototype[g] = keep[g];
    out(same, `visitor in ${zone} (local getters = UTC ${off >= 0 ? "+" : ""}${off}): every answer the same as Brussels' on all ${CAL.length} instants`);
  }
}

// ---- ?day= (the dev panel, the tours) against the real date: the pinned day decides, the real date does not leak in
{
  const a = state("day=350", B(2026, 10, 30, 12)), b = state("day=200", B(2026, 11, 15, 12)), c = state("day=335", B(2026, 11, 20, 12));
  const d = state("day=358&time=night", B(2026, 6, 1, 12)), e = state("day=362", B(2026, 11, 16, 12));
  out(want(a, { xmas: true, winter: true, day: 350, snow: "snow cover", month: 11 }), `?day=350 on a real 30 Nov: ${fmt(a)}`);
  out(want(b, { xmas: false, win: false, winter: false, day: 200, snow: "dry", month: 6 }), `?day=200 on a real 15 Dec: ${fmt(b)}`);
  out(want(c, { xmas: true, day: 335, snow: "dry" }), `?day=335 on a real (snowy) 20 Dec: ${fmt(c)}`);
  out(want(d, { xmas: true, day: 358, snow: "snowfall", month: 11 }), `?day=358&time=night on a real 1 July: ${fmt(d)}`);
  out(want(e, { xmas: true, day: 362, snow: "dry" }), `?day=362 on a real (snowy) 16 Dec: ${fmt(e)}`);
  const f = state("xmas=0", B(2026, 11, 24, 20)), g = state("xmas=1", B(2026, 6, 1, 12));
  out(want(f, { xmas: false, win: false, winter: false, snow: "dry" }) && want(g, { xmas: true, winter: true, day: 355, snow: "dry", month: 11 }),
    `?xmas=0 on 24 Dec: ${fmt(f)}; ?xmas=1 on 1 July: ${fmt(g)}`);
}

// ---- the wiring: each part asks its resolver with the page's URL and the real clock; nothing else reads the date
{
  const src = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
  out(/if \(xmasActive\(params\)\)/.test(src("viewer/main.js")) && /const params = new URLSearchParams\(location\.search\)/.test(src("viewer/main.js")),
    "main.js: the layer on xmasActive(the page's URL) with the real clock");
  out(/snowSchedule\(qp\)/.test(src("viewer/weather/cityWeather.js")), "cityWeather.js: the start weather from snowSchedule(the page's URL), the real clock");
  // the class: a date-driven part reading the VISITOR's calendar (getMonth / getDate / getDay on a Date) instead of the
  // resolvers. Allowed: the resolvers' own no-Intl fallbacks, season.js's dayOfYear(date) helper (given a date), the
  // weekday of the people (a weekend is a weekend in any zone within a day; not a season)
  const allow = new Set(["viewer/christmas/xmasDate.js", "viewer/seasons/snowSchedule.js", "viewer/seasons/season.js"]);
  const bad = [];
  const walk = (dir) => { for (const f of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${f.name}`;
    if (f.isDirectory()) { if (!/^(vendor|node_modules)$/.test(f.name)) walk(rel); continue; }
    if (!f.name.endsWith(".js") || allow.has(rel)) continue;
    src(rel).split("\n").forEach((line, i) => { if (/\.get(Month|Date)\(\)/.test(line) && !/^\s*\/\//.test(line)) bad.push(`${rel}:${i + 1}`); });
  } };
  walk("viewer");
  out(bad.length === 0, `no viewer code reads the visitor's month / date outside the resolvers (calendarMonth, xmasActive, snowSchedule)${bad.length ? ": " + bad.join(", ") : ""}`);
}

console.log(fails ? `goLiveCheck: ${fails} FAIL` : "goLiveCheck: all PASS");
process.exit(fails ? 1 : 0);
