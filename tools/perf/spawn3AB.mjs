// SPAWN PART 3 A/B DRIVER (claude/spawn3, docs/perf/SPAWN3_2026-12-04.md): time to play of the police / falcon starts,
// alternated, each boot in a FRESH tab of its OWN Chrome (temp profile, --mute-audio, sound off before any page script),
// under browser.lock (rule browser-lock-helper). debug/bootTimeline.js is the init script of every boot (pipelines,
// node builds, the precompile queue's jobs, frame gaps). Per boot one JSON line: cover, play, cover->play, the hold's
// conditions (__areaTrace), the jobs the hold waited on, the pipelines after the cover, the frames of the first 10 s
// of play (rAF gaps > 50 ms), the node builds in play.
//   node tools/perf/spawn3AB.mjs --base http://localhost:8843 --plan "police,police:old,falcon,falcon:old" --rounds 3
//        [--old "&spawn3=old"] [--cold] [--out runs.jsonl] [--strip dir] [--port 9343] [--hold 10]
// --cold: the origin's storage (tile cache, service worker) and the HTTP cache are cleared before each boot.
// --strip dir: one JPEG a second for the first 10 s of play (the screenshots cost frames: use apart from timing runs).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { acquire, LOCK_BUSY_EXIT } from "../gate/lock.mjs";
import { makeProfile, sweepProfiles } from "../gate/chromeProfile.mjs";

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const BASE = opt("base", "http://localhost:8843"), PLAN = opt("plan", "police,police:old"), ROUNDS = +opt("rounds", 1);
const OLDQ = opt("old", "&spawn3=old"), COLD = argv.includes("--cold"), OUT = opt("out", null), STRIP = opt("strip", null);
const PORT = +opt("port", 9343), HOLD = +opt("hold", 10), EXTRA = opt("query", "");
const MAXS = +opt("max", 150);
const CHROME = opt("chrome", "C:/Program Files/Google/Chrome/Application/chrome.exe");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freeGB = () => { const r = spawnSync("powershell", ["-NoProfile", "-Command", "(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory"], { encoding: "utf8" }); return +r.stdout.trim() / 1048576; };

