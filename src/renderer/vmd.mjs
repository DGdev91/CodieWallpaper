// Import des mouvements MikuMikuDance (.vmd) : conversion en animation VRM.
//
// Adapté de vrm-viewer-app/scripts/pmx2vrm/vmd2vrma.mjs, mais sans modèle PMX
// de référence : le squelette MMD « standard » est décrit ici, et les
// positions (hanches, jambes pour l'IK) sont prises sur le VRM cible.
//
//  1. Chaque os clé reçoit sa valeur VMD, interpolée par courbe de Bézier
//     canal par canal (X, Y, Z, rotation), à 30 images/s.
//  2. Cinématique directe MMD : un os MMD n'a pas d'orientation propre, sa
//     rotation monde est le produit des rotations locales de ses parents.
//     Héritages courants : 肩C annule 肩P, 腰キャンセル annule 腰 pour les jambes.
//     Les os de torsion (腕捩, 手捩) sont ainsi repliés dans l'avant-bras et la main.
//  3. Chaque os humanoïde VRM prend la rotation monde de son os MMD, passée
//     dans le repère VRM (miroir en z) et corrigée de la pose de repos :
//     les bras MMD sont en pose A (≈ 40° vers le bas), ceux du VRM en pose T.
//     R = W_mmd · A, puis local = R_parent⁻¹ · R.
//  4. Jambes : IK MMD (足ＩＫ, つま先ＩＫ) résolue analytiquement sur les
//     longueurs du VRM ; translation des hanches (センター, グルーブ…) mise à
//     l'échelle par la longueur de jambe.
//  5. Expressions : あいうえお, clignements et quelques émotions vers les
//     préréglages VRM.
//
// Repère VRMA (VRM 1) : droitier, Y vers le haut, personnage tourné vers +Z,
// sa gauche en +X. MMD : gaucher, personnage tourné vers -Z.

import * as THREE from 'three';
import { VRMAnimation, createVRMAnimationClip } from '@pixiv/three-vrm-animation';

export const VMD_FPS = 30;
const MMD_LEG = 10.4;   // longueur de jambe d'un modèle MMD type (足 → 足首), en unités MMD
const nf = s => s.normalize('NFKC');

// ---- Lecture ---------------------------------------------------------------
export function parseVmd(input) {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let sjis;
  try { sjis = new TextDecoder('shift_jis'); } catch { sjis = new TextDecoder(); }
  const name = (o, len) => { let e = o; while (e < o + len && u8[e] !== 0) e++; return nf(sjis.decode(u8.subarray(o, e))); };
  const header = String.fromCharCode(...u8.subarray(0, 30)).replace(/\0.*$/s, '');
  if (!/^Vocaloid Motion Data/.test(header)) throw new Error('ce fichier n’est pas un mouvement MMD (.vmd)');
  let o = 30;
  const modelName = name(o, header.includes('0002') ? 20 : 10); o += header.includes('0002') ? 20 : 10;
  const end = () => o + 4 > u8.length;
  const u32 = () => { const v = dv.getUint32(o, true); o += 4; return v; };
  const f32 = () => { const v = dv.getFloat32(o, true); o += 4; return v; };
  const bones = [];
  const nb = u32();
  for (let i = 0; i < nb; i++) {
    const n = name(o, 15); o += 15;
    const frame = u32();
    const pos = [f32(), f32(), f32()];
    const rot = [f32(), f32(), f32(), f32()];
    const ip = u8.subarray(o, o + 64); o += 64;
    const ch = c => [ip[c] / 127, ip[c + 4] / 127, ip[c + 8] / 127, ip[c + 12] / 127];
    bones.push({ name: n, frame, pos, rot, bezier: [ch(0), ch(1), ch(2), ch(3)] });
  }
  const morphs = [];
  if (!end()) { const n = u32(); for (let i = 0; i < n; i++) { const m = name(o, 15); o += 15; morphs.push({ name: m, frame: u32(), weight: f32() }); } }
  if (!end()) { const n = u32(); o += n * 61; }   // caméra
  if (!end()) { const n = u32(); o += n * 28; }   // lumière
  if (!end()) { const n = u32(); o += n * 9; }    // ombre
  const ik = [];
  if (!end()) {
    const n = u32();
    for (let i = 0; i < n && o + 9 <= u8.length; i++) {
      const frame = u32(); o += 1;                // affichage
      const c = u32(); const states = {};
      for (let k = 0; k < c; k++) { const m = name(o, 20); o += 20; states[m] = u8[o++] !== 0; }
      ik.push({ frame, states });
    }
    ik.sort((a, b) => a.frame - b.frame);
  }
  return { modelName, bones, morphs, ik };
}

