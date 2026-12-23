// Tests du prototype d'éditeur d'animations (squelette, IK, interpolation, export .vrma).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMAnimationLoaderPlugin } from '@pixiv/three-vrm-animation';
import { Rig, util, mirrorFk } from '../src/studio/rig.mjs';
import { newAnimation, evaluate, fkAt, convertMode, analyze, reduceKeys } from '../src/studio/anim.mjs';
import { buildVrma } from '../src/studio/vrma.mjs';
import { handRotations, PRESETS } from '../src/studio/hands.mjs';

// Squelette humanoïde simplifié (mètres, repère canonique, pose en T).
const REST = {
  hips: [0, 0.95, 0], spine: [0, 1.05, 0], chest: [0, 1.18, 0], upperChest: [0, 1.3, 0], neck: [0, 1.42, 0], head: [0, 1.5, 0],
  leftShoulder: [0.04, 1.38, 0], leftUpperArm: [0.15, 1.38, 0], leftLowerArm: [0.42, 1.38, 0], leftHand: [0.66, 1.38, 0],
  rightShoulder: [-0.04, 1.38, 0], rightUpperArm: [-0.15, 1.38, 0], rightLowerArm: [-0.42, 1.38, 0], rightHand: [-0.66, 1.38, 0],
  leftUpperLeg: [0.09, 0.9, 0], leftLowerLeg: [0.09, 0.5, 0], leftFoot: [0.09, 0.08, 0], leftToes: [0.09, 0.02, 0.12],
  rightUpperLeg: [-0.09, 0.9, 0], rightLowerLeg: [-0.09, 0.5, 0], rightFoot: [-0.09, 0.08, 0], rightToes: [-0.09, 0.02, 0.12],
  leftThumbMetacarpal: [0.68, 1.37, 0.03], leftThumbProximal: [0.71, 1.37, 0.05], leftThumbDistal: [0.74, 1.37, 0.07],
  leftIndexProximal: [0.74, 1.38, 0.02], leftIndexIntermediate: [0.78, 1.38, 0.02], leftIndexDistal: [0.8, 1.38, 0.02],
};
const rig = new Rig(REST);
const q = (x, y, z) => util.arr(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)));
const angle = (a, b) => util.qa(a).angleTo(util.qa(b));

function samplePose() {
  const fk = rig.restFk();
  fk.hp = [0.02, 0.93, 0.01];
  Object.assign(fk.r, {
    hips: q(0.05, 0.2, 0), spine: q(0.1, 0, 0.05), chest: q(0.1, 0.05, 0), upperChest: q(0.05, 0, 0),
    leftUpperArm: q(0.2, 0.3, -1.0), leftLowerArm: q(0, -0.9, 0), leftHand: q(0.2, 0, 0.1),
    rightUpperArm: q(-0.1, -0.2, 1.1), rightLowerArm: q(0, 0.6, 0),
    leftUpperLeg: q(-0.4, 0, 0.05), leftLowerLeg: q(0.6, 0, 0), leftFoot: q(-0.2, 0, 0),
    rightUpperLeg: q(-0.1, 0, -0.03), rightLowerLeg: q(0.2, 0, 0), neck: q(0.1, 0.2, 0), head: q(0.1, 0.1, 0),
  });
  return fk;
}

test('FK -> IK -> FK garde les extrémités en place', () => {
  const fk = samplePose();
  const back = rig.solve(rig.ikFromFk(fk));
  const a = rig.world(fk), b = rig.world(back);
  for (const e of ['leftHand', 'rightHand', 'leftFoot', 'rightFoot', 'head', 'hips']) {
    assert.ok(a.rot[e].angleTo(b.rot[e]) < 1e-3, `${e} tourné`);
    // La tête bouge un peu : la courbure du dos est redistribuée (dégradation attendue).
    assert.ok(a.pos[e].distanceTo(b.pos[e]) < (e === 'head' ? 0.03 : 2e-3), `${e} déplacé de ${a.pos[e].distanceTo(b.pos[e])}`);
  }
  // Les coudes / genoux restent du même côté.
  // Les coudes suivent les épaules (qui bougent avec le dos), les genoux restent exacts.
  for (const j of ['leftLowerArm', 'rightLowerArm']) assert.ok(a.pos[j].distanceTo(b.pos[j]) < 0.03, j);
  for (const j of ['leftLowerLeg', 'rightLowerLeg']) assert.ok(a.pos[j].distanceTo(b.pos[j]) < 2e-3, j);
});

test('IK -> FK -> IK est exact', () => {
  const ik = rig.ikFromFk(samplePose());
  const fk = rig.solve(ik);
  const ik2 = rig.ikFromFk(fk);
  const w1 = rig.world(fk), w2 = rig.world(rig.solve(ik2));
  for (const b of rig.order) assert.ok(w1.pos[b].distanceTo(w2.pos[b]) < 1e-3, b);
});

test('cible hors de portée : le bras est tendu vers elle', () => {
  const ik = rig.ikFromFk(rig.restFk());
  ik.leftHand.p = [2, 1.38, 0];
  const w = rig.world(rig.solve(ik));
  const dir = w.pos.leftHand.clone().sub(w.pos.leftUpperArm).normalize();
  assert.ok(dir.x > 0.99);
});

