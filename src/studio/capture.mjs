// Capture de pose depuis une webcam, une vidéo ou une image (MediaPipe Pose).
//
// Les points 3D « monde » de MediaPipe (mètres, origine entre les hanches,
// x vers la droite de l'image, y vers le bas, z qui s'éloigne de la caméra)
// sont convertis dans le repère canonique (x' = x, y' = -y, z' = -z) : une
// personne face à la caméra a sa gauche en +X, comme le personnage.
// On en déduit la direction de chaque segment, puis la rotation de l'os.
import * as THREE from 'three';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { aim, util } from './rig.mjs';

const L = { nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lPinky: 17, rPinky: 18, lIndex: 19, rIndex: 20,
  lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnk: 27, rAnk: 28, lHeel: 29, rHeel: 30, lToe: 31, rToe: 32 };

export const PARTS = { torso: 'Torse', head: 'Tête', arms: 'Bras', hands: 'Poignets', legs: 'Jambes' };
const PART_BONES = {
  torso: ['hips', 'spine', 'chest', 'upperChest'],
  head: ['neck', 'head'],
  arms: ['leftUpperArm', 'leftLowerArm', 'rightUpperArm', 'rightLowerArm'],
  hands: ['leftHand', 'rightHand'],
  legs: ['leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot'],
};

export class PoseDetector {
  constructor() { this.lm = null; this.mode = null; this.history = []; }

  async init(wasmBase, modelBuffer) {
    const fileset = await FilesetResolver.forVisionTasks(wasmBase);
    const make = delegate => PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: modelBuffer, delegate },
      runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { this.lm = await make('GPU'); } catch { this.lm = await make('CPU'); }
    this.mode = 'VIDEO';
    this.ts = 0;
  }

  async #setMode(mode) {
    if (this.mode !== mode) { await this.lm.setOptions({ runningMode: mode }); this.mode = mode; }
  }

  // Vidéo ou webcam : horodatage strictement croissant.
  async detectVideo(el) {
    await this.#setMode('VIDEO');
    this.ts = Math.max(this.ts + 1, Math.round(performance.now()));
    return this.#keep(this.lm.detectForVideo(el, this.ts));
  }

  async detectImage(el) {
    await this.#setMode('IMAGE');
    this.history = [];
    return this.#keep(this.lm.detect(el));
  }

  #keep(res) {
    const world = res.worldLandmarks?.[0], image = res.landmarks?.[0];
    if (!world) return null;
    this.history.push(world);
    if (this.history.length > 6) this.history.shift();
    return { world, image };
  }

  // Moyenne des dernières détections (lisse le tremblement).
  averaged(n = 5) {
    const h = this.history.slice(-n);
    if (!h.length) return null;
    return h[0].map((_, i) => {
      const acc = { x: 0, y: 0, z: 0, visibility: 0 };
      for (const f of h) { acc.x += f[i].x; acc.y += f[i].y; acc.z += f[i].z; acc.visibility += f[i].visibility ?? 1; }
      return { x: acc.x / h.length, y: acc.y / h.length, z: acc.z / h.length, visibility: acc.visibility / h.length };
    });
  }
}