// ---- Maths (quaternions [x, y, z, w]) ---------------------------------------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mulS = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a); return l > 1e-12 ? mulS(a, 1 / l) : a; };
const I = [0, 0, 0, 1];
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qconj = q => [-q[0], -q[1], -q[2], q[3]];
const qnorm = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
const qrot = (q, v) => { const u = [q[0], q[1], q[2]]; const t = mulS(cross(u, v), 2); return add(add(v, mulS(t, q[3])), cross(u, t)); };
const axisAngle = (ax, a) => { const s = Math.sin(a / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)]; };
const qpow = (q, w) => {
  const qq = q[3] < 0 ? q.map(x => -x) : q;
  const s = Math.sqrt(Math.max(0, 1 - qq[3] * qq[3]));
  if (s < 1e-9) return I;
  return axisAngle([qq[0] / s, qq[1] / s, qq[2] / s], 2 * Math.acos(Math.min(1, qq[3])) * w);
};
const qFromTo = (a, b) => {   // rotation minimale de la direction a vers b
  const d = dot(a, b);
  if (d < -0.999999) { let ax = cross([1, 0, 0], a); if (len(ax) < 1e-6) ax = cross([0, 1, 0], a); return axisAngle(norm(ax), Math.PI); }
  const c = cross(a, b);
  return qnorm([c[0], c[1], c[2], 1 + d]);
};
// Quaternion depuis une base orthonormée (colonnes x, y, z).
function qFromBasis(x, y, z) {
  const [m00, m10, m20] = x, [m01, m11, m21] = y, [m02, m12, m22] = z;
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]; }
  return qnorm(q);
}
function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; let bb = b;
  if (d < 0) { d = -d; bb = b.map(x => -x); }
  if (d > 0.9995) return qnorm(a.map((x, i) => x + (bb[i] - x) * t));
  const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return a.map((x, i) => x * wa + bb[i] * wb);
}
function bezierY([x1, y1, x2, y2], x) {
  if (x1 === y1 && x2 === y2) return x;
  let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 30; i++) {
    const bx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
    if (Math.abs(bx - x) < 1e-6) break;
    if (bx < x) lo = t; else hi = t;
    t = (lo + hi) / 2;
  }
  return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
}
// MMD → VRMA : miroir en z.
const toVrmQ = q => [-q[0], -q[1], q[2], q[3]];
const toVrmP = p => [p[0], p[1], -p[2]];

