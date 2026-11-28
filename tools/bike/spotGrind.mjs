// GRINDS ROUND 2, THE STREET CORNER, THE 180, K51, the kid's placeholder textures (claude/bikegrind, rule
// bike-grind-tagged-edges): the checks tools/bike/spotTest.mjs runs (gate row `bikespot`), per feel.
//   lock-on to EVERY tagged edge from a drop beside it (the forgiving window), none from a bad angle / too far, none
//   beside an untagged edge; the balance falls when ignored (soft, no crash) and holds with input; Space pops off; the
//   end of a line is ridden off (no crash); the kinked rail followed over its two kinks; the three grinds (double-peg,
//   feeble, smith) by the lean keys, their poses; a stall drops off softly; the 180 lands facing back (fakie) and turns
//   round; the double tap / T in the key layer; ?grinds=old; the K51 piece; the kid's placeholders filterable.
import fs from "node:fs";
import { DT, BIKE, BIKE_GRIND, GRIND_KINDS, createBikeState, stepBike, bikeSpeed } from "../../viewer/bike/bikePhysics.js";
import { spotEdgeLines, spotEdges, SPOT, GRAFFITI, graffitiLayout, pieceWidth, SPOT_SPOTS } from "../../viewer/bike/bikeSpot.js";
import { EDGE_NAMES } from "../../viewer/bike/bikeEdges.js";
import { CORNER, kinkRailPts } from "../../viewer/bike/bikeCorner.js";

const hyp = (a, b) => Math.sqrt(a * a + b * b);
const clampN = (v) => Math.max(-1, Math.min(1, v));
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : String(v)), f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : String(v));
const HUB = BIKE.cgHeight - BIKE.wheelR;        // the hubs under the CoM at rest (pitch 0, legs 0)

