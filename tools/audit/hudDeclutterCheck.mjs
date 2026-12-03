// gate row `huddeclutter` (claude/smallfix2, rule hud-labels-declutter): the falcon clean-up run's bin labels never
// overlap. viewer/falconGame/hudDeclutter.js declutterLabels on a sweep of two-bin layouts (every screen offset of the
// second ring from 0 to 160 px, both orders, the hot bin either one, short and long texts, at the screen's edges):
//   - no two SHOWN label boxes overlap (strict, 2 px apart);
//   - the hot bin's label is always shown; a label is hidden only when both of its slots are blocked by a label;
//   - the old layout (every label under its ring, ?smallfix2=old) overlaps in the close cases (self-test: the sweep
//     would see the bug);
//   - litter.js wires it (the markers call declutterLabels unless ?smallfix2=old; the .up / .nolab classes exist).
//   node tools/audit/hudDeclutterCheck.mjs [--quiet]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { declutterLabels, labelBox, LABEL } from "../../viewer/falconGame/hudDeclutter.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const QUIET = process.argv.includes("--quiet");
const fails = [];
const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

let cases = 0, oldOverlaps = 0, hiddenN = 0, upN = 0, shownOverlaps = 0, hotHidden = 0, wrongHide = 0;
const TEXTS = [["BIN · 15 m", "BIN · 20 m"], ["G DROP!", "BIN · 135 m"], ["BIN · 240 m", "BIN · 245 m"]];
for (const [ax, ay] of [[640, 360], [30, 360], [1250, 700], [640, 20]])
  for (let dx = -160; dx <= 160; dx += 4) for (let dy = -100; dy <= 100; dy += 4) for (const T of TEXTS) for (const hotFirst of [true, false]) {
    const items = [{ on: true, x: ax, y: ay, text: T[0], pri: hotFirst ? 0 : 3 }, { on: true, x: ax + dx, y: ay + dy, text: T[1], pri: hotFirst ? 3 : 0 }];
    cases++;
    if (overlap(labelBox(items[0], false), labelBox(items[1], false))) oldOverlaps++;
    hiddenN += declutterLabels(items);
    const shown = items.filter((it) => it.show);
    upN += shown.filter((it) => it.up).length;
    if (shown.length === 2 && overlap(labelBox(shown[0], shown[0].up), labelBox(shown[1], shown[1].up))) shownOverlaps++;
    const hot = items.find((it) => it.pri === 0);
    if (!hot.show) hotHidden++;
    for (const it of items) if (!it.show) {
      const other = items.find((o) => o !== it && o.show); if (!other) { wrongHide++; continue; }
      const ob = labelBox(other, other.up);
      if (!overlap(labelBox(it, false), [ob[0] - LABEL.sep, ob[1] - LABEL.sep, ob[2] + LABEL.sep, ob[3] + LABEL.sep]) || !overlap(labelBox(it, true), [ob[0] - LABEL.sep, ob[1] - LABEL.sep, ob[2] + LABEL.sep, ob[3] + LABEL.sep])) wrongHide++;
    }
  }
if (shownOverlaps) fails.push(`${shownOverlaps} layouts with two shown labels overlapping`);
if (hotHidden) fails.push(`${hotHidden} layouts hid the hot bin's label`);
if (wrongHide) fails.push(`${wrongHide} labels hidden though a slot was free`);
if (!oldOverlaps) fails.push("self-test: the old layout (under the ring) never overlaps in the sweep: the sweep cannot see the bug");
// one bin off / both off: nothing hidden, nothing moved
{ const it = [{ on: true, x: 100, y: 100, text: "BIN · 5 m", pri: 0 }, { on: false, x: 100, y: 100, text: "BIN · 5 m", pri: 1 }];
  if (declutterLabels(it) || !it[0].show || it[0].up || it[1].show) fails.push("a lone bin's label is not shown under its ring"); }

const src = readFileSync(path.join(ROOT, "viewer/falconGame/litter.js"), "utf8").replace(/\r\n/g, "\n");
if (!/if \(!SMALLFIX2_OLD\) \{\s*\n\s*declutterLabels\(LB\)/.test(src)) fails.push("litter.js markers() does not call declutterLabels (unless ?smallfix2=old)");
if (!/\.fg \.fg-bin\.up span \{[^}]*bottom: 100%/.test(src) || !/\.fg \.fg-bin\.nolab span \{ display: none; \}/.test(src)) fails.push("litter.js CSS lacks the .up / .nolab label classes");
if (!/smallfix2=old/.test(src)) fails.push("litter.js does not read ?smallfix2=old");

const line = `${cases} layouts: old layout overlapping in ${oldOverlaps}; declutter: 0 overlaps expected (${shownOverlaps}), labels moved over the ring ${upN}, hidden ${hiddenN}`;
console.log(`${fails.length ? "FAIL" : "PASS"} huddeclutter: ${line}${fails.length ? ": " + fails.join("; ") : ""}`);
if (!QUIET && fails.length) for (const f of fails) console.log("  " + f);
process.exit(fails.length ? 1 : 0);
