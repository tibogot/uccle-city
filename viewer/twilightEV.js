// THE TWILIGHT GAP IN THE EYE ADAPTATION (claude/bikelight, rule docs/rules/lab-time-of-day.md). Pure JS: lighting.js
// adapt() applies it, tools/bike/lightTest.mjs checks it. ?bikesky=old: none (the city and the lab as before).
//
// Firmament's eye adaptation (vendor/firmament/firmamentExposure.js, Tidewater's) corrects toward a target luminance,
// capped at x6 by day and x2 at full night, where the night look (+nightEV) takes over. Between the two the cap
// binds and nothing else lifts the frame: measured in the bike lab (day 200, the hour slider), the exposed frame's
// mean luminance (meter average x exposure) fell from 0.14 at +3.4 deg to 0.015 at -2.2 deg, darker than full night
// (0.027 at -6.5 deg), then came back up: the minutes after sunset read as a black screen (a "dead" band on the time
// slider, and in the city on any clock between its golden and twilight presets).
// The fix raises the CAP only (the meter still decides; a bright view is unchanged), by up to LIFT_EV stops over the
// gap: from +1 deg down to -1.5 deg in, back out between -3.4 and -4.6 deg so the night look's own ramp is untouched
// (the city's twilight preset, -4.7 deg, and every tour preset get exactly 0).
export const LIFT_EV = 1.4;
export const LIFT_BAND = { inHi: 1.0, inLo: -1.5, outHi: -3.4, outLo: -4.6 };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** extra stops on the eye adaptation's cap for the sun's elevation (deg) */
export function twilightLiftEV(elevDeg) {
  const B = LIFT_BAND;
  return LIFT_EV * sstep(B.inHi, B.inLo, elevDeg) * sstep(B.outLo, B.outHi, elevDeg);
}
