// THE KID'S BMX: a fixed-step (120 Hz), deterministic, pure-JS bike + rider (no three.js: node-testable).
// The model and why: docs/BIKE.md. In short, an ARCADE LEAN-TARGET model on a small RIGID BODY:
//   - plan view: heading + world horizontal velocity (vx, vz). The steering input sets a LEAN TARGET (limited by speed
//     and by the tyre grip of the surface); the lean follows with a lag; the yaw rate is the coordinated turn
//     g tan(lean) / v at speed and a kinematic handlebar turn at walking pace (the two blended). The tyres remove the
//     sideways slip within a friction circle (grip budget shared with braking / pedalling): over it the bike drifts,
//     a locked rear (skid) steps the tail out, a sliding front = a crash.
//   - side view: the bike + rider as ONE rigid body (CoM height y, pitch, pitch rate) on two wheel contacts; each
//     contact is a spring-damper (tyre + the rider's legs) acting along the ground's normal, with a bottom-out limit.
//     Slope gravity, ramp launches, wheelies / manuals (the balance point is the geometry: the CoM over the rear
//     contact), stoppies / endos (the front brake's force under the CoM), landings and pumping all come out of it.
//     The rider's legs move the spring's rest point (crouch = preload / absorb, extend = pump).
//   - hop: hold to crouch (preload 0..1), release to pop (an upward impulse + a nose-up kick, front first).
//   - air: the velocity is ballistic; pitch (lean input) and yaw (steer) are the rider's, damped, with a small assist
//     toward the flight path; landing judged by the angle to the ground, the impact speed, the sideways angle and the
//     trick still held, in THREE BANDS: clean / sketchy (a wobble, speed lost, the kid saves it) / bail (a crash).
//   - forgiveness (feel round 1): the input is read per step (bikeInput.js), a coyote hop, a HOP BUFFER before a
//     kerb face (an early release is held to the right moment), a KERB CATCH (a wheel just short of a kerb's top is
//     lifted on).
//   - steps (a kerb face) in the ground: a wheel that meets a face higher than it can roll over is BLOCKED (front: the
//     bike stops or the kid goes over the bars; rear: a bonk, it climbs and loses speed). A hop clears it.
//   - colliders (walls, posts, cars): an oriented box at bike scale against the city's collider sets (bikeEnv.js);
//     a hard hit is a crash, a glancing one slides along.
//   - pushing: on a climb too steep to pedal, the kid gets off and walks the bike up.
// Units: m, s, per unit mass (forces are accelerations). Heading as the car: forward = (sin h, cos h) in x / z,
// left = (cos h, -sin h), h grows turning left; lean > 0 = leaning left; pitch > 0 = nose up.

import { edgeCell, segNearest, EDGE } from "./bikeEdges.js";
import { BIKEALLOC, BikeGround, BikePt, stage, stageId } from "./bikeAlloc.js";
import { TRICKS, createTrickState, trickStep, trickIdle, trickLand, trickReset, trickBusy } from "./bikeTricks.js";

export const DT = 1 / 120;

/** surface ids returned by the ground query */
export const SURF = { asphalt: 0, setts: 1, dirt: 2, grass: 3, sand: 4, roots: 5, mud: 6, snow: 7 };
/** per surface: grip (friction coefficient), roll (rolling resistance coefficient, x g), sink (extra drag per m/s in
 *  soft ground, 1/s), buzz (vibration for the camera / telemetry: m of small bumps). Panel-tunable. */
export const SURFACES = [
  { name: "asphalt", grip: 0.95, roll: 0.010, sink: 0.00, buzz: 0.002 },
  { name: "setts", grip: 0.72, roll: 0.024, sink: 0.00, buzz: 0.014 },
  { name: "dirt", grip: 0.70, roll: 0.018, sink: 0.00, buzz: 0.008 },
  { name: "grass", grip: 0.55, roll: 0.035, sink: 0.03, buzz: 0.010 },   // (round 2: 62 W seated crawled at 6 km/h on 0.060 / 0.06; now ~10)
  { name: "sand", grip: 0.42, roll: 0.120, sink: 0.25, buzz: 0.003 },
  { name: "roots", grip: 0.50, roll: 0.045, sink: 0.03, buzz: 0.022 },
  // (the lab's new test surfaces, 2026-11-26: mud sticky and slippery - low grip, high rolling loss and sink; packed
  // snow on the volumetric layer - the least grip, a soft sink)
  { name: "mud", grip: 0.40, roll: 0.085, sink: 0.30, buzz: 0.004 },
  { name: "snow", grip: 0.32, roll: 0.050, sink: 0.18, buzz: 0.002 },
];

/** Everything tunable (panel sliders: BIKE_RANGES). A kid of ~11 (40 kg) on a 20" BMX (11 kg), one gear 44/16. */
export const BIKE = {
  gravity: 9.81,
  mass: 51,             // kg, kid + bike (power -> force)
  wheelbase: 0.95,      // m
  cgHeight: 0.95,       // m, the CoM over the contact line (seated / standing)
  wheelR: 0.254,        // m (20")
  pitchInertia: 0.30,   // m^2, I / m about the CoM (the rider dominates)
  // contacts: tyre + legs, per wheel, per unit mass
  springK: 170,         // 1/s^2 (static sag ~2.9 cm per wheel)
  springC: 8,           // 1/s
  maxComp: 0.11,        // m, bottom-out (beyond: a hard constraint)
  fnMax: 80,            // m/s^2 per wheel, cap of one contact's push (a step's spike)
  legRange: 0.12,       // m, crouch / extend range of the legs
  legRate: 9,           // 1/s, how fast the legs follow
  pumpGain: 45,         // 1/s, forward push per (extension speed x back slope), per wheel
  // pedalling (one gear: 44/16 on 20" = 4.39 m per crank turn)
  powerCruise: 62,      // W, a kid riding along seated: ~17.5 km/h (owner 2026-11-26: a real 11-year-old cruises 15-18)
  powerSprint: 240,     // W, standing on the pedals (Shift): ~29 km/h, 0-15 km/h in 2.5 s (sprints 25-30)
  forceCruise: 1.6,     // m/s^2, the push at a standstill, seated (~330 N mean on the pedal: 4.2 x the wheel's)
  forceSprint: 2.4,     // m/s^2, standing on the pedals (~520 N)
  rollout: 4.39,        // m per crank turn
  cadenceMax: 128,      // rpm, spinning out (no more push above ~34 km/h)
  drag: 0.0055,         // 1/m, air (CdA 0.47 m^2 upright: rho CdA / 2m) - NO speed cap: coasting a 6 / 10 / 12 % hill
                        // settles at ~34 / 45 / 50 km/h (gravity along the slope = rolling + drag), faster than the pedals
  crouchDrag: 0.2,      // fraction of the drag the kid saves crouched (Space held: tucked low, CdA ~0.38)
  // brakes (the lever's most; also limited by each tyre's grip)
  brakeFront: 5.2,      // m/s^2
  brakeRear: 4.6,       // m/s^2
  skidAt: 0.85,         // rear lever over this locks the rear (a skid, on purpose)
  skidMu: 0.75,         // sliding grip / static grip
  // (bike lab 2, the BMX skid drift: the defaults are the old skid; the lab's "new" feel sets the power-slide)
  skidLat: 0.35,        // x the side grip while the rear is locked (lower: the tail slides out further)
  skidLoose: 1.0,       // x skidLat more on loose ground (dirt, gravel, grass, sand): the brutal slide on the gravel pad
  skidBrake: 1.0,       // x the locked rear's braking (lower: a power-slide keeps its speed)
  skidSteerLock: 0,     // 1: the rear brake held + steer locks the rear at once (no lever ramp): the drift on S + A / D
  slideOut: 1.15,       // rad: a skid past this slip angle over 4 m/s = "slid out" (a crash)
  skidCarry: 0,         // rad/s: in a skid the rolling front wheel turns the momentum toward the heading (a power-slide
                        // goes ROUND instead of scrubbing to a stop); and for 0.7 s after a skid the sideways slide is
                        // the drift's, not a wash-out (0: the old skid)
  grip: 1.0,            // x every surface's grip
  wetGrip: 0.2,         // (claude/bikepuddles) the grip lost in a full puddle (the ground query's wet 0..1): x 0.8 there
  // steering / lean
  maxLean: 0.65,        // rad (37 deg)
  leanRate: 7,          // 1/s
  leanV0: 1.2, leanV1: 5.0,   // m/s: no lean below v0, full lean above v1
  lowSteer: 0.75,       // rad of handlebar at walking pace
  barV0: 1.5, barV1: 4.5,     // m/s: handlebar steering blends into lean steering
  yawResponse: 12,      // 1/s
  tyreRate: 25,         // 1/s, how fast the tyres take out a sideways slip (within grip)
  skidYaw: 1.6,         // rad/s of tail-out per steer in a skid
  washSlip: 2.0,        // m/s sideways (not skidding) for washTime = the front washes out (forgiving falls: 1.6 / 0.3 s ->
  washTime: 0.45,       // 2.0 m/s / 0.45 s: a real slide, not a touch-down's scrub)
  // rider pitch
  riderPitch: 24,       // rad/s^2, pulling back / leaning forward on the ground (lifts the front at rest)
  pitchDamp: 1.6,       // 1/s on the ground
  manualAssist: 0.8,    // 0..1, a helper holding the manual near manualAngle (kid-friendly)
  manualAngle: 0.30,    // rad
  airPitch: 8,          // rad/s^2
  airPitchDamp: 1.8,    // 1/s
  airLevel: 8,          // 1/s^2, assist: pitch toward the slope of the ground ahead (forgiving falls: 4 -> 8)
  airLevelDamp: 4,      // 1/s: with no lean input the level assist is critically damped (no overshoot into a nose-down landing)
  airAlign: 7,          // 1/s^2, assist: the heading toward the flight path when the kid is not spinning (forgiving falls)
  airYaw: 9,            // rad/s^2 (a 180 in a good jump)
  airYawDamp: 2.2,      // 1/s
  // hop
  popVel: 1.35,         // m/s up at no preload
  popPreload: 1.8,      // m/s more at full preload (a full hop: wheels ~40 cm up)
  preloadTime: 0.28,    // s to full preload
  popPitch: 1.2,        // rad/s nose-up kick (front wheel first)
  coyote: 0.08,         // s after leaving the ground a pop still counts
  hopLead: 0.22,        // s: the best moment to pop before a kerb face (front axle to the face / speed)
  hopBuffer: 0.26,      // s: a release up to this much before hopLead (a face ahead) is held and pops at hopLead
  kerbCatch: 0.045,     // m: an AIRBORNE wheel short of a kerb top by up to this much more than stepRoll is lifted on
  kerbCatchLoss: 0.04,  // fraction of speed lost by a caught wheel
  // steps
  stepRoll: 0.07,       // m, a face the front wheel rolls over (a lowered kerb)
  faceSlope: 1.6,       // rise / run over 2 cm that counts as a face (a ramp is never this steep)
  faceCrash: 4.5,       // m/s: the front wheel square into a face it cannot climb (> stepClimb) faster than this = over the bars
  stepClimb: 0.19,      // m (forgiving falls): a face up to this the front wheel ROLLS UP when rolling faster than climbV
  climbV: 1.6,          // m/s
  climbLoss: 0.10,      // fraction of speed lost climbing a stepClimb face (less for lower)
  climbAngle: 1.05,     // rad (60 deg): a face met within this of square is climbed; more oblique = a glance along it
  rearClimb: 0.25,      // m, a face the rear bonks up (higher: it stops)
  rearBonk: 0.10,       // fraction of speed lost by a rear bonk at rearClimb (forgiving falls: 0.45 -> 0.10)
  // landing / crash rules: THREE BANDS (feel round 1): clean / SKETCHY (over the first number: a wobble, speed lost,
  // the kid stays on) / BAIL (over the second: a crash)
  // (forgiving falls, 2026-11-25: the bail limits where a kid really falls - nose down 55 deg, sideways 46 deg - and the
  // nose limit lowered by a hard impact: a 2 m drop onto the front wheel is over the bars at 36 deg)
  noseSketchy: 0.35, noseBail: 0.96,     // rad nose-down vs the ground at touch-down (bail = over the bars)
  noseHard: 0.38,                        // rad off both nose limits at a hard impact (vn 3 -> 7 m/s)
  tailSketchy: 0.55, tailBail: 1.05,     // rad nose-up (bail = looped out)
  leanSketchy: 0.35, leanBail: 0.85,     // rad of lean at touch-down
  yawSketchy: 0.35, yawBail: 0.80,       // rad between heading and velocity at touch-down (sideways)
  hardSketchy: 5.0, hardBail: 9.8,       // m/s into the ground (bail: a ~4.9 m flat drop)
  trickSketchy: 0.12, trickBail: 0.35,   // a trick still held at touch-down
  absorb: 1.4,          // m/s more with the legs crouched (hop held) at touch-down
  wobbleTime: 0.45,     // s of wobble after a sketchy landing (x 1..1.6 with the severity)
  wobbleGrip: 0.35,     // fraction of the side grip lost at the wobble's start
  wobbleLean: 0.14,     // rad, the lean / bar shake at the wobble's start
  sketchyLoss: 0.12,    // fraction of forward speed lost by a landing at the edge of bailing (more for worse)
  landLoss: 0.25,       // fraction of forward speed lost by a landing at hardLand into flat ground
  loopOut: 0.85,        // rad, manual past this = stepped off the back
  endo: 0.72,           // rad nose-down on the front wheel = over the bars (forgiving falls: 0.62 -> 0.72)
  autoSave: 1,          // 0..1: with no lean input the kid saves a looping wheelie / a nose-heavy front (forgiving falls)
  crashSpeed: 4.8,      // m/s into a wall (the speed INTO it) ...
  crashSquare: 0.6,     // ... and within acos(this) (53 deg) of square: a glance slides along (forgiving falls, rule 40)
  // pushing / feet
  pushGrade: 0.10,      // climbs steeper than this, crawling, = get off and push
  pushSpeed: 0.85,      // m/s: crawling
  pushDelay: 0.8,       // s of crawling before getting off
  walk: 1.3,            // m/s walking the bike
  footSpeed: 0.6,       // m/s: under this, no pedalling = a foot down
  footLean: 0.08,       // rad: the bike leans toward the foot put down (left) so it reaches the ground
  respawn: 2.2,         // s on the ground after a crash
  // grinds and stalls on the edge layer (feel round 2: bikeEdges.js; FEEL_RESEARCH.md section 2)
  snapReach: 0.45,      // m in plan from the bike's middle to the edge
  snapAbove: 0.30,      // m: the pegs (hubs) at most this far over the edge's top ...
  snapBelow: 0.05,      // m: ... or this far under it, FALLING (never while rising)
  snapAngle: 0.70,      // rad (40 deg): the velocity within this of the edge
  snapTime: 0.08,       // s: the pose blends onto the edge over this (no one-step teleport)
  pegR: 0.02,           // m, the pegs' radius over the top
  pegOut: 0.10,         // m, the pegs stick out of the hubs: on a grind the bike rides BESIDE the edge (wheels below its top)
  grindDecel: 0.9,      // m/s^2 on a ledge / wall / bench (stone, wood)
  grindDecelRail: 0.5,  // m/s^2 on a rail (steel)
  grindMinSpeed: 1.0,   // m/s: slower along the edge = a STALL (balanced, still)
  stallTime: 1.2,       // s a stall holds before the kid drops off (a hop leaves earlier)
  cornerExit: 0.785,    // rad (45 deg): a bend sharper than this = the grind leaves the edge, straight on
  cornerPop: 1.0,       // m/s up as the pegs leave a corner (clears the edge's next leg)
  grindAssist: 0.8,     // 0..1, the balance helper (kid-friendly: high)
  grindTip: 1.6,        // 1/s, how fast an unbalanced grind tips over (no assist)
  grindHold: 2.5,       // 1/s, the helper's pull back to balance (x grindAssist)
  grindSteer: 2.2,      // 1/s of balance per steer (lean against the fall)
  grindBump: 0.5,       // 1/s, the edge's unevenness pushing the balance (deterministic, along the distance)
  grindCrash: 7.0,      // m/s: falling off faster than this = a crash
};

/** The BMX park's constants (2026-11-25, bikePark.js): transitions, vert airs, berms, wall rides. Their own object, not
 *  BIKE: past ~128 properties BIKE's reads in the step allocated (the zero-garbage check's flat ground 0 -> 16). Panel
 *  sliders: BIKE_PARK_RANGES (the lab's "Bike: park" folder). */
export const BIKE_PARK = {
  faceAbrupt: 2.5,      // a face = a 2 cm rise this many times steeper than the one before it (a quarter pipe is steep, not abrupt)
  transFollow: 1,       // 0..1: on a steep smooth transition (both wheels on it) the pitch follows the ground's chord
  transSlope: 0.25,     // rise / run under a wheel from which a smooth transition holds the bike (ATTACHED)
  vertSlope: 1.2,       // rise / run (50 deg) of the take-off climbing toward a deck: a VERT air (comes back in, turned 180)
  vertBack: 0.4,        // m/s back into the pipe at a vert take-off
  bankLean: 0.6,        // x the bank angle added to the lean limit on a berm leaning into it
  wallMinV: 3.0,        // m/s along a wall-ride wall to ride it
  wallAngle: 0.7,       // rad (40 deg): the velocity within this of the wall
  wallReach: 0.45,      // m from the bike's side to the wall
  wallGrav: 0.35,       // x g while on the wall (the tyres' grip holds the kid up: arcade)
  wallDecel: 0.6,       // m/s^2 along the wall
  wallLean: 1.25,       // rad (72 deg) the bike lies over, wheels on the wall
  wallTime: 1.6,        // s at most
  wallPush: 1.2,        // m/s off the wall at the exit
  wallLift: 1.2,        // m/s up at least onto the wall (carving up it)
};
const PK = BIKE_PARK;
/** BIKE LAB ROUND 3 (2026-11-28): the drop-off fixes and the flow feel (landings, pumping, the drift). Their own object
 *  (BIKE is at 123 properties: past ~128 its reads in the step allocate). The DEFAULTS are the fixes ON and the feel
 *  OFF (the city's kid, the tests and ?feel=old ride the old feel with the fixes); bikeFeel.js "new" sets the feel. */
export const BIKE_FLOW = {
  // ---- the drop-off fixes (owner 2026-11-28: "riding OFF the top of a low obstacle must not crash")
  dropGrace: 0.6,       // s after a wheel rolls off an edge (its ground falls > stepRoll in one step): the endo rule
                        // (front wheel down, rear up = over the bars) is the bail limit + dropNose, not endo
  dropNose: 0.3,        // rad more nose-down allowed in that window (a front wheel dropping first is not an endo)
  faceCrashH: 0.25,     // m: a face met square at speed crashes only when higher than this: the axle (wheelR 0.254);
                        // a lower one the wheel cannot climb stops the bike (was 0.1)
  endoBack: 0.3,        // rad/s: past the endo limit, a nose already coming back up faster than this is not an endo
  popDetach: 0.25,      // s after a pop the transition does not hold the bike (it swallowed the hop's lift on a ramp)
  chargedPop: 2,        // preload over which a release on a back slope is still a POP, under it a pump (2: never)
  // ---- THE RAMP HOP (claude/bikepolish, rule bike-ramp-hop; feel "new", ?ramphop=old: 0): Space released on a ramp's
  // face is a TIMED POP AT THE LIP, not a flat-ground hop on top of the ramp's throw (that one added 3.6 m/s up: +1.6 m
  // over rolling off the 0.8 m kicker, a rocket that overshot the landing). The kid stays crouched up the face and pops
  // as the rear leaves a lip that ends in the air (a kicker; a face onto a deck keeps the flat pop): rampPop m/s up at a full charge, full when released within rampSweet s of the lip, less
  // when early (down to rampEarly x at rampBuffer s; earlier than that it pops on the face) or late (after the lip:
  // within rampLate s, fading to rampEarly x)
  rampHop: 0,           // 1: the ramp hop on; 0: the flat pop everywhere (the old)
  rampPop: 0.8,         // m/s up at the lip, full charge, perfect timing (~ +30 cm over rolling off the 0.8 m kicker)
  rampSlope: 0.22,      // rise / run under the rear from which a release is a ramp hop
  rampSweet: 0.1,       // s before the lip within which the release is perfect
  rampBuffer: 0.35,     // s an early release waits for the lip (then it pops on the face, at rampEarly)
  rampEarly: 0.4,       // x rampPop for the earliest / the latest release
  rampLate: 0.12,       // s after the rear left the lip a release still pops
  rampPitch: 0.35,      // x popPitch: the nose kick of a lip pop (the ramp already pitches the bike)
  // ---- landings (feel "new"; 0 = off)
  transGain: 0,         // m/s gained landing cleanly on a down slope, per unit of slope (capped at slope 1)
  flatLoss: 0,          // fraction of speed lost by a flat (< 7 deg) landing from flatH, more from higher
  flatH: 0.5,           // m of drop from which a flat landing costs flatLoss and wobbles
  flatWobble: 0,        // wobble (0..1) of a flat landing from 2 x flatH
  // ---- pumping (feel "new"): C held = the legs pushing the bike down the back side of a roller / a bump
  pumpPush: 0,          // m/s^2 per unit of back slope under a wheel while C is held (a pump track's free speed)
  pumpFace: 0.35,       // x pumpPush lost per unit of up slope while C is still held on a face (timing matters)
  pumpVmax: 9,          // m/s: the push fades out toward this speed
  pumpStroke: 0.6,      // s one press pushes (the legs' stroke); held longer the push stops until C is pressed again
  pumpBerm: 0.6,        // x pumpPush per unit of bank (the normal's sideways part) while turning on a berm with C held
  // ---- the drift (feel "new")
  driftAngle: 0,        // rad: the slide angle the steer asks at full lock in a skid (0: the old open yaw)
  driftLean: 0,         // x driftAngle more with the lean back (X), less with the lean forward (Z)
  driftBoost: 0,        // m/s at a clean exit (the skid let go, the bike straight < 15 deg within 0.8 s) after driftMinT
  driftMinT: 0.45,      // s of sliding (> 20 deg) a drift needs for the boost
  // ---- GOING BACKWARD (claude/bikeback, owner 2026-11-28, rule bike-backward-real): a BMX cannot pedal backward (the
  // rear hub freewheels). S held AT A STOP = the kid stands over the bike, feet on the ground, and walks it back; a
  // bike stopped on a ramp face rolls back down it (fakie), steerable, never a crash. 0 = off (?bikeback=old)
  backWalk: 1.0,        // m/s walking the bike backward (S held at a standstill); 0: no back-walk
  backDelay: 0.25,      // s of S held at a standstill (< backStill) before the feet start walking back
  backStill: 0.3,       // m/s: "at a standstill" (faster, S is the rear brake / the skid, as before)
  backAccel: 5,         // m/s^2: the feet push up to backWalk (and stop it when S is let go)
  backGrade: 0.15,      // |grade| over which the kid does not walk back (a steep slope: the foot holds the bike)
  fakie: 1,             // 1: a bike stopped on a face (grade over fakieGrade) rolls back down it instead of standing
  fakieGrade: 0.25,     // grade (front higher) over which a stopped bike with no brake rolls back: a ramp face (the
                        // funbox 47 %, a roller); a street hill (Uccle to ~20 %) is held by the foot, as before
  fakieDrag: 1.4,       // m/s^2: rolling back slowly onto flat ground the feet drag it to a soft stop ...
  fakieDragV: 2.2,      // m/s: ... fading out to none at this backward speed (a fast fakie out of the quarter pipe rolls on)
};
const FL = BIKE_FLOW;
// ?bikeback=old (viewer/features.js): no back-walk, no fakie (the bike held at a stop, standing on a ramp face)
if (typeof location !== "undefined" && /[?&]bikeback=old(&|$)/.test(location.search)) { FL.backWalk = 0; FL.fakie = 0; }
/** GRINDS ROUND 2 + THE 180 (claude/bikegrind, owner 2026-11-28; rule bike-grind-tagged-edges). Its own object (BIKE is
 *  at its property limit). The physics' grind (trySnap / grindStep) keeps its lock-on window (BIKE snap*); with on = 1:
 *  - THREE GRINDS, picked by the lean keys at any time on the edge: none = DOUBLE-PEG (both pegs on the edge), Z / I
 *    (lean forward) = FEEBLE (the rear peg on the edge, the front wheel pushed over it), X / K (lean back) = SMITH (the
 *    rear peg on the edge, the front wheel dropped on the near side). Each its own drag and balance.
 *  - THE BALANCE is the kid's job: it tips by itself (tip, exponential: ignored it falls in ~2 s), the edge wobbles it,
 *    A / D lean against it (the meter's needle shows the side it falls to: press the other way). Speed bleeds (the
 *    drag); slower than stallV it stalls, a stall tips faster and drops off after stallTime. Lost = off to that side: a
 *    SOFT fall (the landing sketchy at worst) unless the drop under the bike is over softH (then the old crash rule).
 *  - SPACE pops off (any time); the end of the line = off, ridden on (the drop-off rules apply).
 *  - scrape (0..1) + spark (0..1) per step: the hooks for the sound / the sparks (the lab draws the sparks).
 *  - THE 180 (spin180): T, or a double tap of A / D (or Left / Right) within tapWindow, while in the air or just before a
 *    hop (buffered): the bike turns 180 over the flight and lands facing back, rolling FAKIE; after fakieOut s of
 *    rolling back he swings it round (pivotTime) and rides on forward.
 *  0 = off: ?grinds=old (the round-2 grind: one kind, the helper holds the balance; no 180) */
