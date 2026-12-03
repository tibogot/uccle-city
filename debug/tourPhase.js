// CAPTURE ON A FIXED TAA PHASE (claude/treeround, rule capture-taa-phase, gate row `tourphase`).
//
// Why: the city renders through the TAAU (viewer/upscale.js) even at quality=native: every frame the camera is jittered
// (Halton 2,3) and the stochastic coverage of the alpha cards (tree / hedge / ivy cards, ditherNoise) moves its phase,
// both on a cycle of TAA_CYCLE (16) frames. A still view's resolved frame is therefore not one picture but a loop of 16:
// in the Christmas tour's bare winter crowns (thin twigs = sub-pixel detail everywhere) two consecutive frames differ by
// ~0.2 % of the pixels (over 24/255), while frames 16 apart are identical (measured on coghen-blocks, 2026-12-03). The
// tour captured "the next frame" after a settle whose length followed the boot, so each run landed on another phase and
// coghen-blocks / orange-villas / defre-villas / stjob-railbridge flagged against the same build (0.03-1 %).
//
// What: pause the city's loop, step it with a fixed dt until (a) at least `minSteps` stepped frames (two cycles: the
// history is in its periodic state) and (b) the NEXT frame is phase `PHASE` of the cycle; that frame is the capture
// (the caller steps it and reads the canvas in the same task). Then resume. An older viewer with no `viewer.upscale`
// (or the native MSAA path, no upscaler) keeps the old capture, said in the result.
// Served from the tour's repo whatever --root is (tools/tour/serve.mjs OVERLAY). Plain module, no imports (node runs it
// in the gate row).

/** the phase every capture lands on */
export const PHASE = 0;

const yieldTask = () => new Promise((r) => setTimeout(r, 0));

/**
 * Bring a settled, still city to the capture phase. `v` = the city's window.viewer.
 * Returns { pinned, steps, phase, cycle, why? }; when pinned, the loop is PAUSED: call `capturePinned` (or step + read
 * + `v.pause(false)` yourself).
 */
export async function pinPhase(v, { minSteps = 32, dt = 1 / 60 } = {}) {
  const up = typeof v?.upscale === "function" ? v.upscale() : null;
  if (!up || typeof up.phase !== "function") return { pinned: false, why: v?.upscale ? "no upscaler (native MSAA path)" : "viewer has no upscale() (older checkout)" };
  if (typeof v.step !== "function" || typeof v.pause !== "function") return { pinned: false, why: "viewer has no step / pause" };
  const n = up.cycle || 16;
  v.pause(true);
  let steps = 0;
  while (steps < minSteps || up.phase() !== PHASE) {
    v.step(dt); steps++;
    if (steps % 4 === 0) await yieldTask();                // (let the GPU queue drain; the loop stays paused)
    if (steps > minSteps + 2 * n) { v.pause(false); return { pinned: false, steps, why: "the phase did not come round (step does not render?)" }; }
  }
  return { pinned: true, steps, phase: up.phase(), cycle: n };
}

/**
 * One capture of the city canvas `c` into the 2D context `g` (W x H) on the fixed phase. `old` = the capture before
 * (?crownpin=old: renderFrame on whatever frame the settle ended). Resumes the loop. Returns the pin info.
 */
export async function capturePinned(v, g, W, H, { old = false, minSteps = 32, dt = 1 / 60 } = {}) {
  const c = v.renderer.domElement;
  if (old) { v.renderFrame(); g.drawImage(c, 0, 0, W, H); return { pinned: false, why: "crownpin=old" }; }
  const pin = await pinPhase(v, { minSteps, dt });
  if (!pin.pinned) { v.renderFrame(); g.drawImage(c, 0, 0, W, H); return pin; }
  // the capture frame: a full loop frame (three's frame update + the updaters + the render), read in the same task
  v.step(dt);
  g.drawImage(c, 0, 0, W, H);
  v.pause(false);
  return pin;
}