// Points MediaPipe -> pose FK. `parts` : liste de clés de PARTS.
// Les rotations locales sont calculées sur la pose capturée complète, puis
// seules celles des parties choisies sont copiées dans `fk`.
// swapSides : échange seulement les étiquettes gauche / droite (MediaPipe les
// confond parfois quand la personne tourne le dos) ; flipDepth : inverse la
// profondeur (personne vue de dos prise pour une personne de face).
export function poseFromLandmarks(rig, fk, world, { parts = Object.keys(PARTS), mirror = false, swapSides = false, flipDepth = false } = {}) {
  const swap = i => {
    if (mirror === swapSides) return i;
    const name = Object.entries(L).find(([, v]) => v === i)?.[0];
    if (!name || name === 'nose') return i;
    const other = name[0] === 'l' ? 'r' + name.slice(1) : 'l' + name.slice(1);
    return L[other];
  };
  const P = i => { const w = world[swap(i)]; return new THREE.Vector3(mirror ? -w.x : w.x, -w.y, flipDepth ? w.z : -w.z); };
  const mid = (a, b) => P(a).add(P(b)).multiplyScalar(0.5);
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  const W = {};

  const hipsAcross = P(L.lHip).sub(P(L.rHip));
  const torsoUp = mid(L.lSh, L.rSh).sub(mid(L.lHip, L.rHip));
  // Les hanches prennent un peu de l'inclinaison du torse, le dos fait le reste.
  W.hips = aim(X, Y, hipsAcross, Y.clone().lerp(torsoUp.clone().normalize(), 0.3));
  const chestW = aim(X, Y, P(L.lSh).sub(P(L.rSh)), torsoUp);
  const spine = rig.spine;
  const rel = W.hips.clone().invert().multiply(chestW);
  spine.forEach((b, i) => { W[b] = W.hips.clone().multiply(util.qpow(rel, (i + 1) / spine.length)); });
  const top = spine.length ? W[spine.at(-1)] : W.hips;

  // Tête : axe des oreilles et direction du nez (le nez est un peu plus bas que les oreilles au repos).
  const ears = P(L.lEar).sub(P(L.rEar));
  const fwd = P(L.nose).sub(mid(L.lEar, L.rEar));
  const headW = aim(X, new THREE.Vector3(0, -0.35, 1), ears, fwd);
  const headRel = top.clone().invert().multiply(headW);
  if (rig.neck.length === 2) { W.neck = top.clone().multiply(util.qpow(headRel, 0.4)); W.head = headW; }
  else if (rig.neck.length === 1) W[rig.neck[0]] = headW;

  const limb = (root, mid_, end, a, b, c, rest, refW) => {
    if (!rig.has.has(root) || !rig.has.has(mid_)) return;
    const A = P(a), B = P(b), C = P(c);
    const d = C.clone().sub(A).normalize();
    let n = B.clone().sub(A); n.addScaledVector(d, -n.dot(d));
    if (n.length() < 0.015) n = rest.clone().applyQuaternion(refW);
    n.normalize();
    W[root] = aim(rig.offset[mid_], rest, B.clone().sub(A), n);
    if (rig.has.has(end)) W[mid_] = aim(rig.offset[end], rest, C.clone().sub(B), n);
  };
  for (const s of ['left', 'right']) {
    const k = s[0];
    limb(`${s}UpperArm`, `${s}LowerArm`, `${s}Hand`, L[`${k}Sh`], L[`${k}El`], L[`${k}Wr`], new THREE.Vector3(0, 0, -1), top);
    limb(`${s}UpperLeg`, `${s}LowerLeg`, `${s}Foot`, L[`${k}Hip`], L[`${k}Knee`], L[`${k}Ank`], new THREE.Vector3(0, 0, 1), W.hips);
    // Poignet : du poignet vers le milieu index / auriculaire ; l'auriculaire -> index donne la torsion.
    const hand = `${s}Hand`;
    if (rig.has.has(hand)) {
      const fingersMid = mid(L[`${k}Index`], L[`${k}Pinky`]);
      const dir = fingersMid.sub(P(L[`${k}Wr`]));
      const across = P(L[`${k}Index`]).sub(P(L[`${k}Pinky`]));
      const restDir = rig.has.has(`${s}MiddleProximal`) ? rig.offset[`${s}MiddleProximal`] : (s === 'left' ? X : X.clone().negate());
      W[hand] = aim(restDir, Z, dir, across);
    }
    const foot = `${s}Foot`;
    if (rig.has.has(foot)) {
      const heelToe = P(L[`${k}Toe`]).sub(P(L[`${k}Heel`]));
      W[foot] = aim(Z, X, heelToe, hipsAcross);
    }
  }

  const captured = rig.setWorldRotations(rig.restFk(), W);
  const out = { hp: fk.hp.slice(), r: { ...fk.r } };
  for (const p of parts) for (const b of PART_BONES[p] ?? []) if (captured.r[b]) out.r[b] = captured.r[b];
  if (parts.includes('torso') && rig.spine.length === 0 && captured.r.hips) out.r.hips = captured.r.hips;
  return out;
}

// Écart angulaire total entre deux poses FK (os du corps).
export function poseDistance(rig, a, b) {
  let d = 0;
  for (const bone of rig.order) {
    if (!a.r?.[bone] && !b.r?.[bone]) continue;
    d += util.qa(a.r?.[bone]).angleTo(util.qa(b.r?.[bone]));
  }
  return d;
}

// Dessin des points sur l'aperçu vidéo.
const LINKS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [28, 30], [30, 32], [15, 19], [16, 20], [0, 7], [0, 8]];
export function drawLandmarks(ctx, image, w, h) {
  ctx.clearRect(0, 0, w, h);
  if (!image) return;
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#7fd4ff';
  for (const [a, b] of LINKS) {
    const p = image[a], q = image[b];
    if ((p.visibility ?? 1) < 0.3 || (q.visibility ?? 1) < 0.3) continue;
    ctx.beginPath(); ctx.moveTo(p.x * w, p.y * h); ctx.lineTo(q.x * w, q.y * h); ctx.stroke();
  }
  ctx.fillStyle = '#ffb347';
  for (const p of image) { if ((p.visibility ?? 1) < 0.3) continue; ctx.beginPath(); ctx.arc(p.x * w, p.y * h, 3.5, 0, Math.PI * 2); ctx.fill(); }
}
