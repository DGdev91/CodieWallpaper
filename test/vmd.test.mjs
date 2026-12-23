// Conversion des mouvements MMD (.vmd) vers le squelette VRM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVmd, convertVmd } from '../src/renderer/vmd.mjs';

// ---- Écriture d'un petit .vmd ----
const sjisOf = (() => {
  const dec = new TextDecoder('shift_jis'); const cache = new Map();
  return ch => {
    if (ch.charCodeAt(0) < 0x80) return [ch.charCodeAt(0)];
    if (cache.has(ch)) return cache.get(ch);
    for (let a = 0x81; a <= 0xfc; a++) for (let b = 0x40; b <= 0xfc; b++) {
      if (dec.decode(new Uint8Array([a, b])) === ch) { cache.set(ch, [a, b]); return [a, b]; }
    }
    throw new Error(`pas de Shift-JIS pour ${ch}`);
  };
})();
function writeVmd({ bones = [], morphs = [] }) {
  const out = [];
  const bytes = (arr, n) => { const b = new Uint8Array(n); b.set(arr.slice(0, n)); out.push(b); };
  const name = (s, n) => bytes([...s].flatMap(sjisOf), n);
  const u32 = v => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); out.push(b); };
  const f32 = (...vs) => { for (const v of vs) { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v, true); out.push(b); } };
  bytes([...'Vocaloid Motion Data 0002'].map(c => c.charCodeAt(0)), 30);
  name('test', 20);
  u32(bones.length);
  for (const k of bones) {
    name(k.name, 15); u32(k.frame); f32(...(k.pos ?? [0, 0, 0])); f32(...(k.rot ?? [0, 0, 0, 1]));
    const ip = new Uint8Array(64); for (let c = 0; c < 4; c++) { ip[c] = 20; ip[c + 4] = 20; ip[c + 8] = 107; ip[c + 12] = 107; }
    out.push(ip);
  }
  u32(morphs.length);
  for (const m of morphs) { name(m.name, 15); u32(m.frame); f32(m.weight); }
  const all = new Uint8Array(out.reduce((n, b) => n + b.length, 0)); let o = 0;
  for (const b of out) { all.set(b, o); o += b.length; }
  return all;
}

// ---- Squelette VRM de test (pose T, mètres, repère VRMA) ----
const REST = {
  hips: [0, 0.9, 0], spine: [0, 1.0, 0], chest: [0, 1.15, 0], neck: [0, 1.4, 0], head: [0, 1.5, 0],
  leftShoulder: [0.03, 1.35, 0], leftUpperArm: [0.15, 1.35, 0], leftLowerArm: [0.4, 1.35, 0], leftHand: [0.62, 1.35, 0],
  rightShoulder: [-0.03, 1.35, 0], rightUpperArm: [-0.15, 1.35, 0], rightLowerArm: [-0.4, 1.35, 0], rightHand: [-0.62, 1.35, 0],
  leftUpperLeg: [0.1, 0.85, 0], leftLowerLeg: [0.1, 0.45, 0], leftFoot: [0.1, 0.07, 0], leftToes: [0.1, 0, 0.12],
  rightUpperLeg: [-0.1, 0.85, 0], rightLowerLeg: [-0.1, 0.45, 0], rightFoot: [-0.1, 0.07, 0], rightToes: [-0.1, 0, 0.12],
};
const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', leftShoulder: 'chest', rightShoulder: 'chest' };
for (const s of ['left', 'right']) Object.assign(PARENT, { [`${s}UpperArm`]: `${s}Shoulder`, [`${s}LowerArm`]: `${s}UpperArm`, [`${s}Hand`]: `${s}LowerArm`, [`${s}UpperLeg`]: 'hips', [`${s}LowerLeg`]: `${s}UpperLeg`, [`${s}Foot`]: `${s}LowerLeg`, [`${s}Toes`]: `${s}Foot` });
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qrot = (q, v) => { const c = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const t = c(q, v).map(x => 2 * x); const ct = c(q, t); return v.map((x, k) => x + t[k] * q[3] + ct[k]); };
function pose(r, f) {   // positions monde des articulations à l'image f
  const W = {}, P = {};
  const visit = b => {
    if (P[b]) return;
    const q = [...r.rotations[b].subarray(f * 4, f * 4 + 4)], p = PARENT[b];
    if (!p) { W[b] = q; P[b] = [...r.hips.subarray(f * 3, f * 3 + 3)]; return; }
    visit(p); W[b] = qmul(W[p], q); P[b] = P[p].map((x, k) => x + qrot(W[p], REST[b].map((y, j) => y - REST[p][j]))[k]);
  };
  Object.keys(REST).forEach(visit);
  return P;
}
const near = (a, b, eps, msg) => assert.ok(a.every((x, k) => Math.abs(x - b[k]) < eps), `${msg} : ${a.map(x => x.toFixed(3))} ≠ ${b.map(x => x.toFixed(3))}`);
const dir = (a, b) => { const d = b.map((x, k) => x - a[k]); const l = Math.hypot(...d); return d.map(x => x / l); };

