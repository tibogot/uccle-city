// THE BIKE LAB'S GROUND LOOKUPS ALLOCATE NOTHING (claude/bikealloc, rule bike-lookups-no-garbage; gate row `bikealloc`):
//   node --import ./tools/heap/register.mjs tools/bike/groundAlloc.mjs [--quiet] [--self-test]
// The lab as the bike rides it (viewer/bike/bikeProps.js createLabProps over the spot's ramped height, its surface and
// its puddles, 6 ramps built on the plaza; bikeEnv's ground query), each lookup in a FRESH process per variant (new,
// and ?bikealloc=old through BIKEALLOC_OLD=1: the switch is read at import):
//   height (x, z), height.P (pt), builtTop (x, z), env.ground (x, z, out), env.ground.P (pt, out), spotSurface, spotPaint,
//   spotDustKind, spotWetP, and `all` (the bikeprops row's sample: height + height.P + builtTop + env.ground in one)
// over two point sets: RAMPS (the six built ramps' boxes and 30 cm round them: the bikeprops row's
// set) and AREA (the riding area, x -48..44, z -28..56: the pump track, the jump loop, the bowl, the verge, the puddles).
// A child prints a sha256 of every result (each double's bits) and the JS it allocated a sample (v8
// total_allocated_bytes after a warm-up, the lower of two windows); `all` also counts the YOUNG collections over 2 000 000
// samples (perf_hooks gc entries of kind minor, read after a 30 ms wait: they arrive after the loop; best of 3 windows).
// Checks: every digest new = old (bit for bit); new <= 2 bytes a sample on RAMPS and <= 10 % of the old on AREA (a few
// bytes are left there: rule bike-lookups-no-garbage, notes);
// `all` <= 2 young collections. A failed allocation limit earns at most two more processes for that part (the best
// counts: rule alloc-check-best-of). --self-test: the new side runs the old code too (no retry): the limits must FAIL.
import v8 from "node:v8";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PerformanceObserver, constants } from "node:perf_hooks";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const argv = process.argv.slice(2);
const QUIET = argv.includes("--quiet"), SELF = argv.includes("--self-test");
const CHILD = argv.includes("--child") ? argv[argv.indexOf("--child") + 1] : null;
const PARTS = ["height", "heightP", "builtTop", "ground", "groundP", "surface", "paint", "dust", "wet", "all"];
const LIMIT = { ramps: 2, areaShare: 0.1, gcs: 2 };      // (the riding area: at most a tenth of the old garbage - see the rule's notes)

