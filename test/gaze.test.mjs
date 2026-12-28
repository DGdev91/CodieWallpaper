// Gaze: point aimed at on the screen and rotation of the head added to the pose.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HEAD_MAX, NECK_MAX, HeadTurn, headTurn, screenTarget } from '../src/renderer/gaze.mjs';

const deg = THREE.MathUtils.RAD2DEG;
// Same framing as the wallpaper: camera around the character, off-centre view.
function framing({ tilt = 0, x = 0, y = 0, dist = 3.4 } = {}) {
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.05, 50), a = tilt / deg;
  camera.position.set(0, 0.8 + Math.sin(a) * dist, Math.cos(a) * dist);
  camera.lookAt(0, 0.8, 0);
  camera.setViewOffset(1920, 1080, -x * 960, y * 540, 1920, 1080);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}
const onScreen = (camera, p) => { const v = p.clone().project(camera); return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 }; };

test('la souris sur le visage donne un regard vers la caméra, quel que soit le cadrage', () => {
  for (const tilt of [-60, -20, 0, 30, 75]) for (const head of [new THREE.Vector3(0, 1.45, 0), new THREE.Vector3(0.3, 0.7, 0.4)]) {
    const camera = framing({ tilt, x: 0.5, y: -0.2 });
    const look = screenTarget(camera, head, onScreen(camera, head), 0.5).sub(head);
    assert.ok(look.angleTo(camera.position.clone().sub(head)) * deg < 0.1, `inclinaison ${tilt}`);
  }
});

test('le point visé reste sous la souris et devant le visage', () => {
  for (const tilt of [-60, 0, 75]) for (const dist of [0.6, 3.4]) for (const at of [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2.5, y: -1 }]) {
    const camera = framing({ tilt, x: -0.4, dist }), head = new THREE.Vector3(0, 0.8, 0);
    const p = screenTarget(camera, head, at, 0.5), back = onScreen(camera, p);
    assert.ok(Math.hypot(back.x - at.x, back.y - at.y) < 1e-6);
    const depth = v => v.clone().applyMatrix4(camera.matrixWorldInverse).z;
    assert.ok(depth(p) > depth(head) && depth(p) < 0);
  }
});

test('la distance réglée est une part de la distance réelle : même angle à tous les zooms', () => {
  const head = new THREE.Vector3(0, 0.8, 0);
  const angle = (dist, share) => screenTarget(framing({ dist }), head, { x: 0.9, y: 0.5 }, share).sub(head).angleTo(new THREE.Vector3(0, 0, 1)) * deg;
  for (const share of [0.1, 0.5, 0.9]) assert.ok(Math.abs(angle(0.8, share) - angle(4, share)) < 1e-6);
  assert.ok(Math.abs(screenTarget(framing({ dist: 4 }), head, { x: 0.9, y: 0.5 }, 0.5).z - 2) < 1e-6);
  assert.ok(angle(4, 0.2) > angle(4, 0.5) && angle(4, 0.5) > angle(4, 0.8));
});

test('la tête ne bouge pas aux petits angles et ne dépasse jamais 30°', () => {
  assert.deepEqual(headTurn(5, 3), { yaw: 0, pitch: 0 });
  let before = 0;
  for (let a = 0; a <= 95; a += 5) {
    const t = headTurn(a, 0).yaw;
    assert.ok(t >= before && t <= HEAD_MAX);
    before = t;
  }
  assert.ok(before > 25);
  for (const [y, p] of [[90, 80], [-60, 70], [40, -89]]) assert.ok(Math.hypot(...Object.values(headTurn(y, p))) <= HEAD_MAX);
  assert.ok(Math.abs(headTurn(179, 0).yaw) < 0.01 && Math.abs(headTurn(-179, 0).yaw) < 0.01);
});

// Minimal skeleton; VRM 0.x: bones facing -Z in a scene turned around.
function model(version = '1', { rotation = 0, headPose = 0, neck = true } = {}) {
  const scene = new THREE.Object3D(), bones = {};
  scene.rotation.y = rotation / deg + (version === '0' ? Math.PI : 0);
  let parent = scene;
  for (const [n, y] of [['chest', 1.1], ['neck', 0.25], ['head', 0.1]]) {
    if (n === 'neck' && !neck) continue;
    bones[n] = new THREE.Object3D();
    bones[n].position.y = y;
    parent.add(bones[n]);
    parent = bones[n];
  }
  bones.head.rotation.y = headPose / deg;
  const front = () => new THREE.Vector3(0, 0, version === '0' ? -1 : 1).applyQuaternion(bones.head.getWorldQuaternion(new THREE.Quaternion()));
  return { vrm: { meta: { metaVersion: version }, humanoid: { getNormalizedBoneNode: n => bones[n] ?? null } }, bones, front };
}
const settle = (turn, target) => { for (let i = 0; i < 200; i++) { turn.restore(); turn.apply(target, 1 / 30); } };

test('la tête se tourne du bon côté, en VRM 1 et en VRM 0.x', () => {
  for (const version of ['0', '1']) for (const neck of [true, false]) for (const rotation of [-40, 0, 40]) {
    for (const at of [[2, 1.5, 1], [-2, 1.5, 1], [0, 4, 1.5], [0, -1, 1.5]]) {
      const m = model(version, { rotation, neck }), target = new THREE.Vector3(...at);
      const eye = m.bones.head.localToWorld(new THREE.Vector3(0, 0.06, 0));
      const before = m.front(), look = target.clone().sub(eye);
      settle(new HeadTurn(m.vrm), target);
      const after = m.front();
      assert.ok(before.angleTo(after) * deg <= HEAD_MAX + 0.1);
      assert.ok(after.angleTo(look) < before.angleTo(look), `VRM ${version}, rotation ${rotation}, cible ${at}`);
    }
  }
});

test('la pose est rendue intacte après chaque image', () => {
  const m = model('1', { headPose: 20 }), turn = new HeadTurn(m.vrm);
  const pose = m.bones.head.quaternion.clone();
  settle(turn, new THREE.Vector3(2, 1.5, 1));
  assert.ok(m.bones.head.quaternion.angleTo(pose) > 0.05);
  turn.restore();
  assert.ok(m.bones.head.quaternion.angleTo(pose) < 1e-6 && m.bones.neck.quaternion.angleTo(new THREE.Quaternion()) < 1e-6);
});

test('le cou ne se tord pas quand la pose tourne déjà la tête', () => {
  const m = model('1', { headPose: 55 });
  settle(new HeadTurn(m.vrm), new THREE.Vector3(2, 1.5, -0.5));
  assert.ok(m.front().angleTo(new THREE.Vector3(0, 0, 1)) * deg <= NECK_MAX + 0.5);
});