export const BIKE_GRIND = {
  on: 1,
  tip: 1.5,           // 1/s: the balance's own growth (|bal| doubles in ~0.46 s with no input)
  steer: 2.6,         // 1/s of balance per full A / D
  assist: 0.25,       // 1/s pulled back to the middle (a small helper)
  wobble: 0.55,       // 1/s: the edge's unevenness pushing the balance (deterministic along the distance)
  start: 0.12,        // the balance the grind starts with (to the side the bike came from: it must be ridden)
  stallV: 0.45,       // m/s along the edge under which it is a stall
  stallTip: 2.2,      // x tip while stalled
  stallTime: 0.9,     // s a stall holds, then the kid drops off to the side
  softH: 1.25,        // m: a lost balance over a drop lower than this is a soft fall (the landing sketchy at worst)
  softTime: 1.2,      // s the soft-fall landing grace lasts
  fallLat: 0.7,       // m/s sideways off the edge when the balance is lost
  kindTime: 0.18,     // s: the blend into / between the grinds
  feebleDrag: 0.45,   // m/s^2 more (the front tyre on the edge's top)
  feebleTip: 0.7,     // x tip (the front wheel steadies it)
  smithDrag: 0.2,     // m/s^2 more
  smithTip: 1.3,      // x tip (harder)
  smithDrop: 0.16,    // m the front hub dropped (less where the ground is near)
  sparkV: 1.2,        // m/s from which steel / stone throws sparks
  spin180: 1,         // 1: the 180 hop turn
  spinTime: 0.42,     // s the turn takes at least (it spreads over the flight left, to 0.6 s)
  tapWindow: 0.28,    // s: a double tap of A / D within this = a 180 (bikeInput.js)
  spinBuffer: 0.25,   // s: a 180 asked on the ground waits this long for a hop
  fakieOut: 0.45,     // s rolling fakie after the landing before he turns round
  pivotTime: 0.5,     // s the turn round takes (the speed kept)
};
const GR = BIKE_GRIND;
// ?grinds=old (viewer/features.js): the round-2 grind, no 180
if (typeof location !== "undefined" && /[?&]grinds=old(&|$)/.test(location.search)) { GR.on = 0; GR.spin180 = 0; }
export const BIKE_GRIND_RANGES = {
  on: [0, 1, 1], tip: [0, 4, 0.05], steer: [0, 6, 0.1], assist: [0, 3, 0.05], wobble: [0, 2, 0.05], start: [0, 0.6, 0.01],
  stallV: [0, 2, 0.05], stallTip: [1, 5, 0.1], stallTime: [0.2, 3, 0.05], softH: [0, 3, 0.05], softTime: [0.2, 3, 0.1], fallLat: [0, 2, 0.05], kindTime: [0.02, 0.6, 0.01],
  feebleDrag: [0, 2, 0.05], feebleTip: [0.2, 2, 0.05], smithDrag: [0, 2, 0.05], smithTip: [0.2, 2, 0.05], smithDrop: [0, 0.3, 0.01], sparkV: [0, 4, 0.1],
  spin180: [0, 1, 1], spinTime: [0.2, 0.8, 0.01], tapWindow: [0.1, 0.5, 0.01], spinBuffer: [0, 0.5, 0.01], fakieOut: [0, 1.5, 0.05], pivotTime: [0.2, 1.2, 0.05],
};
/** the grinds' names (s.flow.g.kind) */
export const GRIND_KINDS = ["double-peg", "feeble", "smith"];
/** panel ranges of BIKE_FLOW: key -> [min, max, step, group] */
export const BIKE_FLOW_RANGES = {
  dropGrace: [0, 1.5, 0.05, "flow"], dropNose: [0, 0.8, 0.01, "flow"], endoBack: [-1, 3, 0.05, "flow"], faceCrashH: [0.05, 0.6, 0.01, "flow"], popDetach: [0, 0.6, 0.01, "flow"], chargedPop: [0, 2, 0.01, "flow"],
  rampHop: [0, 1, 1, "ramp hop"], rampPop: [0, 2.5, 0.05, "ramp hop"], rampSlope: [0.05, 1, 0.01, "ramp hop"], rampSweet: [0, 0.3, 0.01, "ramp hop"], rampBuffer: [0, 0.8, 0.01, "ramp hop"], rampEarly: [0, 1, 0.05, "ramp hop"], rampLate: [0, 0.3, 0.01, "ramp hop"], rampPitch: [0, 1, 0.05, "ramp hop"],
  transGain: [0, 3, 0.05, "flow"], flatLoss: [0, 0.5, 0.01, "flow"], flatH: [0.1, 2, 0.05, "flow"], flatWobble: [0, 1, 0.05, "flow"],
  pumpPush: [0, 12, 0.1, "flow"], pumpFace: [0, 1.5, 0.05, "flow"], pumpVmax: [3, 15, 0.1, "flow"], pumpBerm: [0, 2, 0.05, "flow"], pumpStroke: [0.1, 2, 0.05, "flow"],
  driftAngle: [0, 1.1, 0.01, "flow"], driftLean: [0, 1, 0.05, "flow"], driftBoost: [0, 3, 0.05, "flow"], driftMinT: [0, 1.5, 0.05, "flow"],
  backWalk: [0, 2, 0.05, "backward"], backDelay: [0, 1, 0.05, "backward"], backStill: [0.05, 1, 0.05, "backward"], backAccel: [1, 12, 0.5, "backward"], backGrade: [0, 0.4, 0.01, "backward"],
  fakie: [0, 1, 1, "backward"], fakieGrade: [0, 0.6, 0.01, "backward"], fakieDrag: [0, 4, 0.1, "backward"], fakieDragV: [0.5, 5, 0.1, "backward"],
};
/** panel ranges of BIKE_PARK: key -> [min, max, step, group] */
export const BIKE_PARK_RANGES = {
  faceAbrupt: [1.2, 6, 0.1, "park"], transFollow: [0, 1, 0.05, "park"], transSlope: [0.05, 2, 0.01, "park"], vertSlope: [1, 4, 0.05, "park"], vertBack: [0, 1.5, 0.05, "park"], bankLean: [0, 1.5, 0.05, "park"],
  wallMinV: [1, 8, 0.1, "park"], wallAngle: [0.2, 1.2, 0.01, "park"], wallReach: [0.1, 1, 0.01, "park"], wallGrav: [0, 1, 0.01, "park"], wallDecel: [0, 3, 0.05, "park"],
  wallLean: [0.6, 1.45, 0.01, "park"], wallTime: [0.3, 4, 0.1, "park"], wallPush: [0, 3, 0.05, "park"], wallLift: [0, 3, 0.05, "park"],
};

/** the bike's box in plan (half width across the bars, half length) for the colliders */
export const BIKE_BODY = { hx: 0.32, hz: 0.74, height: 1.55 };

/** panel ranges: key -> [min, max, step, group] */
export const BIKE_RANGES = {
  mass: [30, 90, 1, "body"], wheelR: [0.2, 0.36, 0.005, "body"], wheelbase: [0.8, 1.2, 0.01, "body"], cgHeight: [0.6, 1.3, 0.01, "body"], pitchInertia: [0.1, 0.8, 0.01, "body"],
  springK: [60, 400, 5, "contacts"], springC: [2, 30, 0.5, "contacts"], maxComp: [0.04, 0.25, 0.01, "contacts"], fnMax: [20, 200, 5, "contacts"],
  legRange: [0, 0.3, 0.01, "contacts"], legRate: [2, 30, 0.5, "contacts"], pumpGain: [0, 120, 1, "contacts"],
  powerCruise: [40, 300, 5, "pedal"], powerSprint: [100, 700, 10, "pedal"], forceCruise: [1, 8, 0.1, "pedal"], forceSprint: [1, 10, 0.1, "pedal"],
  rollout: [3, 6, 0.01, "pedal"], cadenceMax: [80, 180, 1, "pedal"], drag: [0, 0.02, 0.0005, "pedal"], crouchDrag: [0, 0.5, 0.01, "pedal"],
  brakeFront: [1, 10, 0.1, "brakes"], brakeRear: [1, 10, 0.1, "brakes"], skidAt: [0.3, 1, 0.01, "brakes"], skidMu: [0.3, 1, 0.01, "brakes"], skidLat: [0.05, 1, 0.01, "brakes"], skidLoose: [0.2, 1, 0.01, "brakes"], skidBrake: [0.1, 1, 0.01, "brakes"], skidSteerLock: [0, 1, 1, "brakes"], slideOut: [0.8, 1.6, 0.01, "brakes"], skidCarry: [0, 6, 0.1, "brakes"], grip: [0.3, 1.5, 0.01, "brakes"], wetGrip: [0, 0.3, 0.01, "brakes"],
  maxLean: [0.3, 1.0, 0.01, "steer"], leanRate: [1, 20, 0.5, "steer"], leanV0: [0, 4, 0.1, "steer"], leanV1: [1, 10, 0.1, "steer"],
  lowSteer: [0.2, 1.2, 0.01, "steer"], barV0: [0, 4, 0.1, "steer"], barV1: [1, 8, 0.1, "steer"], yawResponse: [2, 30, 0.5, "steer"],
  tyreRate: [5, 60, 1, "steer"], skidYaw: [0, 4, 0.1, "steer"], washSlip: [0.5, 4, 0.1, "steer"], washTime: [0.05, 1, 0.05, "steer"],
  riderPitch: [0, 30, 0.5, "pitch"], pitchDamp: [0, 8, 0.1, "pitch"], manualAssist: [0, 1, 0.05, "pitch"], manualAngle: [0.05, 0.6, 0.01, "pitch"],
  airPitch: [0, 20, 0.5, "air"], airPitchDamp: [0, 8, 0.1, "air"], airLevel: [0, 10, 0.1, "air"], airYaw: [0, 25, 0.5, "air"], airYawDamp: [0, 8, 0.1, "air"], airAlign: [0, 20, 0.5, "air"], airLevelDamp: [0, 12, 0.1, "air"],
  popVel: [0, 4, 0.05, "hop"], popPreload: [0, 4, 0.05, "hop"], preloadTime: [0.05, 1, 0.01, "hop"], popPitch: [0, 6, 0.1, "hop"], coyote: [0, 0.3, 0.01, "hop"],
  hopLead: [0.05, 0.4, 0.01, "hop"], hopBuffer: [0, 0.5, 0.01, "hop"], kerbCatch: [0, 0.1, 0.005, "hop"], kerbCatchLoss: [0, 0.3, 0.01, "hop"],
  stepRoll: [0, 0.2, 0.005, "steps"], faceSlope: [0.8, 5, 0.1, "steps"], faceCrash: [1, 10, 0.1, "steps"], rearClimb: [0.05, 0.5, 0.01, "steps"], rearBonk: [0, 1, 0.01, "steps"],
  stepClimb: [0, 0.3, 0.005, "steps"], climbV: [0, 5, 0.1, "steps"], climbLoss: [0, 0.6, 0.01, "steps"], climbAngle: [0, 1.5, 0.01, "steps"],
  noseSketchy: [0.05, 1.2, 0.01, "landing"], noseBail: [0.1, 1.4, 0.01, "landing"], tailSketchy: [0.05, 1.4, 0.01, "landing"], tailBail: [0.2, 1.4, 0.01, "landing"],
  leanSketchy: [0.05, 1.2, 0.01, "landing"], leanBail: [0.1, 1.4, 0.01, "landing"], yawSketchy: [0.05, 1.5, 0.01, "landing"], yawBail: [0.1, 1.6, 0.01, "landing"],
  hardSketchy: [2, 15, 0.1, "landing"], hardBail: [3, 20, 0.1, "landing"], trickSketchy: [0, 1, 0.01, "landing"], trickBail: [0, 1, 0.01, "landing"],
  absorb: [0, 4, 0.1, "landing"], landLoss: [0, 1, 0.01, "landing"], loopOut: [0.4, 1.4, 0.01, "landing"], endo: [0.2, 1.2, 0.01, "landing"], crashSpeed: [1, 12, 0.1, "landing"],
  noseHard: [0, 0.8, 0.01, "landing"], autoSave: [0, 1, 0.05, "landing"], crashSquare: [0, 1, 0.01, "landing"],
  wobbleTime: [0, 1.5, 0.05, "landing"], wobbleGrip: [0, 0.9, 0.01, "landing"], wobbleLean: [0, 0.4, 0.01, "landing"], sketchyLoss: [0, 0.5, 0.01, "landing"],
  pushGrade: [0.03, 0.3, 0.005, "push"], pushSpeed: [0.2, 2, 0.05, "push"], pushDelay: [0.1, 3, 0.1, "push"], walk: [0.5, 2.5, 0.05, "push"],
  footSpeed: [0.1, 1.5, 0.05, "push"], footLean: [0, 0.3, 0.01, "push"], respawn: [0.5, 6, 0.1, "push"],
  snapReach: [0.1, 1, 0.01, "grind"], snapAbove: [0.05, 0.6, 0.01, "grind"], snapBelow: [0, 0.3, 0.01, "grind"], snapAngle: [0.2, 1.2, 0.01, "grind"],
  snapTime: [0.02, 0.3, 0.01, "grind"], pegR: [0, 0.05, 0.005, "grind"], pegOut: [0, 0.3, 0.01, "grind"], grindDecel: [0, 5, 0.1, "grind"], grindDecelRail: [0, 5, 0.1, "grind"],
  grindMinSpeed: [0.2, 3, 0.05, "grind"], stallTime: [0.2, 4, 0.1, "grind"], cornerExit: [0.2, 1.5, 0.01, "grind"], cornerPop: [0, 3, 0.05, "grind"], grindAssist: [0, 1, 0.05, "grind"],
  grindTip: [0, 5, 0.1, "grind"], grindHold: [0, 8, 0.1, "grind"], grindSteer: [0, 6, 0.1, "grind"], grindBump: [0, 2, 0.05, "grind"], grindCrash: [2, 15, 0.1, "grind"],
};

/** sqrt(a^2 + b^2): not Math.hypot, which V8 does not inline: it boxes its result, an allocation a call (feel round 3) */
const hyp = (a, b) => Math.sqrt(a * a + b * b);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const sgn = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);

/** the CoM height over the ground at rest (both wheels on flat ground, legs neutral) */
export function restHeight(B = BIKE) { return B.cgHeight - B.gravity / 2 / B.springK; }

export function createBikeState(x, z, heading, groundY = 0, B = BIKE) {
  const s = {
    x, z, y: groundY + restHeight(B), heading,
    vx: 0, vz: 0, vy: 0, pitch: 0, pitchVel: 0, yawVel: 0,
    lean: 0, leanTarget: 0, steerAngle: 0, legs: 0, legVel: 0, legSpeed: 0,
    // per wheel: [front, rear]
    contact: [false, false], comp: [0, 0], pen: [0, 0], parked: false, wheelBot: [groundY, groundY], wheelPos: [x, z, x, z], ground: [0, 0], surf: [0, 0], slope: [0, 0], wheelY: [0, 0],
    spin: [0, 0],            // wheel rotation (rad), for the model
    crank: 0, cadence: 0, pedalling: 0, sprint: 0,
    preload: 0, hopHeld: false, hops: 0, pumps: 0, popT: 0, hopT: 9, sinceContact: 0,
    hopBuf: 0, hopBufD: 0, hopBufP: 0, buffered: 0, catches: 0, popStep: -1,
    wobble: 0, wobbleT: 0, wobbleDur: 0, wobbleNow: 0, wobbleW: 0, sketchy: 0, saveKind: 0, _catchT: 0, _bonkT: 0,
    grindSeg: -1, grindDir: 1, grindU: 0, grindV: 0, grindT: 0, grindBal: 0, grindStall: 0, grindCD: 0, grinds: 0, stalls: 0,
    grindType: -1, grindExit: "", grindExits: 0, grindDist: 0, grindSide: 1, _g0: [0, 0, 0, 0, 0], _go: [0, 0, 0, 0, 0],
    air: false, airT: 0, airMax: 0, lastLanding: null, landings: 0, spinArm: true, climbs: 0, glances: 0, rk: new Float64Array([1, 1]), faceAt: new Uint8Array(2),
    // (the park's state in its own object: the bike's object stays under V8's 128 fast properties - past them it went
    // to dictionary mode and every number stored allocated: the zero-garbage check's flat ground 0 -> 16)
    park: { vertT: -1.5, vertDur: 0.5, vertH: 0.5, vertP: 0.5, vertDir: 1, verts: 0, wallIdx: -1, wallT: 0.5, wallV: 0.5, wallDir: 1, wallSide: 1, wallU: 0.5, wallrides: 0, wallExit: "",
      attached: 0, attV: 0.5, attMax: 0.5, attLast: -9.5, unleanT: 0 },
    // (round 3, BIKE_FLOW: its own object as park; doubles initialised as doubles)
    flow: { dropT: -0.5, drops: 0, pumpHeld: 0.5, driftT: -0.5, exitT: -0.5, exitAmt: 0.5, boosts: 0, pumpGain: 0.5, transGain: 0.5, flats: 0,
      // (going backward: backMode 0 riding, 1 walking the bike back, 2 rolling back (fakie); the S-at-a-stop timer)
      backMode: 0, backGo: 0, backHold: 0.5, backT: 0.5, backs: 0, fakies: 0,
    // (claude/bikegrind, BIKE_GRIND: the grind's kind + its blend weights, the hooks, the soft fall, the 180 - in flow:
    // a new property on the bike's own object took it past V8's 128 fast properties: dictionary mode, garbage a step)
    g: { kind: 0, wF: 0.5, wS: 0.5, scrape: 0.5, spark: 0.5, sparkX: 0.5, sparkY: 0.5, sparkZ: 0.5, mat: 0, softUntil: -9.5, falls: 0, softFalls: 0, last: 0, lastDist: 0.5, kinds: [0, 0, 0],
      spinAsk: 0, spinBuf: 0.5, spinDir: 0, spinT: -1.5, spinDur: 0.5, spinTot: 0.5, spinDone: 0.5, spins: 0, fakieLand: 0, fakieT: 0.5, pivotT: -1.5, pivotDir: 1, pivots: 0 },
      // (claude/biketricks, viewer/bike/bikeTricks.js: the air tricks' state - in flow, as g)
      k: createTrickState(),
      // (claude/bikepolish, the ramp hop: buf > 0 = a release waiting for the lip (w s so far, p its charge); last = the
      // time the rear was last on a ramp face; f = the last lip pop's timing factor; hops / early / late = counts)
      r: { buf: -0.5, w: 0.5, p: 0.5, last: -9.5, f: 0.5, hops: 0, early: 0, late: 0 } },
    skid: false, wheelspin: false, frontLock: false, slip: 0, slipAngle: 0, washT: 0, buzz: 0,
    manual: 0, pushing: false, pushT: 0, footDown: 1, grade: 0, walkPhase: 0, trick: 0,
    crashed: false, crashT: 0, crashCause: "", crashes: 0, rider: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 },
    blocked: 0, bonks: 0, hits: 0, lastHit: null, envContacts: 0,
    safe: { x, z, heading, t: 0 },
    yLow: groundY, t: 0, steps: 0, _prepX: NaN, _prepZ: NaN,
    prev: { x, y: groundY + restHeight(B), z, heading, lean: 0, pitch: 0 },
  };
  s.flow.pumpGain = 0; s.flow.transGain = 0; s.flow.pumpHeld = 0;      // (telemetry: m/s gained; the fields already doubles)
  s.flow.backHold = 0; s.flow.backT = 0;
  { const r = s.flow.r; r.buf = 0; r.w = 0; r.p = 0; r.f = 0; }
  { const G = s.flow.g; G.wF = 0; G.wS = 0; G.scrape = 0; G.spark = 0; G.lastDist = 0; G.spinBuf = 0; G.spinDone = 0; G.fakieT = 0; }
  return s;
}