// ---- Squelettes --------------------------------------------------------------
// Os MMD utiles et leur parent (noms normalisés NFKC : ＩＫ → IK, ０ → 0).
const MMD_PARENT = { 全ての親: null, センター: '全ての親', グルーブ: 'センター', 腰: 'グルーブ', 上半身: '腰', 上半身2: '上半身', 上半身3: '上半身2', 首: '上半身3', 頭: '首', 下半身: '腰' };
const FINGER_MMD = { 親指: 'Thumb', 人指: 'Index', 中指: 'Middle', 薬指: 'Ring', 小指: 'Little' };
const FINGER_SEG = { Thumb: ['Metacarpal', 'Proximal', 'Distal'], Index: ['Proximal', 'Intermediate', 'Distal'] };
const HUMAN_DRIVER = { hips: '下半身', spine: '上半身', chest: '上半身2', upperChest: '上半身3', neck: '首', head: '頭' };
for (const [lr, side] of [['左', 'left'], ['右', 'right']]) {
  Object.assign(MMD_PARENT, {
    [`${lr}肩P`]: '上半身3', [`${lr}肩`]: `${lr}肩P`, [`${lr}肩C`]: `${lr}肩`, [`${lr}腕`]: `${lr}肩C`, [`${lr}腕捩`]: `${lr}腕`,
    [`${lr}ひじ`]: `${lr}腕捩`, [`${lr}手捩`]: `${lr}ひじ`, [`${lr}手首`]: `${lr}手捩`,
    [`腰キャンセル${lr}`]: '下半身', [`${lr}足`]: `腰キャンセル${lr}`, [`${lr}ひざ`]: `${lr}足`, [`${lr}足首`]: `${lr}ひざ`, [`${lr}足先EX`]: `${lr}足首`,
  });
  Object.assign(HUMAN_DRIVER, {
    [`${side}Shoulder`]: `${lr}肩`, [`${side}UpperArm`]: `${lr}腕`, [`${side}LowerArm`]: `${lr}ひじ`, [`${side}Hand`]: `${lr}手首`,
    [`${side}UpperLeg`]: `${lr}足`, [`${side}LowerLeg`]: `${lr}ひざ`, [`${side}Foot`]: `${lr}足首`, [`${side}Toes`]: `${lr}足先EX`,
  });
  for (const [jp, f] of Object.entries(FINGER_MMD)) {
    const segs = FINGER_SEG[f] ?? FINGER_SEG.Index;
    const first = f === 'Thumb' ? 0 : 1;
    segs.forEach((seg, i) => {
      const n = `${lr}${jp}${first + i}`;
      MMD_PARENT[n] = i === 0 ? `${lr}手首` : `${lr}${jp}${first + i - 1}`;
      HUMAN_DRIVER[`${side}${f}${seg}`] = n;
    });
  }
}
// Héritage de rotation (付与) : os → [source, poids].
const GRANT = { 左肩C: ['左肩P', -1], 右肩C: ['右肩P', -1], 腰キャンセル左: ['腰', -1], 腰キャンセル右: ['腰', -1] };

// Hiérarchie humanoïde VRM (le parent présent le plus proche est utilisé).
const HUMAN_PARENT = { hips: null, spine: 'hips', chest: 'spine', upperChest: 'chest', neck: 'upperChest', head: 'neck' };
for (const side of ['left', 'right']) {
  Object.assign(HUMAN_PARENT, {
    [`${side}Shoulder`]: 'upperChest', [`${side}UpperArm`]: `${side}Shoulder`, [`${side}LowerArm`]: `${side}UpperArm`, [`${side}Hand`]: `${side}LowerArm`,
    [`${side}UpperLeg`]: 'hips', [`${side}LowerLeg`]: `${side}UpperLeg`, [`${side}Foot`]: `${side}LowerLeg`, [`${side}Toes`]: `${side}Foot`,
  });
  for (const f of Object.values(FINGER_MMD)) {
    const segs = FINGER_SEG[f] ?? FINGER_SEG.Index;
    segs.forEach((seg, i) => { HUMAN_PARENT[`${side}${f}${seg}`] = i === 0 ? `${side}Hand` : `${side}${f}${segs[i - 1]}`; });
  }
}
export const HUMAN_BONES = Object.keys(HUMAN_PARENT);

// Morphes MMD → préréglages VRM : [préréglage, poids].
const MORPHS = {
  あ: [['aa', 1]], い: [['ih', 1]], う: [['ou', 1]], え: [['ee', 1]], お: [['oh', 1]],
  ワ: [['aa', 0.8], ['ih', 0.3]], '∧': [['ou', 0.4]],
  まばたき: [['blink', 1]], 笑い: [['blink', 0.8], ['happy', 0.4]],
  ウィンク: [['blinkLeft', 1]], ウィンク2: [['blinkLeft', 1]], ウィンク右: [['blinkRight', 1]], ウィンク2右: [['blinkRight', 1]],
  にこり: [['happy', 0.6]], 怒り: [['angry', 0.7]], 困る: [['sad', 0.7]], びっくり: [['surprised', 0.8]], なごみ: [['relaxed', 1]],
};

