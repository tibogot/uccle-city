// THE GAME CARD SEASON CHECK (claude/wintercard, owner 2026-12-03: "switch to a winter card"; gate row `gamecard`,
// rule game-card-matches-season). Node only. The falcon game's play-loader card (Place Saint-Job) must show the season
// the game will render: for dates across the year (Brussels instants, the go-live calendar's midnights included) and
// the URL overrides (?day= / ?xmas= / ?season= / ?wx= / ?snowsched=old / ?weather=old), the card chosen by
// viewer/loader/seasonCard.js (a) is the one this table expects and (b) agrees with what the city's own resolvers start
// (seasonMode winter / summer, snowSchedule's snow, xmasActive's fir); the three files (+ .jpg fallbacks) exist,
// 1920 x 1080, within the stills' budget; and the wiring (the play loader resolves every still through cardStill, the
// falcon game asks for "stjob" on both start paths). Self-test: ?cardseason=old (the July card always) must FAIL (b).
// (claude/seasoncovers, rule cover-matches-season) EVERY still in every place: the play loader's rotation (observatory,
// town hall) and the boot cover (viewer/index.html: its inline coverSeason script, run here in a sandbox, must give
// cardSeason's answer on the same dates + overrides; no hard-coded July still in the HTML; the preload asks for the
// season's file) and the nine files. Self-test: ?coverseason=old (the boot cover July always) must disagree too.
//   node tools/christmas/gameCardCheck.mjs [--quiet]
globalThis.location ??= { search: "", href: "http://localhost/viewer/index.html" };
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const QUIET = process.argv.includes("--quiet");
let fails = 0;
const out = (ok, msg) => { if (!ok) fails++; if (!ok || !QUIET) console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };

const { cardStill, cardSeason, SEASON_STILLS } = await import("../../viewer/loader/seasonCard.js");
const { seasonMode } = await import("../../viewer/seasons/seasonMode.js");
const { snowSchedule } = await import("../../viewer/seasons/snowSchedule.js");
const { xmasActive } = await import("../../viewer/christmas/xmasDate.js");
const P = (s) => new URLSearchParams(s);
// a Brussels wall-clock time as an instant (CET = UTC + 1 from November to March, CEST = UTC + 2 from April to October)
const B = (y, mo, d, h, mi = 0) => new Date(Date.UTC(y, mo, d, h - (mo >= 3 && mo <= 9 ? 2 : 1), mi));
const S = "stjob", X = "stjob_xmas", W = "stjob_snow";

/** what the game renders for these params at `t`: the card that matches it (independent of seasonCard.js) */
function rendered(q, t) {
  const p = P(q), sm = seasonMode(p, t);
  if (!sm.winter) return { card: S, why: "summer look" };
  const wx = p.get("wx"), weatherOn = p.get("weather") !== "old";
  const snow = wx != null ? weatherOn && /^snow/.test(wx) : snowSchedule(p, t).on;
  return { card: snow ? W : X, why: `winter${xmasActive(p, t) ? " + the Christmas layer" : ""}, ${snow ? "snow cover" : "dry"}` };
}