/** A ground query from a height function and a surface function (central differences for the normal). */
// (claude/bikepuddles, rule bike-puddles) wet(pt): optional, writes pt.h = the standing water at (pt.x, pt.z) 0..1 (the lab's
// puddles, viewer/bike/bikePuddles.js) -> out.wet: the tyre's grip x (1 - BIKE.wetGrip x wet) in contactPhase; none = 0
export function groundQuery(height, surface = () => SURF.asphalt, eps = 0.04, wet = null) {
  // (the five samples from ONE call site in a loop: V8 inlines the height function once, not five times; and when the
  // height / surface functions carry an OBJECT form (.P(pt): reads pt.x, pt.z, writes pt.h / returns the surface id),
  // no double ever crosses a call: g.P(pt, out) is what the physics calls (groundAt) - feel round 4, the zero-garbage step)
  const H5 = new Float64Array(5), DX = [0, eps, -eps, 0, 0], DZ = [0, 0, 0, eps, -eps], HP = BIKEALLOC ? new BikePt() : { x: 0.5, z: 0.5, h: 0.5 };
  const hP = height.P || null, sP = surface.P || null;
  const g = (x, z, out) => {
    if (hP) for (let k = 0; k < 5; k++) { HP.x = x + DX[k]; HP.z = z + DZ[k]; hP(HP); H5[k] = HP.h; }
    else for (let k = 0; k < 5; k++) H5[k] = height(x + DX[k], z + DZ[k]);
    const gx = (H5[1] - H5[2]) / (2 * eps), gz = (H5[3] - H5[4]) / (2 * eps), L = Math.sqrt(1 + gx * gx + gz * gz);
    out.h = H5[0]; out.nx = -gx / L; out.ny = 1 / L; out.nz = -gz / L;
    if (sP) { HP.x = x; HP.z = z; out.surf = sP(HP); } else out.surf = surface(x, z);
    if (wet) { HP.x = x; HP.z = z; wet(HP); out.wet = HP.h; } else out.wet = 0;
    return out;
  };
  g.hP = hP;                      // (the height alone, object form: the face scans need no normal / surface)
  g.P = (pt, out) => {
    const x = pt.x, z = pt.z;
    if (hP) for (let k = 0; k < 5; k++) { HP.x = x + DX[k]; HP.z = z + DZ[k]; hP(HP); H5[k] = HP.h; }
    else for (let k = 0; k < 5; k++) H5[k] = height(x + DX[k], z + DZ[k]);
    const gx = (H5[1] - H5[2]) / (2 * eps), gz = (H5[3] - H5[4]) / (2 * eps), L = Math.sqrt(1 + gx * gx + gz * gz);
    out.h = H5[0]; out.nx = -gx / L; out.ny = 1 / L; out.nz = -gz / L;
    if (sP) { HP.x = x; HP.z = z; out.surf = sP(HP); } else out.surf = surface(x, z);
    if (wet) { HP.x = x; HP.z = z; wet(HP); out.wet = HP.h; } else out.wet = 0;
    return out;
  };
  if (BIKEALLOC) {
    // (claude/bikealloc, rule bike-lookups-no-garbage) the double form through the object form: a wrapper small enough
    // for V8 to inline at its caller, so x and z are never boxed to enter the big body (~32 bytes a call when the body
    // was not inlined); g.P is the same body as g: the same numbers
    // (the body as a stage: never inlined into the caller, its budget kept for the caller's other lookups; it writes
    // ONE result object of its own - the callers' result objects of other shapes made its stores polymorphic, a boxed
    // number per field: ~80 bytes a call - and the wrapper, inlined at its caller, copies the fields into the caller's)
    // (its result in a Float64Array, not an object: an object of the physics' result shape {h,nx,ny,nz,surf,wet} shares
    // its map with every such literal (the physics' Q, a test's), whose fields go const -> mutable late; a store to a
    // const double field writes a fresh HeapNumber: ~80 bytes a call in tools/bike/propsTest.mjs. Typed-array stores
    // never box. The body is g.P's, expression for expression: the same numbers)
    const GQ = new Float64Array(8), gP = g.P;
    const gS = () => {
      const x = GQ[0], z = GQ[1];
      if (hP) for (let k = 0; k < 5; k++) { HP.x = x + DX[k]; HP.z = z + DZ[k]; hP(HP); H5[k] = HP.h; }
      else for (let k = 0; k < 5; k++) H5[k] = height(x + DX[k], z + DZ[k]);
      const gx = (H5[1] - H5[2]) / (2 * eps), gz = (H5[3] - H5[4]) / (2 * eps), L = Math.sqrt(1 + gx * gx + gz * gz);
      GQ[2] = H5[0]; GQ[3] = -gx / L; GQ[4] = 1 / L; GQ[5] = -gz / L;
      if (sP) { HP.x = x; HP.z = z; GQ[6] = sP(HP); } else GQ[6] = surface(x, z);
      if (wet) { HP.x = x; HP.z = z; wet(HP); GQ[7] = HP.h; } else GQ[7] = 0;
    };
    const S_gS = stageId(gS);
    const w = (x, z, out) => { GQ[0] = x; GQ[1] = z; stage(S_gS); out.h = GQ[2]; out.nx = GQ[3]; out.ny = GQ[4]; out.nz = GQ[5]; out.surf = GQ[6]; out.wet = GQ[7]; return out; };
    w.hP = hP; w.P = gP;
    return w;
  }
  return g;
}

// (wet: claude/bikepuddles - a double from the start, 0.5 then 0: no field representation change mid-ride)
// (claude/bikealloc: of the class BikeGround, a map of their own - a literal's fields can be tagged by another literal)
const qOf = () => { if (!BIKEALLOC) return { h: 0, nx: 0, ny: 1, nz: 0, surf: 0, wet: 0.5 }; const q = new BikeGround(); q.h = 0; q.nx = 0; q.ny = 1; q.nz = 0; return q; };
const Q = [qOf(), qOf()];
const QN = [qOf(), qOf()];
const QS = qOf();
for (const q of [...Q, ...QN, QS]) q.wet = 0;
const RF = [0, 0], RU = [0, 0];

/** the wheel contact points (bottoms) relative to the CoM in the (forward, up) plane, into RF / RU: the hubs are fixed
 *  to the body (rotating with the pitch, moved by the legs), each contact is the wheel's radius straight under its hub */
const HU = [0, 0];
function wheelOffsets(s, B) {
  const ct = Math.cos(s.pitch), st = Math.sin(s.pitch), b = -(B.cgHeight - B.wheelR + s.legs * B.legRange);
  // (the park: a wheel on a slope touches it R / cos(slope) under its hub, not R: s.rk, eased per step - on a quarter
  // pipe's 70 deg wall the tyre sat 16 cm into it)
  const rk = s.rk;
  for (let i = 0; i < 2; i++) {
    const a = i === 0 ? B.wheelbase / 2 : -B.wheelbase / 2;
    RF[i] = a * ct - b * st; HU[i] = a * st + b * ct; RU[i] = HU[i] - B.wheelR * (rk ? rk[i] : 1);
  }
}

/** world positions of the two hubs and contact points: out = { f: [hx, hy, hz, cx, cy, cz], r: [...] } */
export function wheelPoints(s, B = BIKE, out = { f: [0, 0, 0, 0, 0, 0], r: [0, 0, 0, 0, 0, 0] }) {
  wheelOffsets(s, B);
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
  for (let i = 0; i < 2; i++) {
    const o = i === 0 ? out.f : out.r;
    o[0] = o[3] = s.x + fx * RF[i]; o[2] = o[5] = s.z + fz * RF[i]; o[1] = s.y + HU[i]; o[4] = s.y + RU[i];
  }
  return out;
}

/** the ground's slope along the heading from a normal (rise per metre forward), clamped */
function slopeOf(q, fx, fz) { return clamp(-(q.nx * fx + q.nz * fz) / Math.max(0.2, q.ny), -4.0, 4.0); }

/** (feel round 4, the zero-garbage step) the ground at (GP.x, GP.z) into out. The physics never calls env.ground with
 *  its doubles as arguments: a call V8 does not inline (stepBike calls the ground a dozen ways) boxes each of them; this
 *  small function is optimised on its own and inlines the ground query and its height function, and is called with
 *  objects only. Same for the face tests: their inputs in FP, their results in FP / FA. */
const GP = BIKEALLOC ? new BikePt() : { x: 0.5, z: 0.5 };
function groundAt(env, out) { const gp = env.groundP; return gp ? gp(GP, out) : env.ground(GP.x, GP.z, out); }
/** the ground's HEIGHT at (GP.x, GP.z) alone (the face scans: 2 cm steps, a dozen a step - no normal, no surface; the
 *  height's object form when the ground has one) */
const HT = BIKEALLOC ? new BikePt() : { x: 0.5, z: 0.5, h: 0.5 };
function heightAt(env) { const hp = env.heightP; if (hp) { HT.x = GP.x; HT.z = GP.z; hp(HT); return HT.h; } return groundAt(env, QS).h; }
const FP = { x: 0.5, z: 0.5, x1: 0.5, z1: 0.5, fx: 0.5, fz: 0.5, maxD: 0.5, r: 0.5 };
/** (claude/bikepolish, the ramp hop) is there a LIP ahead - a face that ends in the air (a kicker: the ground falls
 *  > 0.2 m within 0.5 m past its highest point) - within 3 m of (FP.x, FP.z) along (FP.fx, FP.fz)? -> FP.r 1 / 0.
 *  A face rolling onto a deck (the funbox, the table, the quarter pipe's deck) or a crest (the hill) is not a lip. */
function lipAheadP(env) {
  const x0 = FP.x, z0 = FP.z, ux = FP.fx, uz = FP.fz;
  let hmax = -1e9, dmax = 0; FP.r = 0;
  for (let k = 0; k <= 30; k++) {
    const d = k * 0.1; GP.x = x0 + ux * d; GP.z = z0 + uz * d; const h = heightAt(env);
    if (h > hmax) { hmax = h; dmax = d; }
    else if (h < hmax - 0.2 && d - dmax <= 0.5) { FP.r = 1; return; }
    else if (d - dmax > 0.5 && k > 2) { hmax = h; dmax = d; }      // (past a flat or a crest: start over from here)
  }
}

/** the steepest 2 cm rise of the ground from (FP.x, FP.z) to (FP.x1, FP.z1) (a face test) -> FP.r */
function faceRiseP(env, B) {
  const x0 = FP.x, z0 = FP.z, x1 = FP.x1, z1 = FP.z1;
  const d = hyp(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / 0.02)), st = Math.max(1e-4, d / n);
  // (the park: only an ABRUPT rise is a face - steeper than the 2 cm before it by faceAbrupt; a quarter pipe's wall is
  // steep but smooth. The rise before the first sample from one sample behind the start)
  GP.x = x0 - (x1 - x0) / n; GP.z = z0 - (z1 - z0) / n;
  const hb = heightAt(env);
  GP.x = x0; GP.z = z0;
  let prev = heightAt(env), worst = 0, rPrev = (prev - hb) / st;
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    GP.x = x0 + (x1 - x0) * t; GP.z = z0 + (z1 - z0) * t;
    const h = heightAt(env);
    const r = (h - prev) / st;
    if (r > worst && r > PK.faceAbrupt * (rPrev > 0.2 ? rPrev : 0.2)) worst = r;
    prev = h; rPrev = r;
  }
  FP.r = worst;
}


/** the first kerb face ahead along (fx, fz) within maxD of (x, z): a run of 2 cm rises steeper than faceSlope that
 *  climbs more than stepRoll. Fills FA { d: distance to the face's foot, top: its top height }; returns d or -1. */
const FA = { d: -1, top: 0 };
function faceAheadP(env, B) {
  const x = FP.x, z = FP.z, fx = FP.fx, fz = FP.fz, st = 0.02, n = Math.ceil(FP.maxD / st);
  GP.x = x; GP.z = z;
  let prev = heightAt(env);
  GP.x = x - fx * st; GP.z = z - fz * st;
  let rPrev = (prev - heightAt(env)) / st;
  FA.d = -1;
  for (let k = 1; k <= n; k++) {
    GP.x = x + fx * st * k; GP.z = z + fz * st * k;
    const h = heightAt(env), r = (h - prev) / st;
    const abrupt = r > PK.faceAbrupt * (rPrev > 0.2 ? rPrev : 0.2);
    rPrev = r;
    if (r > B.faceSlope && abrupt) {
      // the face: climb it while it stays steep (10 cm at most)
      const base = prev; let top = h;
      for (let j = k + 1; j <= k + 5; j++) { GP.x = x + fx * st * j; GP.z = z + fz * st * j; const hj = heightAt(env); if ((hj - top) / st > B.faceSlope) top = hj; else break; }
      if (top - base > B.stepRoll) { FA.d = st * (k - 1); FA.top = top; return; }
    }
    prev = h;
  }
}
// (call sites: set FP, call faceAheadP(env, B), read FA.d)

/** the slope a contact / a landing / a balance is judged against, from the wheel's own slope sl (over 6 cm):
 *  - gentle (|sl| < 0.6): sl;
 *  - steep and the ground over half a metre as steep the same way (>= 0.6 x): a smooth TRANSITION (a ramp's face, a
 *    quarter pipe, a bank): its slope, up to 76 deg;
 *  - steep but the half metre much gentler: a FACE (a kerb's edge): the ground over the half metre (a wheel at a kerb's
 *    lip is not "landing on a 45 deg slope", and its spring does not push back off the face: forgiving falls - every
 *    wheel on a kerb face was braked by the face's normal);
 *  - the half metre the other way: a crest (a kicker's lip with a drop behind): sl, within 45 deg (as before). */
/** (garbage-free: the inputs in JP { x, z, fx, fz, sl }, the result in JP.r; the ground called with objects only) */
const JP = { x: 0.5, z: 0.5, fx: 0.5, fz: 0.5, sl: 0.5, r: 0.5 };
function judgeSlopeP(env) {
  const sl = JP.sl;
  if (sl < 0.6 && sl > -0.6) { JP.r = sl; return; }
  GP.x = JP.x + JP.fx * 0.25; GP.z = JP.z + JP.fz * 0.25; const hA = heightAt(env);
  GP.x = JP.x - JP.fx * 0.25; GP.z = JP.z - JP.fz * 0.25; const hB = heightAt(env);
  const lg = (hA - hB) / 0.5, a = lg < 0 ? -lg : lg, b = sl < 0 ? -sl : sl;
  if (lg * sl <= 0) JP.r = sl > 1 ? 1 : sl < -1 ? -1 : sl;
  else if (a >= 0.6 * b) JP.r = lg > 4 ? 4 : lg < -4 ? -4 : lg;
  else JP.r = lg > 0.6 ? 0.6 : lg < -0.6 ? -0.6 : lg;
}

/** (claude/bikegrind) the 180's ask (input.spin = +1 left / -1 right for one step): started in the air (the flight left
 *  measured to the ground under the bike: the turn spread over 85 % of it, spinTime .. 0.6 s), buffered on the ground */
function spinAsk(s, input, grounded, env, B) {
  const G = s.flow.g;
  if (input.spin) { G.spinAsk = input.spin > 0 ? 1 : -1; G.spinBuf = GR.spinBuffer; }
  if (!G.spinAsk) return;
  G.spinBuf -= DT;
  if (!grounded && G.spinT < 0 && s.park.vertT < 0 && s.park.wallIdx < 0 && G.pivotT < 0) {
    GP.x = s.x; GP.z = s.z; const gy = heightAt(env), h = Math.max(0, s.yLow - gy), g = B.gravity;
    const tRem = (s.vy + Math.sqrt(Math.max(0, s.vy * s.vy + 2 * g * h))) / g;
    G.spinDir = G.spinAsk; G.spinAsk = 0; G.spinT = 0; G.spinDone = 0; G.spinDur = clamp(tRem * 0.85, Math.min(GR.spinTime, Math.max(0.2, tRem * 0.85)), 0.6);
  } else if (G.spinBuf <= 0) G.spinAsk = 0;
}

/** the pop (a hop): an upward impulse + a nose-up kick (front first) */
function pop(s, preload, B) {
  s.vy += B.popVel + B.popPreload * preload;
  s.pitchVel += B.popPitch * (0.5 + 0.5 * preload);
  s.hops++; s.hopT = 0; s.popStep = s.steps;
}
/** (claude/bikepolish) THE RAMP HOP: a pop at a ramp's lip, its charge p and its timing factor f (1 perfect) - an upward
 *  impulse of rampPop x f on top of what the ramp throws, a small nose kick (the ramp already pitches the bike) */
function rampPop(s, p, f, B) {
  const FLr = BIKE_FLOW, c = 0.5 + 0.5 * p;
  s.vy += FLr.rampPop * c * f;
  s.pitchVel += B.popPitch * FLr.rampPitch * c * f;
  s.hops++; s.hopT = 0; s.popStep = s.steps;
  const r = s.flow.r; r.f = f; r.hops++; r.buf = 0; r.w = 0;
}

/** KERB CATCH: lift wheel i's bottom by `lift` m now (half the body, half the pitch about the CoM), never dropping */
/** (the lift through CL.lift: a double argument would be boxed: the zero-garbage step, feel round 4) */
const CL = { lift: 0.5, a: 0.5 };
function catchLift(s, i, B) {
  const lever = RF[i], lift = CL.lift;
  s.y += lift * 0.5; s.pitch = clamp(s.pitch + lift * 0.5 / lever, -1.45, 1.45);
  s.vy = Math.max(s.vy, 0);
  if (i === 0) s.pitchVel = Math.max(s.pitchVel, 0); else s.pitchVel = Math.min(s.pitchVel, 0);
}

/** a small wobble (a thump: a kerb rolled up, a glance off a face) - the landing's wobble, no landing */
function thump(s, B) { const a = CL.a; if (a > s.wobble * (s.wobbleT / Math.max(1e-6, s.wobbleDur || 1))) { s.wobble = Math.min(1, a); s.wobbleDur = B.wobbleTime; s.wobbleT = s.wobbleDur; } }

export function crash(s, cause) {
  if (s.crashed) return;
  s.crashed = true; s.crashT = 0; s.crashCause = cause; s.crashes++;
  s.preload = 0; s.trick = 0; s.pushing = false; s.hopBuf = 0; s.flow.r.buf = 0; s.wobbleT = 0; s.wobble = 0; s.wobbleNow = 0; s.park.vertT = -1; s.park.wallIdx = -1;
  trickReset(s.flow.k);             // (claude/biketricks: the frame / bars / hands / feet at rest at once)
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
  const over = /bars|kerb|front/.test(cause) ? 1.6 : 0.4;
  s.rider.x = s.x; s.rider.y = s.y + 0.35; s.rider.z = s.z;
  s.rider.vx = s.vx * 0.9 + fx * over; s.rider.vz = s.vz * 0.9 + fz * over; s.rider.vy = Math.max(s.vy, 0) + 1.2;
  s.crashDir = s.lean >= 0 ? 1 : -1;
}

/** Impact with a collider (n = out of the obstacle, the position already pushed). Returns the approach speed. */
export function bikeHit(s, nx, nz, kind, B = BIKE) {
  const vn = -(s.vx * nx + s.vz * nz);
  if (vn <= 0.02) return 0;
  // (forgiving falls: a crash needs the speed INTO it and a square hit, within acos(crashSquare) = 53 deg; a glance slides)
  if (vn > B.crashSpeed && vn > B.crashSquare * hyp(s.vx, s.vz) && !s.crashed) crash(s, kind === 2 || kind === 3 || kind === 4 ? "hit a post" : kind === 6 ? "hit a car" : "hit a wall");
  const e = vn > 1.5 ? 0.12 : 0;
  s.vx += nx * vn * (1 + e); s.vz += nz * vn * (1 + e);
  // the scrape along the wall
  const tx = -nz, tz = nx, vt = s.vx * tx + s.vz * tz, cut = Math.min(Math.abs(vt), 0.3 * vn);
  s.vx -= tx * cut * sgn(vt); s.vz -= tz * cut * sgn(vt);
  // turn the bike along the wall (the bars meet it)
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading), into = -(fx * nx + fz * nz);
  if (into > 0.2 && !s.crashed) s.yawVel += (fx * tz - fz * tx >= 0 ? -1 : 1) * Math.min(2, vn * 0.4) * (1 - into);
  s.hits++;
  if (vn > 1) { const h = s._hit || (s._hit = { x: 0.5, z: 0.5, nx: 0.5, nz: 0.5, speed: 0.5, kind: 0, t: 0.5 }); h.x = s.x; h.z = s.z; h.nx = nx; h.nz = nz; h.speed = vn; h.kind = kind; h.t = s.t; s.lastHit = h; }
  return vn;
}
/** bikeHit with the contact as one object { nx, nz, kind } (the bike's env: a call with doubles that V8 does not inline
 *  boxes them - every wall contact; the impact record reused, not a new object a hit) */
export function bikeHitC(s, c, B = BIKE) { CH.nx = c.nx; CH.nz = c.nz; bikeHitP(s, c.kind, B); }
const CH = { nx: 0.5, nz: 0.5 };
function bikeHitP(s, kind, B) {
  const nx = CH.nx, nz = CH.nz;
  const vn = -(s.vx * nx + s.vz * nz);
  if (vn <= 0.02) return;
  if (vn > B.crashSpeed && vn > B.crashSquare * hyp(s.vx, s.vz) && !s.crashed) crash(s, kind === 2 || kind === 3 || kind === 4 ? "hit a post" : kind === 6 ? "hit a car" : "hit a wall");
  const e = vn > 1.5 ? 0.12 : 0;
  s.vx += nx * vn * (1 + e); s.vz += nz * vn * (1 + e);
  const tx = -nz, tz = nx, vt = s.vx * tx + s.vz * tz, cut = Math.min(Math.abs(vt), 0.3 * vn);
  s.vx -= tx * cut * sgn(vt); s.vz -= tz * cut * sgn(vt);
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading), into = -(fx * nx + fz * nz);
  if (into > 0.2 && !s.crashed) s.yawVel += (fx * tz - fz * tx >= 0 ? -1 : 1) * Math.min(2, vn * 0.4) * (1 - into);
  s.hits++;
  if (vn > 1) { const h = s._hit || (s._hit = { x: 0.5, z: 0.5, nx: 0.5, nz: 0.5, speed: 0.5, kind: 0, t: 0.5 }); h.x = s.x; h.z = s.z; h.nx = nx; h.nz = nz; h.speed = vn; h.kind = kind; h.t = s.t; s.lastHit = h; }
}

