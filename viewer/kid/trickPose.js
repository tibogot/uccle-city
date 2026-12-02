// THE AIR TRICKS ON THE BMX (claude/biketricks, viewer/bike/bikeTricks.js: s.flow.k): the bike's side of the pose.
// Called each frame AFTER the placeholder model's update (it sets the frame group whole: bikeModel.js) and the BMX's
// own update (it sets the Steer node to rest x the steer angle: bmxModel.js), BEFORE the rider (riderIK.js ride):
//   TAILWHIP  the frame group (createBikeModel's bikeFrame = the BMX's parent) turned by k.frame round the BMX's own
//             steering axis (the Steer node's +Y, through its origin: the head tube) and lowered by whipDrop x k.lift;
//             (the bike pitched nose-down by whipPitch x k.lift about the same point: the axis upright, the frame swinging
//             level under his feet); the Steer node counter-turned by the whip's angle, so the fork, the front wheel and the bars - the kid's
//             hands - stay where they were while the frame swings round under him
//   BARSPIN   the Steer node turned by k.bars more about its axis (the hands are off: k.hands)
//   TABLETOP  bikeModel.js lays the frame group flat (k.table); nothing here
// and it gives the rider the HOLD points (E.hold, world): the seat / crank axle / left pedal as they are at REST (no
// whip, no tabletop: the hips stay over the bike's line, not swung round with the frame) and the grips as they are
// WITHOUT the barspin (where the hands let go and catch). E.holdOn = true while it runs (riderIK.js reads it).
// Every weight 0 = exactly the rest pose (no transform applied): the frame and the bars back at their rest angle.
import * as THREE from "three/webgpu";
import { TRICKS } from "../bike/bikeTricks.js";

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _v = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0), _X = new THREE.Vector3(1, 0, 0), _m = new THREE.Matrix4();

/**
 * model: createBikeModel(...)'s result (its bikeFrame, root); rig: the BMX rig ({ parts, empties } - loadBmx's .rig or
 * rigBmx's result). Returns { apply(s, E), axis, pivot } (axis / pivot in the frame group's coordinates).
 */
export function createTrickPose(model, rig) {
  const bikeG = model.bikeFrame, steerP = rig.parts?.Steer;
  if (!steerP) throw new Error("trickPose: the BMX has no Steer node");
  const steer = steerP.o, rest = steerP.rest;
  // the steering axis in the frame group's coordinates, from the rest pose
  const saveQ = steer.quaternion.clone(), saveP = bikeG.position.clone(), saveR = bikeG.quaternion.clone();
  bikeG.position.set(0, 0, 0); bikeG.quaternion.identity(); steer.quaternion.copy(rest);
  model.root.updateMatrixWorld(true);
  _m.copy(bikeG.matrixWorld).invert().multiply(steer.matrixWorld);
  const pivot = new THREE.Vector3().setFromMatrixPosition(_m), axis = _Y.clone().transformDirection(_m).normalize();
  steer.quaternion.copy(saveQ); bikeG.position.copy(saveP); bikeG.quaternion.copy(saveR); model.root.updateMatrixWorld(true);
  const E = rig.empties;
  const hold = { seat: new THREE.Vector3(), bb: new THREE.Vector3(), pedal_L: new THREE.Vector3(), grip_L: new THREE.Vector3(), grip_R: new THREE.Vector3() };
  E.hold = hold;
  return {
    axis, pivot, hold,
    /** the trick's bike pose (s.flow.k) + the rider's hold points; returns true if a trick moved anything */
    apply(s, Ee = E) {
      const k = s.flow?.k;
      Ee.hold = hold; Ee.holdOn = true;
      const th = TRICKS.on && k ? k.frame : 0, bars = TRICKS.on && k ? k.bars : 0, drop = TRICKS.on && k ? TRICKS.whipDrop * k.lift : 0, table = TRICKS.on && k ? k.table : 0;
      // the rest points: the frame group as at rest (its tabletop off), read, then put back
      if (table > 0) { _q.copy(bikeG.quaternion); bikeG.quaternion.identity(); }
      bikeG.updateMatrixWorld(true);
      Ee.seat.getWorldPosition(hold.seat); Ee.bb.getWorldPosition(hold.bb); Ee.pedal_L.getWorldPosition(hold.pedal_L);
      if (table > 0) bikeG.quaternion.copy(_q);
      if (th !== 0 || drop !== 0) {
        // turn about the axis through the pivot: q' = q R, p' = p + q (pivot - R pivot); lowered in the parent's frame.
        // (the kid pushes the bars forward as he kicks: the bike pitched nose-down by whipPitch, the steering axis
        // upright - about a tilted axis the frame climbed 15 cm as it swung to the side, into his tucked feet)
        _q2.setFromAxisAngle(_X, TRICKS.whipPitch * (k.lift || 0)).multiply(_q3.setFromAxisAngle(axis, th));
        _v.copy(pivot).applyQuaternion(_q2).sub(pivot).negate().applyQuaternion(bikeG.quaternion);
        bikeG.position.add(_v); bikeG.position.y -= drop;
        bikeG.quaternion.multiply(_q2);
      }
      // the bars: counter-turned by the whip (they stay put in the kid's hands), the grips read, then the barspin
      steer.quaternion.copy(rest).multiply(_q.setFromAxisAngle(_Y, (s.steerAngle || 0) - th));
      bikeG.updateMatrixWorld(true);
      Ee.grip_L.getWorldPosition(hold.grip_L); Ee.grip_R.getWorldPosition(hold.grip_R);
      if (bars !== 0) { steer.quaternion.multiply(_q.setFromAxisAngle(_Y, bars)); bikeG.updateMatrixWorld(true); }
      return th !== 0 || bars !== 0 || drop !== 0 || table > 0;
    },
  };
}