// ---- Conversion --------------------------------------------------------------
// rest : { os humanoïde VRM: [x, y, z] } positions monde de repos, repère VRMA, en mètres.
// Renvoie les pistes VRMA échantillonnées à 30 images/s.
export function convertVmd(vmd, rest, { armAngle = 40, foreAngle = 38, legIK = true, mmdLeg = MMD_LEG } = {}) {
  const has = b => !!rest[b];
  const hparent = b => { let p = HUMAN_PARENT[b]; while (p && !has(p)) p = HUMAN_PARENT[p]; return p ?? null; };
  const bones = HUMAN_BONES.filter(has);

  // Clés par os.
  const keys = new Map(); const unknown = new Set();
  for (const k of vmd.bones) {
    if (!(k.name in MMD_PARENT) && !/^[左右](足IK|つま先IK|足IK親)$/.test(k.name)) { unknown.add(k.name); continue; }
    if (!keys.has(k.name)) keys.set(k.name, []);
    keys.get(k.name).push(k);
  }
  for (const ks of keys.values()) ks.sort((a, b) => a.frame - b.frame);
  const lastBone = vmd.bones.reduce((m, k) => Math.max(m, k.frame), 0);
  const sample = (n, f) => {
    const ks = keys.get(n);
    if (!ks) return null;
    if (f <= ks[0].frame) return { t: ks[0].pos, q: qnorm(ks[0].rot) };
    const last = ks[ks.length - 1];
    if (f >= last.frame) return { t: last.pos, q: qnorm(last.rot) };
    let lo = 0, hi = ks.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ks[m].frame <= f) lo = m; else hi = m; }
    const a = ks[lo], b = ks[hi], s = (f - a.frame) / (b.frame - a.frame), bz = b.bezier;
    return { t: [0, 1, 2].map(i => a.pos[i] + (b.pos[i] - a.pos[i]) * bezierY(bz[i], s)), q: qnorm(slerp(a.rot, b.rot, bezierY(bz[3], s))) };
  };
  const ikOn = (side, f) => {
    if (!legIK) return false;
    let st = true;
    for (const e of vmd.ik) { if (e.frame > f) break; const v = e.states[`${side}足IK`]; if (v !== undefined) st = v; }
    return st;
  };

  // Pose de repos : correction pose A → pose T des bras.
  const deg = Math.PI / 180;
  const restA = {};
  for (const [side, sg] of [['left', -1], ['right', 1]]) {
    const up = axisAngle([0, 0, 1], sg * armAngle * deg), fore = axisAngle([0, 0, 1], sg * foreAngle * deg);
    restA[`${side}UpperArm`] = up;
    for (const b of HUMAN_BONES) if (b.startsWith(side) && (b.endsWith('LowerArm') || b.endsWith('Hand') || /(Thumb|Index|Middle|Ring|Little)/.test(b))) restA[b] = fore;
  }

  // Échelle : longueur de jambe du VRM / longueur MMD type.
  const legL = rest.leftUpperLeg && rest.leftFoot ? len(sub(rest.leftUpperLeg, rest.leftFoot)) : 0.8;
  const s = legL / mmdLeg;
  const hipsRest = rest.hips;
  // Pivots MMD (unités MMD) déduits du VRM.
  const hipsM = mulS(toVrmP(hipsRest), 1 / s);
  const PIV = { 全ての親: [0, 0, 0], センター: [0, hipsM[1] * 0.75, hipsM[2]], グルーブ: [0, hipsM[1] * 0.75, hipsM[2]], 腰: hipsM };

  const frames = lastBone + 1;
  const tracks = Object.fromEntries(bones.map(b => [b, new Float32Array(frames * 4)]));
  const hipsT = new Float32Array(frames * 3);
  const W = {};      // rotations monde MMD
  const L = {};      // rotations locales MMD

  for (let f = 0; f < frames; f++) {
    const T = {};
    for (const n of Object.keys(MMD_PARENT)) { const v = sample(n, f); L[n] = v ? v.q : I; T[n] = v ? v.t : [0, 0, 0]; }
    for (const [n, [src, w]] of Object.entries(GRANT)) L[n] = qmul(qpow(L[src], w), L[n]);
    for (const n of Object.keys(MMD_PARENT)) { const p = MMD_PARENT[n]; W[n] = p ? qmul(W[p], L[n]) : L[n]; }

    // Position des hanches : chaîne 全ての親 → センター → グルーブ → 腰 (unités MMD).
    let P = [0, 0, 0], Q = I, prev = [0, 0, 0];
    for (const n of ['全ての親', 'センター', 'グルーブ', '腰']) {
      P = add(P, qrot(Q, add(sub(PIV[n], prev), T[n])));
      Q = qmul(Q, L[n]); prev = PIV[n];
    }
    const rootM = { p: T['全ての親'], q: L['全ての親'] };
    const hipsW = add(P, qrot(Q, sub(hipsM, prev)));
    const hipsPos = mulS(toVrmP(hipsW), s);

    // Rotations monde VRMA.
    const R = {};
    for (const b of bones) {
      const drv = HUMAN_DRIVER[b];
      let w = W[drv];
      if (/Toes$/.test(b) && !keys.has(drv)) w = W[HUMAN_DRIVER[b.replace('Toes', 'Foot')]];
      R[b] = restA[b] ? qmul(toVrmQ(w), restA[b]) : toVrmQ(w);
    }

    // IK des jambes.
    for (const [lr, side] of [['左', 'left'], ['右', 'right']]) {
      const ul = `${side}UpperLeg`, ll = `${side}LowerLeg`, ft = `${side}Foot`, to = `${side}Toes`;
      if (!has(ul) || !has(ll) || !has(ft) || !ikOn(lr, f)) continue;
      // Cible : 全ての親 → 足IK親 → 足IK, pivots sur la cheville du VRM.
      const ankleM = mulS(toVrmP(rest[ft]), 1 / s);
      const parentIK = sample(`${lr}足IK親`, f) ?? { t: [0, 0, 0], q: I };
      const ik = sample(`${lr}足IK`, f) ?? { t: [0, 0, 0], q: I };
      const pivP = [ankleM[0], 0, ankleM[2]];
      let p = add(rootM.p, qrot(rootM.q, add(pivP, parentIK.t)));
      let q = qmul(rootM.q, parentIK.q);
      p = add(p, qrot(q, add(sub(ankleM, pivP), ik.t)));
      q = qmul(q, ik.q);
      const target = mulS(toVrmP(p), s);
      const footQ = toVrmQ(q);

      const hipJoint = add(hipsPos, qrot(R.hips, sub(rest[ul], hipsRest)));
      const a = len(sub(rest[ll], rest[ul])), bl = len(sub(rest[ft], rest[ll]));
      let dv = sub(target, hipJoint); let d = len(dv);
      const dir = d > 1e-6 ? mulS(dv, 1 / d) : [0, -1, 0];
      d = Math.min(Math.max(d, Math.abs(a - bl) + 1e-6), a + bl - 1e-6);
      // Comme le CCD de MMD part de la rotation clé de 足, l'avant de la cuisse
      // en FK (bassin, 腰キャンセル, 足) donne la direction du genou.
      let pole = qrot(R[ul], [0, 0, 1]);
      pole = sub(pole, mulS(dir, dot(pole, dir)));
      if (len(pole) < 1e-6) pole = sub([0, 0, 1], mulS(dir, dir[2]));
      pole = norm(pole);
      const cosA = Math.min(1, Math.max(-1, (a * a + d * d - bl * bl) / (2 * a * d)));
      const sinA = Math.sqrt(1 - cosA * cosA);
      const knee = add(hipJoint, mulS(add(mulS(dir, cosA), mulS(pole, sinA)), a));
      const foot = add(hipJoint, mulS(dir, d));
      // Cuisse : -Y vers le genou, +Z vers l'avant.
      const y1 = norm(sub(hipJoint, knee));
      let z1 = sub(pole, mulS(y1, dot(pole, y1))); z1 = len(z1) > 1e-6 ? norm(z1) : [0, 0, 1];
      const x1 = cross(y1, z1);
      // Compense la direction de repos de la cuisse (pas tout à fait verticale).
      const restThigh = norm(sub(rest[ul], rest[ll]));
      R[ul] = qmul(qFromBasis(x1, y1, z1), qconj(qFromTo([0, 1, 0], restThigh)));
      // Tibia : charnière autour du même axe X.
      const y2 = norm(sub(knee, foot));
      const z2 = cross(x1, y2);
      const restShin = norm(sub(rest[ll], rest[ft]));
      R[ll] = qmul(qFromBasis(x1, y2, z2), qconj(qFromTo([0, 1, 0], restShin)));
      // Pied : orientation de 足IK, réorientée vers つま先IK si elle est déplacée.
      let fq = footQ;
      const toe = sample(`${lr}つま先IK`, f);
      if (toe && len(toe.t) > 1e-4) {
        const toeRestM = has(to) ? mulS(toVrmP(sub(rest[to], rest[ft])), 1 / s) : [0, -0.6, -1.2];
        const d0 = qrot(q, toeRestM), d1 = qrot(q, add(toeRestM, toe.t));
        fq = qmul(toVrmQ(qFromTo(norm(d0), norm(d1))), footQ);
      }
      R[ft] = fq;
      if (has(to)) R[to] = qmul(fq, toVrmQ(L[`${lr}足先EX`]));
    }

    // Locales, sans saut de signe entre deux images.
    for (const b of bones) {
      const p = hparent(b);
      let lq = qnorm(p ? qmul(qconj(R[p]), R[b]) : R[b]);
      const tr = tracks[b];
      if (f > 0 && tr[(f - 1) * 4] * lq[0] + tr[(f - 1) * 4 + 1] * lq[1] + tr[(f - 1) * 4 + 2] * lq[2] + tr[(f - 1) * 4 + 3] * lq[3] < 0) lq = lq.map(x => -x);
      tr.set(lq, f * 4);
    }
    hipsT.set(hipsPos, f * 3);
  }

  // Expressions.
  const mk = new Map(); const dropped = new Set();
  for (const k of vmd.morphs) {
    if (!MORPHS[k.name]) { dropped.add(k.name); continue; }
    if (!mk.has(k.name)) mk.set(k.name, []);
    mk.get(k.name).push(k);
  }
  const expressions = {};
  for (const [n, ks] of mk) {
    ks.sort((a, b) => a.frame - b.frame);
    for (const [preset, w] of MORPHS[n]) {
      const arr = expressions[preset] ??= new Float32Array(frames);
      let j = 0;
      for (let f = 0; f < frames; f++) {
        while (j < ks.length - 1 && ks[j + 1].frame <= f) j++;
        const a = ks[j], b = ks[Math.min(j + 1, ks.length - 1)];
        const v = f <= a.frame || b === a ? a.weight : a.weight + (b.weight - a.weight) * (f - a.frame) / (b.frame - a.frame);
        arr[f] = Math.min(1, arr[f] + v * w);
      }
    }
  }
  return { fps: VMD_FPS, frames, duration: Math.max(1, frames - 1) / VMD_FPS, rotations: tracks, hips: hipsT, hipsRest, expressions, unknownBones: [...unknown], droppedMorphs: [...dropped] };
}