// ---- dates across the year, no URL switch: [label, instant, expected card]
const CAL = [
  ["15 Jan 12:00", B(2027, 0, 15, 12), S],
  ["1 Apr 12:00", B(2026, 3, 1, 12), S],
  ["15 Jul 12:00", B(2026, 6, 15, 12), S],
  ["31 Oct 18:00", B(2026, 9, 31, 18), S],
  ["30 Nov 23:59", B(2026, 10, 30, 23, 59), S],
  ["1 Dec 00:00 (30 Nov 23:00 UTC)", B(2026, 11, 1, 0), X],
  ["3 Dec 12:00", B(2026, 11, 3, 12), X],
  ["14 Dec 20:00", B(2026, 11, 14, 20), X],
  ["15 Dec 00:00 (snowfall night)", B(2026, 11, 15, 0), W],
  ["15 Dec 12:00", B(2026, 11, 15, 12), W],
  ["24 Dec 20:00", B(2026, 11, 24, 20), W],
  ["25 Dec 12:00", B(2026, 11, 25, 12), W],
  ["26 Dec 23:00", B(2026, 11, 26, 23), W],
  ["27 Dec 12:00", B(2026, 11, 27, 12), X],
  ["1 Jan 12:00", B(2027, 0, 1, 12), X],
  ["6 Jan 23:59", B(2027, 0, 6, 23, 59), X],
  ["7 Jan 00:00 (6 Jan 23:00 UTC)", B(2027, 0, 7, 0), S],
];
// (claude/seasoncovers) the boot cover's inline script, run as the page runs it (a sandbox with location / document)
import vm from "node:vm";
const HTML = fs.readFileSync(path.join(ROOT, "viewer/index.html"), "utf8");
const COVER_JS = HTML.match(/<script id="coverSeason">([\s\S]*?)<\/script>/)?.[1] ?? "";
function bootCover(search, now = new Date()) {
  const links = [];
  const ctx = { URLSearchParams, Intl, Math, isFinite, location: { search }, window: {}, Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now.getTime()])); } },
    document: { createElement: () => ({ setAttribute() {} }), head: { appendChild: (l) => links.push(l) } } };
  vm.createContext(ctx);
  vm.runInContext(COVER_JS, ctx);
  return { season: ctx.coverSeasonOf(search, now), cover: ctx.window.__cover, links };
}
const SUF = { summer: "", xmas: "_xmas", snow: "_snow" };
const NAMES = Object.keys(SEASON_STILLS);
const check = (label, q, t, want) => {
  const got = cardStill("stjob", P(q), t), r = rendered(q, t);
  out(got === want && got === r.card, `${label}${q && !label.includes(q) ? ` ?${q}` : ""}: card ${got} (want ${want}; the game renders ${r.why} -> ${r.card})`);
  // every other still of the play loader, and the boot cover's three, in the same season
  const season = { [S]: "summer", [X]: "xmas", [W]: "snow" }[r.card];
  const others = NAMES.filter((n) => cardStill(n, P(q), t) !== n + SUF[season]);
  const bc = bootCover(q ? `?${q}` : "", t), boot = NAMES.filter((n) => bc.cover.file(n) !== n + SUF[season]);
  out(!others.length && !boot.length && bc.season === season,
    `${label}${q && !label.includes(q) ? ` ?${q}` : ""}: play loader + boot cover stills ${NAMES.map((n) => n + SUF[season]).join(" / ")}${others.length ? ` (play loader wrong: ${others.join(", ")})` : ""}${boot.length || bc.season !== season ? ` (boot cover: ${bc.season})` : ""}`);
};
for (const [l, t, w] of CAL) check(l, "", t, w);

// ---- the overrides (a December and a July instant)
const DEC = B(2026, 11, 3, 12), JUL = B(2026, 6, 15, 12);
const OV = [
  ["July, ?day=345", "day=345", JUL, X], ["July, ?day=356", "day=356", JUL, W], ["July, ?day=356&time=night", "day=356&time=night", JUL, W],
  ["December, ?day=200", "day=200", DEC, S], ["December, ?day=361", "day=361", DEC, X],
  ["December, ?xmas=0", "xmas=0", DEC, S], ["December, ?season=summer", "season=summer", DEC, S],
  ["July, ?xmas=1 (the forced winter look: dry)", "xmas=1", JUL, X],
  ["December, ?wx=snow_cover", "wx=snow_cover", DEC, W], ["20 Dec, ?wx=clear", "wx=clear", B(2026, 11, 20, 12), X],
  ["20 Dec, ?snowsched=old", "snowsched=old", B(2026, 11, 20, 12), X], ["20 Dec, ?weather=old", "weather=old", B(2026, 11, 20, 12), X],
  ["July, ?wx=snow_cover (summer look)", "wx=snow_cover", JUL, S],
];
for (const [l, q, t, w] of OV) check(l, q, t, w);
out(cardStill("nowhere", P("day=356"), DEC) === "nowhere", "a still without seasonal versions is left as it is");
out(cardStill("observatory", P("cardseason=old"), DEC) === "observatory" && cardStill("townhall", P("cardseason=old&day=356"), DEC) === "townhall", "?cardseason=old: the play loader's July stills");
out(cardSeason(P(""), DEC) === "xmas", "cardSeason 3 Dec = xmas (today's snow-free Christmas: the dry card)");

// ---- self-test: ?cardseason=old (the July card always) must disagree with the December game
{
  const bad = [B(2026, 11, 3, 12), B(2026, 11, 20, 12)].filter((t) => cardStill("stjob", P("cardseason=old"), t) !== rendered("", t).card).length;
  out(bad === 2, `self-test: ?cardseason=old shows the July card under a December game on ${bad} / 2 dates (the check catches it)`);
}

