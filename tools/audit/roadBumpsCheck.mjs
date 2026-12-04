// GATE ROW `roadbumps` (claude/nodefix, rule road-profile-follows-ground): the drawn road along the driven centre lines
// against the real street's long profile (the DTM): no new sharp humps / dips, and the 3 m street cell (?roadcell=1,
// opt-in) keeps removing them.
//   A  viewer/surfaces.js: CELL_FINE 3 m / CELL_OLD 6 m
//   B  Rue du Repos (F5 / F6, the owner's street) walked on the drawn asphalt by tools/audit/census/roadBumps.mjs
//      --street: the default (6 m) under its no-regression ceilings (mean over the DTM, the 1 m second difference's RMS /
//      worst); DETECTOR SELF-TEST: it still finds the owner's bumps there (>= 5 places); the 3 m cell (--fine) better
//      (worst at least 3 cm lower, RMS lower)
//   C  the census on F5 F6 G4 E8 G7 (the most grid places, 2026-12-04): default <= 52 places, --fine <= 38 and fewer
//   node --import ./tools/road_audit/register.mjs tools/audit/roadBumpsCheck.mjs [--quiet]
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(fileURLToPath(import.meta.url), "..", "..", "..");
const QUIET = process.argv.includes("--quiet");
let fails = 0;
const ok = (c, what) => { if (!c) fails++; if (!c || !QUIET) console.log(`${c ? "ok  " : "FAIL"} ${what}`); };

// ---- A: the switch: surfaces.js grids the street height field at CELL_FINE (3 m) unless ?nodefix=old (CELL_OLD 6 m)
{
  const S = await import(pathToFileURL(join(ROOT, "viewer/surfaces.js")).href);
  ok(S.CELL_FINE === 3 && S.CELL_OLD === 6, `A surfaces.js CELL_FINE ${S.CELL_FINE} / CELL_OLD ${S.CELL_OLD}`);
}

// ---- B / C: the census on the real tiles, new and old
const node = (args) => spawnSync(process.execPath, ["--max-old-space-size=3072", "--import", "./tools/road_audit/register.mjs", ...args], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 });
const tmp = mkdtempSync(join(tmpdir(), "roadbumps-"));
function profile(fine) {
  const out = join(tmp, fine ? "fine.json" : "base.json");
  const res = node(["tools/audit/census/roadBumps.mjs", "F5", "F6", "--street", "Rue du Repos", "--quiet", "--out", out, ...(fine ? ["--fine"] : [])]);
  if (res.status !== 0) { if (!QUIET) console.log(res.stdout.slice(-2000), res.stderr.slice(-2000)); return null; }
  const { samples, places } = JSON.parse(readFileSync(out, "utf8"));
  const by = new Map(); for (const s of samples) { const k = s.tile + s.road; if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
  let off = 0, n = 0, d2 = 0, m = 0, worst = 0;
  for (const S of by.values()) {
    S.sort((a, b) => a.s - b.s);
    for (let k = 0; k < S.length; k++) {
      off += S[k].y - S[k].dtm; n++;
      const a = S[k - 2], c = S[k + 2];
      if (!a || !c || c.s - a.s > 2.01) continue;
      const v = (S[k].y - (a.y + c.y) / 2) - (S[k].dtm - (a.dtm + c.dtm) / 2);
      d2 += v * v; m++; worst = Math.max(worst, Math.abs(v));
    }
  }
  return { n, off: off / n, rms: Math.sqrt(d2 / m), worst, places: places.length };
}
const LIM = { off: 0.035, rms: 0.0095, worst: 0.095 };   // 2026-12-04 default (6 m): 3.3 / 0.90 / 9.0 cm, 7 places
const pB = profile(false), pF = profile(true);
const f = (p) => p ? `${p.n} samples, mean over DTM ${(p.off * 100).toFixed(1)} cm, 1 m second difference RMS ${(p.rms * 100).toFixed(2)} cm, worst ${(p.worst * 100).toFixed(1)} cm, ${p.places} places` : "census failed";
ok(pB && pB.n > 900 && pB.off < LIM.off && pB.rms < LIM.rms && pB.worst < LIM.worst, `B Rue du Repos default: ${f(pB)} (ceilings ${(LIM.off * 100).toFixed(1)} / ${(LIM.rms * 100).toFixed(2)} / ${(LIM.worst * 100).toFixed(1)} cm)`);
ok(pB && pB.places >= 5, `B detector self-test: the owner's Rue du Repos bumps found on the 6 m cell (${pB?.places} places >= 5)`);
ok(pB && pF && pF.worst < pB.worst - 0.03 && pF.rms < pB.rms, `B ?roadcell=1 (3 m): ${f(pF)}: worst >= 3 cm lower, RMS lower`);

const TILES = ["F5", "F6", "G4", "E8", "G7"];
const places = (args) => { const r = node(["tools/audit/census/roadBumps.mjs", ...TILES, "--quiet", ...args]); const l = r.stdout.split("\n").find((s) => s.startsWith("{\"roads\"")); return l ? JSON.parse(l).places : null; };
const cB = places([]), cF = places(["--fine"]);
ok(cB != null && cB <= 52, `C census ${TILES.join(" ")} default: ${cB} places (<= 52)`);
ok(cF != null && cB != null && cF <= 38 && cF < cB, `C ?roadcell=1 (3 m): ${cF} places (<= 38, < ${cB})`);
rmSync(tmp, { recursive: true, force: true });
console.log(`roadbumps: ${fails ? "FAIL" : "PASS"} (${fails} failed)`);
process.exit(fails ? 1 : 0);
