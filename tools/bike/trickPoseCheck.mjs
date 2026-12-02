// THE AIR TRICKS ON THE RIG (claude/biketricks, rule bike-tricks-air): called by tools/kid/kidTest.mjs (gate rows `kid` and
// `kida`) with the kid on the BMX's node tree, the same way the lab poses him (bikeModel.update -> the BMX rig ->
// viewer/kid/trickPose.js -> riderIK.js ride). Each trick is driven by the real trick state (viewer/bike/bikeTricks.js
// trickStep, in the air, step by step) and checked at every step:
//   - NO POKE-THROUGH kid / bike: the kid's legs, torso and upper arms as capsules vs the BMX's frame tubes, both rims,
//     the bars (the hands holding the bars are the contact; in a no-hander / barspin they must be clear of them too);
//     kid A's clothes layers too (POKE.at, the riding poses' own check)
//   - THE CATCH: by the trick's end the hands are on the grips and the feet on the pedals again (the IK's targets the
//     riding ones, within 1 cm), the hands never pass through the bars (a barspin: >= 4 cm from the turning bar while
//     it turns; a no-hander: >= 15 cm off the grips at full)
//   - REST: the frame group and the Steer node exactly as with no trick once it is over; nothing NaN
const TAU = Math.PI * 2;

export async function trickPoseChecks({ THREE, gltf, rider, holder, bm, rig, check, POKE = null, label = "" }) {
  const { createTrickPose } = await import("../../viewer/kid/trickPose.js");
  const { createBikeState, bikePose } = await import("../../viewer/bike/bikePhysics.js");
  const { trickStep, TRICKS, TRICK_NAMES } = await import("../../viewer/bike/bikeTricks.js");
  const E = rig.empties, tp = createTrickPose(bm, rig);
  const wp = (o, v = new THREE.Vector3()) => o.getWorldPosition(v);
  const bone = (n) => gltf.scene.getObjectByName(n);
  const node = (n) => bm.root.getObjectByName(n);
  const segDist = (p, a, b) => { const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / Math.max(1e-12, ab.lengthSq()))); return a.clone().addScaledVector(ab, t).distanceTo(p); };
  const segSeg = (a0, a1, b0, b1) => { let d = 1e9; for (let i = 0; i <= 8; i++) { d = Math.min(d, segDist(a0.clone().lerp(a1, i / 8), b0, b1), segDist(b0.clone().lerp(b1, i / 8), a0, a1)); } return d; };
  // the bike as segments (world, live): the frame's tubes from its nodes, the rims as 16-gons, the bars
  const rim = (w) => { const o = node(w), pts = []; for (let a = 0; a < 16; a++) { const t = a / 16 * TAU; pts.push(new THREE.Vector3(0, Math.cos(t) * 0.254, Math.sin(t) * 0.254).applyMatrix4(o.matrixWorld)); } return pts.map((p, i) => [`${w} rim`, p, pts[(i + 1) % 16]]); };
  const bikeSegs = () => {
    const seat = wp(node("Seat")), bb = wp(node("Crank")), wr = wp(node("Wheel_R")), st = wp(node("Steer")), wf = wp(node("Wheel_F")), gl = wp(node("Grip_L")), gr = wp(node("Grip_R"));
    const mid = gl.clone().add(gr).multiplyScalar(0.5);
    return { frame: [["seat tube", seat, bb], ["chainstay", bb, wr], ["seat stay", seat, wr], ["top tube", seat, st], ["down tube", bb, st], ["fork", st, wf], ...rim("Wheel_R"), ...rim("Wheel_F")],
      bars: [["bars", gl, gr], ["stem", st, mid]] };
  };
  // the kid as capsules [a, b, radius]
  const LEGS = [["thigh_l", "calf_l", 0.07], ["calf_l", "foot_l", 0.05], ["foot_l", "ball_l", 0.045], ["thigh_r", "calf_r", 0.07], ["calf_r", "foot_r", 0.05], ["foot_r", "ball_r", 0.045]];
  const TORSO = [["spine_01", "spine_03", 0.11], ["spine_03", "neck_01", 0.1]];
  const ARMS = [["upperarm_l", "lowerarm_l", 0.04], ["upperarm_r", "lowerarm_r", 0.04]];
  const HANDS = [["lowerarm_l", "hand_l", 0.035], ["lowerarm_r", "hand_r", 0.035]];
  const clear = (caps, segs) => { let d = 1e9, what = ""; for (const [a, b, r] of caps) { const A = wp(bone(a)), B = wp(bone(b)); for (const [nm, p, q] of segs) { const x = segSeg(A, B, p, q) - r; if (x < d) { d = x; what = `${a} x ${nm}`; } } } return { d, what }; };
  // the no-trick pose of the bike's moving groups, to compare the rest with
  const s = createBikeState(0, 0, 0.3, 0), pose = {};
  Object.assign(s, { air: true, legs: 0.3, sinceContact: 1, crank: 0.7, steerAngle: 0 });
  const place = () => { bikePose(s, 1, pose); bm.update(s, pose, () => 0); rig.update(s); tp.apply(s, E); bm.root.updateMatrixWorld(true); const M = rider.ride(E, s, holder, null); gltf.scene.updateMatrixWorld(true); return M; };
  const restOf = () => ({ p: bm.bikeFrame.position.clone(), q: bm.bikeFrame.quaternion.clone(), st: node("Steer").quaternion.clone() });
  place(); const REST = restOf();
  const restM = place(), restArm = [...restM.armErr], restLeg = [...restM.legErr];
  const res = {};
  let nan = 0, worst = { d: 1e9, what: "" }, catchBad = [], barsBad = [], restBad = [];
  const TR = [["tailwhip", { trick: true }, true], ["barspin", { barspin: true }, true], ["no-hander", { nohand: true }, false], ["tabletop", { table: true }, false]];
  for (const [name, keys, tap] of TR) {
    for (const dir of tap ? [1, -1] : [1]) {
      s.flow.k.one = -1; s.flow.k.held = -1;
      let minD = { d: 1e9, what: "" }, minBar = 1e9, minOff = 1e9, steps = 0, pokeN = 0;
      const inp = { steer: dir < 0 ? -1 : 0 };
      for (let i = 0; i < 240; i++) {
        // a tap: pressed one step; a held trick: held 0.45 s, then let go
        for (const k of Object.keys(keys)) inp[k] = tap ? i === 0 : i < 54;
        trickStep(s, inp, false);
        const k = s.flow.k, M = place(); steps++;
        gltf.scene.traverse((o) => { if (o.isBone && !o.matrixWorld.elements.every(Number.isFinite)) nan++; });
        const B = bikeSegs();
        const turned = ((Math.abs(k.frame) % TAU) > 0.2 && (Math.abs(k.frame) % TAU) < TAU - 0.2) || k.table > 0.3;
        // the legs vs the frame while it is turned under them (on the pedals the feet ARE on it: the contact)
        // (on the pedals - a tabletop - the feet are the contact: the thighs / shins are checked; off them, the feet too)
        if (turned || k.feet > 0.5) { const c = clear(k.feet > 0.5 ? LEGS : LEGS.filter(([a]) => !a.startsWith("foot")), B.frame); if (c.d < minD.d) minD = c; }
        { const c = clear([...TORSO, ...ARMS], [...B.frame, ...B.bars]); if (c.d < minD.d) minD = c; }
        if (k.hands > 0.5) { const c = clear(HANDS, [...B.frame, ...B.bars]); if (c.d < minD.d) minD = c; }
        if (k.bars !== 0 && Math.abs(k.bars) > 0.3 && Math.abs(k.bars) < TAU - 0.3) for (const h of ["hand_l", "hand_r"]) for (const [, p, q] of B.bars) minBar = Math.min(minBar, segDist(wp(bone(h)), p, q));
        if (k.held === 2 && k.hands >= 1) minOff = Math.min(minOff, wp(bone("hand_l")).distanceTo(wp(E.grip_L)), wp(bone("hand_r")).distanceTo(wp(E.grip_R)));
        if (POKE && (i === 30 || i === 45)) { POKE.at(`trick ${name}`); pokeN++; }
        if (k.one < 0 && k.held < 0 && i > 2) {
          // over: the catch + the rest
          const errA = Math.max(...M.armErr.map((v, j) => Math.abs(v - restArm[j]))), errL = Math.max(...M.legErr.map((v, j) => Math.abs(v - restLeg[j])));
          if (errA > 0.01 || errL > 0.01 || k.hands !== 0 || k.feet !== 0 || k.table !== 0) catchBad.push(`${name}: arms ${(errA * 100).toFixed(1)} legs ${(errL * 100).toFixed(1)} cm`);
          const R = restOf();
          if (R.p.distanceTo(REST.p) > 1e-9 || R.q.angleTo(REST.q) > 1e-9 || R.st.angleTo(REST.st) > 1e-9 || k.frame !== 0 || k.bars !== 0) restBad.push(`${name}: frame ${R.q.angleTo(REST.q).toExponential(1)} rad, bars ${R.st.angleTo(REST.st).toExponential(1)} rad`);
          break;
        }
      }
      if (minD.d < worst.d) worst = { d: minD.d, what: `${name}: ${minD.what}` };
      if (name === "barspin" && minBar < 0.04) barsBad.push(`${name} ${dir}: ${(minBar * 100).toFixed(1)} cm`);
      if (name === "no-hander" && minOff < 0.15) barsBad.push(`no-hander: hands ${(minOff * 100).toFixed(1)} cm off the grips`);
      res[`${name}${tap ? (dir > 0 ? " L" : " R") : ""}`] = `${(minD.d * 100).toFixed(1)} cm${name === "barspin" ? `, hands ${(minBar * 100).toFixed(1)} cm off the bar` : name === "no-hander" ? `, hands ${(minOff * 100).toFixed(0)} cm off` : ""} (${steps} steps)`;
      void pokeN;
    }
  }
  void TRICKS; void TRICK_NAMES;
  check(`${label}AIR TRICKS on the BMX: no poke-through kid / bike (legs, torso, upper arms vs the frame, the rims, the bars; a trick's hands off vs everything), every step of each trick`, worst.d >= 0.005 && !nan,
    `${Object.entries(res).map(([k, v]) => `${k} ${v}`).join("; ")}; tightest ${(worst.d * 100).toFixed(1)} cm (${worst.what})${nan ? `; ${nan} NaN` : ""}`, ">= 5 mm, no NaN");
  check(`${label}AIR TRICKS: the catch - by each trick's end the hands back on the grips and the feet on the pedals (the riding targets, 1 cm); never a hand through the bars (barspin >= 4 cm off the turning bar, no-hander >= 15 cm off)`, !catchBad.length && !barsBad.length,
    `${catchBad.join("; ") || "all caught"}; ${barsBad.join("; ") || "hands clear"}`, "all");
  check(`${label}AIR TRICKS: the frame and the bars back at their rest angle (the frame group + the Steer node = the no-trick pose, 1e-9) after every trick`, !restBad.length, restBad.join("; ") || `${TR.length} tricks (+ both directions)`, "exact");
}
