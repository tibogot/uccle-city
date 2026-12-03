// THE LEAF PILES, live (claude/leafz, docs/LEAVES.md "Piles"). Page-side probe: what the leaf field saw at the last bake
// round the camera, and why a pile is or is not there.
//   ?quick=1&place=wolvendael-park&with=leaves&day=310&dynres=0
//   const L = await import("/debug/leafzProbe.js");
//   await L.field()     the last field job re-run with its diagnostics: cells / ground / under a crown / foot, the
//                       trees and scripted spots it got, the piles (scripted ones flagged)
//   L.piles()           the piles the leaf system holds now (x, z, r, h, species)
//   await L.goto(x, z, h = 1.7, lx, lz)   the camera at x, z (h over the drawn ground) looking at lx, lz
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function piles() {
  const s = window.__leaves?.sys; if (!s) return null;
  const out = [];
  for (const [, v] of s.pileSlots) { const a = s.pileV[v.slot * 2], b = s.pileV[v.slot * 2 + 1]; out.push([+a.x.toFixed(2), +a.y.toFixed(2), +a.z.toFixed(2), +a.w.toFixed(2), b.x]); }
  return out;
}
let lastJob = null;
function hook() {
  const L = window.__leaves; if (!L?.worker || L.worker.__leafzHook) return;
  const post = L.worker.postMessage.bind(L.worker);
  L.worker.postMessage = (job, ...rest) => { lastJob = { ...job, H: job.H.slice(), road: job.road?.slice() ?? null }; return post(job, ...rest); };
  L.worker.__leafzHook = true;
}
hook();
export async function field({ wait = 40000 } = {}) {
  hook();
  const L = window.__leaves; if (!L) return { error: "no leaves (?leaves / with=leaves)" };
  const t0 = performance.now();
  if (!lastJob) { L.bakeSeen = -1; }
  while (!lastJob && performance.now() - t0 < wait) await sleep(500);
  if (!lastJob) return { error: "no field job in " + wait + " ms" };
  const { computeLeafField, FIELD } = await import("../viewer/leaves/leafFieldCore.js");
  const j = lastJob, N = j.N, cell = j.cell;
  // the ground / foot / under counts as computeLeafField sees them
  let ground = 0, solid = 0, roof = 0, road = 0;
  const T = j.terrain, tAt = (x, z) => { const n = T.n, u = Math.min(n - 1.001, Math.max(0, (x - j.origin[0]) / T.cell)), v = Math.min(n - 1.001, Math.max(0, (z - j.origin[1]) / T.cell)); const i = Math.floor(u), k = Math.floor(v), fu = u - i, fv = v - k, d = T.data; return (d[k * n + i] * (1 - fu) + d[k * n + i + 1] * fu) * (1 - fv) + (d[(k + 1) * n + i] * (1 - fu) + d[(k + 1) * n + i + 1] * fu) * fv; };
  const dh = [];
  for (let jj = 0; jj < N; jj += 4) for (let i = 0; i < N; i += 4) {
    const o = jj * N + i, h = j.H[o]; if (!(h > -1e3)) continue; solid++;
    const t = tAt(j.origin[0] + (i + 0.5) * cell, j.origin[1] + (jj + 0.5) * cell), d = h - t; dh.push(d);
    if (Math.abs(d) <= FIELD.groundTol) ground++; else roof++;
    if (j.road?.[o]) road++;
  }
  dh.sort((a, b) => a - b);
  const r = computeLeafField(j);
  return { origin: j.origin.map((v) => +v.toFixed(1)), size: +(N * cell).toFixed(1), sampled: (N / 4) ** 2, solid, ground, notGround: roof, road,
    dhQuant: [0.05, 0.25, 0.5, 0.75, 0.95].map((q) => +(dh[Math.floor(q * (dh.length - 1))] ?? NaN).toFixed(2)),
    trees: j.trees.length / 4, spots: j.spots.length, piles: r.piles.length, scripted: r.piles.filter((p, k) => k < j.spots.length).length, list: r.piles };
}
export async function goto(x, z, h = 1.7, lx = x, lz = z - 30) {
  const v = window.viewer, c = v.camera, g = v.hm?.surface?.(x, z) ?? 0, gl = v.hm?.surface?.(lx, lz) ?? g;
  c.position.set(x, g + h, z); v.controls?.target?.set(lx, gl + 1.2, lz); c.lookAt(lx, gl + 1.2, lz); v.controls?.update?.();
  await sleep(300);
  return { x, z, y: +(g + h).toFixed(2) };
}
