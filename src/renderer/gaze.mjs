// Gaze: where the point aimed at on the screen is in the 3D world, and how much the
// head turns towards it, on top of the pose.
import * as THREE from 'three';

const D = THREE.MathUtils.DEG2RAD;
export const HEAD_MAX = 30;      // degrees added to the pose, at most
export const NECK_MAX = 65;      // degrees between the chest and the head, pose included
const DEAD_ZONE = 8;             // below, only the eyes move
const FOLLOW = 0.8;              // share of the rest taken by the head
const NECK_SHARE = 0.4;          // part of the rotation made by the neck

// Point of the screen (0..1) on a virtual pane facing the camera, in front of the head at
// a `share` (0..1) of the real distance between them: the angles stay the same whatever
// the zoom, and a smaller share makes her react more to the same mouse movement. The pane follows the head and the camera: aiming at her face on screen
// always gives a look at the viewer, whatever the angle of the camera and the pose.
const _v = new THREE.Vector3(), _dir = new THREE.Vector3(), _fwd = new THREE.Vector3();
export function screenTarget(camera, head, at, share, out = new THREE.Vector3()) {
  camera.updateMatrixWorld();
  camera.getWorldDirection(_fwd);
  const depth = _v.copy(head).sub(camera.position).dot(_fwd);
  _dir.set(at.x * 2 - 1, 1 - at.y * 2, 0.5).unproject(camera).sub(camera.position);
  const reach = Math.max(0.05, depth * (1 - share));
  return out.copy(camera.position).addScaledVector(_dir, reach / _dir.dot(_fwd));
}

// Angle of the target seen from the head (degrees, yaw > 0 = +X, pitch > 0 = up) → angle
// added to the head. Same direction as the target, progressive, never above HEAD_MAX.
export function headTurn(yaw, pitch) {
  const angle = Math.hypot(yaw, pitch);
  if (angle <= DEAD_ZONE) return { yaw: 0, pitch: 0 };
  let turn = HEAD_MAX * Math.tanh((angle - DEAD_ZONE) * FOLLOW / HEAD_MAX);
  // Target behind her: she gives up instead of flipping from one side to the other.
  turn *= 1 - THREE.MathUtils.smoothstep(Math.abs(yaw), 100, 150);
  return { yaw: yaw / angle * turn, pitch: pitch / angle * turn };
}

// Turns the head and neck for one frame only: apply() before vrm.update(), restore()
// after. The animation mixer only writes the values that change, so a rotation left on
// the skeleton would add up from one image to the next.
export class HeadTurn {
  constructor(vrm) {
    const bone = n => vrm.humanoid.getNormalizedBoneNode(n);
    this.head = bone('head');
    this.neck = bone('neck');
    this.chest = bone('upperChest') ?? bone('chest') ?? bone('spine');
    this.side = vrm.meta?.metaVersion === '0' ? -1 : 1; // VRM 0.x faces -Z
    this.yaw = this.pitch = 0;
    this.saved = [];
  }
  // target: world position, or null to come back to the pose.
  apply(target, dt) {
    if (!this.head) return;
    const { head, neck, side } = this;
    const q = head.getWorldQuaternion(new THREE.Quaternion());
    let want = { yaw: 0, pitch: 0 };
    if (target) {
      const v = head.localToWorld(new THREE.Vector3(0, 0.06, 0)).negate().add(target).applyQuaternion(q.clone().invert());
      want = headTurn(Math.atan2(v.x * side, v.z * side) / D, Math.atan2(v.y, Math.hypot(v.x, v.z)) / D);
    }
    // Slower than the eyes, which lead the movement.
    const k = 1 - Math.exp(-dt * 5);
    this.yaw += (want.yaw - this.yaw) * k;
    this.pitch += (want.pitch - this.pitch) * k;
    if (Math.hypot(this.yaw, this.pitch) < 0.05) return;
    // Single rotation axis: the angle is exactly the one asked for, without tilting the head.
    const axis = new THREE.Vector3(-this.pitch * side, this.yaw, 0);
    const angle = axis.length() * D;
    axis.normalize();
    const turned = s => q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axis, angle * s));
    let share = 1;
    if (this.chest) {
      const c = this.chest.getWorldQuaternion(new THREE.Quaternion());
      const limit = Math.max(NECK_MAX * D, c.angleTo(q)); // a pose may already go further
      if (c.angleTo(turned(1)) > limit) {
        let lo = 0, hi = 1;
        for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (c.angleTo(turned(m)) > limit) hi = m; else lo = m; }
        share = lo;
      }
    }
    const goal = turned(share);
    this.saved = [neck, head].filter(Boolean).map(n => [n, n.quaternion.clone()]);
    if (neck) {
      const delta = goal.clone().multiply(q.clone().invert());
      const n = neck.getWorldQuaternion(new THREE.Quaternion());
      n.premultiply(new THREE.Quaternion().slerp(delta, NECK_SHARE));
      neck.quaternion.copy(neck.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(n));
    }
    head.quaternion.copy(head.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(goal));
  }
  restore() {
    for (const [n, q] of this.saved) n.quaternion.copy(q);
    this.saved = [];
  }
}