// ---- Liaison three-vrm -------------------------------------------------------
// Positions monde de repos du VRM (pose T normalisée), repère VRMA.
export function restFromVrm(vrm) {
  const h = vrm.humanoid;
  const saved = h.getNormalizedPose();
  h.resetNormalizedPose();
  vrm.scene.updateMatrixWorld(true);
  const v0 = vrm.meta?.metaVersion === '0';
  const rest = {};
  const v = new THREE.Vector3();
  for (const b of HUMAN_BONES) {
    const node = h.getNormalizedBoneNode(b);
    if (!node) continue;
    node.getWorldPosition(v); vrm.scene.worldToLocal(v);
    rest[b] = v0 ? [-v.x, v.y, -v.z] : [v.x, v.y, v.z];
  }
  h.setNormalizedPose(saved);
  vrm.scene.updateMatrixWorld(true);
  return rest;
}

export function vmdToClip(buffer, vrm, name = 'vmd', opts = {}) {
  const vmd = parseVmd(buffer);
  if (!vmd.bones.length) throw new Error('ce fichier .vmd ne contient aucun mouvement d’os (caméra ou expressions seules ?)');
  const r = convertVmd(vmd, restFromVrm(vrm), opts);
  const times = Float32Array.from({ length: r.frames }, (_, f) => f / r.fps);
  const va = new VRMAnimation();
  va.duration = times[times.length - 1] || 1 / r.fps;
  va.restHipsPosition = new THREE.Vector3(...r.hipsRest);
  for (const [b, values] of Object.entries(r.rotations)) va.humanoidTracks.rotation.set(b, new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times, values));
  va.humanoidTracks.translation.set('hips', new THREE.VectorKeyframeTrack('hips.position', times, r.hips));
  for (const [e, values] of Object.entries(r.expressions)) va.expressionTracks.preset.set(e, new THREE.NumberKeyframeTrack(`${e}.weight`, times, values));
  const clip = createVRMAnimationClip(va, vrm);
  clip.name = name;
  clip.userData = { unknownBones: r.unknownBones, droppedMorphs: r.droppedMorphs };
  return clip;
}