function savePrev(s) { const p = s.prev; p.x = s.x; p.y = s.y; p.z = s.z; p.heading = s.heading; p.lean = s.lean; p.pitch = s.pitch; }

/**
 * Advance the bike ONE fixed step (DT).
 * input: { pedal 0..1, sprint bool, brakeF 0..1, brakeR 0..1, steer -1..1 (left +), lean -1..1 (rider: + back / nose up),
 *          hop bool (held: crouch, release: pop), pump 0..1 (extend the legs), trick bool }
 * env:   { ground(x, z, out) -> fills { h, nx, ny, nz, surf }, prepare?(s, r), collide?(s, B), insideSolid?(s) }
 */
export function stepBike(s, input, env, B = BIKE, S = SURFACES) {
  const dt = DT, g = B.gravity;
  s.t += dt; s.steps++; s.parked = false;
  savePrev(s);
  if (!(s._prepX === s._prepX) || Math.abs(s.x - s._prepX) + Math.abs(s.z - s._prepZ) > 1) {
    env.prepare?.(s);              // (its reach from s itself: no double argument to box)
    s._prepX = s.x; s._prepZ = s.z;
  }
  if (s.crashed) { crashStep(s, env, B, S); return s; }
  // ON AN EDGE (a grind / a stall): its own step (feel round 2)
  if (s.grindSeg >= 0 || s.park.wallIdx >= 0) s.flow.r.buf = 0;          // (a lip pop waiting: never carried through a grind / wallride)
  if (s.grindSeg >= 0) { if (TRICKS.on) trickIdle(s); grindStep(s, input, env, B); return s; }
  if (s.park.wallIdx >= 0) { if (TRICKS.on) trickIdle(s); wallStep(s, input, env, B); return s; }
  s.grindCD -= DT;

  const pedal = clamp(input.pedal || 0, 0, 1), steer = clamp(input.steer || 0, -1, 1), leanIn = clamp(input.lean || 0, -1, 1);
  const bF = clamp(input.brakeF || 0, 0, 1), bR = clamp(input.brakeR || 0, 0, 1), pump = clamp(input.pump || 0, 0, 1);
  const hop = !!input.hop, trick = !!input.trick, sprint = !!input.sprint;
  let fx = Math.sin(s.heading), fz = Math.cos(s.heading);
  const lx = fz, lz = -fx;
  let vF = s.vx * fx + s.vz * fz, vL = s.vx * lx + s.vz * lz;
  const grounded = s.contact[0] || s.contact[1];
  s.sinceContact = grounded ? 0 : s.sinceContact + dt;

  // ---- the legs: crouch (hop held: preload / absorb a face), extend (on release, or pump held), neutral
  // (after a pop the kid pulls the bike up under him while rising: the wheels tuck)
  const legT = hop || s.hopBuf > 0 || s.flow.r.buf > 0 ? -1 : s.popT > 0 ? 1 : !grounded && s.hopT < 0.6 && s.vy > -1.5 ? -1 : pump > 0 ? pump : 0;
  s.hopT += dt; s._catchT = (s._catchT || 0) - dt; s._bonkT = (s._bonkT || 0) - dt;
  s.flow.dropT -= dt; s.flow.exitT -= dt;
  // (round 3, the pump's STROKE: the legs extend once per press - C pushes for pumpStroke s, then the legs are long;
  // let go and press again on the next back side: the rhythm is the skill, holding C all lap gains nothing more)
  s.flow.pumpHeld = pump > 0 ? s.flow.pumpHeld + dt : 0;
  const nl = s.legs + (legT - s.legs) * (1 - Math.exp(-B.legRate * dt));
  s.legSpeed = (nl - s.legs) / dt;
  // crouching on the ground lowers the BODY (the wheels stay on the ground); extending pushes the ground (a force)
  if (grounded && nl < s.legs) { s.y += (nl - s.legs) * B.legRange * Math.cos(s.pitch); s.legVel = 0; }
  else s.legVel = s.legSpeed;
  s.legs = nl;
  // ---- hop: preload while crouched on the ground; on release the legs extend: a POP where the ground is flat or
  // rising (an upward impulse + the front first), a PUMP into a back slope (the extension pushes the bike down it)
  // (feel round 1) the release acts IN THIS STEP (the input is sampled per step: bikeInput.js sample()); a COYOTE pop
  // still counts just after leaving the ground; the HOP BUFFER: a release a little early with a kerb face coming is
  // held (the kid stays crouched) and pops at the best moment (hopLead before the face)
  if (hop && grounded && !s.pushing) s.preload = Math.min(1, s.preload + dt / B.preloadTime);
  if (hop && s.hopBuf > 0) s.hopBuf = 0;            // pressed again while held: preloading again (the preload kept)
  // (claude/bikepolish, THE RAMP HOP) the rear on a ramp's face: the time it was last there (the lip = where it leaves)
  // (the rear on it, or the front already up it: a release at a kicker's foot with the front on the face is a lip pop
  // too - a flat pop there came on top of the ramp's whole throw)
  const RH = s.flow.r, rampOn = FL.rampHop > 0 && s.contact[1] && vF > 1.5 && (s.slope[1] > FL.rampSlope || (s.contact[0] && s.slope[0] > 0.08 && s.slope[1] > -0.04));
  if (rampOn) RH.last = s.t;
  if (hop && RH.buf > 0) RH.buf = 0;                // pressed again while waiting: charging again
  let lip = 0;
  if (!hop && s.hopHeld && FL.rampHop > 0 && s.preload > 0.04 && !s.pushing) {
    if (rampOn) { FP.x = s.wheelPos[2]; FP.z = s.wheelPos[3]; FP.fx = fx; FP.fz = fz; lipAheadP(env); lip = FP.r; }
    // (just past the lip: the rear left a face within rampLate and flies over a drop)
    else if (!grounded && s.t - RH.last <= FL.rampLate) { GP.x = s.wheelPos[2]; GP.z = s.wheelPos[3]; lip = s.wheelBot[1] - heightAt(env) > 0.15 ? 1 : 0; }
  }
  if (lip) {
    // released ON the face: wait for the lip (crouched); released just AFTER the lip: a late pop, fading
    if (rampOn) { RH.buf = FL.rampBuffer > 0 ? FL.rampBuffer : 1e-6; RH.w = 0; RH.p = s.preload; }
    else { RH.late++; rampPop(s, s.preload, 1 - (1 - FL.rampEarly) * clamp((s.t - RH.last) / Math.max(1e-6, FL.rampLate), 0, 1), B); }
    s.preload = 0;
  } else if (!hop && s.hopHeld) {
    if (s.sinceContact <= B.coyote && s.preload > 0.04 && !s.pushing) {
      // (round 3: a CHARGED release is a pop on a back slope too - a ramp's down side, a landing - only a short tap
      // there is a pump: the charged hop was swallowed on and off the ramps)
      const back = Math.min(s.slope[0], s.slope[1]) < -0.12 && grounded && s.preload < FL.chargedPop;
      if (back) { s.pumps++; s.popT = 0.18; }
      else {
        let wait = 0;
        if (grounded && vF > 0.5 && B.hopBuffer > 0) {
          const ox = s.x + fx * B.wheelbase / 2 * Math.cos(s.pitch), oz = s.z + fz * B.wheelbase / 2 * Math.cos(s.pitch);
          FP.x = ox; FP.z = oz; FP.fx = fx; FP.fz = fz; FP.maxD = vF * (B.hopLead + B.hopBuffer); faceAheadP(env, B);
          const d = FA.d;
          if (d >= 0) wait = d / vF - B.hopLead;
        }
        if (wait > dt * 0.5) { s.hopBuf = Math.min(wait, B.hopBuffer); s.hopBufP = s.preload; s.buffered++; }
        else pop(s, s.preload, B);
      }
    }
    if (!(s.hopBuf > 0)) s.preload = 0;
  }
  if (RH.buf > 0 && !hop) {
    RH.w += dt;
    // (the LIP: the rear leaves the face - the bike follows the face rear-led (attachPhase), so this is the moment it
    // carries the lip's whole throw; popped as the front crests, the rear dropped back onto the lip's edge)
    if (!s.contact[1] || s.slope[1] < FL.rampSlope * 0.5) {
      const span = Math.max(1e-6, FL.rampBuffer - FL.rampSweet);
      rampPop(s, RH.p, RH.w <= FL.rampSweet ? 1 : 1 - (1 - FL.rampEarly) * clamp((RH.w - FL.rampSweet) / span, 0, 1), B);
    } else if (RH.w >= FL.rampBuffer) { RH.early++; RH.buf = 0; RH.w = 0; }      // (far too early: no pop - he rolls off it, never lower than that)
  }
  if (s.hopBuf > 0 && !hop) {
    s.hopBuf -= dt;
    if (s.hopBuf <= 1e-9) { s.hopBuf = 0; if (s.sinceContact <= B.coyote && !s.pushing) pop(s, s.hopBufP, B); s.preload = 0; }
  }
  if (!grounded && !hop && !(s.hopBuf > 0)) s.preload = 0;
  s.hopHeld = hop;
  s.popT = Math.max(0, s.popT - dt);
  // ---- THE 180 (claude/bikegrind, BIKE_GRIND spin180): T or a double tap of A / D asks it; in the air it starts at
  // once, on the ground it waits spinBuffer for the hop (Space released a moment later still spins)
  if (GR.spin180) spinAsk(s, input, grounded, env, B);
  // ---- THE AIR TRICKS (claude/biketricks, viewer/bike/bikeTricks.js, rule bike-tricks-air): tailwhip / barspin (a tap),
  // no-hander / tabletop (held), only in the air; s.trick = the part still unfinished (the landing's band)
  if (TRICKS.on) trickStep(s, input, grounded);
  // (?tricks=old: the placeholder, a tabletop while F is held in the air)
  else if (!grounded && trick) s.trick = Math.min(1, s.trick + dt * 3); else s.trick = Math.max(0, s.trick - dt * 4);
  // ---- GOING BACKWARD (rule bike-backward-real): a BMX freewheels, so no pedalling back. S held at a STANDSTILL for
  // backDelay = the kid walks the bike back (backMode 1: the rear brake is his command, not a brake); a bike rolling
  // backward on its own (a ramp face it stopped on) = a fakie (backMode 2: S brakes it, never a back-walk while it rolls).
  // Never in the air, never while pushing; W or letting go of S ends the walk; both brakes (Q + S, the lab's NO_INPUT
  // while mounting) = the bike held, no walk
  let bRuse = bR, bFuse = bF;
  {
    const fl = s.flow, both = s.contact[0] && s.contact[1], gradeH = (s.ground[0] - s.ground[1]) / B.wheelbase;
    if (FL.backWalk > 0) {
      if (fl.backMode === 1) {
        // (S let go / Q squeezed: the feet stop the walk - backGo 0, the target 0 m/s - then it ends; W / the air /
        // a steep grade end it at once)
        const cmd = bR >= 0.1 && bF <= 0.3;
        if (pedal > 0 || !grounded || s.pushing || hop || gradeH > FL.backGrade + 0.05 || gradeH < -FL.backGrade - 0.05 || (!cmd && vF > -0.05)) fl.backMode = 0;
        else fl.backGo = cmd ? 1 : 0;
      }
      if (fl.backMode !== 1) {
        const still = vF < FL.backStill && vF > -FL.backStill;
        fl.backHold = grounded && bR > 0.1 && bF < 0.1 && pedal === 0 && still && !s.pushing && !hop ? fl.backHold + dt : 0;
        if (fl.backHold >= FL.backDelay && both && gradeH < FL.backGrade && gradeH > -FL.backGrade) { fl.backMode = 1; fl.backGo = 1; fl.backT = 0; fl.backs++; }
      }
    } else if (fl.backMode === 1) fl.backMode = 0;
    if (fl.backMode !== 1) {
      // (the fakie: rolling backward on the ground; ends when it stops or rolls forward again, or in the air)
      if (FL.fakie > 0 && grounded && vF < -0.15) { if (fl.backMode !== 2) { fl.backMode = 2; fl.backT = 0; fl.fakies++; } }
      else if (fl.backMode === 2 && (vF > -0.05 || !grounded)) fl.backMode = 0;
    }
    if (fl.backMode === 1) { bRuse = 0; bFuse = 0; fl.backT += dt; }      // (the feet carry it: no brake force, no torque)
    else if (fl.backMode === 2) fl.backT += dt;
  }

  // (feel round 4, the zero-garbage step: the rest of the step in four functions of their own. V8 inlines a function's
  // small helpers only up to a budget per optimised function; stepBike in one piece ran out, and every helper call past
  // it boxed its doubles: ~350 bytes of garbage a step. The step's shared values pass through W, one preallocated
  // scratch object; the phases are called with objects only)
  const w = W;
  w.vF = vF; w.vL = vL; w.fx = fx; w.fz = fz; w.lx = lx; w.lz = lz; w.steer = steer; w.pedal = pedal; w.leanIn = leanIn;
  w.bF = bFuse; w.bR = bRuse; w.sprint = sprint; w.pump = s.flow.pumpHeld < FL.pumpStroke ? pump : 0; w.grounded = grounded; w.blocked0 = s.blocked;
  if (facePhase(s, w, env, B)) return s;
  if (contactPhase(s, w, env, B, S)) return s;
  motionPhase(s, w, B);
  settlePhase(s, w, env, B, S);
  return s;
}

/** the step's shared values (doubles initialised as doubles: V8 keeps them unboxed in place) */
const W = { vF: 0.5, vL: 0.5, fx: 0.5, fz: 0.5, lx: 0.5, lz: 0.5, aF: 0.5, aY: 0.5, alpha: 0.5, retard: 0.5, brakes: 0.5, aL: 0.5, drive: 0.5, fnF: 0.5, fnR: 0.5, muF: 0.5, muR: 0.5,
  v: 0.5, steer: 0.5, pedal: 0.5, pump: 0.5, leanIn: 0.5, bF: 0.5, bR: 0.5, up: 0.5, contactNow: false, footHold: false, sprint: false, grounded: false, landCheck: false, blocked0: 0 };

/** stepBike, part 1: the ground under the wheels and where they go (the face test: kerbs, the kerb catch, bonks).
 *  true = the step ended (a crash) */
function facePhase(s, w, env, B) {
  const dt = DT, g = B.gravity, fx = w.fx, fz = w.fz;
  let vF = w.vF, vL = w.vL;
  // ---- the ground under the wheels now, and where they go this step (face test)
  wheelOffsets(s, B);
  const dx = s.vx * dt, dz = s.vz * dt;
  for (let i = 0; i < 2; i++) {
    const wx = s.x + fx * RF[i], wz = s.z + fz * RF[i], wy = s.y + RU[i];
    GP.x = wx; GP.z = wz; groundAt(env, Q[i]);
    // (round 3, the drop-off) a wheel that was on the ground rolled off an edge: its ground fell more than it rolls
    // in one step - the bike is dropping off a ledge / a box, not balancing on its front wheel (the endo rule waits)
    if (s.contact[i] && s.ground[i] - Q[i].h > B.stepRoll && FL.dropGrace > 0) { if (!(s.flow.dropT > 0)) s.flow.drops++; s.flow.dropT = FL.dropGrace; }
    s.wheelY[i] = wy;
    GP.x = wx + dx; GP.z = wz + dz;
    const qn = groundAt(env, QN[i]);
    const rise = qn.h - Math.max(wy, Q[i].h);       // over the ground the wheel stands on (not its sag)
    const airborne = wy > Q[i].h + 0.003 && B.kerbCatch > 0;
    // KERB CATCH, ahead (feel round 1): an airborne wheel that will arrive a little short of a kerb's top (by up to
    // kerbCatch more than it rolls) gets the lift it lacks spread over the steps left (no snap)
    if (airborne && vF > 0.5 && wy - Q[i].h < 0.6 && !(s._catchT > 0)) {
      const look = Math.max(Math.abs(dx * fx + dz * fz) + 0.02, vF * 0.06);
      FP.x = wx; FP.z = wz; FP.fx = fx; FP.fz = fz; FP.maxD = look; faceAheadP(env, B);
      const d = FA.d;
      if (d >= 0 && d / vF > 3 * dt) {
        const tA = d / vF, vW = s.vy + s.pitchVel * RF[i];
        const miss = FA.top - (wy + vW * tA - 0.5 * g * tA * tA);
        if (miss > B.stepRoll * 0.6 && miss <= B.stepRoll + B.kerbCatch) {
          const dv = Math.min(1.2, (miss - B.stepRoll * 0.4) / tA);
          s.vy += dv * 0.5; s.pitchVel += dv * 0.5 / RF[i];
          const k = 1 - B.kerbCatchLoss; s.vx *= k; s.vz *= k; vF *= k; vL *= k;
          s.catches++; s._catchT = 0.25;
        }
      }
    }
    // (forgiving falls) a GROUNDED front wheel rolling at a face it can climb: the kid pulls the bars up a little before it
    // (spread over the steps left: no hitch); one cheap probe ahead first, the scan only when the ground rises there
    if (i === 0 && !airborne && vF > B.climbV && B.stepClimb > 0 && !(s._catchT > 0)) {
      const look = vF * 0.09 + 0.03;
      GP.x = wx + fx * look; GP.z = wz + fz * look;
      if (heightAt(env) - Q[0].h > B.stepRoll) {
        FP.x = wx; FP.z = wz; FP.fx = fx; FP.fz = fz; FP.maxD = look; faceAheadP(env, B);
        const up = FA.top - Q[0].h;
        if (FA.d >= 0 && up <= B.stepClimb && FA.d / vF > 2 * dt) {
          const tA = FA.d / vF, lift = up - B.stepRoll * 0.9, dv = Math.min(1.5, lift / tA + 0.5 * g * tA);
          s.pitchVel += dv * 0.75 / RF[0]; s.vy += dv * 0.25; s._catchT = 0.15; s.climbs++;
        }
      }
    }
    if (rise > B.stepRoll && (dx * fx + dz * fz) > 0 && (FP.x = wx, FP.z = wz, FP.x1 = wx + dx, FP.z1 = wz + dz, faceRiseP(env, B), FP.r > B.faceSlope)) {
      if (airborne && rise <= B.stepRoll + B.kerbCatch) {
        // KERB CATCH, now: the wheel met the face just short of its top: lifted only to where it ROLLS (0.9 x stepRoll
        // under the top: at most ~5 cm at once, no hitch), the tyre spring takes it the rest of the way (a small loss)
        CL.lift = rise - B.stepRoll * 0.9; catchLift(s, i, B);
        s.wheelBot[i] = qn.h - B.stepRoll * 0.9;
        if (!(s._catchT > 0)) { const k = 1 - B.kerbCatchLoss; s.vx *= k; s.vz *= k; vF *= k; vL *= k; s.catches++; }
        s._catchT = 0.25;
        wheelOffsets(s, B);
        continue;
      }
      if (i === 0) {
        // (forgiving falls) how square the face is met: its horizontal normal from the ground's slope straddling it
        const nh = hyp(qn.nx, qn.nz), sq = nh > 0.2 ? -(fx * qn.nx + fz * qn.nz) / nh : 1;
        if (rise <= B.stepClimb && vF > B.climbV && sq > Math.cos(B.climbAngle)) {
          // a face the front wheel ROLLS UP (a kerb ridden at speed): lifted to where it rolls (the spring takes the
          // rest, as the kerb catch), a thump: some speed lost, a small wobble. A hop over it stays the clean way.
          CL.lift = rise - B.stepRoll * 0.9; catchLift(s, 0, B);
          s.wheelBot[0] = qn.h - B.stepRoll * 0.9;
          const k = 1 - B.climbLoss * rise / B.stepClimb; s.vx *= k; s.vz *= k; vF *= k; vL *= k;
          s.climbs++; s._catchT = 0.25; CL.a = 0.2 + rise; thump(s, B);
          wheelOffsets(s, B);
          continue;
        }
        if (sq < Math.cos(B.climbAngle) && nh > 0.2) {
          // met obliquely: the wheel glances along the face (the velocity into it taken out, the bike turned along it)
          const nx = qn.nx / nh, nz = qn.nz / nh, vin = -(s.vx * nx + s.vz * nz);
          if (vin > 0) { s.vx += nx * vin; s.vz += nz * vin; }
          s.yawVel += ((fz * nx - fx * nz) >= 0 ? 1 : -1) * Math.min(2, Math.max(0, vin) * 0.8);
          vF = s.vx * fx + s.vz * fz; vL = s.vx * w.lx + s.vz * w.lz;
          s.glances++; CL.a = 0.3; thump(s, B);
          break;
        }
        // the front wheel square into a face it cannot climb: it stops the bike (or the kid goes over the bars)
        // (round 3: a crash only on a face higher than faceCrashH - the axle in the feel "new" - met square at speed;
        // a lower one the wheel cannot climb stops the bike, a bounce back)
        if (vF > B.faceCrash && rise > FL.faceCrashH) { s.blocked++; crash(s, "front wheel hit the kerb"); s.vx *= 0.3; s.vz *= 0.3; return true; }
        s.vx -= fx * vF * 1.15; s.vz -= fz * vF * 1.15;       // a small bounce back
        s.pitchVel -= Math.min(3, vF * 0.6);
        s.blocked++;
        vF = s.vx * fx + s.vz * fz;
        break;
      } else if (rise <= B.rearClimb) {
        // the rear wheel bonks up the face (the front is already over it); once per face (it climbs over the next
        // steps: not a second bonk)
        if (s._bonkT > 0) continue;
        s._bonkT = 0.2; s._catchT = 0.25;
        const loss = B.rearBonk * rise / B.rearClimb;
        s.vx *= 1 - loss; s.vz *= 1 - loss; vF *= 1 - loss; vL *= 1 - loss;
        // (the climb's speed at the REAR contact, half lifting the body, half pitching it about the CoM: the front,
        // already up, is not thrown up with it)
        // (forgiving falls: the rear wheel ROLLS up as the front does - lifted to where it rolls, the spring and the kid's
        // legs take the rest. The old climb speed at the rear contact (sqrt(2 g rise)) threw the bike nose-down into the
        // air at speed: 7.8 m/s into the 15 cm kerb landed 3 m on, nose down 56 deg, over the bars)
        if (rise > B.stepRoll * 0.9) { CL.lift = rise - B.stepRoll * 0.9; catchLift(s, 1, B); s.wheelBot[1] = qn.h - B.stepRoll * 0.9; wheelOffsets(s, B); }
        if (vF < 2) { const want = Math.sqrt(2 * g * rise) * 0.5, have = s.vy + s.pitchVel * RF[1], def = want - have; if (def > 0) { s.vy += def * 0.5; s.pitchVel += def * 0.5 / RF[1]; } }
        s.bonks++;
      } else {
        s.vx -= fx * vF; s.vz -= fz * vF; vF = 0; s.blocked++;
      }
    }
  }

  w.vF = vF; w.vL = vL;
  return false;
}

