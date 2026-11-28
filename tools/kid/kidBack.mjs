// THE KID'S BACK PROFILE (rule kid-back-natural, claude/kidposture, 2026-11-28). The owner, kid A next to the BMX: "his
// back is not so good, he looks like he has a bump on his back, something that makes him stand weird and not natural".
// Measured on the skinned mesh (any pose: a clip frame or a rider pose), in the TRUNK's own frame (up = pelvis ->
// neck_01, forward = the hips' facing made square to it), along the back's middle line (|side| < 4 cm):
//   - hump:    how far the back bulges behind the straight line from the lower back (spine_01's height) to the base of
//              the neck (neck_01's height), m. A real 10-13 year old's upper back is gently round (thoracic kyphosis):
//              ~1-3 cm on a 1.45 m boy.
//   - headFwd: the back of the head (cap / hair; the hidden brims left out) in front of the upper back's rearmost point,
//              m. Standing relaxed, a kid's head sits nearly over the upper back: ~2-6 cm (the forward-head range starts
//              at ~7-8 cm on his size). The UAL clips carry the mannequin's slouched, head-forward carriage.
//   - neckLean: the line from C7 (the back at neck_01's height) to the back of the head, deg forward of the trunk's up.
// Pure data in, numbers out: tools/kid/kidTest.mjs (gate row `kida`) and the lab's probe use it.

/**
 * X: posed positions (Float32/64Array, xyz per vertex); SL: slot index per vertex (or null); slots: slot names;
 * J: (name) => [x, y, z] world joint position. Returns { hump, headFwd, neckLean, apexH, prof } (m, deg).
 */
export function backProfile(X, SL, slots, J) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const pel = J("pelvis"), nk = J("neck_01"), s1 = J("spine_01"), hd = J("Head");
  const up = nrm(sub(nk, pel));
  const lr = sub(J("thigh_l"), J("thigh_r"));
  let fw = nrm(cross(lr, up));                                   // forward = left x up (as kidTest's postureOf)
  fw = nrm(sub(fw, up.map((c) => c * dot(fw, up))));
  const sd = nrm(cross(fw, up));
  const H = (p) => dot(sub(p, pel), up), F = (p) => dot(sub(p, pel), fw), S = (p) => dot(sub(p, pel), sd);
  const sl = (n) => (slots ? slots.indexOf(n) : -1);
  const BODY = new Set(["jacket", "shirt", "skin", "tee"].map(sl).filter((i) => i >= 0));
  const HEAD = new Set(["cap", "hair", "skin"].map(sl).filter((i) => i >= 0));
  const s0 = S(pel), nv = X.length / 3, BIN = 0.015;
  const prof = new Map();
  let headBack = Infinity;
  const h1 = H(s1), hN = H(nk), hH = H(hd);
  for (let i = 0; i < nv; i++) {
    const p = [X[i * 3], X[i * 3 + 1], X[i * 3 + 2]], si = SL ? Math.round(SL[i]) : -1;
    if (Math.abs(S(p) - s0) > 0.04) continue;
    const h = H(p), f = F(p);
    if (h > h1 - 0.03 && h < hN + 0.01 && (!SL || BODY.has(si))) {
      if (f > 0.02) continue;                                     // (the back half only)
      const b = Math.round(h / BIN);
      if (!prof.has(b) || f < prof.get(b)) prof.set(b, f);
    }
    if (h > hH && h < hH + 0.14 && (!SL || HEAD.has(si))) headBack = Math.min(headBack, f);
  }
  const keys = [...prof.keys()].sort((a, b) => a - b);
  const at = (h) => { let best = null, bd = 9; for (const k of keys) { const d = Math.abs(k * BIN - h); if (d < bd) { bd = d; best = prof.get(k); } } return best; };
  const fA = at(h1), fB = at(hN);
  let hump = 0, apex = Infinity, apexH = 0;
  for (const k of keys) {
    const h = k * BIN, f = prof.get(k);
    if (f < apex) { apex = f; apexH = h; }
    if (h <= h1 || h >= hN) continue;
    const chord = fA + (fB - fA) * (h - h1) / (hN - h1);
    hump = Math.max(hump, chord - f);
  }
  const neckLean = Math.atan2(headBack - fB, hH + 0.07 - hN) * 57.2958;
  return { hump, headFwd: headBack - apex, neckLean, apexH, prof: keys.map((k) => [k * BIN, prof.get(k)]) };
}