// ---- the boot cover: no hard-coded still in the HTML, the preload asks for the season's Saint-Job, no stills fetched in
// a plain-cover boot, ?coverseason=old = July (self-test: it disagrees with a December city)
{
  const body = HTML.replace(/<script[\s\S]*?<\/script>/g, "");
  out(COVER_JS.length > 200 && !/(src|srcset|href)="[^"]*loader\/stills\//.test(body), "index.html: no hard-coded still (src / srcset / preload): the coverSeason script picks every file");
  out(/picture data-still="stjob"/.test(HTML) && /picture data-still="observatory"/.test(HTML) && /picture data-still="townhall"/.test(HTML) && /window\.__cover\.file\(pc\.dataset\.still\)/.test(HTML), "index.html: the three cover pictures get their files from __cover.file (the season's version)");
  const dec = bootCover("", DEC), snow = bootCover("", B(2026, 11, 20, 12)), jul = bootCover("", JUL), quick = bootCover("?quick=1&place=stjob", DEC);
  out(dec.links[0]?.href === "./loader/stills/stjob_xmas.avif" && snow.links[0]?.href === "./loader/stills/stjob_snow.avif" && jul.links[0]?.href === "./loader/stills/stjob.avif",
    `the preload: 3 Dec ${dec.links[0]?.href}, 20 Dec ${snow.links[0]?.href}, 15 Jul ${jul.links[0]?.href}`);
  out(quick.links.length === 0 && quick.cover.stills === false && bootCover("?loader=0", DEC).cover.stills === false && bootCover("?quick=1&loader=stills", DEC).cover.stills === true,
    "a plain-cover boot (?quick=1, ?loader=0) fetches no still; ?quick=1&loader=stills does");
  const bad = [B(2026, 11, 3, 12), B(2026, 11, 20, 12)].filter((t) => bootCover("?coverseason=old", t).cover.file("stjob") !== cardStill("stjob", P(""), t)).length;
  out(bad === 2 && bootCover("?coverseason=old", DEC).season === "summer", `self-test: ?coverseason=old shows the July cover under a December city on ${bad} / 2 dates (the check catches it)`);
}

// ---- the files: exist, 1920 x 1080 (the JPEG's frame header), within the stills' budget (tools/loader_stills.py: aimed
// at <= 300 KB; the July card's .jpg is 301 KiB: 310 kB is the ceiling)
const BUDGET = 310_000;
const DIR = path.join(ROOT, "viewer/loader/stills");
const jpegSize = (buf) => {
  for (let i = 2; i + 9 < buf.length;) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
};
for (const name of Object.values(SEASON_STILLS).flatMap((v) => Object.values(v))) {
  for (const ext of ["avif", "jpg"]) {
    const f = path.join(DIR, `${name}.${ext}`);
    if (!fs.existsSync(f)) { out(false, `viewer/loader/stills/${name}.${ext} exists`); continue; }
    const n = fs.statSync(f).size, dim = ext === "jpg" ? jpegSize(fs.readFileSync(f)) : [1920, 1080];
    out(n <= BUDGET && n >= 100_000 && dim && dim[0] === 1920 && dim[1] === 1080, `${name}.${ext}: ${(n / 1024).toFixed(0)} KiB (<= ${BUDGET / 1000} kB)${ext === "jpg" ? `, ${dim?.join(" x ")}` : ""}`);
  }
}

// ---- the wiring
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const pl = rd("viewer/loader/playLoader.js");
out(/import \{ cardStill \} from "\.\/seasonCard\.js"/.test(pl) && /cardStill\(still \|\| STILLS\[/.test(pl), "playLoader.js: every still goes through cardStill");
out(/^\s*still: "stjob"/m.test(rd("viewer/falconGame/falconGameDef.js")), "falconGameDef.js: the falcon game's card is \"stjob\"");
out(/still: def\.still/.test(rd("viewer/game/kit.js")), "kit.js: a game start passes def.still to the play loader");
out(/still: \{ falcon: "stjob" \}\[g\]/.test(rd("viewer/main.js")), "main.js: a ?game=falcon boot opens the play loader on \"stjob\"");
out(!/from "three|from "\.\.\/\.\.\/three/.test(rd("viewer/loader/seasonCard.js")), "seasonCard.js is three-free");

console.log(fails ? `gamecard: ${fails} FAIL` : "gamecard: all PASS");
process.exit(fails ? 1 : 0);