test('interpolation lisse et boucle', () => {
  const anim = newAnimation(rig, { fps: 10, duration: 2, mode: 'fk' });
  const k1 = structuredClone(anim.keys[0]);
  k1.t = 1; k1.body.r.head = q(0.5, 0, 0);
  anim.keys.push(k1);
  const mid = evaluate(anim, 0.5).body.r.head;
  const a = angle(mid, [0, 0, 0, 1]);
  assert.ok(a > 0.2 && a < 0.3, `milieu : ${a}`);
  // Boucle : à 1.5 s on revient vers la clé 0 ; à 2 s égal à la clé 0.
  assert.ok(angle(evaluate(anim, 2).body.r.head, [0, 0, 0, 1]) < 1e-6);
  assert.ok(angle(evaluate(anim, 1.5).body.r.head, [0, 0, 0, 1]) < 0.3);
  anim.interpolation = 'step';
  assert.ok(angle(evaluate(anim, 0.9).body.r.head, [0, 0, 0, 1]) < 1e-6);
});

test('conversion de mode et analyse', () => {
  const anim = newAnimation(rig, { fps: 12, duration: 1, mode: 'fk' });
  const k = structuredClone(anim.keys[0]); k.t = 0.5; k.body = samplePose(); anim.keys.push(k);
  const before = rig.world(fkAt(anim, rig, 0.5).fk).pos.leftHand;
  convertMode(anim, rig, 'ik');
  assert.equal(anim.mode, 'ik');
  const after = rig.world(fkAt(anim, rig, 0.5).fk).pos.leftHand;
  assert.ok(before.distanceTo(after) < 2e-3);
  const r = analyze(anim, rig);
  assert.ok(r.effectors.leftHand.maxSpeed > 0);
  assert.equal(typeof r.summary, 'string');
});

test('réduction des clés', () => {
  const anim = newAnimation(rig, { fps: 10, duration: 2, mode: 'fk' });
  anim.loop = false;
  anim.keys = [];
  for (let i = 0; i <= 20; i++) { const fk = rig.restFk(); fk.r.head = q(0.4 * i / 20, 0, 0); anim.keys.push({ t: i / 10, body: fk, fingers: {}, expr: {} }); }
  const removed = reduceKeys(anim, rig, 1);
  assert.ok(removed > 10, `${removed} clés retirées`);
});

test('miroir', () => {
  const fk = samplePose();
  const m = mirrorFk(fk);
  const a = rig.world(fk), b = rig.world(m);
  const p = a.pos.leftHand, pm = b.pos.rightHand;
  assert.ok(Math.abs(p.x + pm.x) < 1e-3 && Math.abs(p.y - pm.y) < 1e-3 && Math.abs(p.z - pm.z) < 1e-3);
});

test('préréglages de mains : rotations valides, main droite en miroir', () => {
  for (const [id, def] of Object.entries(PRESETS)) {
    const l = handRotations(rig, 'left', def), r = handRotations(rig, 'right', def);
    assert.ok(Object.keys(l).length >= 3, id);
    assert.deepEqual(r.rightIndexProximal, [l.leftIndexProximal[0], -l.leftIndexProximal[1], -l.leftIndexProximal[2], l.leftIndexProximal[3]]);
  }
  // Poing : l'index se replie vers la paume (-Y).
  const fist = handRotations(rig, 'left', PRESETS.fist);
  const fk = rig.restFk();
  const w = rig.world(fk, fist);
  assert.ok(w.pos.leftIndexDistal.y < REST.leftIndexDistal[1] - 0.02);
});

test('export .vrma relu par three-vrm-animation', async () => {
  const anim = newAnimation(rig, { fps: 12, duration: 1.5, mode: 'ik' });
  const k = structuredClone(anim.keys[0]); k.t = 0.75; k.body = rig.ikFromFk(samplePose()); k.expr = { happy: 0.8 };
  k.fingers = handRotations(rig, 'left', PRESETS.peace);
  anim.keys.push(k);
  const glb = buildVrma(anim, rig, { rate: 30 });
  const loader = new GLTFLoader();
  loader.register(p => new VRMAnimationLoaderPlugin(p));
  const gltf = await loader.parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
  const va = gltf.userData.vrmAnimations?.[0];
  assert.ok(va, 'animation VRM lue');
  assert.ok(Math.abs(va.duration - 1.5) < 1e-6);
  assert.ok(va.humanoidTracks.rotation.has('leftUpperArm'));
  assert.ok(va.humanoidTracks.translation.has('hips'));
  assert.ok(va.expressionTracks.preset.has('happy'));
  // Le quaternion lu à t = 0.75 correspond à la pose éditée.
  const tr = va.humanoidTracks.rotation.get('leftLowerArm');
  const i = 24;
  const got = Array.from(tr.values.slice(i * 4, i * 4 + 4));
  const want = fkAt(anim, rig, i / 30).fk.r.leftLowerArm;
  assert.ok(angle(got, want) < 1e-3, `écart ${angle(got, want)} : ${got} / ${want}`);
  assert.ok(va.humanoidTracks.rotation.has('leftIndexProximal'));
});

test('boucle : une clé à t = durée ne crée pas de démarrage brusque', () => {
  const anim = newAnimation(rig, { fps: 12, duration: 2, mode: 'fk' });
  const k = structuredClone(anim.keys[0]); k.t = 1; k.body.r.head = q(0.6, 0, 0); anim.keys.push(k);
  const end = structuredClone(anim.keys[0]); end.t = 2; anim.keys.push(end);
  // Vitesse angulaire au départ ≈ celle juste avant la fin (boucle continue).
  const v = (t0, t1) => angle(evaluate(anim, t0).body.r.head, evaluate(anim, t1).body.r.head) / (t1 - t0);
  const start = v(0, 1 / 60), before = v(2 - 1 / 60, 2);
  assert.ok(Math.abs(start - before) < 0.05, `départ ${start} / fin ${before}`);
});