// ================================================================================================ the child: one part
if (CHILD) {
  const S = await import("../../viewer/bike/bikeSpot.js");
  const { buildColliders, KIND } = await import("../../viewer/drive/colliders.js");
  const { createBikeEnv } = await import("../../viewer/bike/bikeEnv.js");
  const { createLabProps, BUILD } = await import("../../viewer/bike/bikeProps.js");
  const { applyFeel } = await import("../../viewer/bike/bikeFeel.js");
  const { BIKEALLOC } = await import("../../viewer/bike/bikeAlloc.js");
  const { PUDDLE_STATE } = await import("../../viewer/bike/bikePuddles.js");
  applyFeel("new");
  if (PUDDLE_STATE.level <= 0.001) PUDDLE_STATE.level = 0.5;          // (wet: the puddles hold water, the lookup runs whole)
  const CL = S.spotColliders(KIND), COL = S.withOneWay(buildColliders(CL.polys, CL.circles, CL.bounds), CL);
  let env;
  const L = createLabProps({ base: S.spotHeightRamped, surface: S.spotSurface, sets: () => [COL], solidAt: (x, y, z) => env.solidAt(x, y, z), wet: S.spotWetP });
  env = createBikeEnv({ sets: () => [COL], ground: L.ground, edges: S.spotEdges });
  const spots = [[0, -13.7], [-2.8, -12], [12, -11.7], [18, -10.7], [-0.3, -11.2], [-4.5, -14.2], [10.5, -14.5], [-6.5, -12.5], [14.5, -16.5], [3, -11]];
  const ok = spots.map(([x, z]) => L.planFor(1, x, z, 0)).filter((p) => p.ok);
  for (const p of ok.slice(0, BUILD.cap)) L.build(p);
  const B = L.ramps.filter((R) => R.on).map((R) => R.plan.box);
  if (B.length !== BUILD.cap) throw new Error(`${B.length} ramps built, want ${BUILD.cap}`);

  // the results: written into one Float64Array (every lookup's doubles), hashed by its bits
  const acc = new Float64Array(8), pt = { x: 0.5, z: 0.5, h: 0.5 }, gq = { h: 0.5, nx: 0.5, ny: 0.5, nz: 0.5, surf: 0, wet: 0.5 }, paint = [0.5, 0.5, 0.5, 0.5];
  const wp = { x: 0.5, z: 0.5, h: 0.5 };
  const LOOK = {
    height: (x, z) => { acc[0] = L.height(x, z); },
    heightP: (x, z) => { pt.x = x; pt.z = z; L.height.P(pt); acc[0] = pt.h; },
    builtTop: (x, z) => { acc[0] = L.builtTop(x, z); },
    ground: (x, z) => { env.ground(x, z, gq); acc[0] = gq.h; acc[1] = gq.nx; acc[2] = gq.ny; acc[3] = gq.nz; acc[4] = gq.surf; acc[5] = gq.wet; },
    groundP: (x, z) => { pt.x = x; pt.z = z; env.ground.P(pt, gq); acc[0] = gq.h; acc[1] = gq.nx; acc[2] = gq.ny; acc[3] = gq.nz; acc[4] = gq.surf; acc[5] = gq.wet; },
    surface: (x, z) => { acc[0] = S.spotSurface(x, z); },
    paint: (x, z) => { S.spotPaint(x, z, paint); acc[0] = paint[0]; acc[1] = paint[1]; acc[2] = paint[2]; acc[3] = paint[3]; },
    dust: (x, z) => { acc[0] = S.spotDustKind(x, z); },
    wet: (x, z) => { wp.x = x; wp.z = z; S.spotWetP(wp); acc[0] = wp.h; },
    all: (x, z) => {   // (the bikeprops row's sample)
      acc[0] = L.height(x, z); pt.x = x; pt.z = z; L.height.P(pt); acc[1] = pt.h; const t = L.builtTop(x, z); acc[2] = t > -1e9 ? t : 0;
      env.ground(x, z, gq); acc[3] = gq.h;
    },
  };
  const part = argv[argv.indexOf("--child") + 2], f = LOOK[part];
  const nAcc = { ground: 6, groundP: 6, paint: 4, all: 4 }[part] || 1;
  // the point sets (deterministic; one sample function, the lookup called from ONE site)
  const ramps = (i, o) => { const b = B[i % B.length]; o[0] = b[0] - 0.3 + ((i * 0.618) % 1) * (b[2] - b[0] + 0.6); o[1] = b[1] - 0.3 + ((i * 0.381) % 1) * (b[3] - b[1] + 0.6); };
  const area = (i, o) => { o[0] = -48 + ((i * 0.6180339887) % 1) * 92; o[1] = -28 + ((i * 0.3819660113) % 1) * 84; };
  const P = new Float64Array(2);
  const run = (set, n, H) => {
    for (let i = 0; i < n; i++) {
      set(i, P); f(P[0], P[1]);
      if (H) H.update(new Uint8Array(acc.buffer, 0, nAcc * 8));
    }
  };
  // 1. the digest: 50 000 points of each set
  const H = createHash("sha256");
  run(ramps, 50000, H); run(area, 50000, H);
  // 2. bytes a sample (warm, the lower of two windows)
  const bytes = (set, n) => {
    run(set, n / 4, null);
    let best = Infinity;
    for (let r = 0; r < 2; r++) { const a = v8.getHeapStatistics().total_allocated_bytes; run(set, n, null); best = Math.min(best, (v8.getHeapStatistics().total_allocated_bytes - a) / n); }
    return best;
  };
  const out = { part, flag: BIKEALLOC, digest: H.digest("hex"), ramps: bytes(ramps, 5e5), area: bytes(area, 4e5) };
  // 3. `all`: young collections over 2 000 000 ramp samples, best of 3 windows (entries read after a 30 ms wait)
  if (part === "all") {
    let best = Infinity;
    for (let w = 0; w < 3 && best > 0; w++) {
      let n = 0;
      const obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) if ((e.detail?.kind ?? e.kind) === constants.NODE_PERFORMANCE_GC_MINOR) n++; });
      obs.observe({ entryTypes: ["gc"] });
      await new Promise((r) => setTimeout(r, 30)); n = 0;
      run(ramps, 2e6, null);
      await new Promise((r) => setTimeout(r, 30)); obs.disconnect();
      best = Math.min(best, n);
    }
    out.gcs = best;
  }
  console.log(JSON.stringify(out));
  process.exit(0);
}