let lock;
try { lock = await acquire("browser", { owner: process.env.UCCLE_LOCK_OWNER || "spawn3", waitS: +opt("lock-wait", 1800) }); }
catch (e) { if (e.code === LOCK_BUSY_EXIT) { console.log(`lock busy: ${e.message}`); process.exit(LOCK_BUSY_EXIT); } throw e; }
if (freeGB() < 3) { console.log(`only ${freeGB().toFixed(1)} GB free: no Chrome below 3 GB`); lock.release(); process.exit(3); }
sweepProfiles({ log: () => {} });
// --profile dir: a kept profile (warm tile / HTTP / GPU shader caches across invocations; delete it when done)
const KEEP = opt("profile", null);
const profile = KEEP ? (fs.mkdirSync(KEEP, { recursive: true }), { dir: KEEP, remove: () => {} }) : makeProfile("spawn3");
const chrome = spawn(CHROME, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile.dir}`, "--mute-audio", "--no-first-run", "--no-default-browser-check",
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--window-size=1600,900",
  "--enable-precise-memory-info", "about:blank"], { stdio: "ignore" });
let done = false;
const cleanup = () => {
  if (done) return; done = true;
  spawnSync("taskkill", ["/PID", String(chrome.pid), "/T", "/F"], { stdio: "ignore" });
  try { profile.remove(); } catch { /* swept next time */ }
  lock?.release();
};
process.on("exit", cleanup); process.on("SIGINT", () => { cleanup(); process.exit(130); });

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { const [r, j] = wait.get(d.id); wait.delete(d.id); d.error ? j(new Error(d.error.message)) : r(d.result); } };
  const send = (method, params = {}) => new Promise((r, j) => { const i = ++id; wait.set(i, [r, j]); ws.send(JSON.stringify({ id: i, method, params })); });
  return { send, close: () => ws.close() };
}
let ver = null;
for (let i = 0; i < 120 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch { await sleep(500); } }
if (!ver) throw new Error("no CDP");
const B = await connect(ver.webSocketDebuggerUrl);
const DUP = !argv.includes("--nodup");   // (--nodup: no WGSL-repeat probe: timing runs)
const initText = fs.readFileSync(path.join(HERE, "debug/bootTimeline.js"), "utf8") + (!DUP ? "" : `
// (spawn3) node builds whose WGSL pair was already built by an earlier build (a wasted build: three's stage cache then
// shares the program, the node build was paid anyway): per material key and per cache-miss reason
(() => { const h = window.__bootHook; window.__bootHook = (renderer) => { h(renderer); const N = renderer._nodes, g = N.getForRender, seen = new Map();
  const D = (window.__boot.dup = { n: 0, dup: 0, ms: 0, dupMs: 0, objSpecific: 0, byMat: {}, diff: {}, objs: {} });
  N.getForRender = function (ro, y = null) {
    if (this.get(ro).nodeBuilderState !== undefined || this.nodeBuilderCache.has(this.getForRenderCacheKey(ro))) return g.call(this, ro, y);
    const n0 = this.nodeBuilderCache.size, t = performance.now(), sync = y === null;
    const note = (st) => { const ms = performance.now() - t; if (!st || !st.fragmentShader) return; D.n++; if (sync) D.ms += ms; else D.async = (D.async || 0) + 1; if (this.nodeBuilderCache.size === n0) D.objSpecific++;
      const key = (st.vertexShader || "") + "|" + st.fragmentShader; const k = ((sync ? "" : "A ") + (ro.material.isShadowPassMaterial ? "SH " + (renderer._currentSourceMaterial?.name || renderer._currentSourceMaterial?.type || "") : (ro.material.name || ro.material.type))).replace(/\\d+/g, "#").slice(0, 50);
      const comp = () => { let cpk = null, geo = null, dyn = null; try { cpk = N.getCustomProgramCacheKey(ro.material, ro.scene); } catch {} try { geo = ro.getGeometryCacheKey(); } catch {} try { dyn = ro.getDynamicCacheKey(); } catch {}
        return { mat: ro.material, src: renderer._currentSourceMaterial || null, cpk, geo, dyn, cnt: !ro.object.isInstancedMesh && ro.object.count > 1, recv: ro.object.receiveShadow, st: ro.context?.stateKey, obj: (() => { let o = ro.object, p = []; for (let i = 0; o && i < 6; i++, o = o.parent) if (o.name) { p.push(o.name); if (p.length >= 2) break; } return p.join("<") + " [" + Object.keys(ro.object.geometry?.attributes || {}).join(",") + "]" + (ro.material.transparent ? " T" : ""); })() }; };
      if (seen.has(key)) { D.dup++; if (sync) D.dupMs += ms; const e = (D.byMat[k] ||= [0, 0, 0, 0]); e[0]++; e[1] += sync ? ms : 0;
        const f0 = seen.get(key), c = comp(); if (f0 && typeof f0 === "object") { const dd = (D.diff[k] ||= {}); const why = [c.mat === f0.mat ? "sameMat" : "otherMat", c.src && c.src === f0.src ? "sameSrc" : "", c.cpk === f0.cpk ? "" : "cpk", c.geo === f0.geo ? "" : "geo", c.dyn === f0.dyn ? "" : "dyn", c.cnt || f0.cnt ? "countUuid" : "", c.recv === f0.recv ? "" : "recv", c.st === f0.st ? "" : "state"].filter(Boolean).join("+"); dd[why] = (dd[why] || 0) + 1; (D.objs[k] ||= {}); D.objs[k][c.obj.slice(0, 90)] = (D.objs[k][c.obj.slice(0, 90)] || 0) + 1; } }
      else { seen.set(key, comp()); const e = (D.byMat[k] ||= [0, 0, 0, 0]); e[2]++; e[3] += sync ? ms : 0; } };
    const r = g.call(this, ro, y);
    if (r && typeof r.then === "function") return r.then((st) => { note(st); return st; });
    note(r); return r;
  }; }; })();