test('lecture : noms Shift-JIS normalisés, clés et morphes', () => {
  const v = parseVmd(writeVmd({ bones: [{ name: '左足ＩＫ', frame: 3, pos: [1, 2, 3] }], morphs: [{ name: 'あ', frame: 0, weight: 0.5 }] }));
  assert.equal(v.bones[0].name, '左足IK');
  assert.equal(v.bones[0].frame, 3);
  assert.deepEqual(v.bones[0].pos, [1, 2, 3]);
  assert.equal(v.morphs[0].name, 'あ');
  assert.throws(() => parseVmd(new Uint8Array(64)), /MMD/);
});

test('pose de repos : bras en pose A, jambes droites, pieds en place', () => {
  const r = convertVmd(parseVmd(writeVmd({ bones: [{ name: 'センター', frame: 0 }] })), REST, { armAngle: 40, foreAngle: 40 });
  const P = pose(r, 0);
  const a = 40 * Math.PI / 180;
  near(dir(P.leftUpperArm, P.leftLowerArm), [Math.cos(a), -Math.sin(a), 0], 1e-4, 'bras gauche');
  near(dir(P.rightUpperArm, P.rightLowerArm), [-Math.cos(a), -Math.sin(a), 0], 1e-4, 'bras droit');
  near(dir(P.leftLowerArm, P.leftHand), [Math.cos(a), -Math.sin(a), 0], 1e-4, 'avant-bras gauche');
  near(P.leftFoot, REST.leftFoot, 1e-3, 'pied gauche');
  near(P.leftLowerLeg, REST.leftLowerLeg, 1e-3, 'genou gauche');
  near(P.head, REST.head, 1e-4, 'tête');
});

test('センター vers le bas : hanches baissées à l’échelle, genoux pliés vers l’avant, pieds plantés', () => {
  const r = convertVmd(parseVmd(writeVmd({ bones: [{ name: 'センター', frame: 0, pos: [0, -2, 0] }] })), REST);
  const P = pose(r, 0);
  const s = 0.78 / 10.4;
  assert.ok(Math.abs(P.hips[1] - (0.9 - 2 * s)) < 1e-4, `hanches ${P.hips[1]}`);
  near(P.leftFoot, REST.leftFoot, 2e-3, 'pied gauche planté');
  near(P.rightFoot, REST.rightFoot, 2e-3, 'pied droit planté');
  assert.ok(P.leftLowerLeg[2] > 0.05, `genou vers l’avant (+Z) : ${P.leftLowerLeg[2]}`);
  const thigh = Math.hypot(...P.leftLowerLeg.map((x, k) => x - P.leftUpperLeg[k]));
  assert.ok(Math.abs(thigh - 0.4) < 1e-4, 'longueur de cuisse conservée');
});

test('足IK déplacé : le pied suit la cible ; repère miroir en z', () => {
  // +Z en MMD = vers l'arrière du personnage = -Z en VRM.
  const r = convertVmd(parseVmd(writeVmd({ bones: [{ name: '左足ＩＫ', frame: 0, pos: [0, 2, 1] }] })), REST);
  const s = 0.78 / 10.4;
  near(pose(r, 0).leftFoot, [0.1, 0.07 + 2 * s, -s], 2e-3, 'pied gauche');
});

test('rotation de la tête : miroir en z, interpolation entre deux clés', () => {
  const h = Math.PI / 12;   // 30° autour de Y en MMD
  const r = convertVmd(parseVmd(writeVmd({ bones: [{ name: '頭', frame: 0 }, { name: '頭', frame: 10, rot: [0, Math.sin(h), 0, Math.cos(h)] }] })), REST);
  assert.equal(r.frames, 11);
  const q = r.rotations.head;
  assert.ok(Math.abs(q[10 * 4 + 1] + Math.sin(h)) < 1e-5, 'head.y = -sin(15°)');
  assert.ok(Math.abs(q[5 * 4 + 1] + Math.sin(h / 2)) < 1e-4, 'moitié du chemin à l’image 5');
});

test('morphes : voyelles et clignements vers les préréglages VRM', () => {
  const r = convertVmd(parseVmd(writeVmd({ bones: [{ name: 'センター', frame: 4 }], morphs: [{ name: 'あ', frame: 0, weight: 0 }, { name: 'あ', frame: 4, weight: 1 }, { name: 'まばたき', frame: 2, weight: 1 }, { name: '謎', frame: 0, weight: 1 }] })), REST);
  assert.equal(r.expressions.aa[4], 1);
  assert.ok(Math.abs(r.expressions.aa[2] - 0.5) < 1e-6);
  assert.equal(r.expressions.blink[3], 1);
  assert.deepEqual(r.droppedMorphs, ['謎']);
});