/** stepBike, part 2: the contact forces, pushing / the foot down / the manual, the rider's pitch. true = ended */
function contactPhase(s, w, env, B, S) {
  const dt = DT, g = B.gravity, fx = w.fx, fz = w.fz, lx = w.lx, lz = w.lz, pedal = w.pedal, leanIn = w.leanIn, bF = w.bF, bR = w.bR, sprint = w.sprint;
  let vF = w.vF, vL = w.vL;
  // ---- contact forces (per unit mass): along the ground normal; tangential (drive / brake / rolling) horizontal
  let aF = 0, aY = -g, alpha = 0, retard = 0, drive = 0, brakes = 0, aL = 0;
  const legDr = -s.legVel * B.legRange;   // d(b)/dt: the wheel bottoms move down when the legs extend
  const ct = Math.cos(s.pitch), st = Math.sin(s.pitch);
  let nCount = 0, fnF = 0, fnR = 0, muF = 1, muR = 1, landCheck = s.air && s.airT > 0.12;
  s.skid = false; s.wheelspin = false; s.frontLock = false;
  const v = Math.abs(vF);
  for (let i = 0; i < 2; i++) {
    const q = Q[i], pen = q.h - s.wheelY[i];
    s.surf[i] = q.surf; s.ground[i] = q.h;
    let sl = slopeOf(q, fx, fz);
    s.faceAt[i] = 0;
    if (sl >= 0.6 || sl <= -0.6) {
      JP.x = s.x + fx * RF[i]; JP.z = s.z + fz * RF[i]; JP.fx = fx; JP.fz = fz; JP.sl = sl; judgeSlopeP(env);
      const dj = JP.r - sl; if (dj > 0.35 * (sl < 0 ? -sl : sl) || dj < -0.35 * (sl < 0 ? -sl : sl)) s.faceAt[i] = 1;     // (a face / a crest, not a transition)
      sl = JP.r;
    }
    s.slope[i] = sl;
    // (the park) the wheel's touch on a slope: R / cos(slope) under the hub, eased (the step's own contacts keep this
    // step's value: wheelOffsets is re-run by the next step)
    { const rkT = Math.sqrt(1 + (sl > 3 ? 9 : sl < -3 ? 9 : sl * sl)); s.rk[i] += (rkT - s.rk[i]) * 0.25; }
    if (pen <= 0) { s.comp[i] = 0; if (s.pen) s.pen[i] = 0; continue; }
    nCount++;
    const inv = 1 / Math.sqrt(1 + sl * sl), nF = -sl * inv, nU = inv;
    // the contact point's velocity: CoM + pitch rate x r + the legs
    const vFp = vF - s.pitchVel * HU[i] - legDr * st, vYp = s.vy + s.pitchVel * RF[i] + legDr * ct;
    const penRate = sl * vFp - vYp;
    if (landCheck) {
      landCheck = false;
      landing(s, i, sl, (penRate) * inv, vL, vF, B);
      if (s.crashed) return true;
      // (the landing's speed loss: the step goes on from the new velocity - before, it was overwritten below)
      vF = s.vx * fx + s.vz * fz; vL = s.vx * lx + s.vz * lz;
    }
    const Fn = clamp(B.springK * Math.min(pen, B.maxComp) + B.springC * penRate, 0, B.fnMax);
    // (claude/bikepuddles) in standing water the tyre grips less: x (1 - wetGrip) in a full puddle (a hard brake slides on)
    const surfP = S[q.surf] || S[0], mu = surfP.grip * B.grip * (1 - (B.wetGrip || 0) * (q.wet || 0));
    if (i === 0) { fnF = Fn; muF = mu; } else { fnR = Fn; muR = mu; }
    s.comp[i] = Math.min(pen, B.maxComp);
    s.pen[i] = pen;            // (uncapped: the drawn bike rides on its tyres, viewer/bike/bikeModel.js)
    aF += Fn * nF; aY += Fn * nU;
    // (the park: the normal's SIDEWAYS part - a berm pushes the bike into its turn, a cross slope down itself)
    aL += Fn * (q.nx * lx + q.nz * lz);
    // PUMPING (the rider's work, which a one-body model cannot make by itself): the legs extending into a back slope
    // drive the bike down it, the legs absorbing up a face take away part of the climb's loss
    const ext = s.legSpeed * B.legRange;          // m/s, > 0 extending
    if (ext > 0 && sl < 0) aF += B.pumpGain * ext * -sl * 0.5;
    else if (ext < 0 && sl > 0) aF += B.pumpGain * -ext * sl * 0.25;
    // (round 3, PUMPING: C held = the legs and arms pushing the bike DOWN the back side of a roller: a steady push along
    // it, per unit of back slope, fading toward pumpVmax; still held on the next face it costs (pumpFace): press on the
    // back sides, let go on the faces - the pump track's rhythm, no pedalling)
    if (w.pump > 0 && FL.pumpPush > 0 && vF > 0.5) {
      const fade = vF >= FL.pumpVmax ? 0 : 1 - vF / FL.pumpVmax, sl1 = sl < -1 ? -1 : sl > 1 ? 1 : sl;
      let a = sl1 < -0.04 ? FL.pumpPush * w.pump * -sl1 * fade * 0.5 : sl1 > 0.04 ? -FL.pumpPush * FL.pumpFace * w.pump * sl1 * 0.5 : 0;
      // (and a BERM pumped: turning on a bank, C pushes the bike into it - the turn's exit speed)
      const bankN = q.nx * lx + q.nz * lz, bk = bankN < 0 ? -bankN : bankN;
      if (bk > 0.1 && (s.yawVel > 0.3 || s.yawVel < -0.3)) a += FL.pumpPush * FL.pumpBerm * w.pump * bk * fade * 0.5;
      aF += a; s.flow.pumpGain += a * DT;
    }
    alpha += (RF[i] * Fn * nU - RU[i] * Fn * nF);
    // rolling resistance + soft ground (sand sinks) + brakes: retarding, horizontal
    let r = surfP.roll * Fn + surfP.sink * v * (Fn / (g / 2)) * 0.5;
    let brake = 0;
    if (i === 0) {
      brake = bF * B.brakeFront;
      if (brake > mu * Fn && v > 0.5) { brake = mu * B.skidMu * Fn; s.frontLock = bF > 0.2; }
      brake = Math.min(brake, mu * Fn);
    } else {
      brake = bR * B.brakeRear;
      // (going backward: rolling back the rear brake only brakes - no skid, no drift backward)
      const lock = (bR > B.skidAt || brake > mu * Fn || (B.skidSteerLock > 0 && bR > 0.4 && Math.abs(w.steer) > 0.4 && v > 2)) && v > 1.2 && (vF > 0 || !(FL.fakie > 0));
      if (lock) { brake = mu * B.skidMu * Fn * B.skidBrake; s.skid = true; }
      brake = Math.min(brake, mu * Fn);
      // pedalling: the rear wheel pushes (power over speed, a force cap, spinning out at the top cadence)
      if (pedal > 0 && !s.pushing && !lock) {
        const P = (sprint ? B.powerSprint : B.powerCruise) / B.mass, Fc = sprint ? B.forceSprint : B.forceCruise;
        const vCad = B.rollout * B.cadenceMax / 60;
        let D = pedal * Math.min(Fc, P / Math.max(0.5, vF)) * (1 - smooth(0.85 * vCad, vCad, vF));
        if (vF < -0.3) D = pedal * Fc;          // rolling back: pedalling pulls forward
        if (D > mu * Fn * 0.95) { D = mu * Fn * 0.8; s.wheelspin = true; }
        drive += D;
        alpha += -RU[i] * D;                       // the push under the CoM lifts the nose (a wheelie with Shift)
      }
    }
    retard += r + brake; brakes += brake;
    // a brake force backward under the CoM: nose down. The kid shifts back on a hard front brake (the torque arm
    // shrinks) unless leaning forward: then the front brake is an endo.
    // (scaled down under 0.3 m/s: at a stop a held brake carries no force, so no torque. Browser check 2026-11-21:
    // with sgn(vF), S held after braking to a stop flipped the full brake torque nose-UP on every tiny roll-back
    // (vF ~ -1e-6): the bike reared up and looped out at a standstill)
    let vS = sgn(vF); if (vF < 0.3 && vF > -0.3) vS = vF / 0.3;
    alpha += RU[i] * brake * vS * (i === 0 ? (leanIn < -0.2 ? 1.15 : 1 - 0.3 * bF) : 1);
  }
  alpha /= B.pitchInertia;
  const contactNow = nCount > 0;
  s.contact[0] = Q[0].h - s.wheelY[0] > 0; s.contact[1] = Q[1].h - s.wheelY[1] > 0;

  // ---- states: pushing, foot down, manual
  const up = (Q[0].h - Q[1].h) / B.wheelbase * (vF >= -0.05 ? 1 : -1);
  s.grade = up;
  if (contactNow) {
    if (!s.pushing) {
      // (crawling up, or already rolling back down it while pedalling: the heading's grade, feel round 2 - a 44 %
      // stair ramp rolled the kid back down before the push could start)
      const upH = (Q[0].h - Q[1].h) / B.wheelbase;
      if (pedal > 0 && upH > B.pushGrade && vF < B.pushSpeed && !sprint) { s.pushT += dt; if (s.pushT > B.pushDelay) { s.pushing = true; s.pushT = 0; } }
      else s.pushT = 0;
    } else if (up < B.pushGrade * 0.5) { s.pushT += dt; if (s.pushT > 0.5) { s.pushing = false; s.pushT = 0; } }
    else s.pushT = 0;
  }
  // (the park: never on a steep transition - a bike at a stop on a quarter pipe's wall rolls back, it does not stand)
  // (going backward, rule bike-backward-real: walking the bike back, the feet carry it - no hold; and a bike stopped on a
  // FACE with no brake (the funbox's 25 deg) rolls back down it - a fakie - instead of standing on it: the foot held it)
  const backM = s.flow.backMode, gradeH = (Q[0].h - Q[1].h) / B.wheelbase;
  const fakieRoll = FL.fakie > 0 && bF + bR <= 0.1 && (backM === 2 || gradeH > FL.fakieGrade);
  const footHold = contactNow && !s.pushing && pedal === 0 && v < B.footSpeed && (bF + bR > 0.1 || up > -0.03) && s.slope[0] < 0.6 && s.slope[1] < 0.6 && s.slope[0] > -0.6 && s.slope[1] > -0.6
    && backM !== 1 && !(fakieRoll && (gradeH > FL.fakieGrade || gradeH < -FL.fakieGrade));
  s.footDown += ((footHold && v < 0.3 || backM === 1 ? 1 : 0) - s.footDown) * (1 - Math.exp(-6 * dt));
  if (s.pushing || footHold || backM === 1) aF = 0;           // the walker / the planted foot carries the slope

  // ---- rider pitch: a pull back / push forward (torque); in a manual the assist turns the input into a held angle
  const relR = s.pitch - Math.atan(s.slope[1]);
  const manual = contactNow && s.contact[1] && !s.contact[0] && relR > 0.03;
  s.manual = manual ? s.manual + dt : 0;
  if (contactNow) {
    if (manual && B.manualAssist > 0 && leanIn > 0.05) {
      // (the helper also carries the contact torques: gravity about the rear contact is what makes a manual hard)
      const target = B.manualAngle * (0.4 + 0.6 * leanIn), A = B.manualAssist;
      alpha = (1 - A) * (alpha + leanIn * B.riderPitch) + A * ((target - relR) * 60 - s.pitchVel * 10);
    } else alpha += leanIn * B.riderPitch - B.pitchDamp * s.pitchVel;
    // (forgiving falls) a wheelie the kid did not ask for (Shift, a bump, a kerb) past the manual's angle: he puts the
    // front back down (no lean input; X held = his own manual, the old rules)
    if (manual && leanIn < 0.05 && B.autoSave > 0 && relR > B.manualAngle) alpha += B.autoSave * (-(relR - B.manualAngle) * 40 - Math.max(0, s.pitchVel) * 6);
    // ... and rolling off a drop (the rear still on the lip, the front over the edge, the nose going down): he pulls the
    // bars up to keep it level (a slow roll-off nose-dived into an endo)
    if (s.contact[1] && !s.contact[0] && relR < 0 && leanIn < 0.05 && bF < 0.3 && B.autoSave > 0) {
      // (toward the ground under the front wheel: over a ledge's drop that is level, over a roll-in's ramp nose down)
      const relF = s.pitch - Math.atan(s.slope[0]);
      if (relF < 0) alpha += B.autoSave * (-relF * 30 - Math.min(0, s.pitchVel) * 6);
    }
    if (s.pushing) alpha += -(s.pitch - Math.atan(up)) * 60 - s.pitchVel * 12;
    // a sketchy rear-first landing being saved: the kid throws his weight over the bars until the nose comes down
    if (s.wobbleT > 0 && s.saveKind === 1 && relR > B.manualAngle) alpha += -(relR - B.manualAngle) * 50 - Math.max(0, s.pitchVel) * 6;
    // the FRONT wheel down, the rear up (a hop or a bonk onto a kerb, a nose-first landing), no front brake, not leaning
    // forward: the kid brings the rear down onto the ground ahead (levels the bike to the front's ground) - a stoppie
    // is front brake + lean forward
    if (s.contact[0] && !s.contact[1] && bF < 0.3 && leanIn > -0.2) {
      JP.x = s.x + fx * RF[0]; JP.z = s.z + fz * RF[0]; JP.fx = fx; JP.fz = fz; JP.sl = s.slope[0]; judgeSlopeP(env); const jF = JP.r;
      alpha += -(s.pitch - Math.atan(jF)) * 30 - s.pitchVel * 7;
    }
  } else {
    // the assist levels the bike toward the ground it will land on (~0.3 s ahead): a down ramp nose down, flat level
    // (over a 1 m base: a kerb's face is not a slope to match)
    const ax = s.x + s.vx * 0.3, az = s.z + s.vz * 0.3;
    GP.x = ax + fx * 0.5; GP.z = az + fz * 0.5; const hA = groundAt(env, QS).h;
    GP.x = ax - fx * 0.5; GP.z = az - fz * 0.5; const hB = groundAt(env, QS).h;
    const target = Math.atan(clamp(hA - hB, -0.8, 0.8));
    alpha = leanIn * B.airPitch - B.airPitchDamp * s.pitchVel + B.airLevel * (target - s.pitch) * (leanIn ? 0.3 : 1) - (leanIn ? 0 : B.airLevelDamp * s.pitchVel);
    // a bunny hop: front first, then the kid levels the bike so the rear comes up too (bars forward, feet up)
    if (s.hopT < 0.6 && !leanIn) alpha += -(s.pitch - target) * 30 - s.pitchVel * 7;
  }

  w.vF = vF; w.vL = vL; w.aF = aF; w.aY = aY; w.alpha = alpha; w.retard = retard; w.brakes = brakes; w.drive = drive; w.aL = aL; w.fnF = fnF; w.fnR = fnR;
  w.muF = muF; w.muR = muR; w.v = v; w.up = up; w.contactNow = contactNow; w.footHold = footHold; w.landCheck = landCheck;
  return false;
}

/** stepBike, part 3: forward speed, the wobble, lean and yaw, the tyres' side grip */
function motionPhase(s, w, B) {
  const dt = DT, g = B.gravity;
  let vF = w.vF, vL = w.vL, fx = w.fx, fz = w.fz;
  const lx = w.lx, lz = w.lz, aF = w.aF, aY = w.aY, alpha = w.alpha, retard = w.retard, drive = w.drive, fnF = w.fnF, fnR = w.fnR, muF = w.muF, muR = w.muR;
  const v = w.v, steer = w.steer, pedal = w.pedal, up = w.up, contactNow = w.contactNow, footHold = w.footHold;
  // ---- forward speed: contact forces, pedalling, retarding (never reversing the speed), air drag
  vF += (aF + drive) * dt;
  if (s.pushing) {
    const want = pedal > 0 ? B.walk * (up > 0.16 ? 0.8 : 1) : 0;
    vF += clamp(want - vF, -2.5 * dt, 2.5 * dt);
  } else if (s.flow.backMode === 1) {
    // (going backward) the feet walk the bike back at backWalk: up to it, and the walk's own pace
    vF += clamp((s.flow.backGo ? -FL.backWalk : 0) - vF, -FL.backAccel * dt, FL.backAccel * dt);
  } else if (footHold) vF *= Math.exp(-6 * dt);
  else if (s.flow.backMode === 2 && vF < 0 && contactNow && w.up > -0.03 && w.up < 0.03) {
    // (the fakie back on flat ground: the feet drag it to a soft stop)
    vF = Math.min(0, vF + FL.fakieDrag * (1 - smooth(0.4 * FL.fakieDragV, FL.fakieDragV, -vF)) * dt);
  }
  const dv = retard * dt;
  vF = Math.abs(vF) <= dv ? 0 : vF - sgn(vF) * dv;
  const hs = hyp(vF, vL), dragK = 1 / (1 + B.drag * (s.legs < 0 ? 1 + B.crouchDrag * s.legs : 1) * hs * dt);   // (crouched: less drag)
  vF *= dragK; vL *= dragK;
  s.vy += aY * dt;
  s.pitchVel += alpha * dt;

  // ---- the WOBBLE after a sketchy landing (feel round 1): fading, ~3 Hz: the bars shake, the bike weaves, less side
  // grip; the kid stays on (no wash-out while it lasts)
  let wob = 0;
  if (s.wobbleT > 0) {
    s.wobbleT = Math.max(0, s.wobbleT - dt);
    const env1 = s.wobble * (s.wobbleT / Math.max(1e-6, s.wobbleDur));
    wob = env1;
    s.wobbleNow = env1 * Math.sin((s.wobbleDur - s.wobbleT) * Math.PI * 2 * 3.2);
    if (s.wobbleT === 0) s.wobble = 0;
  } else s.wobbleNow = 0;
  s.wobbleW = wob;
  // ---- lean and yaw
  const steerOK = !s.pushing;
  if (contactNow) {
    const muLean = Math.min(muF, muR);
    // (the park: a BERM - the ground banked into the turn - holds more lean and more turn than its grip alone)
    const nLat = (Q[0].nx + Q[1].nx) * 0.5 * lx + (Q[0].nz + Q[1].nz) * 0.5 * lz, into = steer > 0 ? nLat : steer < 0 ? -nLat : 0;
    const bank = into > 0 ? Math.asin(into > 0.7 ? 0.7 : into) : 0;
    const speedLean = (B.maxLean + PK.bankLean * bank) * smooth(B.leanV0, B.leanV1, v);
    const gripLean = Math.atan(muLean) * 0.95 + bank;
    s.leanTarget = steerOK ? steer * Math.min(speedLean, gripLean) : 0;
    // (the foot-down lean only while stopping / stopped: pulling away it must not steer the bike)
    s.leanTarget += B.wobbleLean * s.wobbleNow + (v < B.footSpeed ? B.footLean * Math.max(0, s.footDown - 0.3) / 0.7 : 0);
    s.lean += (s.leanTarget - s.lean) * (1 - Math.exp(-B.leanRate * dt));
    const wLean = smooth(B.barV0, B.barV1, v);
    const bar = steer * B.lowSteer * (1 - wLean);
    let yaw = (1 - wLean) * vF * Math.tan(bar) / B.wheelbase + wLean * sgn(vF) * g * Math.tan(s.lean) / Math.max(v, 2);
    // (forgiving falls) never asking more side grip than the surface has (the handlebar's turn at walking pace was not
    // limited: a full lock at 3 m/s on sand slid the bike out, "washed out"); a skid steers past it on purpose
    { const cap = (muLean + Math.tan(bank)) * g * 0.92 / (v > 0.5 ? v : 0.5); if (yaw > cap) yaw = cap; else if (yaw < -cap) yaw = -cap; }
    if (s.skid && FL.driftAngle > 0) {
      // (round 3, THE DRIFT: the steer (and the lean, X back = wider, Z forward = tighter) ASKS a slide angle - a tap a
      // small one, held the full driftAngle - and the tail is swung toward it; let go and the bike straightens)
      const want = steer * FL.driftAngle * (1 + FL.driftLean * w.leanIn), cur = -s.slipAngle;
      let e = (want - cur) / 0.15; e = e > 1.5 ? 1.5 : e < -1.5 ? -1.5 : e;
      yaw += e * B.skidYaw * smooth(1.5, 6, v);
    } else if (s.skid) yaw += steer * B.skidYaw * smooth(1.5, 6, v);
    if (s.contact[1] && !s.contact[0]) yaw *= 0.6;        // manual: steering by leaning only
    s.yawVel += (yaw - s.yawVel) * (1 - Math.exp(-B.yawResponse * dt));
    // (the bars as drawn: eased, and never turned faster than a kid turns them, 4 rad/s - feel round 4: a full lock at a
    // standstill swung them 0.08 rad a step, the hands with them)
    const dSt = (clamp(bar + wLean * Math.atan(B.wheelbase * s.yawVel / Math.max(v, 2)) - 0.12 * (s.leanTarget - s.lean) * wLean + 1.8 * B.wobbleLean * s.wobbleNow, -1, 1) - s.steerAngle) * (1 - Math.exp(-14 * dt));
    s.steerAngle += dSt > 4 * dt ? 4 * dt : dSt < -4 * dt ? -4 * dt : dSt;
    s.spinArm = Math.abs(steer) < 0.3;
  } else if (s.park.vertT >= 0) {
    // (the park) a VERT air: the kid turns the bike about its own up axis, 180 deg over the flight: up the wall nose up,
    // at the top laid on its side, back in nose down (vertPose)
    s.park.vertT += dt;
    const th = Math.PI * smooth(0, 1, s.park.vertT / Math.max(0.2, s.park.vertDur));
    vertPose(s, th);
  } else {
    // (forgiving falls) a SPIN needs the steer pressed IN the air: a key still held from the ground (a casual rider
    // turning into a hop) does not spin the bike; with no spin the heading is drawn to the flight path (airAlign)
    if (Math.abs(steer) < 0.3) s.spinArm = true;
    if (s.flow.g.spinT >= 0) {
      // (claude/bikegrind) the 180: the turn spread over its duration (eased in and out), the rest of the air's yaw off
      const G = s.flow.g; G.spinT += dt;
      const th = Math.PI * smooth(0, 1, G.spinT / G.spinDur);
      s.yawVel = (th - G.spinDone) / dt * G.spinDir; G.spinDone = th;
      if (G.spinT >= G.spinDur) { G.spinT = -1; s.yawVel = 0; G.spins++; }
      s.leanTarget = 0; s.lean += (0 - s.lean) * (1 - Math.exp(-3 * dt));
    } else {
    // (a tap - a casual rider's correction - is not a spin: the key held ~0.25 s, the keyboard ramp past 0.85)
    const spin = s.spinArm && (steer > 0.85 || steer < -0.85) ? steer : 0, hv = hyp(s.vx, s.vz);
    let ay = spin * B.airYaw - B.airYawDamp * s.yawVel;
    if (Math.abs(spin) < 0.3 && hv > 1.5) {
      let e = Math.atan2(s.vx, s.vz) - s.heading; e -= Math.round(e / (Math.PI * 2)) * Math.PI * 2;
      if (e < 1.3 && e > -1.3) ay += B.airAlign * e - 3 * s.yawVel;
    }
    s.yawVel += ay * dt;
    s.leanTarget = steer * 0.25;
    s.park.unleanT -= dt;
    s.lean += (s.leanTarget - s.lean) * (1 - Math.exp(-(s.park.unleanT > 0 ? 9 : 3) * dt));       // (fast back up off a wall ride)
    }
  }
  // (claude/bikegrind) rolling FAKIE after a 180: fakieOut s back, then the kid swings the bike round about its middle
  // (pivotTime, the travel kept: the tyres let it turn), riding on forward
  if (GR.spin180 && contactNow) {
    const G = s.flow.g;
    if (G.pivotT >= 0) {
      G.pivotT += dt;
      const th = Math.PI * smooth(0, 1, G.pivotT / GR.pivotTime);
      s.yawVel = (th - G.spinDone) / dt * G.pivotDir; G.spinDone = th;
      if (G.pivotT >= GR.pivotTime) { G.pivotT = -1; s.yawVel = 0; G.pivots++; G.fakieLand = 0; }
    } else if (G.fakieLand) {
      if (vF < -0.3) { G.fakieT += dt; if (G.fakieT > GR.fakieOut) { G.pivotT = 0; G.spinDone = 0; G.pivotDir = steer > 0.2 ? 1 : steer < -0.2 ? -1 : (G.pivotDir || 1); } }
      else if (vF > 0.3 || G.fakieT > 3) G.fakieLand = 0;
    }
  }
  // momentum stays in world space; the heading turns
  s.vx = fx * vF + lx * vL; s.vz = fz * vF + lz * vL;
  s.heading += s.yawVel * dt;
  fx = Math.sin(s.heading); fz = Math.cos(s.heading);
  const nlx = fz, nlz = -fx;
  vF = s.vx * fx + s.vz * fz; vL = s.vx * nlx + s.vz * nlz;
  // (the skid drift) the front wheel, still rolling, carries the momentum round toward the heading
  if (s.skid) s._skidT = 0; else s._skidT = (s._skidT ?? 9) + dt;
  if (contactNow && s.skid && B.skidCarry > 0 && v > 0.5) {
    const ang = Math.atan2(vL, vF), da = clamp(-ang, -B.skidCarry * dt, B.skidCarry * dt), c = Math.cos(da), sn = Math.sin(da);
    const f2 = vF * c - vL * sn, l2 = vF * sn + vL * c; vF = f2; vL = l2;
  }
  // the tyres take out the sideways slip within the grip left (friction circle)
  if (contactNow) {
    const load = Math.min(1, (fnF + fnR) / g);
    const mu = (muF + muR) / 2;
    // (forgiving falls: the tyre's friction circle is shared with what the TYRE does - brakes, drive - not with the
    // rolling resistance / a soft ground's sink, which are losses in the tyre and the ground: in sand they took the side
    // grip away and every turn washed out)
    const longA = Math.min(mu * g, w.brakes + drive);
    let lat = Math.sqrt(Math.max(0, (mu * g) ** 2 - longA * longA)) * load;
    if (s.skid) lat *= B.skidLat * (s.surf[1] >= 2 ? B.skidLoose : 1);
    if (s.frontLock) lat *= 0.5;
    lat *= 1 - B.wobbleGrip * wob;
    if (s.flow.g.pivotT >= 0) lat = 0;          // (claude/bikegrind: the fakie turn round, the travel kept)
    vL += w.aL * dt;                    // (the park: the bank's sideways push, before the tyres take out what is left)
    const corr = clamp(-vL * (1 - Math.exp(-B.tyreRate * dt)), -lat * dt, lat * dt);
    vL += corr;
    s.slip = vL;
    s.slipAngle = Math.atan2(vL, Math.max(0.3, Math.abs(vF)));
    // washing out: sliding sideways with no skid on purpose (too much lean for the surface, or a locked front)
    // (a slide along a wall the bike is scraping is the wall's, not a wash-out: owner round 2, 40 km/h down the hill lane)
    if (!(s.wobbleT > 0) && !(s.flow.g.pivotT >= 0) && !s.envContacts && ((Math.abs(vL) > B.washSlip && !s.skid && !(B.skidCarry > 0 && s._skidT < 0.7)) || (s.frontLock && Math.abs(s.lean) > 0.25))) { s.washT += dt; if (s.washT > B.washTime) { crash(s, "washed out"); } }
    else s.washT = Math.max(0, s.washT - dt * 2);
    if (s.skid && Math.abs(s.slipAngle) > B.slideOut && v > 4 && !(s.wobbleT > 0)) crash(s, "slid out");
    // (round 3, the drift's exit boost: a slide held driftMinT, then the brake let go and the bike straight (< 15 deg)
    // within 0.8 s: driftBoost forward - the kid stamps on the pedals out of the turn)
    if (FL.driftBoost > 0) {
      const fl = s.flow, sa = s.slipAngle < 0 ? -s.slipAngle : s.slipAngle;
      if (s.skid) { if (sa > 0.35) fl.driftT += dt; fl.exitT = -0.5; }
      else if (fl.driftT >= FL.driftMinT) { fl.exitT = 0.8; fl.exitAmt = FL.driftBoost * Math.min(1, 0.5 + 0.5 * fl.driftT / FL.driftMinT / 2); fl.driftT = 0; }
      else fl.driftT = 0;
      if (fl.exitT > 0 && !s.skid && sa < 0.26 && vF > 1 && !s.crashed) { vF += fl.exitAmt; fl.exitT = -0.5; fl.boosts++; }
    }
  } else { s.slip = 0; s.slipAngle = 0; }
  s.vx = fx * vF + nlx * vL; s.vz = fz * vF + nlz * vL;
  w.fx = fx; w.fz = fz;
}