`);

// the page-side summary (one evaluate after the hold window)
const SUMMARY = `(() => {
  const B = window.__boot || {}, play = globalThis.__playAt ?? null, cover = window.__coverAt ?? null;
  const r = (x) => x == null ? null : Math.round(x);
  const jobs = (B.jobs || []).filter((j) => j.e != null && cover != null && j.e >= cover && (play == null || j.s <= play));
  const late = [...jobs].sort((a, b) => b.e - a.e).slice(0, 12).map((j) => [j.name, j.s - (cover|0), j.e - (cover|0), j.first ? 1 : 0]);
  const pipes = (B.pipes || []), ac = pipes.filter((p) => !p.sync && p.t >= cover && (play == null || p.t <= play));
  const sync = pipes.filter((p) => p.sync && p.t >= cover);
  const gaps = (B.gaps || []).filter((g) => play != null && g[0] >= play && g[0] <= play + ${HOLD * 1000});
  const builds = (B.builds || []).filter((b) => play != null && b[0] >= play && b[0] <= play + ${HOLD * 1000});
  const fl = globalThis.__flushes || [];
  const reqs = (globalThis.__tileTrace?.reqs || []).filter((q) => !q.lite && (play == null || q.req <= play));
  const hits = new Map(); for (const q of reqs) if (q.recv != null) hits.set(q.name, q.hit);
  return {
    url: location.search, cover: r(cover), play: r(play), c2p: play != null && cover != null ? r(play - cover) : null,
    area: globalThis.__areaTrace || null, gameTimes: globalThis.__gameTimes || null,
    flush: { n: fl.length, jobs: fl.reduce((a, f) => a + f.jobs, 0), drawables: fl.reduce((a, f) => a + f.drawables, 0), ms: fl.reduce((a, f) => a + f.ms, 0), each: fl.map((f) => [f.jobs, f.drawables, f.ms]) },
    jobsAfterCover: jobs.length, jobMsAfterCover: jobs.reduce((a, j) => a + (j.e - Math.max(j.s, cover)), 0), late,
    pipes: { asyncAfterCover: ac.length, asyncLastDone: r(Math.max(0, ...ac.map((p) => p.done || 0)) - cover), asyncMedianMs: (() => { const m = ac.map((p) => p.ms).filter((x) => x > 0).sort((a, b) => a - b); return m[m.length >> 1] ?? null; })(),
      syncAfterCover: sync.length, syncInPlay: sync.filter((p) => play != null && p.t >= play && p.t <= play + ${HOLD * 1000}).map((p) => [r(p.t - play), p.ms, p.label]).slice(0, 10) },
    frames: { over50: gaps.length, max: Math.max(0, ...gaps.map((g) => g[1])), top: [...gaps].sort((a, b) => b[1] - a[1]).slice(0, 6).map((g) => [g[0] - (play|0), g[1]]) },
    buildsInPlay: { n: builds.length, over10: builds.filter((b) => b[1] > 10).map((b) => [b[0] - (play|0), b[1], b[2], b[3]]).slice(0, 10) },
    tiles: { n: hits.size, hits: [...hits.values()].filter((h) => h === true).length },
    landmarks: (B.logs || []).filter((l) => /shaders \\d+ ms/.test(l[1])).map((l) => [l[0] - (cover|0), l[1].slice(0, 90)]),
    staged: globalThis.__spawn3 || null,
    dup: B.dup ? { n: B.dup.n, ms: Math.round(B.dup.ms), dup: B.dup.dup, dupMs: Math.round(B.dup.dupMs), objSpecific: B.dup.objSpecific, async: B.dup.async || 0,
      top: Object.entries(B.dup.byMat).sort((a, b) => (b[1][1] + b[1][3]) - (a[1][1] + a[1][3])).slice(0, 30).map(([k, v]) => [k, v[0], Math.round(v[1]), v[2], Math.round(v[3]), B.dup.diff[k] || null, Object.entries(B.dup.objs[k] || {}).sort((a, b) => b[1] - a[1]).slice(0, 5)]) } : null,
    // per 2 s from navigation to play + HOLD: async pipelines started / done / in flight at the bucket's end, sync
    // pipeline ms, node-build ms (main thread), long-task ms
    tl: (() => { const end = (play ?? performance.now()) + ${HOLD * 1000}, n = Math.ceil(end / 2000), T = Array.from({ length: n }, (_, i) => [i * 2, 0, 0, 0, 0, 0, 0]);
      const at = (t) => T[Math.min(n - 1, Math.max(0, Math.floor(t / 2000)))];
      for (const p of pipes) { if (p.sync) at(p.t)[4] += p.ms; else { at(p.t)[1]++; if (p.done) at(p.done)[2]++; } }
      for (const b of (B.builds || [])) at(b[0])[5] += b[1];
      for (const l of (B.long || [])) at(l[0])[6] += l[1];
      for (const row of T) { const te = (row[0] + 2) * 1000; row[3] = pipes.filter((p) => !p.sync && p.t < te && (!p.done || p.done > te)).length; row[4] = Math.round(row[4]); row[5] = Math.round(row[5]); }
      return T; })(),
    flushMain: (globalThis.__flushes || []).map((f) => (f.chunks || []).reduce((a, c) => a + c[2], 0)),
    pipeLabels: (() => { const by = {}; for (const p of ac) { const k = (p.label || "").replace(/\\d+/g, "#").slice(0, 50); by[k] = (by[k] || 0) + 1; } return Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 15); })(),
    pipesBeforeCover: pipes.filter((p) => p.t < cover).length,
    // the node builds (main thread) between the cover and play: by material key and by object name, [n, ms]
    buildsHold: (() => { const b = (B.builds || []).filter((x) => x[0] >= cover && (play == null || x[0] <= play)); const by = {}, byO = {}, byS = [0, 0];
      for (const [t, ms, k, o, sh] of b) { const key = k.replace(/\\d+/g, "#"); (by[key] ||= [0, 0]); by[key][0]++; by[key][1] += ms; const ok = (o || "-").replace(/\\d+/g, "#"); (byO[ok] ||= [0, 0]); byO[ok][0]++; byO[ok][1] += ms; byS[sh ? 1 : 0] += ms; }
      const top = (m) => Object.entries(m).sort((x, y) => y[1][1] - x[1][1]).slice(0, 25).map(([k, v]) => [k, v[0], Math.round(v[1])]);
      return { n: b.length, ms: Math.round(b.reduce((a, x) => a + x[1], 0)), sceneMs: Math.round(byS[0]), shadowMs: Math.round(byS[1]), byMat: top(by), byObj: top(byO) }; })(),
    buildsBeforeCover: (() => { const b = (B.builds || []).filter((x) => x[0] < cover); return [b.length, Math.round(b.reduce((a, x) => a + x[1], 0))]; })(),
    errs: (window.__errs || []).slice(0, 40),
    heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
  };
})()`;

const plan = PLAN.split(",").map((s) => s.trim()).filter(Boolean);
const out = OUT ? fs.openSync(OUT, "a") : null;
let prev = null;
for (let round = 0; round < ROUNDS; round++) {
  for (const item of plan) {
    const [game, variant] = item.split(":");
    if (freeGB() < 1.5) { console.log("free memory < 1.5 GB: pausing 60 s"); await sleep(60000); if (freeGB() < 1.5) { console.log("still low: stop"); process.exit(4); } }
    const url = `${BASE}/viewer/index.html?game=${game}${variant === "old" ? OLDQ : ""}${EXTRA}`;
    // a fresh tab (rule perf-fresh-tab): open the new one, close the old one, then navigate
    const { targetId } = await B.send("Target.createTarget", { url: "about:blank" });
    if (prev) { try { await B.send("Target.closeTarget", { targetId: prev }); } catch { /* gone */ } }
    prev = targetId;
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const t = list.find((x) => x.id === targetId);
    const C = await connect(t.webSocketDebuggerUrl);
    await C.send("Page.enable"); await C.send("Runtime.enable");
    if (COLD) {
      await C.send("Network.enable");
      await C.send("Network.clearBrowserCache");
      await C.send("Storage.clearDataForOrigin", { origin: BASE, storageTypes: "all" });
    }
    await C.send("Page.addScriptToEvaluateOnNewDocument", { source: "try{localStorage.setItem('uccle-sound','off')}catch(e){}" });
    await C.send("Page.addScriptToEvaluateOnNewDocument", { source: initText });
    // console errors / warnings (a node build that failed falls back to a plain material: must be none new)
    await C.send("Page.addScriptToEvaluateOnNewDocument", { source: "(()=>{const E=window.__errs=[];for(const k of [\"error\",\"warn\"]){const o=console[k].bind(console);console[k]=(...a)=>{try{E.push([k,Math.round(performance.now()),a.map(String).join(\" \").slice(0,200)])}catch(e){};o(...a)}}})()" });
    await C.send("Page.bringToFront");
    const t0 = Date.now();
    await C.send("Page.navigate", { url });
    const ev = async (expr) => { const r = await C.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, timeout: 60000 }); return r.result?.value; };
    let play = null, err = null;
    while (Date.now() - t0 < MAXS * 1000) {
      await sleep(5000);
      try { play = await ev("globalThis.__playAt ?? null"); } catch (e) { err = e.message; break; }
      if (play != null) break;
    }
    const shots = [];
    if (play != null && STRIP) {
      fs.mkdirSync(STRIP, { recursive: true });
      for (let s = 0; s <= HOLD; s++) {
        const { data } = await C.send("Page.captureScreenshot", { format: "jpeg", quality: 60 });
        const f = path.join(STRIP, `${game}_${variant || "new"}_r${round}_${String(s).padStart(2, "0")}s.jpg`);
        fs.writeFileSync(f, Buffer.from(data, "base64")); shots.push(f);
        await sleep(1000);
      }
    } else if (play != null) await sleep(HOLD * 1000 + 1000);
    let res;
    try { res = await ev(SUMMARY); } catch (e) { res = { error: e.message }; }
    res = { game, variant: variant || "new", round, cold: COLD, wallS: Math.round((Date.now() - t0) / 1000), err, shots: shots.length, ...res };
    console.log(`${game}:${variant || "new"} r${round}${COLD ? " cold" : ""}: cover ${res.cover} play ${res.play} c2p ${res.c2p} area ${JSON.stringify(res.area?.[Object.keys(res.area || {}).pop()] || null)} frames>50 ${res.frames?.over50} max ${res.frames?.max}`);
    if (out != null) fs.writeSync(out, JSON.stringify(res) + "\n");
    await C.send("Page.navigate", { url: "about:blank" }).catch(() => {});
    C.close();
  }
}
if (prev) { try { await B.send("Target.closeTarget", { targetId: prev }); } catch { /* gone */ } }
B.close();
cleanup();
process.exit(0);