export function grindChecks({ check, env, FEELN }) {
  const LINES = spotEdgeLines(), E = spotEdges;
  const label = (i) => LINES[i].what || `${EDGE_NAMES[LINES[i].type]} ${i}`;
  const lineOf = (s) => (s.grindSeg >= 0 ? E.segLine[s.grindSeg] : -1);
  // a bike dropped beside line li: at u m along its first long-enough segment, off m out from its side (plan, past half
  // its width), pegs `above` m over the top, falling, v m/s along it (ang rad off it), steered by input(s)
  const drop = (li, { u = 0.8, side = 1, off = 0.25, above = 0.1, v = 3.5, ang = 0, secs = 1.2, input = null, stop = null, seg = 0 } = {}) => {
    const P = LINES[li].pts, a = P[seg], b = P[seg + 1], L = hyp(b[0] - a[0], b[2] - a[2]), tx = (b[0] - a[0]) / L, tz = (b[2] - a[2]) / L;
    const uu = Math.min(u, L * 0.5), px = a[0] + tx * uu, pz = a[2] + tz * uu, py = a[1] + (b[1] - a[1]) * uu / L;
    const lx = -tz, lz = tx, d = LINES[li].width / 2 + off;
    const x = px + lx * d * side, z = pz + lz * d * side;
    const c = Math.cos(ang * side), sn = Math.sin(ang * side), vx = (tx * c - tz * sn) * v, vz = (tz * c + tx * sn) * v;
    const s = createBikeState(x, z, Math.atan2(vx, vz), 0);
    s.y = py + BIKE.pegR + above + HUB; s.vx = vx; s.vz = vz; s.vy = -0.3; s.air = true; s.airT = 0.3; s.airMax = s.y; s.sinceContact = 1;
    s._line = -1; s._maxBal = 0; s._kinks = 0; s._lastSeg = -1;
    for (let i = 0, N = Math.round(secs / DT); i < N; i++) {
      stepBike(s, input ? input(s, i * DT) : {}, env);
      if (s.grindSeg >= 0) { if (s._line < 0) s._line = lineOf(s); s._maxBal = Math.max(s._maxBal, Math.abs(s.grindBal)); if (s._lastSeg >= 0 && s.grindSeg !== s._lastSeg) s._kinks++; s._lastSeg = s.grindSeg; }
        if (s.grindExits && !s._exit1) s._exit1 = s.grindExit;
      if (stop && stop(s)) break;
    }
    return s;
  };
  const balance = (k = 3) => (s) => ({ steer: s.grindSeg >= 0 ? clampN(-s.grindBal * k) : 0 });
  const grindable = LINES.map((l, i) => i).filter((i) => LINES[i].grind);

  // ---- lock-on: every tagged edge, from its side (both sides where both are open), a snap onto THAT line
  {
    const bad = [], ok = [];
    for (const li of grindable) {
      // (the bench lips: from the front; a planter / wall from outside; the funbox edges from outside the box)
      const sides = LINES[li].what?.startsWith("planter") ? [-1] : LINES[li].type === EDGE_NAMES.indexOf("bench") ? [benchFront(LINES[li])] : LINES[li].what === "funbox edge" ? [LINES[li].pts[0][0] < 0 ? -1 : 1].map((sx) => sx * Math.sign(LINES[li].pts[1][2] - LINES[li].pts[0][2]) * -1) : [1, -1];
      for (const side of sides) {
        const s = drop(li, { side, secs: 0.6, input: balance() });
        if (s._line !== li) bad.push(`${label(li)} side ${side}: ${s._line < 0 ? "no lock-on" : `locked onto ${label(s._line)}`}`);
        else ok.push(label(li));
      }
    }
    check("GRINDS: a hop onto EVERY tagged edge locks on (dropped beside it, falling, along it: the bench lips, ledge, handrail, funbox rail + edges, flat rail, kinked rail, low wall, kerb run, planters)", !bad.length,
      bad.slice(0, 6).join("; ") || `${ok.length} lock-ons on ${grindable.length} edges`, "all");
    // the forgiving window: 0.4 m out, 25 deg off, pegs 25 cm over
    const loose = [];
    for (const li of grindable) { if (LINES[li].type === EDGE_NAMES.indexOf("bench") || LINES[li].what?.startsWith("planter") || LINES[li].what === "funbox edge") continue; const s = drop(li, { off: 0.4, ang: 0.43, above: 0.25, secs: 0.6 }); if (s._line !== li) loose.push(label(li)); }
    check("GRINDS: the lock-on window is forgiving (0.4 m out, 25 deg off the edge, the pegs 25 cm over it: still locks on)", !loose.length, loose.join(", ") || "all", "all");
    const wrong = [];
    for (const li of grindable) {
      if (LINES[li].what?.startsWith("planter") || LINES[li].type === EDGE_NAMES.indexOf("bench") || LINES[li].what === "funbox edge") continue;
      const a = drop(li, { ang: 0.96, secs: 0.4 }), f = drop(li, { off: 0.75, secs: 0.4 }), lo = drop(li, { above: -0.15, secs: 0.4 });
      if (a.grinds) wrong.push(`${label(li)}: at 55 deg`); if (f.grinds) wrong.push(`${label(li)}: 0.75 m out`); if (lo.grinds) wrong.push(`${label(li)}: pegs under it`);
    }
    check("GRINDS: no lock-on from a bad angle (55 deg) / too far (0.75 m) / under the top", !wrong.length, wrong.slice(0, 6).join("; ") || "none", "none");
  }
  // ---- untagged edges: no grind (a kicker landing's deck side, the manual pad, the stair block's platform side, the
  // shelter's roof, the bollards' tops)
  {
    const K = SPOT.kickers[0], M = SPOT.pad, ST = SPOT.stairs, Sh = CORNER.shelter;
    const tries = [
      ["the kicker landing's deck side", K.xc - K.lw / 2 - 0.25, K.zl + 0.1, K.land, 0],
      ["the manual pad's side", M.xc - M.w / 2 - 0.25, M.z0 + 1, M.h, 0],
      ["the stair block's platform side", ST.xc - ST.w / 2 - 0.25, ST.zp + 0.3, ST.h, 0],
      ["the bollards' row", CORNER.bollards[0][0] - 0.5, CORNER.bollards[0][1] + 0.2, CORNER.bollard.h, Math.PI / 2],
      ["the shelter's roof edge", Sh.x0 + 0.5, Sh.zf + 0.4, 1.2, Math.PI / 2],
    ];
    const got = [];
    for (const [name, x, z, top, h] of tries) {
      const s = createBikeState(x, z, h, 0); s.y = top + BIKE.pegR + 0.1 + HUB; s.vx = Math.sin(h) * 3.5; s.vz = Math.cos(h) * 3.5; s.vy = -0.3; s.air = true; s.airT = 0.3; s.sinceContact = 1;
      for (let i = 0; i < 72; i++) stepBike(s, {}, env);
      if (s.grinds) got.push(name);
    }
    check("GRINDS: nothing untagged grinds (a kicker deck's side, the manual pad, the stair platform's side, the bollards, the shelter's roof)", !got.length, got.join(", ") || `${tries.length} tried, 0 grinds`, "0 grinds");
  }
  // ---- the balance: ignored it falls (soft: no crash, the landing at worst sketchy); held with A / D it reaches the end
  {
    const W = LINES.findIndex((l) => l.what === "low wall");
    const ign = drop(W, { secs: 4, u: 0.6 }), held = drop(W, { secs: 5, u: 0.6, v: 4.6, input: balance() });
    const ok = ign.grindExit === "fell off" && ign.crashes === 0 && ign.flow.g.softFalls === 1 && held.grindExit === "end" && held.crashes === 0 && held._maxBal < 0.9;
    check("GRINDS: the balance - ignored on the low wall it falls off within 2.5 s (a soft fall, no crash); kept with A / D it rides to the end", ok,
      `ignored: "${ign.grindExit}" after ${f1(ign.grindDist)} m (${f2(ign.grindDist / 3.5)} s), ${ign.crashes} crashes, landing ${ign.lastLanding?.band}; held: "${held.grindExit}" after ${f1(held.grindDist)} m, |bal| max ${f2(held._maxBal)}, ${held.crashes} crashes`, "fell off soft / end");
    // speed bleeds; zero speed = a stall, then off to the side softly
    const st = drop(W, { v: 0.35, secs: 3, input: balance() });
    check("GRINDS: slow onto the wall = a stall, then off to the side (soft, no crash)", st.grindExit === "stall" && st.crashes === 0, `"${st.grindExit}" at ${f2(st.t)} s, ${st.crashes} crashes`, "stall, no crash");
    const R = LINES.findIndex((l) => l.what === "flat rail"), v0 = 4;
    const fr = drop(R, { v: v0, secs: 4, u: 0.3, input: balance() });
    check("GRINDS: the flat rail ridden to its end and off (the speed bleeds; rolled off, no crash, not a bail)", fr.grindExit === "end" && fr.crashes === 0 && fr.lastLanding?.band !== "bail" && bikeSpeed(fr) < v0,
      `"${fr.grindExit}" after ${f1(fr.grindDist)} m, out at ${f1(bikeSpeed(fr))} m/s (in at ${v0}), landing ${fr.lastLanding?.band}`, "end, no crash");
    const pop = drop(R, { v: 4, secs: 2.5, u: 0.3, input: (s, t) => ({ ...balance()(s), hop: t > 0.4 && t < 0.7 }) });
    check("GRINDS: Space pops off mid-way (up, lands, rides on)", pop._exit1 === "hop" && pop.crashes === 0 && pop.lastLanding && pop.lastLanding.band !== "bail", `"${pop._exit1}" then "${pop.grindExit}", landing ${pop.lastLanding?.band}, ${pop.crashes} crashes`, "hop, no crash");
  }
  // ---- the kinked rail: from the platform, over both kinks, to its end
  {
    const KR = LINES.findIndex((l) => l.what === "kinked rail"), kp = kinkRailPts();
    const s = drop(KR, { side: 1, u: 0.3, v: 3, secs: 5, input: balance() });
    const len = kp.slice(1).reduce((a, p, i) => a + hyp(p[0] - kp[i][0], p[2] - kp[i][2]), 0);
    check("GRINDS: the KINKED rail (flat - down the stairs - flat): followed over both kinks to its end, no crash", s.grindExit === "end" && s._kinks >= 2 && s.grindDist > len - 0.6 && s.crashes === 0 && s.lastLanding?.band !== "bail",
      `"${s.grindExit}" after ${f1(s.grindDist)} m of ${f1(len)}, ${s._kinks} kinks, landing ${s.lastLanding?.band}, ${s.crashes} crashes`, "end, 2 kinks");
  }
  // ---- the three grinds: the lean keys pick them; their poses
  {
    const Ld = LINES.findIndex((l) => l.what === undefined && l.type === EDGE_NAMES.indexOf("wall"));
    const kind = (lean) => { let pose = null; const s = drop(Ld, { secs: 1.0, input: (q) => ({ ...balance()(q), lean }), stop: (q) => { if (q.grindSeg >= 0 && q.grindT > 0.6 && !pose) pose = { kind: q.flow.g.kind, pitch: q.pitch, cross: Math.abs(((q.heading - q._g0[3] + 3 * Math.PI) % (2 * Math.PI)) - Math.PI), front: q.wheelY[0] - q.wheelY[1] }; return !!pose; } }); return { s, pose }; };
    const d = kind(0), fe = kind(-1), sm = kind(1);
    const ok = d.pose && fe.pose && sm.pose && d.pose.kind === 0 && fe.pose.kind === 1 && sm.pose.kind === 2 && fe.pose.front > 0.15 && fe.pose.cross > 0.2 && sm.pose.front < -0.05 && sm.pose.cross > 0.1 && Math.abs(d.pose.front) < 0.03;
    const t = (r) => (r.pose ? `${GRIND_KINDS[r.pose.kind]} (front ${f2(r.pose.front)} m, ${f1(r.pose.cross * 57.3)} deg across)` : "no grind");
    check("GRINDS: the three grinds by the lean keys - none = double-peg (level), Z = feeble (front wheel up over the edge, turned across), X = smith (front dropped, turned away)", ok, `${t(d)}; ${t(fe)}; ${t(sm)}`, "all three");
  }
  // ---- the hooks: sparks on steel at speed, none on the wooden bench lip
  {
    const R = LINES.findIndex((l) => l.what === "flat rail"), Bn = LINES.findIndex((l) => l.type === EDGE_NAMES.indexOf("bench"));
    let spR = 0, spB = 0, sc = 0;
    drop(R, { v: 4, secs: 0.8, input: balance(), stop: (q) => { spR = Math.max(spR, q.flow.g.spark); sc = Math.max(sc, q.flow.g.scrape); return false; } });
    drop(Bn, { v: 4, side: benchFront(LINES[Bn]), secs: 0.6, input: balance(), stop: (q) => { spB = Math.max(spB, q.flow.g.spark); return false; } });
    check("GRINDS: the sound / sparks hooks (scrape + spark on the steel rail at 4 m/s, no sparks off the wooden bench)", spR > 0.3 && sc > 0.5 && spB === 0, `rail: spark ${f2(spR)}, scrape ${f2(sc)}; bench: spark ${f2(spB)}`, "rail > 0.3, bench 0");
  }
  // ---- ?grinds=old: the round-2 grind (the helper holds the balance, no kinds)
  {
    const W = LINES.findIndex((l) => l.what === "low wall"), keep = { ...BIKE_GRIND };
    BIKE_GRIND.on = 0; BIKE_GRIND.spin180 = 0;
    const s = drop(W, { secs: 4, u: 0.6, v: 4.6, input: () => ({ lean: -1 }) });
    Object.assign(BIKE_GRIND, keep);
    check("?grinds=old (BIKE_GRIND.on 0): the round-2 grind - its helper holds an ignored balance to the end, the lean keys pick nothing", s.grindExit === "end" && s.crashes === 0 && s.flow.g.kinds[1] === 0, `"${s.grindExit}" after ${f1(s.grindDist)} m`, "end");
  }
  // ---- THE 180: a charged hop on the flat, T in the air: lands facing back (fakie), then turns round, no crash
  {
    const spin = (when = "air", v = 4.5) => {
      const s = createBikeState(2, -12.5, -Math.PI / 2, 0); s.vx = -v; s.y = 0 + (BIKE.cgHeight - BIKE.gravity / 2 / BIKE.springK);
      let fakieAt = -1, pivotEnd = -1, landedBack = null;
      for (let i = 0; i < 4 * 120; i++) {
        const t = i * DT, held = t > 0.3 && t < 0.62, rel = t >= 0.62 && t < 0.64;
        const ask = when === "air" ? (i === Math.round(0.72 / DT) ? 1 : 0) : (i === Math.round(0.58 / DT) ? 1 : 0);
        const n0 = s.landings;
        stepBike(s, { hop: held, spin: ask, pedal: 0 }, env);
        if (s.landings > n0 && !landedBack) { const hv = Math.atan2(s.vx, s.vz); let e = s.heading - hv; e -= Math.round(e / (2 * Math.PI)) * 2 * Math.PI; landedBack = { off: Math.abs(e), band: s.lastLanding.band, air: s.lastLanding.air }; }
        if (s.flow.g.fakieLand && fakieAt < 0) fakieAt = t;
        if (s.flow.g.pivots && pivotEnd < 0) pivotEnd = t;
        void rel;
      }
      return { s, landedBack, fakieAt, pivotEnd };
    };
    const a = spin("air"), b = spin("ground");
    const ok = (r) => r.landedBack && r.landedBack.off > Math.PI - 0.45 && r.landedBack.band !== "bail" && r.s.crashes === 0 && r.s.flow.g.spins >= 1 && r.pivotEnd > 0 && bikeSpeed(r.s) > 1;
    const t = (r) => (r.landedBack ? `landed ${f1(r.landedBack.off * 57.3)} deg off the travel (${r.landedBack.band}, ${f2(r.landedBack.air)} s air), turned round at ${f2(r.pivotEnd)} s, riding on at ${f1(bikeSpeed(r.s))} m/s, ${r.s.crashes} crashes` : "no landing");
    check("THE 180: T in the air after a charged hop (and T pressed just before the hop): lands facing back (fakie, > 154 deg), rolls back, turns round, rides on forward, no crash", ok(a) && ok(b), `air: ${t(a)}; buffered: ${t(b)}`, "both");
  }
  // ---- the key layer: a double tap of A / D (or the arrows) or T = the 180's pulse; a single tap is not
  {
    globalThis.addEventListener ||= () => {};
    return import("../../viewer/bike/bikeInput.js").then(({ BikeKeys, KEYS }) => {
      const k = new BikeKeys();
      const pulses = (events) => { const out = []; for (const [t, code, on] of events) (on ? k.press(code, t) : k.release(code, t)); for (let t = 0; t <= 800; t += 1000 / 120) { const i = k.sample(t, DT); if (i.spin) out.push(i.spin); } return out; };
      const dbl = pulses([[10, "KeyA", 1], [60, "KeyA", 0], [180, "KeyA", 1], [230, "KeyA", 0]]);
      const arrows = pulses([[10, "ArrowRight", 1], [60, "ArrowRight", 0], [180, "ArrowRight", 1], [230, "ArrowRight", 0]]);
      const single = pulses([[10, "KeyD", 1], [60, "KeyD", 0], [600, "KeyD", 1], [650, "KeyD", 0]]);
      const tk = pulses([[10, "KeyT", 1], [60, "KeyT", 0]]);
      check("THE 180 keys: a double tap of A (left) / Right arrow (right) within 0.28 s or T = one 180 pulse; two taps 0.6 s apart = none", dbl.join() === "1" && arrows.join() === "-1" && single.length === 0 && tk.length === 1 && KEYS.spin.includes("KeyT"),
        `A A: [${dbl}], Right Right: [${arrows}], D .. D: [${single}], T: [${tk}]`, "[1], [-1], [], [1]");
    });
  }
}
/** the side (+1 left of the line's direction) a bench's lip is ridden from: its front */
function benchFront(line) { void line; return 1; }