/** stepBike, part 4: integrate, the snap onto an edge, the bottom-out, the colliders, the crash rules, the telemetry */
function settlePhase(s, w, env, B, S) {
  const dt = DT, g = B.gravity;
  let fx = w.fx, fz = w.fz;
  const grounded = w.grounded, landCheck = w.landCheck, contactNow = w.contactNow, pedal = w.pedal, sprint = w.sprint, v = w.v;
  // ---- integrate
  s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;
  { const p1 = s.pitch + s.pitchVel * dt; s.pitch = p1 > 1.45 ? 1.45 : p1 < -1.45 ? -1.45 : p1; }

  // ---- SNAP onto an edge (feel round 2): airborne and FALLING, the pegs just over a grindable edge's top, the velocity
  // within snapAngle of it: from here the bike rides the edge (grindStep); the colliders are not met
  if (!grounded && s.vy < 0 && env.edges && s.grindCD <= 0 && trySnap(s, env, B)) return;

  // ---- bottom-out: no wheel deeper than maxComp (the hard constraint; also what climbs a step)
  wheelOffsets(s, B);
  let yLow = Infinity;
  for (let i = 0; i < 2; i++) {
    let wx = s.x + fx * RF[i], wz = s.z + fz * RF[i];
    GP.x = wx; GP.z = wz;
    let q = groundAt(env, Q[i]);
    let wy = s.y + RU[i];
    let pen = q.h - wy;
    // the general face test: the contact moved (any reason: rolling, turning, sliding, pitching) onto ground that rose
    // like a face since the last step, higher than this wheel takes (the front: a step it rolls; the rear: a bonk)
    const rise = q.h - s.wheelBot[i];
    let facing = rise > (i === 0 ? B.stepRoll : B.rearClimb) && pen > 0 && (FP.x = s.wheelPos[i * 2], FP.z = s.wheelPos[i * 2 + 1], FP.x1 = wx, FP.z1 = wz, faceRiseP(env, B), FP.r > B.faceSlope);
    // (forgiving falls) the front contact carried into a face it can take by the bike's PITCHING (a pull up a kerb swings
    // the contact under the hub forward: the velocity's face test in facePhase does not see it): rolled up / caught as
    // there, not stopped (6 m/s into the 15 cm kerb after the pull: stopped dead)
    if (facing && i === 0 && (rise <= B.stepRoll + B.kerbCatch || (rise <= B.stepClimb && s.vx * fx + s.vz * fz > B.climbV))) {
      CL.lift = rise - B.stepRoll * 0.9; catchLift(s, 0, B); s.climbs++;
      wheelOffsets(s, B); wy = s.y + RU[0]; pen = q.h - wy; s.wheelBot[0] = q.h - B.stepRoll * 0.9; facing = false;
    }
    if (facing || pen - B.maxComp > B.rearClimb + 0.05) {
      // a wheel swung / slid into a ledge higher than any step it climbs (turning or sliding sideways at a wall
      // of ground, not caught by the face test along the heading): a wall. Back to where the step began, stopped.
      // (the whole pose: a pitch change alone moves a contact forward / back)
      s.x = s.prev.x; s.z = s.prev.z; s.y = s.prev.y; s.heading = s.prev.heading; s.pitch = s.prev.pitch;
      s.yawVel = 0; s.pitchVel = 0; s.vy = Math.min(0, s.vy);
      s.vx *= -0.1; s.vz *= -0.1; s.blocked++;
      fx = Math.sin(s.heading); fz = Math.cos(s.heading);
      wheelOffsets(s, B);
      wx = s.x + fx * RF[i]; wz = s.z + fz * RF[i];
      GP.x = wx; GP.z = wz; q = groundAt(env, Q[i]); wy = s.y + RU[i]; pen = q.h - wy;
      if (pen - B.maxComp > B.rearClimb + 0.05) {
        // still in the ledge (it got there some other way): never lifted onto it; moved off it, 5 cm a step, toward
        // the lower side (a front wheel hanging over a lip: forward; a wheel against a face: back)
        const back = env.ground(wx + fx * 0.06, wz + fz * 0.06, QS).h < env.ground(wx - fx * 0.06, wz - fz * 0.06, QS).h ? 0.05 : -0.05;
        s.x += fx * back; s.z += fz * back; pen = 0;
      }
    }
    if (pen > B.maxComp) {
      const corr = pen - B.maxComp;
      const lever = Math.abs(RF[i]) > 0.15 ? RF[i] : 0;
      // (no helper calls in settlePhase: past V8's inline budget each one boxed its doubles - written out)
      if (lever) { s.y += corr * 0.5; let dp = corr * 0.5 / lever; dp = dp > 0.08 ? 0.08 : dp < -0.08 ? -0.08 : dp; const p1 = s.pitch + dp; s.pitch = p1 > 1.45 ? 1.45 : p1 < -1.45 ? -1.45 : p1; }
      else s.y += corr;
      let sl = -(q.nx * fx + q.nz * fz) / (q.ny > 0.2 ? q.ny : 0.2); sl = sl > 4 ? 4 : sl < -4 ? -4 : sl;
      let slT = sl;
      if (sl >= 0.6 || sl <= -0.6) { JP.x = wx; JP.z = wz; JP.fx = fx; JP.fz = fz; JP.sl = sl; judgeSlopeP(env); slT = JP.r; sl = JP.r > 1 ? 1 : JP.r < -1 ? -1 : JP.r; }
      const vFp = s.vx * fx + s.vz * fz - s.pitchVel * HU[i], vYp = s.vy + s.pitchVel * RF[i];
      if (slT > 1 || slT < -1) {
        // (the park) a steep SMOOTH transition (judged: a face never comes out over 1): the approach along the ground's
        // normal is taken out - the velocity follows the surface, no energy added (the vertical-only push of a ramp
        // would launch the bike up a quarter pipe's wall with its horizontal speed kept)
        const n2 = 1 + slT * slT, va = Math.min(4, slT * vFp - vYp);
        if (va > 0) { const dF = -slT * va / n2; s.vx += fx * dF; s.vz += fz * dF; s.vy += va / n2; }
      } else {
        const rate = Math.min(4, sl * vFp - vYp);
        if (rate > 0) {
          if (lever) { s.vy += rate * 0.6; const dpv = rate * 0.4 / lever; s.pitchVel += dpv > 6 ? 6 : dpv < -6 ? -6 : dpv; } else s.vy += rate;
        }
      }
      wheelOffsets(s, B);
      wy = s.y + RU[i];
      if (q.h - wy > B.maxComp) { s.y += q.h - wy - B.maxComp; wy = q.h - B.maxComp; }    // (a short lever: the rest by height)
    }
    s.wheelY[i] = wy;
    s.wheelBot[i] = Math.max(wy, q.h);             // the wheel's bottom (on the ground: the ground)
    s.wheelPos[i * 2] = wx; s.wheelPos[i * 2 + 1] = wz;
    yLow = Math.min(yLow, s.wheelBot[i]);
  }
  s.yLow = yLow;
  if (PK.transFollow > 0 && !s.crashed && !s.pushing) attachPhase(s, w, B);
  // ---- (the park) a WALL RIDE: airborne beside a wall-ride wall, along it (wallStep from the next step)
  if (env.wallrides && (s.air || !anyContactNow(s)) && s.park.wallIdx < 0 && trySnapWall(s, env, B)) return;
  // ---- colliders (walls, posts, cars)
  s.envContacts = 0;
  env.collide?.(s, B);

  // ---- air bookkeeping, crash rules on the ground
  const anyContact = Q[0].h - s.wheelY[0] > -0.004 || Q[1].h - s.wheelY[1] > -0.004;
  if (!anyContact) {
    if (!s.air) {
      s.air = true; s.airT = 0; s.airMax = 0;
      // (the park) leaving a near-vertical wall going up (a quarter pipe's top): a VERT air - straight up and back in
      if (PK.vertSlope > 0 && s.vy > 1.2) vertTakeoff(s, w, env, B);
    }
    s.airT += dt; s.airMax = Math.max(s.airMax, s.y);
  }
  else if (s.air && !landCheck) { s.air = false; }
  if (s.air && s.airT <= 0.12 && anyContact) s.air = false;
  // a manual held past the balance point = stepped off the back; balanced on the front wheel past endo = over the bars
  // (judged against the ground, not a kerb face under a wheel at its lip; while a sketchy landing is being saved the
  // limits are the landing's bail limits)
  if (!s.crashed && contactNow) {
    const saving = s.wobbleT > 0;
    const dropping = s.flow.dropT > 0;
    // (round 3: the same for the manual's loop-out - off a ramp's side the front wheel drops, the rear holds on the ramp,
    // and the rear's slope at the edge read as a steep back slope)
    const loop = dropping ? Math.max(B.loopOut, B.tailBail) + FL.dropNose : saving ? Math.max(B.loopOut, B.tailBail) : B.loopOut;
    // (round 3, the drop-off: just after a wheel rolled off an edge the front is down and the rear still up because the
    // bike is DROPPING, not pitching over its front wheel: the limit is the landing's bail limit + dropNose, judged
    // against level at most - a face ahead of the front wheel (a kicker's landing across the gap) is not its slope.
    // Root cause of the owner's "riding off a low box crashes": rolled off the small kicker's lip at 2.2 m/s, the front
    // in the gap, the rear leaving the lip: nose 36 deg vs the landing's face slope = "over the bars")
    const endo = dropping ? Math.max(B.endo, B.noseBail) + FL.dropNose : saving ? Math.max(B.endo, B.noseBail) : B.endo;
    // (judged only when the rule can fire, and the slope re-measured only on a face: stepBike is too big for V8 to
    // inline these calls, and a call with doubles boxes them: two calls a step were half the step's garbage)
    const sR = s.slope[1], sF = s.slope[0];
    if (s.manual > 0.1) {
      let jR = sR; if (!(sR > -0.6 && sR < 0.6)) { JP.x = s.x - fx * B.wheelbase / 2; JP.z = s.z - fz * B.wheelbase / 2; JP.fx = fx; JP.fz = fz; JP.sl = sR; judgeSlopeP(env); jR = JP.r; }
      if (dropping && jR < 0) jR = 0;
      if (s.pitch - Math.atan(jR) > loop) crash(s, "looped out");
    }
    if (!s.crashed && s.contact[0] && !s.contact[1]) {
      let jF = sF; if (!(sF > -0.6 && sF < 0.6)) { JP.x = s.x + fx * B.wheelbase / 2; JP.z = s.z + fz * B.wheelbase / 2; JP.fx = fx; JP.fz = fz; JP.sl = sF; judgeSlopeP(env); jF = JP.r; }
      // (the park: an endo needs momentum or the front brake - at walking pace a bike tipped onto its front wheel, rolled
      // into a face or off a kicker's back, is put back down by the kid's foot: rolling into the small kicker's landing
      // at 1.6 m/s threw him over the bars)
      if (dropping && jF > 0) jF = 0;
      // (round 3: and only while the nose is still going OVER - a bike whose rear is already swinging back down (the
      // front wheel set down nose first off a drop, pitchVel > endoBack) lands on both wheels; past endo + 0.5 always)
      const over = s.pitch - Math.atan(jF) + endo;
      if (over < 0 && (s.pitchVel < FL.endoBack || over < -0.5)) { if (v > 2 || w.bF > 0.3) crash(s, "over the bars"); else { s.pitchVel = Math.max(s.pitchVel, 0.5); } }
    }
  }

  // ---- wheels, cranks, telemetry
  const fwd = (s.x - s.prev.x) * fx + (s.z - s.prev.z) * fz, R = B.wheelR;
  s.spin[0] = (s.spin[0] + (s.frontLock ? 0 : fwd / R)) % (Math.PI * 2);
  s.spin[1] = (s.spin[1] + (s.skid ? 0 : s.wheelspin ? fwd / R * 1.6 : fwd / R)) % (Math.PI * 2);
  const pedalling = pedal > 0 && !s.pushing && s.contact[1];
  s.pedalling += ((pedalling ? 1 : 0) - s.pedalling) * (1 - Math.exp(-8 * dt));
  s.sprint += ((sprint && pedalling ? 1 : 0) - s.sprint) * (1 - Math.exp(-5 * dt));
  if (pedalling && fwd > 0) { s.crank = (s.crank + fwd / B.rollout * Math.PI * 2) % (Math.PI * 2); s.cadence = fwd / dt / B.rollout * 60; }
  else if (pedalling) { s.crank = (s.crank + dt * 3) % (Math.PI * 2); s.cadence = 25; }
  else s.cadence *= Math.exp(-6 * dt);
  if (s.pushing || s.flow.backMode === 1) s.walkPhase = (s.walkPhase + Math.abs(fwd) / (s.pushing ? 0.7 : 0.45) * Math.PI) % (Math.PI * 2);   // (backing: short steps)
  const sp = S[s.surf[1]] || S[0];
  s.buzz = sp.buzz * Math.min(1, v / 6) * (s.contact[0] || s.contact[1] ? 1 : 0);
  // the last safe pose (upright, rolling, nothing touching)
  if (!s.crashed && !s.air && s.contact[0] && s.contact[1] && Math.abs(s.lean) < 0.25 && v > 1 && !s.envContacts && Math.abs(s.pitch) < 0.2) {
    s.safe.t += dt;
    if (s.safe.t > 0.5) { s.safe.x = s.x; s.safe.z = s.z; s.safe.heading = s.heading; s.safe.t = 0; }
  }
}

/** stepBike, part 4b (the park): ATTACHED to a steep smooth transition (a function of its own: settlePhase must stay
 *  small enough for V8 to inline its helpers - zero garbage, feel round 4) */
function attachPhase(s, w, B) {
  const dt = DT, g = B.gravity, fx = Math.sin(s.heading), fz = Math.cos(s.heading);
  // ---- (the park) ATTACHED to a steep smooth transition (a quarter pipe, the spine, a roll-in, a dirt jump's face): both
  // wheels on it, the ground under them smooth (each wheel's slope within 25 deg of the chord between them): the pitch IS
  // the chord and the velocity follows it (its part into the ground taken out). The two springs alone could not hold a
  // rigid bike on a 70 deg wall: the front's normal force, under the CoM, pitched it nose down and lifted it off the
  // curve - it climbed the wall at 45 deg and flew onto the deck. It lets go where the ground stops matching (the lip, a
  // crest): from there the ordinary air (a vert air off a near-vertical wall)
  // (round 3: just after a pop the hop is the bike's: the transition held the bike on a ramp and overwrote the pop's
  // lift with the ramp's own - the owner's "weak hop on ramps")
  if (s.hopT < FL.popDetach) { s.park.attached = 0; return; }
  const sF = s.slope[0], sR = s.slope[1], aF0 = sF < 0 ? -sF : sF, aR0 = sR < 0 ? -sR : sR;
  const nearF = Q[0].h - s.wheelY[0] > -0.1, nearR = Q[1].h - s.wheelY[1] > -0.1;
  let chord = 0, mode = 0;
  if ((aF0 > PK.transSlope || aR0 > PK.transSlope) && !s.faceAt[0] && !s.faceAt[1] && s.blocked === w.blocked0 && nearF && nearR) {
    chord = Math.atan2(Q[0].h - Q[1].h, Math.max(0.3, RF[0] - RF[1]));
    const dF = Math.atan(sF) - chord, dR = Math.atan(sR) - chord;
    const vAlong = (s.vx * fx + s.vz * fz) * Math.cos(chord) + s.vy * Math.sin(chord);
    // (slow - pedalling up a stair ramp, about to push - the ordinary contacts: the push rule needs them)
    if (dF < 0.45 && dF > -0.45 && dR < 0.45 && dR > -0.45 && (vAlong > 1.2 || vAlong < -1.2 || (s.park.attached > 0 && aF0 + aR0 > 1.8))) mode = 1;
  }
  // REAR-LED: the front has gone over a crest (a kicker's lip, a quarter pipe's coping) while the rear still climbs the
  // smooth ramp: the bike follows the rear's ramp until the rear leaves it - so it leaves at the lip's angle, not at the
  // flatter chord (every jump came up short: a 30 deg lip launched at 24 deg, the rear still 0.5 m down the ramp)
  if (!mode && s.park.attached > 0 && nearR && !s.faceAt[1] && sR > PK.transSlope && (!nearF || s.faceAt[0] || sF < sR - 0.4) && (s.park.attV > 1.2 || sR > 0.9) && s.blocked === w.blocked0) {
    chord = Math.atan(sR); mode = 2;
  }
  if (!mode) { s.park.attached = 0; return; }
  // the pitch is the chord; the speed along it carried from step to step (gravity along it, the tyres' drive / brakes /
  // rolling): the springs' forces never reach it (they fought the curve and ate the speed); the CoM held at the springs'
  // sag over the contacts. (Slewed: at most 0.04 rad a step, and the rate it leaves behind with it - a chord that jumped
  // as a wheel met something left the bike spinning at 9 rad/s when it let go: a loop-out in the D6 ride)
  let dp = chord - s.pitch; dp = dp > 0.04 ? 0.04 : dp < -0.04 ? -0.04 : dp;
  s.pitch += dp; s.pitchVel = dp / dt * 0.5;
  const ca = Math.cos(chord), sa = Math.sin(chord), vF0 = s.vx * fx + s.vz * fz;
  if (!(s.park.attached > 0)) { s.park.attV = vF0 * ca + s.vy * sa; s.park.attMax = 0; }
  else s.park.attV += (-g * sa + w.drive - (s.park.attV > 0 ? 1 : -1) * w.retard) * dt;
  s.park.attMax = Math.max(s.park.attMax || 0, Math.tan(chord)); s.park.attLast = s.t;
  s.vx += fx * (s.park.attV * ca - vF0); s.vz += fz * (s.park.attV * ca - vF0); s.vy = s.park.attV * sa;
  wheelOffsets(s, B);
  const pen = mode === 1 ? ((Q[0].h - (s.y + RU[0])) + (Q[1].h - (s.y + RU[1]))) * 0.5 : Q[1].h - (s.y + RU[1]);
  s.y += pen - g / 2 / B.springK;
  s.park.attached = (s.park.attached || 0) + dt;
  // a KICK TURN: run out of speed climbing a steep wall (a half-pipe too tall for the speed) - the kid hops the bike
  // round at the top and rolls back in forward, as a vert air (a stall that stood on the coping, or a roll back down
  // backwards, is what the springs alone did)
  if (s.park.attV < 0.45 && s.park.attV > -0.2 && Math.tan(chord) > 0.9 && PK.vertSlope > 0 && s.park.attached > 0.15) {
    s.vy = Math.max(s.vy, 1.6); s.park.attached = 0; s.air = true; s.airT = 0.13; s.sinceContact = 1;
    startVert(s, w, B);
  }
}