// ================================================================================================ the parent
const child = (variant, part) => {
  const r = spawnSync(process.execPath, ["--import", "./tools/heap/register.mjs", fileURLToPath(import.meta.url), "--child", variant, part],
    { cwd: ROOT, encoding: "utf8", env: { ...process.env, BIKEALLOC_OLD: variant === "old" ? "1" : "" }, maxBuffer: 1 << 24 });
  const line = (r.stdout || "").trim().split(/\r?\n/).filter((l) => l.startsWith("{")).pop();
  if (!line) throw new Error(`child ${variant} ${part} failed: ${r.stderr || r.stdout}`);
  return JSON.parse(line);
};
let fails = 0;
const rows = [];
const check = (name, ok, got, want) => { rows.push([name, ok ? "PASS" : "FAIL", got, want]); if (!ok) fails++; };
const T0 = performance.now();
const fmt = (v) => v.toFixed(1);
const areaMax = (old) => Math.max(1, LIMIT.areaShare * old.area);
const over = (o, old) => o.ramps > LIMIT.ramps || o.area > areaMax(old) || (o.gcs ?? 0) > LIMIT.gcs;
const table = [];
for (const part of PARTS) {
  const old = child("old", part);
  let neu = child(SELF ? "old" : "new", part);
  // (rule alloc-check-best-of: a failed limit earns at most two more processes, the best counts; never in the self-test)
  for (let k = 0; k < 2 && !SELF && over(neu, old); k++) {
    const again = child("new", part);
    neu = { ...neu, ramps: Math.min(neu.ramps, again.ramps), area: Math.min(neu.area, again.area), gcs: again.gcs === undefined ? undefined : Math.min(neu.gcs, again.gcs) };
  }
  table.push([part, old, neu]);
  check(`${part}: the same results bit for bit, new vs ?bikealloc=old (100 000 points: the ramps + the riding area)`, old.digest === neu.digest && (SELF || (neu.flag && !old.flag)),
    `${neu.digest.slice(0, 12)} / ${old.digest.slice(0, 12)}${SELF || (neu.flag && !old.flag) ? "" : " (the switch not read)"}`, "equal");
  check(`${part}: allocates nothing over the built ramps (<= ${LIMIT.ramps} B a sample), <= ${LIMIT.areaShare * 100} % of the old over the riding area`, neu.ramps <= LIMIT.ramps && neu.area <= areaMax(old),
    `ramps ${fmt(neu.ramps)} (old ${fmt(old.ramps)}), area ${fmt(neu.area)} (old ${fmt(old.area)}) B a sample`, `<= ${LIMIT.ramps} / <= ${(areaMax(old)).toFixed(1)}`);
  if (part === "all") check(`all (the bikeprops row's sample): <= ${LIMIT.gcs} young collections over 2 000 000 samples (best of 3 windows, entries read after 30 ms)`, neu.gcs <= LIMIT.gcs,
    `${neu.gcs} (old ${old.gcs})`, `<= ${LIMIT.gcs}`);
}
const ms = performance.now() - T0;
if (!QUIET || fails) {
  console.log("| lookup | B a sample, ramps: new / old | riding area: new / old |\n|---|---|---|");
  for (const [p, o, n] of table) console.log(`| ${p} | ${fmt(n.ramps)} / ${fmt(o.ramps)} | ${fmt(n.area)} / ${fmt(o.area)} |`);
  console.log("\n| check | result | got | want |\n|---|---|---|---|");
  for (const r of rows) if (!QUIET || r[1] !== "PASS") console.log(`| ${r.join(" | ")} |`);
}
console.log(fails ? `\n${fails} ground-alloc check(s) FAIL${SELF ? " (self-test: expected)" : ""} (${(ms / 1000).toFixed(1)} s)` : `\nall ${rows.length} ground-alloc checks pass (${(ms / 1000).toFixed(1)} s)`);
process.exit(SELF ? (fails ? 0 : 1) : fails ? 1 : 0);