/** K51 + the kid's placeholders (feel-independent) */
export function staticChecks({ check }) {
  const pc = GRAFFITI.piece, L = graffitiLayout(), w = pieceWidth(pc), lo = pc.cx - w / 2, hi = pc.cx + w / 2;
  const clash = L.filter((t) => t.face === pc.face && t.x + t.w > lo && t.x < hi);
  const names = new Set(L.map((t) => t.text));
  check("GRAFFITI: the K51 piece on the graffiti wall's riders' face (big: letters >= 55 % of the wall's height, >= 2.5 m wide; no tag over it; the old tags kept)", pc.text === "K51" && pc.face === "+z" && pc.cap / 512 >= 0.55 && w / 2048 * (SPOT.wall.x1 - SPOT.wall.x0) >= 2.5 && !clash.length && ["ZOOT", "KRAZ", "SKRT", "DIEWEG"].every((n) => names.has(n)),
    `"${pc.text}" on ${pc.face}: letters ${f2(pc.cap / 512 * SPOT.wall.h)} m high, ${f1(w / 2048 * (SPOT.wall.x1 - SPOT.wall.x0))} m wide; ${clash.length} tags over it; tags: ${[...names].join(" ")}`, "K51, clear");
  // (the WebGPU error at load, "Entry point's stage (Vertex) is not in the binding visibility ... @group(1) @binding(N)":
  // the kid's 1x1 placeholders were Nearest-filtered = unfilterable, the KTX2 that replaced them filterable: the swap
  // changed the bindings under the camera-fade twin's pipeline. Every placeholder now takes Linear filters)
  const src = fs.readFileSync(new URL("../../viewer/kid/kidModel.js", import.meta.url), "utf8");
  const stmts = src.split("\n").filter((l) => /new THREE\.DataTexture\(/.test(l));
  const bad = stmts.filter((l) => !/linearPlaceholder\(/.test(l));
  check("the kid's placeholder textures are filterable (Linear: the same bindings as the KTX2 that replaces them - the lab's WebGPU pipeline error at load)", stmts.length >= 2 && !bad.length, `${stmts.length} placeholders, ${bad.length} not linear`, "0");
  // ---- THE CONTROLS MENU + the controls audit: the menu's table = the live bindings
  return import("../../viewer/bike/bikeInput.js").then(({ KEYS, KEYS_DEFAULT, PAD, ONE_SHOT, CONTROLS, controlsActions, remapKey, resetKeys, saveKeys, loadKeys }) => {
    const { actions, lab } = controlsActions();
    const missing = Object.keys(KEYS).filter((k) => !actions.has(k)), stale = [...actions].filter((k) => !KEYS[k]);
    const labStale = [...lab].filter((c) => !ONE_SHOT.includes(c)), padMissing = Object.keys(KEYS).filter((k) => !PAD[k]);
    check("CONTROLS MENU: generated from the bindings - every KEYS action has a row, no row names a stale action / lab key, every action has its gamepad button", !missing.length && !stale.length && !labStale.length && !padMissing.length,
      `missing ${missing.join(",") || "-"}; stale ${stale.join(",") || "-"}; lab ${labStale.join(",") || "-"}; pad ${padMissing.join(",") || "-"} (${CONTROLS.reduce((a, g) => a + g.rows.length, 0)} rows in ${CONTROLS.length} groups)`, "none");
    const owner = new Map(), dup = [];
    for (const [k, list] of Object.entries(KEYS)) for (const c of list) { if (owner.has(c)) dup.push(`${c}: ${owner.get(c)} + ${k}`); owner.set(c, k); }
    for (const c of ONE_SHOT) if (owner.has(c)) dup.push(`${c}: ${owner.get(c)} + lab`);
    const far = Object.entries(KEYS).filter(([k, l]) => !l.some((c) => /^(Key[A-Z]|Space|Shift(Left|Right)|Arrow\w+)$/.test(c))).map(([k]) => k);
    const unsafe = [...ONE_SHOT, ...Object.values(KEYS).flat()].filter((c) => /^(F\d+|Tab|Alt\w*|Control\w*|Meta\w*)$/.test(c));
    check("CONTROLS AUDIT: no key with two jobs, every riding action on a letter / Space / Shift / an arrow (no far key), no key the browser takes (F1, Tab, Alt, Ctrl, Meta)", !dup.length && !far.length && !unsafe.length,
      `${dup.join("; ") || "no clash"}; far: ${far.join(",") || "-"}; unsafe: ${unsafe.join(",") || "-"}`, "none");
    // the remap: assigned, a conflict refused (then swapped on the second press), saved + loaded, reset
    const mem = new Map(), store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
    resetKeys();
    const r1 = remapKey("trick", "KeyY"), r2 = remapKey("trick", "KeyC"), r3 = remapKey("trick", "KeyC", { swap: true }), r4 = remapKey("trick", "KeyR");
    saveKeys(store); const saved = JSON.stringify(KEYS); resetKeys(); const afterReset = KEYS.trick[0]; loadKeys(store); const loaded = JSON.stringify(KEYS) === saved;
    const ok = r1.ok && !r2.ok && r2.owner === "pump" && r3.ok && KEYS.pump[0] === "KeyY" && !r4.ok && r4.owner === "lab" && afterReset === "KeyF" && loaded;
    resetKeys();
    check("CONTROLS REMAP: change a key (trick -> Y), a used key warns (C = pump) and swaps on the second press, a lab key is refused, saved + loaded (localStorage), reset to the defaults", ok && JSON.stringify(KEYS) === JSON.stringify(KEYS_DEFAULT),
      `Y ${r1.ok}; C ${r2.ok ? "taken" : `refused (${r2.owner})`} then ${r3.ok ? "swapped" : "?"}; R ${r4.ok ? "taken!" : "refused"}; reset -> ${afterReset}; loaded ${loaded}`, "all");
  }).then(async () => {
    // (claude/kidposture, rule hud-keys-from-menu: the grind HUD read "Z feeble · X smith" on an AZERTY while the menu
    // read W) the hint = the menu's lookup: an AZERTY layout map and a remap show in it; bikeSpot.js has no key string
    const C = await import("../../debug/bikeControls.js"), I = await import("../../viewer/bike/bikeInput.js");
    let calls = 0; const off = C.onKeyCaps(() => calls++);
    C.setLayoutMap(new Map([["KeyA", "q"], ["KeyD", "d"], ["KeyZ", "w"], ["KeyX", "x"], ["KeyW", "z"], ["KeyQ", "a"]]));
    const az = C.grindHelpText();
    I.remapKey("leanBack", "KeyY"); const rm = C.grindHelpText(); I.resetKeys(); C.setLayoutMap(null); off();
    const src = fs.readFileSync(new URL("../../debug/bikeSpot.js", import.meta.url), "utf8");
    const literal = /[A-Z] (feeble|smith)|[A-Z] \/ [A-Z]: keep the balance/.test(src);
    check("GRIND HUD hint in the player's layout + keys (the controls menu's lookup): AZERTY -> Q / D, W feeble; a remap shows; no key string in bikeSpot.js", /^Q \/ D: .*hold W feeble · X smith/.test(az) && /hold W feeble · Y smith/.test(rm) && calls >= 1 && !literal,
      `AZERTY "${az}"; remapped "${rm}"; ${literal ? "a key string left in bikeSpot.js" : "no key string"}`, "Q / D, W feeble, Y after the remap");
  }).then(() => check("the street corner's spots are in the menu (street corner, flat rail, kinked rail)", ["street corner", "flat rail", "kinked rail"].every((n) => SPOT_SPOTS[n]), Object.keys(SPOT_SPOTS).slice(-3).join(", "), "all"));
}