// ------------------------------------------------------------------------------------------------ THE PARK (2026-11-25)
/** the vert air's pose: the take-off attitude (heading vertH, pitch vertP, no lean) turned th about the bike's own up axis
 *  (Ry(h) Rx(-p) Ry(th), the model's order Ry(heading) Rz(-lean) Rx(-pitch) solved for heading / lean / pitch) */
function vertPose(s, th) {
  const t = th * s.park.vertDir, ch = Math.cos(s.park.vertH), sh = Math.sin(s.park.vertH), cp = Math.cos(s.park.vertP), sp = Math.sin(s.park.vertP), ct = Math.cos(t), st = Math.sin(t);
  s.heading = Math.atan2(sh * ct + ch * cp * st, ch * ct - sh * cp * st);
  s.lean = Math.asin(clamp(sp * st, -1, 1)); s.leanTarget = s.lean;
  s.pitch = Math.atan2(sp * ct, cp);
  s.pitchVel = 0; s.yawVel = 0;
  if (s.park.vertT > s.park.vertDur + 1.5) s.park.vertT = -1;            // (never landed where it left: the ordinary air from here)
}
/** leaving the ground going up: a vert air? (the steepest chord of the climb just left, or the ground under the wheels;
 *  and the ground where the flight would come down is a DECK - not lower than the lip: a spine's far side or a jump's
 *  landing is not a vert) */
function vertTakeoff(s, w, env, B) {
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
  let slT = s.slope[0] > s.slope[1] ? s.slope[0] : s.slope[1];
  if (s.t - s.park.attLast < 0.06 && s.park.attMax > slT) slT = s.park.attMax;
  const vFn = s.vx * fx + s.vz * fz;
  if (slT > PK.vertSlope && s.vy > 0.8 * Math.abs(vFn)) {
    const reach = vFn * 2 * s.vy / B.gravity + 0.5;
    GP.x = s.x + fx * reach; GP.z = s.z + fz * reach;
    if (groundAt(env, QS).h > Q[1].h - 0.4) startVert(s, w, B);
  }
}
/** a vert take-off: the speed out of the pipe taken off (vertBack back into it), the turn's side (the steer, else the
 *  carve along the wall, else left), the flight's time back to this height */
function startVert(s, w, B) {
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading), lx = fz, lz = -fx, vL = s.vx * lx + s.vz * lz;
  s.vx = -fx * PK.vertBack + lx * vL; s.vz = -fz * PK.vertBack + lz * vL;
  s.park.vertT = 0; s.park.vertDur = 2 * s.vy / B.gravity * 0.92; s.park.vertH = s.heading; s.park.vertP = clamp(s.pitch, 0.2, 1.4);
  s.park.vertDir = w.steer > 0.3 ? 1 : w.steer < -0.3 ? -1 : vL < -0.2 ? -1 : 1;
  s.park.verts++; s.spinArm = false;
}
function anyContactNow(s) { return Q[0].h - s.wheelY[0] > -0.004 || Q[1].h - s.wheelY[1] > -0.004; }
/** onto a wall-ride wall: airborne, beside it (wallReach from the bike's side), within its length and height, the
 *  velocity along it (wallAngle), fast enough (wallMinV) */
function trySnapWall(s, env, B) {
  if (TRICKS.on && trickBusy(s.flow.k)) return false;      // (claude/biketricks: a trick finishes first)
  const L = env.wallrides;
  for (let k = 0; k < L.length; k++) {
    const Wl = L[k], tx0 = Wl.x1 - Wl.x0, tz0 = Wl.z1 - Wl.z0, len = hyp(tx0, tz0), tx = tx0 / len, tz = tz0 / len;
    const px = s.x - Wl.x0, pz = s.z - Wl.z0, dist = px * Wl.nx + pz * Wl.nz, u = px * tx + pz * tz;
    if (dist < 0 || dist > BIKE_HALF_W + PK.wallReach || u < 0.3 || u > len - 0.3) continue;
    if (s.y + 0.4 > Wl.top) continue;
    GP.x = s.x; GP.z = s.z;
    if (s.yLow < groundAt(env, QS).h + 0.2) continue;
    const vt = s.vx * tx + s.vz * tz, vn = -(s.vx * Wl.nx + s.vz * Wl.nz), at = vt < 0 ? -vt : vt;
    if (at < PK.wallMinV || vn < -0.3 || Math.atan2(vn > 0 ? vn : 0, at) > PK.wallAngle) continue;
    s.park.wallIdx = k; s.park.wallT = 0; s.park.wallV = at; s.park.wallDir = vt >= 0 ? 1 : -1; s.park.wallU = u; s.park.wallrides++; s.park.wallExit = "";
    const h = Math.atan2(tx * s.park.wallDir, tz * s.park.wallDir);
    s.heading = h; s.yawVel = 0; s.pitchVel = 0;
    // (leaning AWAY from the wall: the wheels on it, the kid out over the ground; left = (cos h, -sin h))
    s.park.wallSide = Math.cos(h) * Wl.nx - Math.sin(h) * Wl.nz >= 0 ? 1 : -1;
    s.preload = 0; s.air = false; s.airT = 0; s.contact[0] = s.contact[1] = false;
    // (the kid carves up onto the wall: a little lift - met after the apex, the old wall ride sank off it in 0.35 s)
    s.vy = Math.max(s.vy, PK.wallLift);
    return true;
  }
  return false;
}
const BIKE_HALF_W = 0.32;
function wallStep(s, input, env, B) {
  const dt = DT, Wl = env.wallrides[s.park.wallIdx], hop = !!input.hop;
  const tx0 = Wl.x1 - Wl.x0, tz0 = Wl.z1 - Wl.z0, len = hyp(tx0, tz0), tx = tx0 / len, tz = tz0 / len;
  s.park.wallT += dt;
  s.park.wallV = Math.max(0, s.park.wallV - PK.wallDecel * dt);
  s.vy -= B.gravity * PK.wallGrav * dt;
  s.park.wallU += s.park.wallDir * s.park.wallV * dt;
  s.y += s.vy * dt;
  // the pose: laid over away from the wall (eased in), level. The bike's x / z / y while on the wall are its WHEELS'
  // line on the wall (+ cgHeight in y): the model leans the bike about that line, so the wheels touch the wall and the
  // kid hangs out over the ground (browser check: with the CoM placed out from the wall the wheels floated 0.9 m off it)
  s.lean += (s.park.wallSide * PK.wallLean - s.lean) * (1 - Math.exp(-22 * dt)); s.leanTarget = s.lean;
  s.pitch += (0 - s.pitch) * (1 - Math.exp(-10 * dt)); s.pitchVel = 0; s.yawVel = 0;
  const d = 0.12;
  s.x = Wl.x0 + tx * s.park.wallU + Wl.nx * d; s.z = Wl.z0 + tz * s.park.wallU + Wl.nz * d;
  s.vx = tx * s.park.wallDir * s.park.wallV; s.vz = tz * s.park.wallDir * s.park.wallV;
  if (hop) s.preload = Math.min(1, s.preload + dt / B.preloadTime);
  s.legs += (-0.6 - s.legs) * (1 - Math.exp(-B.legRate * dt)); s.legVel = 0; s.legSpeed = 0;
  s.cadence *= Math.exp(-6 * dt); s.pedalling = 0; s.footDown = 0; s.manual = 0; s.trick = 0;
  s.contact[0] = s.contact[1] = false; s.air = false; s.airT = 0; s.sinceContact = 0;
  GP.x = s.x; GP.z = s.z;
  const g0 = groundAt(env, QS).h, low = s.y - B.cgHeight;       // the wheels' line on the wall
  s.yLow = Math.max(g0, low - 0.3); s.wheelBot[0] = s.wheelBot[1] = s.yLow;
  // leaving: a hop (released), low on the wall, its end, too slow, too long
  let why = "";
  if (!hop && s.hopHeld) why = "hop";
  else if ((low < g0 + 0.55 || s.y < g0 + B.cgHeight + 0.45) && s.vy < 0) why = "low";   // (off with room to bring the bike upright before the wheels land)
  else if (s.park.wallU < 0.2 || s.park.wallU > len - 0.2) why = "end";
  else if (s.park.wallV < 1.5) why = "slow";
  else if (s.park.wallT > PK.wallTime) why = "time";
  s.hopHeld = hop;
  if (why) {
    const up = why === "hop" ? B.popVel + B.popPreload * s.preload * 0.6 : 0;
    s.x = Wl.x0 + tx * s.park.wallU + Wl.nx * 0.45; s.z = Wl.z0 + tz * s.park.wallU + Wl.nz * 0.45;     // (clear of the wall's collider)
    s.vx = tx * s.park.wallDir * s.park.wallV + Wl.nx * PK.wallPush; s.vz = tz * s.park.wallDir * s.park.wallV + Wl.nz * PK.wallPush; s.vy += up;
    s.park.wallIdx = -1; s.park.wallExit = why; s.preload = 0; s.spinArm = false; s.park.unleanT = 0.6; s.lean *= 0.5;
    s.air = true; s.airT = 0.13; s.airMax = s.y; s.sinceContact = 1; s.safe.t = 0;
    if (why === "hop") { s.hops++; s.hopT = 0; s.popStep = s.steps; }
  }
}

// ------------------------------------------------------------------------------------------------ GRINDS (feel round 2)
// A third contact state: the pegs on an edge of the layer (bikeEdges.js). The bike follows the polyline: its speed along
// it (slope gravity, the material's drag), the pose blended onto it over snapTime, a balance the kid keeps (lean against
// the fall: steer; a helper, grindAssist), a stall when slow. It leaves at the line's end, at a corner sharper than
// cornerExit (straight on), by a hop (Space: up + toward the steer) or by losing the balance (to that side).
const GQ = { u: 0, len: 0, d: 0, tx: 0, tz: 0, y: 0 };

/** the grind's pose targets on segment seg at u (dir: +1 along it): fills s._g0 = [x, y(top), z, heading, pitch] */
function grindTarget(s, E, seg, u, dir, B) {
  const o = seg * 6, x0 = E.seg[o], z0 = E.seg[o + 2], dx = E.seg[o + 3] - x0, dz = E.seg[o + 5] - z0, len = hyp(dx, dz) || 1e-6;
  const tx = dx / len, tz = dz / len, uc = clamp(u, 0, len), y = E.seg[o + 1] + (E.seg[o + 4] - E.seg[o + 1]) * uc / len;
  const sl = (E.seg[o + 4] - E.seg[o + 1]) / len * dir;
  // (beside the edge: half its top's width + the pegs, on the side the bike came from; (-tz, tx) = the segment's left)
  const off = s.grindSide * (E.lineW[E.segLine[seg]] / 2 + B.pegOut);
  const T = s._g0;
  T[0] = x0 + tx * uc - tz * off; T[1] = y; T[2] = z0 + tz * uc + tx * off; T[3] = Math.atan2(tx * dir, tz * dir); T[4] = Math.atan(sl);
  return len;
}
const wrapA = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

function trySnap(s, env, B) {
  // (claude/biketricks, rule bike-tricks-air: no lock-on with a trick on - the frame / bars / hands back first)
  if (TRICKS.on && trickBusy(s.flow.k)) return false;
  const E = env.edges, r = edgeCell(E, s.x, s.z);
  if (!r) return false;
  // (never right after a hard hit: a bike knocked into line by a bench's back is not "sucked" onto its seat)
  if (s.lastHit && s.t - s.lastHit.t < 0.15) return false;
  const hv = hyp(s.vx, s.vz), cosA = Math.cos(B.snapAngle);
  wheelOffsets(s, B);
  const hubY = s.y + (HU[0] + HU[1]) / 2;
  let best = -1, bestD = Infinity, bestU = 0, bestAlong = 0;
  for (let k = r[0]; k < r[1]; k++) {
    const seg = E.cellItems[k];
    if (!E.lineGrind[E.segLine[seg]]) continue;
    const d = segNearest(E, seg, s.x, s.z, GQ) - E.lineW[E.segLine[seg]] / 2;
    if (d > B.snapReach || d >= bestD) continue;
    if ((GQ.u < 0 && E.segPrev[seg] < 0) || (GQ.u > GQ.len && E.segNext[seg] < 0)) continue;     // past the line's ends
    const peg = hubY - B.pegR - GQ.y;
    if (peg > B.snapAbove || peg < -B.snapBelow) continue;
    const along = s.vx * GQ.tx + s.vz * GQ.tz;
    if (hv > 0.5 && Math.abs(along) < cosA * hv) continue;                                       // across it, not along
    best = seg; bestD = d; bestU = clamp(GQ.u, 0, GQ.len); bestAlong = along; s.grindSide = GQ.d >= 0 ? 1 : -1;
  }
  if (best < 0) return false;
  // the grind starts: the offsets from the edge's pose, blended away over snapTime
  const dir = hv > 0.5 ? (bestAlong >= 0 ? 1 : -1) : (Math.sin(s.heading) * GQ.tx + Math.cos(s.heading) * GQ.tz >= 0 ? 1 : -1);
  s.grindSeg = best; s.grindDir = dir; s.grindU = bestU; s.grindV = Math.abs(bestAlong); s.grindT = 0; s.grindStall = 0;
  s.grindType = E.lineType[E.segLine[best]]; s.grinds++; s.grindExit = ""; s.grindDist = 0;
  grindTarget(s, E, best, bestU, dir, B);
  const T = s._g0, lxT = Math.cos(T[3]), lzT = -Math.sin(T[3]);
  // the balance starts from the sideways speed brought onto the edge (a square entry is balanced)
  s.grindBal = clamp((s.vx * lxT + s.vz * lzT) * 0.35, -0.7, 0.7);
  // (claude/bikegrind) the balance must be ridden: it starts a little off, toward the side the bike came from (the
  // sideways speed's side, else the side it rides on), and the grind starts as a double-peg
  if (GR.on) { const sb = s.grindBal !== 0 ? sgn(s.grindBal) : -s.grindSide; s.grindBal = clamp(s.grindBal + sb * GR.start, -0.7, 0.7); const G = s.flow.g; G.kind = 0; G.wF = 0; G.wS = 0; G.last = 0; G.lastDist = 0; G.spinT = -1; }
  const go = s._go; go[0] = s.x - T[0]; go[1] = s.y - (T[1] + B.pegR - (HU[0] + HU[1]) / 2); go[2] = s.z - T[2]; go[3] = wrapA(s.heading - T[3]); go[4] = s.pitch - T[4];
  s.preload = 0; s.hopHeld = !!s.hopHeld;
  if (s.grindV < B.grindMinSpeed) s.stalls++;
  grindPose(s, env, B, 0);
  return true;
}

/** place the bike on the edge (blend w from the snap's offsets) */
function grindPose(s, env, B, w, wy = w) {
  const E = env.edges, T = s._g0, k = 1 - w, ky = 1 - wy, go = s._go;
  s.pitch = T[4] + go[4] * k; s.pitchVel = 0;
  wheelOffsets(s, B);
  const hub = (HU[0] + HU[1]) / 2;
  s.x = T[0] + go[0] * k; s.z = T[2] + go[2] * k; s.y = T[1] + B.pegR - hub + go[1] * ky;
  s.heading = T[3] + go[3] * k;
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
  for (let i = 0; i < 2; i++) {
    s.wheelPos[i * 2] = s.x + fx * RF[i]; s.wheelPos[i * 2 + 1] = s.z + fz * RF[i];
    s.wheelY[i] = s.y + RU[i]; s.wheelBot[i] = s.wheelY[i];
  }
  s.yLow = Math.min(s.wheelBot[0], s.wheelBot[1]);
  s.contact[0] = s.contact[1] = false; s.air = false; s.airT = 0; s.sinceContact = 0;
  void E;
}

function grindStep(s, input, env, B) {
  const dt = DT, g = B.gravity, E = env.edges;
  s.flow.g.spinAsk = 0;            // (claude/bikegrind: the balance's A / D taps on a grind never ask a 180)
  const steer = clamp(input.steer || 0, -1, 1), hop = !!input.hop;
  s.grindT += dt;
  // speed along the edge: its slope, the material's drag; slower than grindMinSpeed it settles into a stall
  let seg = s.grindSeg;
  const o = seg * 6, len0 = hyp(E.seg[o + 3] - E.seg[o], E.seg[o + 5] - E.seg[o + 2]) || 1e-6;
  const sl = (E.seg[o + 4] - E.seg[o + 1]) / len0 * s.grindDir;
  const decel = s.grindType === EDGE.rail ? B.grindDecelRail : B.grindDecel;
  s.grindV += -g * sl / Math.sqrt(1 + sl * sl) * dt - decel * dt;
  if (s.grindV < 0) s.grindV = sl > 0.05 ? s.grindV : 0;          // (an up-slope rolls it back: a stall at worst)
  if (s.grindV < 0) { s.grindDir = -s.grindDir; s.grindV = -s.grindV; }
  if (s.grindV < 0.05) s.grindStall += dt; else s.grindStall = 0;
  // along the polyline: on into the next segment, or off at its end / a sharp corner
  s.grindU += s.grindDir * s.grindV * dt; s.grindDist += s.grindV * dt;
  for (let guard = 0; guard < 4; guard++) {
    const oo = seg * 6, len = hyp(E.seg[oo + 3] - E.seg[oo], E.seg[oo + 5] - E.seg[oo + 2]) || 1e-6;
    if (s.grindU >= 0 && s.grindU <= len) break;
    const nxt = s.grindU > len ? E.segNext[seg] : E.segPrev[seg];
    if (nxt < 0) return grindExit(s, env, B, "end", 0, 0);
    // the bend between the two segments (in plan)
    const ax = E.seg[oo + 3] - E.seg[oo], az = E.seg[oo + 5] - E.seg[oo + 2], n6 = nxt * 6;
    const bx = E.seg[n6 + 3] - E.seg[n6], bz = E.seg[n6 + 5] - E.seg[n6 + 2];
    const turn = Math.acos(clamp((ax * bx + az * bz) / ((hyp(ax, az) * hyp(bx, bz)) || 1), -1, 1));
    if (turn > B.cornerExit) return grindExit(s, env, B, "corner", 0, B.cornerPop);     // (the pegs pop off the corner)
    if (s.grindU > len) { s.grindU -= len; seg = nxt; }
    else { seg = nxt; s.grindU += hyp(bx, bz); }
  }
  s.grindSeg = seg;
  // the balance: tips over by itself (grindTip), the helper pulls it back, the kid leans against it (steer)
  const A = B.grindAssist;
  // (+ the edge's own unevenness: a deterministic wander along the distance ridden, stronger with speed)
  const bump = B.grindBump * Math.sin(s.grindDist * 2.3 + 0.8 * Math.sin(s.grindDist * 0.9)) * Math.min(1, s.grindV / 3);
  const G = s.flow.g;
  if (GR.on) {
    // (claude/bikegrind) the kind from the lean keys (Z / I forward = feeble, X / K back = smith, none = double-peg),
    // blended over kindTime; the balance tips by itself, the edge wobbles it, A / D lean against it; a stall tips faster
    const lean = input.lean || 0, k = lean < -0.5 ? 1 : lean > 0.5 ? 2 : 0, kb = 1 - Math.exp(-dt / Math.max(0.01, GR.kindTime) * 3);
    G.wF += ((k === 1 ? 1 : 0) - G.wF) * kb; G.wS += ((k === 2 ? 1 : 0) - G.wS) * kb;
    G.kind = G.wF > 0.5 ? 1 : G.wS > 0.5 ? 2 : 0; G.kinds[G.kind] += dt;
    const stalled = s.grindV < GR.stallV;
    const tip = GR.tip * (1 + (GR.feebleTip - 1) * G.wF + (GR.smithTip - 1) * G.wS) * (stalled ? GR.stallTip : 1);
    const wob = GR.wobble * Math.sin(s.grindDist * 2.3 + 0.8 * Math.sin(s.grindDist * 0.9) + s.grindT * 1.7) * (stalled ? 1 : Math.min(1, 0.4 + s.grindV / 3));
    s.grindBal += (tip * s.grindBal - GR.assist * s.grindBal + GR.steer * steer + wob) * dt;
    // the kinds' drag (the speed bleeds)
    s.grindV = Math.max(0, s.grindV - (GR.feebleDrag * G.wF + GR.smithDrag * G.wS) * dt);
    if (stalled) s.grindStall += dt; else s.grindStall = 0;
  } else s.grindBal += (B.grindTip * (1 - A) * s.grindBal - B.grindHold * A * s.grindBal + B.grindSteer * steer + bump) * dt;
  // the legs: crouched on the pegs (Space: deeper, the preload for the hop out)
  const legT = hop ? -1 : -0.5;
  const nl = s.legs + (legT - s.legs) * (1 - Math.exp(-B.legRate * dt));
  s.legSpeed = (nl - s.legs) / dt; s.legVel = 0; s.legs = nl;
  if (hop) s.preload = Math.min(1, s.preload + dt / B.preloadTime);
  // the pedals level (BMX riders grind with the cranks horizontal)
  const lvl = Math.round((s.crank - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
  s.crank += (lvl - s.crank) * (1 - Math.exp(-10 * dt));
  // the pose on the edge (blended in over snapTime)
  grindTarget(s, E, seg, s.grindU, s.grindDir, B);
  // (the height settles over twice the plan's blend: the pegs come down onto the edge, not snapped down - feel round 4,
  // the camera's vertical follow was jerked by it)
  const w = smooth(0, B.snapTime, s.grindT), wy = smooth(0, 2 * B.snapTime, s.grindT);
  grindPose(s, env, B, w, wy);
  if (GR.on) { grindKindPose(s, E, seg, B, w); grindHooks(s, E, seg, B); }
  s.lean = s.grindBal * 0.35; s.leanTarget = s.lean; s.yawVel = 0;
  // (along the edge: a feeble / smith turns the heading across it, the travel stays along it)
  const fx = Math.sin(s._g0[3]), fz = Math.cos(s._g0[3]), slN = Math.tan(s._g0[4]);
  s.vx = fx * s.grindV; s.vz = fz * s.grindV; s.vy = slN * s.grindV;
  s.spin[0] = s.spin[0]; s.cadence *= Math.exp(-6 * dt); s.pedalling = 0; s.footDown = 0; s.manual = 0; s.trick = 0;
  // leaving: a hop (released), the balance lost, a stall held too long
  if (!hop && s.hopHeld) { const p = s.preload; s.hopHeld = false; return grindExit(s, env, B, "hop", steer * 1.0, B.popVel + B.popPreload * p); }
  s.hopHeld = hop;
  if (GR.on) {
    // (claude/bikegrind) lost (the balance, or a stall held too long) = off to that side: a SOFT fall over a low drop
    // (the pegs' height over the ground under the bike), the old crash only from high or fast
    if (Math.abs(s.grindBal) >= 1 || s.grindStall > GR.stallTime) {
      const stall = Math.abs(s.grindBal) < 1, side = sgn(s.grindBal) || -s.grindSide;
      const drop = s._g0[1] - (E.lineH[E.segLine[seg]] > 0 ? s._g0[1] - E.lineH[E.segLine[seg]] : s._g0[1] - 0.5);
      G.falls++;
      const v = s.grindV;
      grindExit(s, env, B, stall ? "stall" : "fell off", side * GR.fallLat, 0);
      if (drop < GR.softH && v <= B.grindCrash) { G.softUntil = s.t + GR.softTime; G.softFalls++; }
      else crash(s, "fell off the edge");
      return;
    }
  } else {
  if (Math.abs(s.grindBal) >= 1) {
    if (s.grindV > B.grindCrash) { grindExit(s, env, B, "fell off", sgn(s.grindBal) * 1.2, 0); crash(s, "fell off the edge"); return; }
    return grindExit(s, env, B, "fell off", sgn(s.grindBal) * 1.2, 0);
  }
  if (s.grindStall > B.stallTime) return grindExit(s, env, B, "stall", -0.8 * sgn(s.grindBal || 1), 0);
  }
}

/** (claude/bikegrind) the grind's kind on the pose: FEEBLE = the bike turned across the edge about the rear peg, the
 *  front wheel over the edge's top (its tyre on it); SMITH = turned away, the front hub dropped on the near side; the
 *  rear peg stays on the edge. w: the snap's blend (0 -> 1) */
function grindKindPose(s, E, seg, B, w) {
  const G = s.flow.g, wF = G.wF * w, wS = G.wS * w;
  if (wF < 1e-3 && wS < 1e-3) return;
  const T = s._g0, li = E.segLine[seg], off = E.lineW[li] / 2 + B.pegOut, H = E.lineH[li];
  // (the edge is on the side opposite the bike's offset from it: grindTarget put the bike at edge + side x off x left)
  const lx = Math.cos(T[3]), lz = -Math.sin(T[3]);
  const sd = (s.x - T[0]) * lx + (s.z - T[2]) * lz;
  void sd;
  const o = seg * 6, tx = E.seg[o + 3] - E.seg[o], tz = E.seg[o + 5] - E.seg[o + 2], tl = Math.sqrt(tx * tx + tz * tz) || 1;
  // the bike's offset direction from the edge in world: side x (-tz, tx) / tl; toward the edge = its negative
  const ox = -tz / tl * s.grindSide, oz = tx / tl * s.grindSide;
  const toEdge = -(ox * lx + oz * lz) >= 0 ? 1 : -1;            // +1: the edge on the bike's left (turning left = + heading)
  const aF = Math.asin(clamp((off + 0.07) / B.wheelbase, 0, 0.6)), pF = Math.atan((B.wheelR - B.pegR) / B.wheelbase);
  const drop = clamp(Math.min(GR.smithDrop, H - B.wheelR - B.pegR - 0.03), 0, 0.3), pS = -Math.atan(drop / B.wheelbase);
  const yaw = toEdge * (aF * wF - 0.22 * wS), dp = pF * wF + pS * wS;
  // about the rear hub: keep it where it is (on the edge), turn + tilt the bike
  wheelOffsets(s, B);
  const hR = s.heading, rx = s.x + Math.sin(hR) * RF[1], rz = s.z + Math.cos(hR) * RF[1], ry = s.y + HU[1];
  s.heading = hR + yaw; s.pitch += dp;
  wheelOffsets(s, B);
  s.x = rx - Math.sin(s.heading) * RF[1]; s.z = rz - Math.cos(s.heading) * RF[1];
  s.y = ry - HU[1];
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
  for (let i = 0; i < 2; i++) { s.wheelPos[i * 2] = s.x + fx * RF[i]; s.wheelPos[i * 2 + 1] = s.z + fz * RF[i]; s.wheelY[i] = s.y + RU[i]; s.wheelBot[i] = s.wheelY[i]; }
  s.yLow = Math.min(s.wheelBot[0], s.wheelBot[1]);
}
/** (claude/bikegrind) the sound / sparks hooks: scrape 0..1 (the peg on the edge: its speed), spark 0..1 (steel, and
 *  stone a little, from sparkV), at the rear peg; mat 0 stone, 1 steel, 2 wood */
function grindHooks(s, E, seg, B) {
  const G = s.flow.g, t = E.lineType[E.segLine[seg]], steel = t === EDGE.rail ? 1 : 0, wood = t === EDGE.bench ? 1 : 0;
  G.mat = steel ? 1 : wood ? 2 : 0;
  G.scrape = clamp(s.grindV / 4, 0, 1);
  G.spark = wood ? 0 : clamp((s.grindV - GR.sparkV) / 3, 0, 1) * (steel ? 1 : 0.6);
  G.sparkX = s.wheelPos[2]; G.sparkZ = s.wheelPos[3]; G.sparkY = s.wheelY[1] + 0 * B.pegR;
}
/** off the edge: ballistic from here (latV: m/s toward the bike's left, upV: m/s up added) */
function grindExit(s, env, B, why, latV, upV) {
  // (claude/bikegrind) a feeble / smith turns the bike across the edge: it leaves along the edge, straightened
  if (GR.on) { s.heading = s._g0[3]; const G = s.flow.g; G.last = G.kind; G.lastDist = s.grindDist; G.scrape = 0; G.spark = 0; G.wF = 0; G.wS = 0; }
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading), lx = fz, lz = -fx;
  s.vx = fx * s.grindV + lx * latV; s.vz = fz * s.grindV + lz * latV; s.vy = Math.tan(s._g0[4]) * s.grindV + upV;
  if (why === "hop") { s.hops++; s.hopT = 0; s.popStep = s.steps; }
  s.grindSeg = -1; s.grindExit = why; s.grindExits++; s.grindCD = 0.3;
  s.preload = 0; s.pitchVel = 0; s.yawVel = 0; s.grindBal = 0;
  s.air = true; s.airT = 0.13; s.airMax = s.y; s.sinceContact = 1;
  s.safe.t = 0;
}

/** touch-down after a jump / drop: THREE BANDS (feel round 1). Each limit has a sketchy and a bail threshold; the
 *  worst rule's severity (0 at its sketchy threshold, 1 at its bail threshold) picks the band: clean (under every
 *  sketchy threshold), sketchy (a wobble, speed lost, a save: the kid stays on) or bail (over a bail threshold). */
const band = (x, a, b) => (x <= a ? 0 : (x - a) / Math.max(1e-6, b - a));
function landing(s, wheel, sl, vn, vL, vF, B) {
  const ground = Math.atan(sl), rel = s.pitch - ground;
  const absorb = s.legs < -0.4 ? B.absorb : 0;
  const side = Math.atan2(vL, Math.max(0.1, Math.abs(vF))), yawOff = Math.abs(side), moving = hyp(vF, vL) > 2;
  const R = LAND_RULES;
  const kH = clamp((vn - 3) / 4, 0, 1);         // (forgiving falls: a hard impact lowers the nose limits)
  // (round 3, the drop-off: a landing from a ROLLED drop - a wheel rolled off an edge dropT ago - has the kid's weight
  // back already: the nose limit + dropNose; a front wheel set down first off a 1.2 m box at walking pace is sketchy)
  const dropK = s.flow.dropT > 0 ? FL.dropNose : 0;
  R[0][1] = band(-rel, B.noseSketchy - 0.4 * B.noseHard * kH, B.noseBail - B.noseHard * kH + dropK);
  R[1][1] = band(rel, B.tailSketchy, B.tailBail);
  R[2][1] = band(Math.abs(s.lean), B.leanSketchy, B.leanBail);
  R[3][1] = moving ? band(yawOff, B.yawSketchy, B.yawBail) : 0;
  R[4][1] = band(vn, B.hardSketchy + absorb, B.hardBail + absorb);
  R[5][1] = band(s.trick, B.trickSketchy, B.trickBail);
  // (claude/biketricks, rule bike-tricks-air) a trick unfinished off a LOW drop (< TRICKS.softH, the grinds' soft fall):
  // the kid dabs a foot, sketchy at worst - no crash off a small hop or a low edge
  if (TRICKS.on && R[5][1] > 0.99 && s.airMax - s.y < TRICKS.softH) R[5][1] = 0.99;
  // (owner round 2: a walking-pace touch-down - rolled off a kicker's open back at 0.5 m/s, nose down 42 deg - is never a
  // bail: the kid puts a foot down. Slower than 2 m/s and softer than 2 m/s into the ground: sketchy at worst)
  if (!moving && vn < 2) for (const r of R) if (r[1] > 0.99) r[1] = 0.99;
  // (claude/bikegrind) a lost grind's soft fall (a low drop): the kid puts a foot down, sketchy at worst
  if (s.t < s.flow.g.softUntil) { for (const r of R) if (r[1] > 0.99) r[1] = 0.99; s.flow.g.softUntil = -9; }
  // (claude/bikegrind) the 180: the turn ends at the touch-down; landed facing back (the velocity behind) = FAKIE
  { const G = s.flow.g; if (G.spinT >= 0) { G.spinT = -1; G.spins++; } if (GR.spin180 && vF < -1 && G.spinDir) { G.fakieLand = 1; G.fakieT = 0; G.pivotDir = G.spinDir; } G.spinDir = 0; }
  let cause = "", worst = 0, why = "";
  for (const [name, sev] of R) {
    if (sev > 1 && !cause) cause = name;
    if (sev > worst) { worst = sev; why = name; }
  }
  const bandName = cause ? "bail" : worst > 0 ? "sketchy" : "clean";
  s.lastLanding = { t: s.t, wheel: wheel === 0 ? "front" : "rear", rel, vn, slope: sl, yaw: yawOff, air: s.airT, height: s.airMax - s.y,
    lean: s.lean, band: bandName, severity: worst, why: cause || why, cause: cause || bandName };
  s.landings++;
  // (claude/biketricks) this air's tricks scored (x the combo, the band's factor), before a bail resets them
  if (TRICKS.on) trickLand(s, bandName, B);
  s.air = false; s.park.vertT = -1;
  // (forgiving falls) the tyres stop the air's spin at touch-down (a spinning bike set down kept turning on the ground
  // while its path did not: a slide, "washed out", after a landing judged clean)
  s.yawVel *= 0.3;
  // (owner round 2: a clean landing a little crossed - 16 deg at 39 km/h down the hill - left a 3 m/s side slip that washed
  // out 0.45 s later: under the sketchy limit the tyres take the line the bike flies, the heading set onto the path)
  if (!cause && R[3][1] === 0 && moving && vF > 0) s.heading = Math.atan2(s.vx, s.vz);
  if (cause) { crash(s, cause); return; }
  // flat landings cost forward speed (a landing on the down slope keeps it: vn is small there)
  let loss = B.landLoss * clamp((vn - 2) / Math.max(1, B.hardBail - 2), 0, 1);
  // (round 3, the landings) a clean landing ON A DOWN SLOPE (a transition: a kicker's landing, a roller's back) keeps all
  // its speed and turns a little of the fall into speed (transGain per unit of slope); a FLAT landing from flatH up
  // costs flatLoss more (from 2 x flatH all of it) and wobbles (the kid's legs take it)
  const drop = s.airMax - s.y;
  if (worst === 0 && sl < -0.1 && FL.transGain > 0 && vF > 1) {
    loss = 0;
    const gain = FL.transGain * (sl < -1 ? 1 : -sl), k = (vF + gain) / vF;
    s.vx *= k; s.vz *= k; s.flow.transGain += gain;
  } else if (sl > -0.12 && sl < 0.12 && drop > FL.flatH && FL.flatLoss > 0) {
    const f = clamp((drop - FL.flatH) / FL.flatH, 0, 1);
    loss += FL.flatLoss * (0.4 + 0.6 * f); s.flow.flats++;
    if (worst === 0 && FL.flatWobble > 0) { s.wobble = Math.max(s.wobble, FL.flatWobble * (0.4 + 0.6 * f)); s.wobbleDur = B.wobbleTime; s.wobbleT = s.wobbleDur; }
  }
  if (worst > 0) {
    // SKETCHY: the wobble (stepBike), speed lost, and the kid's save (weight thrown against what went wrong)
    s.sketchy++; s.saveKind = why === "looped out" ? 1 : 0;
    s.wobble = Math.min(1, 0.35 + 0.65 * worst); s.wobbleDur = B.wobbleTime * (1 + 0.6 * Math.min(1, worst)); s.wobbleT = s.wobbleDur;
    loss += B.sketchyLoss * (0.4 + 0.6 * Math.min(1, worst));
    if (why === "over the bars") s.pitchVel = Math.max(s.pitchVel, 0) + 1.5 * worst;            // weight back
    else if (why === "looped out") s.pitchVel = Math.min(s.pitchVel, 0) - (1.0 + 3.0 * worst);  // weight forward (+ stepBike)
    else if (why === "landed sideways") s.yawVel += side * 6;                                    // the bike swings straight
    else if (why === "landed leaning") s.lean *= 0.7;
  }
  if (loss > 0) { const k = 1 - Math.min(0.6, loss); s.vx *= k; s.vz *= k; }
}
const LAND_RULES = [["over the bars", 0], ["looped out", 0], ["landed leaning", 0], ["landed sideways", 0], ["hard landing", 0], ["trick not finished", 0]];

/** after a crash: the bike slides and falls on its side, the rider tumbles; then the kid gets up where it lies */
function crashStep(s, env, B, S) {
  const dt = DT, g = B.gravity;
  s.crashT += dt;
  const hs = hyp(s.vx, s.vz);
  if (hs > 1e-4) { const k = Math.max(0, hs - 5 * dt) / hs; s.vx *= k; s.vz *= k; }
  s.x += s.vx * dt; s.z += s.vz * dt;
  s.yawVel *= Math.exp(-3 * dt); s.heading += s.yawVel * dt;
  const q = env.ground(s.x, s.z, QS);
  s.lean += ((s.crashDir || 1) * 1.45 - s.lean) * (1 - Math.exp(-7 * dt));
  s.pitch += (Math.atan(slopeOf(q, Math.sin(s.heading), Math.cos(s.heading))) - s.pitch) * (1 - Math.exp(-6 * dt));
  s.pitchVel = 0; s.legs = 0; s.legVel = 0;
  const lying = q.h + 0.25;
  s.vy -= g * dt; s.y += s.vy * dt;
  if (s.y < lying) { s.y = lying; s.vy = Math.abs(s.vy) > 1 ? -s.vy * 0.2 : 0; }
  s.yLow = q.h; s.contact[0] = s.contact[1] = false; s.air = false;
  env.collide?.(s, B);
  // the rider: a tumbling point
  const r = s.rider;
  r.vy -= g * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;
  const rq = env.ground(r.x, r.z, QS);
  if (r.y < rq.h + 0.15) {
    r.y = rq.h + 0.15; r.vy = Math.abs(r.vy) > 1 ? -r.vy * 0.25 : 0;
    const k = Math.exp(-4 * dt); r.vx *= k; r.vz *= k;
  }
  if (s.crashT > B.respawn) getUp(s, env, B);
}

/** the kid gets up: the bike upright where it lies (or at the last safe pose if that is inside something), stopped */
export function getUp(s, env, B = BIKE) {
  s.crashed = false; s.crashT = 0;
  if (env.insideSolid?.(s)) { s.x = s.safe.x; s.z = s.safe.z; s.heading = s.safe.heading; }
  // upright on the slope it lies on: the pitch of the ground under the two wheels
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading), L = B.wheelbase / 2;
  let hF = env.ground(s.x + fx * L, s.z + fz * L, QS).h, hR = env.ground(s.x - fx * L, s.z - fz * L, QS).h;
  if (Math.abs(hF - hR) > 0.4) {      // across a ledge: the last safe pose instead
    s.x = s.safe.x; s.z = s.safe.z; s.heading = s.safe.heading;
    const gx = Math.sin(s.heading), gz = Math.cos(s.heading);
    hF = env.ground(s.x + gx * L, s.z + gz * L, QS).h; hR = env.ground(s.x - gx * L, s.z - gz * L, QS).h;
  }
  if (Math.abs(hF - hR) > 0.4) { s.pitch = 0; s.y = Math.max(hF, hR) + restHeight(B) + 0.02; hF = hR = Math.max(hF, hR); }
  else { s.pitch = Math.atan((hF - hR) / B.wheelbase); s.y = (hF + hR) / 2 + restHeight(B) / Math.cos(s.pitch); }
  s.vx = s.vz = s.vy = 0; s.pitchVel = 0; s.yawVel = 0; s.lean = 0; s.leanTarget = 0;
  s.legs = 0; s.legVel = 0; s.preload = 0; s.trick = 0; s.washT = 0; s.air = false; s.airT = 0; s.manual = 0; trickReset(s.flow.k);
  s.hopBuf = 0; s.wobble = 0; s.wobbleT = 0; s.wobbleNow = 0; s.wobbleW = 0; s.park.vertT = -1; s.park.wallIdx = -1; s.rk[0] = s.rk[1] = 1;
  s.contact[0] = s.contact[1] = true; s.sinceContact = 0;
  { const gx = Math.sin(s.heading), gz = Math.cos(s.heading);
    s.wheelPos[0] = s.x + gx * L; s.wheelPos[1] = s.z + gz * L; s.wheelPos[2] = s.x - gx * L; s.wheelPos[3] = s.z - gz * L;
    s.wheelBot[0] = hF; s.wheelBot[1] = hR; }
  s.prev.x = s.x; s.prev.y = s.y; s.prev.z = s.z; s.prev.heading = s.heading; s.prev.lean = 0; s.prev.pitch = 0;
  s.getUps = (s.getUps || 0) + 1;
}

/** Frame driver: runs as many fixed steps as the frame's time holds (max 8), s.alpha = what is left (render lerp).
 *  input: an input object (the same for every step) or a function lag => input, asked once PER STEP with how far
 *  (s) that step's end lies before the frame's time (feel round 1: bikeInput.js sample(frameMs - lag * 1000, DT)). */
export function advanceBike(s, input, frameDt, env, B = BIKE, S = SURFACES) {
  s._acc = (s._acc || 0) + Math.min(0.1, Math.max(0, frameDt));
  let n = 0;
  const per = typeof input === "function";
  while (s._acc >= DT && n < 8) { s._acc -= DT; stepBike(s, per ? input(Math.max(0, s._acc)) : input, env, B, S); n++; }
  if (n === 8) s._acc = 0;
  s.alpha = s._acc / DT;
  return n;
}

/** the interpolated pose for drawing (alpha 0..1 between the previous and the current step) */
export function bikePose(s, alpha = s.alpha ?? 1, out = {}) {
  const p = s.prev, a = clamp(alpha, 0, 1);
  let dh = s.heading - p.heading; dh -= Math.round(dh / (Math.PI * 2)) * Math.PI * 2;
  out.x = p.x + (s.x - p.x) * a; out.y = p.y + (s.y - p.y) * a; out.z = p.z + (s.z - p.z) * a;
  out.heading = p.heading + dh * a; out.lean = p.lean + (s.lean - p.lean) * a; out.pitch = p.pitch + (s.pitch - p.pitch) * a;
  // (owner round 2: standing on the pedals ROCKS the bike side to side with the stroke - drawn only, no physics)
  out.lean += (s.sprint || 0) * (s.pedalling || 0) * 0.09 * Math.sin(s.crank || 0);
  return out;
}

/** forward speed (m/s, horizontal) */
export const bikeSpeed = (s) => s.vx * Math.sin(s.heading) + s.vz * Math.cos(s.heading);

/** a hash of the state for determinism checks */
export function stateHash(s) {
  const keys = ["x", "y", "z", "heading", "vx", "vy", "vz", "pitch", "pitchVel", "yawVel", "lean", "legs", "crank"];
  let h = 2166136261 >>> 0;
  const f = new Float64Array(1), u = new Uint32Array(f.buffer);
  for (const k of keys) { f[0] = s[k]; h = Math.imul(h ^ u[0], 16777619) >>> 0; h = Math.imul(h ^ u[1], 16777619) >>> 0; }
  return h.toString(16) + ":" + s.crashes + ":" + s.hops;
}
