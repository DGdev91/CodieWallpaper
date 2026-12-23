// Moteur d'animation du personnage : une boucle de repos permanente et des
// variantes (regarder autour, s'étirer, saluer…) choisies au hasard, avec
// des fondus enchaînés. Les clips viennent de deux sources :
//  - des poses-clés intégrées, écrites sur le squelette VRM normalisé ;
//  - des fichiers déposés par l'utilisateur : .vrma (VRM Animation), .fbx (Mixamo)
//    et .vmd (MikuMikuDance, converti par vmd.mjs).
//
// Repère du squelette normalisé (VRM 1, modèle tourné vers +Z, pose en T) :
// la gauche du personnage est +X. Bras gauche baissé : leftUpperArm.z < 0 ;
// bras droit baissé : rightUpperArm.z > 0. Tête vers le bas : head.x > 0.
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { vmdToClip } from './vmd.mjs';
import { VRMAnimationLoaderPlugin, createVRMAnimationClip } from '@pixiv/three-vrm-animation';

// ---- Pose de repos ----------------------------------------------------------
const REST = {
  hips: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], upperChest: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0],
  leftShoulder: [0, 0, 0], rightShoulder: [0, 0, 0],
  leftUpperArm: [0.05, 0, -1.22], rightUpperArm: [0.05, 0, 1.22],
  leftLowerArm: [0, -0.28, 0], rightLowerArm: [0, 0.28, 0],
  leftHand: [0, 0, -0.1], rightHand: [0, 0, 0.1],
  leftUpperLeg: [0, 0, 0], rightUpperLeg: [0, 0, 0], leftLowerLeg: [0, 0, 0], rightLowerLeg: [0, 0, 0],
};
const BONES = Object.keys(REST);

// Une variante : durée, poids de tirage, et pour chaque os une liste de
// [temps, dx, dy, dz] (décalage par rapport au repos, en radians). Les os
// absents restent au repos. `face` anime des expressions : [temps, valeur].
const IDLE_LOOP = {
  duration: 6,
  bones: {
    hips: [[0, 0, 0, 0], [3, 0, 0.03, 0.015], [6, 0, 0, 0]],
    spine: [[0, 0, 0, 0], [1.5, 0.015, 0, -0.01], [3, 0, -0.02, -0.012], [4.5, 0.015, 0, 0], [6, 0, 0, 0]],
    chest: [[0, 0, 0, 0], [1.5, 0.02, 0, 0], [3, 0, 0, 0], [4.5, 0.02, 0, 0], [6, 0, 0, 0]],
    neck: [[0, 0, 0, 0], [3, 0, 0.02, 0.02], [6, 0, 0, 0]],
    head: [[0, 0, 0, 0], [2, 0.02, -0.03, 0], [4, -0.01, 0.03, 0.02], [6, 0, 0, 0]],
    leftUpperArm: [[0, 0, 0, 0], [1.5, 0, 0, 0.025], [3, 0, 0, 0], [4.5, 0, 0, 0.025], [6, 0, 0, 0]],
    rightUpperArm: [[0, 0, 0, 0], [1.5, 0, 0, -0.025], [3, 0, 0, 0], [4.5, 0, 0, -0.025], [6, 0, 0, 0]],
    leftLowerArm: [[0, 0, 0, 0], [3, 0, -0.05, 0], [6, 0, 0, 0]],
    rightLowerArm: [[0, 0, 0, 0], [3, 0, 0.05, 0], [6, 0, 0, 0]],
  },
};

export const VARIANTS = {
  lookAround: {
    label: 'Regarder autour', duration: 6.5, weight: 3,
    bones: {
      neck: [[0, 0, 0, 0], [1.2, 0, 0.18, 0], [2.6, 0, 0.18, 0], [3.8, 0, -0.2, 0], [5.2, 0, -0.2, 0], [6.5, 0, 0, 0]],
      head: [[0, 0, 0, 0], [1.2, 0.05, 0.32, 0.04], [2.6, 0.08, 0.3, 0.04], [3.8, 0.02, -0.35, -0.03], [5.2, 0.04, -0.33, -0.03], [6.5, 0, 0, 0]],
      spine: [[0, 0, 0, 0], [1.4, 0, 0.08, 0], [3.8, 0, -0.08, 0], [6.5, 0, 0, 0]],
    },
  },
  headTilt: {
    label: 'Pencher la tête', duration: 5, weight: 3,
    bones: {
      neck: [[0, 0, 0, 0], [1, 0, 0, 0.12], [3.8, 0, 0, 0.12], [5, 0, 0, 0]],
      head: [[0, 0, 0, 0], [1, -0.04, 0.08, 0.2], [3.8, -0.04, 0.08, 0.2], [5, 0, 0, 0]],
      spine: [[0, 0, 0, 0], [1.2, 0, 0, -0.03], [3.8, 0, 0, -0.03], [5, 0, 0, 0]],
    },
    face: { happy: [[0, 0], [1, 0.55], [3.8, 0.55], [5, 0]] },
  },
  stretch: {
    label: 'S’étirer', duration: 6, weight: 1.5,
    bones: {
      leftUpperArm: [[0, 0, 0, 0], [1.6, -0.1, 0, 2.1], [3.4, -0.1, 0, 2.2], [5, 0, 0, 0]],
      rightUpperArm: [[0, 0, 0, 0], [1.6, -0.1, 0, -2.1], [3.4, -0.1, 0, -2.2], [5, 0, 0, 0]],
      leftLowerArm: [[0, 0, 0, 0], [1.6, 0, 0.28, 0.3], [3.4, 0, 0.28, 0.3], [5, 0, 0, 0]],
      rightLowerArm: [[0, 0, 0, 0], [1.6, 0, -0.28, -0.3], [3.4, 0, -0.28, -0.3], [5, 0, 0, 0]],
      chest: [[0, 0, 0, 0], [1.8, -0.12, 0, 0], [3.4, -0.14, 0, 0], [5, 0, 0, 0]],
      head: [[0, 0, 0, 0], [1.8, -0.18, 0, 0], [3.4, -0.2, 0, 0], [5, 0, 0, 0], [6, 0, 0, 0]],
      spine: [[0, 0, 0, 0], [2.6, 0, 0, 0.06], [3.4, 0, 0, -0.06], [5, 0, 0, 0]],
    },
    face: { relaxed: [[0, 0], [1.8, 0.8], [3.4, 0.8], [5, 0]] },
    closeEyes: [[1.8, 3.4]],
  },
  handsBehindBack: {
    label: 'Mains dans le dos', duration: 8, weight: 2,
    bones: {
      leftUpperArm: [[0, 0, 0, 0], [1.2, 0.45, 0.1, 0.02], [6.8, 0.45, 0.1, 0.02], [8, 0, 0, 0]],
      rightUpperArm: [[0, 0, 0, 0], [1.2, 0.45, -0.1, -0.02], [6.8, 0.45, -0.1, -0.02], [8, 0, 0, 0]],
      leftLowerArm: [[0, 0, 0, 0], [1.2, 0, 0.75, 0], [6.8, 0, 0.75, 0], [8, 0, 0, 0]],
      rightLowerArm: [[0, 0, 0, 0], [1.2, 0, -0.75, 0], [6.8, 0, -0.75, 0], [8, 0, 0, 0]],
      chest: [[0, 0, 0, 0], [1.2, -0.05, 0, 0], [6.8, -0.05, 0, 0], [8, 0, 0, 0]],
      spine: [[0, 0, 0, 0], [2.5, 0, 0.06, 0.03], [4.5, 0, -0.06, -0.03], [6.5, 0, 0.04, 0.02], [8, 0, 0, 0]],
      head: [[0, 0, 0, 0], [2.5, -0.04, -0.08, 0.06], [4.5, -0.04, 0.08, -0.06], [6.5, 0, 0, 0], [8, 0, 0, 0]],
    },
    face: { happy: [[0, 0], [2, 0.3], [6.5, 0.3], [8, 0]] },
  },
  weightShift: {
    label: 'Changer d’appui', duration: 7, weight: 2.5,
    bones: {
      hips: [[0, 0, 0, 0], [1.5, 0, 0.04, 0.06], [5.5, 0, 0.04, 0.06], [7, 0, 0, 0]],
      spine: [[0, 0, 0, 0], [1.5, 0, 0, -0.05], [5.5, 0, 0, -0.05], [7, 0, 0, 0]],
      chest: [[0, 0, 0, 0], [1.5, 0, -0.03, -0.03], [5.5, 0, -0.03, -0.03], [7, 0, 0, 0]],
      leftUpperLeg: [[0, 0, 0, 0], [1.5, 0, 0, -0.06], [5.5, 0, 0, -0.06], [7, 0, 0, 0]],
      rightUpperLeg: [[0, 0, 0, 0], [1.5, -0.1, 0, -0.06], [5.5, -0.1, 0, -0.06], [7, 0, 0, 0]],
      rightLowerLeg: [[0, 0, 0, 0], [1.5, 0.18, 0, 0], [5.5, 0.18, 0, 0], [7, 0, 0, 0]],
      head: [[0, 0, 0, 0], [1.5, 0, 0, 0.06], [5.5, 0, 0, 0.06], [7, 0, 0, 0]],
      leftUpperArm: [[0, 0, 0, 0], [1.5, 0, 0, 0.08], [5.5, 0, 0, 0.08], [7, 0, 0, 0]],
    },
  },
  wave: {
    label: 'Faire coucou', duration: 4.2, weight: 0.6,
    bones: {
      rightUpperArm: [[0, 0, 0, 0], [0.7, -0.15, 0.3, -2.25], [3.4, -0.15, 0.3, -2.25], [4.2, 0, 0, 0]],
      rightLowerArm: [[0, 0, 0, 0], [0.7, 0, -0.2, -0.9], [1.1, 0, -0.2, -0.5], [1.5, 0, -0.2, -0.95], [1.9, 0, -0.2, -0.5], [2.3, 0, -0.2, -0.95], [2.7, 0, -0.2, -0.5], [3.4, 0, -0.2, -0.8], [4.2, 0, 0, 0]],
      rightHand: [[0, 0, 0, 0], [0.7, 0, 0, -0.1], [3.4, 0, 0, -0.1], [4.2, 0, 0, 0]],
      head: [[0, 0, 0, 0], [0.8, -0.03, 0.05, 0.12], [3.4, -0.03, 0.05, 0.12], [4.2, 0, 0, 0]],
      spine: [[0, 0, 0, 0], [0.8, 0, 0, 0.04], [3.4, 0, 0, 0.04], [4.2, 0, 0, 0]],
    },
    face: { happy: [[0, 0], [0.6, 0.85], [3.4, 0.85], [4.2, 0]] },
  },
  yawn: {
    label: 'Bâiller', duration: 5.5, weight: 0, sleepy: 3,
    bones: {
      head: [[0, 0, 0, 0], [1.4, -0.28, 0, 0.05], [3, -0.28, 0, 0.05], [4.2, 0.05, 0, 0], [5.5, 0, 0, 0]],
      chest: [[0, 0, 0, 0], [1.4, -0.08, 0, 0], [3, -0.08, 0, 0], [4.2, 0.03, 0, 0], [5.5, 0, 0, 0]],
      rightUpperArm: [[0, 0, 0, 0], [1.3, -1.05, 0.35, -0.55], [3, -1.05, 0.35, -0.55], [4.2, 0, 0, 0]],
      rightLowerArm: [[0, 0, 0, 0], [1.3, 0, 2.0, 0], [3, 0, 2.0, 0], [4.2, 0, 0, 0]],
    },
    face: { aa: [[0, 0], [1.4, 0.8], [3, 0.8], [3.6, 0]] },
    closeEyes: [[1.3, 3.4]],
  },
  doze: {
    label: 'Somnoler', duration: 7, weight: 0, sleepy: 2,
    bones: {
      head: [[0, 0, 0, 0], [2.5, 0.3, 0, 0.08], [4.2, 0.34, 0, 0.08], [4.6, 0.05, 0, 0], [7, 0, 0, 0]],
      neck: [[0, 0, 0, 0], [2.5, 0.12, 0, 0], [4.2, 0.14, 0, 0], [4.6, 0, 0, 0], [7, 0, 0, 0]],
      spine: [[0, 0, 0, 0], [2.5, 0.05, 0, 0], [4.2, 0.06, 0, 0], [4.6, 0, 0, 0]],
    },
    face: { surprised: [[4.3, 0], [4.6, 0.5], [5.6, 0]] },
    closeEyes: [[1.5, 4.4]],
  },
  happyBounce: {
    label: 'Petit sourire', duration: 4, weight: 2,
    bones: {
      spine: [[0, 0, 0, 0], [0.8, 0.04, 0, 0], [1.6, -0.02, 0, 0], [2.4, 0.03, 0, 0], [4, 0, 0, 0]],
      head: [[0, 0, 0, 0], [0.8, 0.08, 0, -0.08], [1.6, -0.04, 0, 0.08], [2.4, 0.06, 0, -0.04], [4, 0, 0, 0]],
      leftUpperArm: [[0, 0, 0, 0], [1, 0.25, 0, 0.1], [3, 0.25, 0, 0.1], [4, 0, 0, 0]],
      rightUpperArm: [[0, 0, 0, 0], [1, 0.25, 0, -0.1], [3, 0.25, 0, -0.1], [4, 0, 0, 0]],
      leftLowerArm: [[0, 0, 0, 0], [1, 0, 0.6, 0], [3, 0, 0.6, 0], [4, 0, 0, 0]],
      rightLowerArm: [[0, 0, 0, 0], [1, 0, -0.6, 0], [3, 0, -0.6, 0], [4, 0, 0, 0]],
    },
    face: { happy: [[0, 0], [0.6, 1], [3, 1], [4, 0]] },
    closeEyes: [[0.7, 2.8]],
  },
};

const _e = new THREE.Euler(), _q = new THREE.Quaternion();

function sample(keys, t) {
  if (!keys?.length) return [0, 0, 0];
  if (t <= keys[0][0]) return keys[0].slice(1);
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, ...a] = keys[i - 1], [t1, ...b] = keys[i];
      const k = (t - t0) / (t1 - t0), s = k * k * (3 - 2 * k); // lissage
      return a.map((v, j) => v + (b[j] - v) * s);
    }
  }
  return keys[keys.length - 1].slice(1);
}

// Construit un AnimationClip sur les os normalisés du VRM.
function buildClip(name, def, vrm) {
  const fps = 30, n = Math.ceil(def.duration * fps) + 1;
  const tracks = [];
  for (const bone of BONES) {
    const node = vrm.humanoid.getNormalizedBoneNode(bone);
    if (!node) continue;
    const times = new Float32Array(n), values = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const t = Math.min(i / fps, def.duration);
      const d = sample(def.bones[bone], t), r = REST[bone];
      _q.setFromEuler(_e.set(r[0] + d[0], r[1] + d[1], r[2] + d[2]));
      times[i] = t;
      _q.toArray(values, i * 4);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${node.name}.quaternion`, times, values));
  }
  return new THREE.AnimationClip(name, def.duration, tracks);
}

// ---- Fichiers externes ------------------------------------------------------
const MIXAMO = {
  Hips: 'hips', Spine: 'spine', Spine1: 'chest', Spine2: 'upperChest', Neck: 'neck', Head: 'head',
  LeftShoulder: 'leftShoulder', LeftArm: 'leftUpperArm', LeftForeArm: 'leftLowerArm', LeftHand: 'leftHand',
  RightShoulder: 'rightShoulder', RightArm: 'rightUpperArm', RightForeArm: 'rightLowerArm', RightHand: 'rightHand',
  LeftUpLeg: 'leftUpperLeg', LeftLeg: 'leftLowerLeg', LeftFoot: 'leftFoot', LeftToeBase: 'leftToes',
  RightUpLeg: 'rightUpperLeg', RightLeg: 'rightLowerLeg', RightFoot: 'rightFoot', RightToeBase: 'rightToes',
};
for (const side of ['Left', 'Right']) {
  const s = side.toLowerCase();
  for (const [mx, vr] of [['Thumb', 'Thumb'], ['Index', 'Index'], ['Middle', 'Middle'], ['Ring', 'Ring'], ['Pinky', 'Little']]) {
    const parts = vr === 'Thumb' ? ['Metacarpal', 'Proximal', 'Distal'] : ['Proximal', 'Intermediate', 'Distal'];
    parts.forEach((p, i) => { MIXAMO[`${side}Hand${mx}${i + 1}`] = `${s}${vr}${p}`; });
  }
}

// Reciblage Mixamo -> VRM (méthode de l'exemple officiel three-vrm).
function mixamoClip(asset, vrm, name) {
  const src = THREE.AnimationClip.findByName(asset.animations, 'mixamo.com') ?? asset.animations[0];
  if (!src) throw new Error('aucune animation dans ce FBX');
  const hipsNode = asset.getObjectByName('mixamorigHips') ?? asset.getObjectByName('mixamorig:Hips');
  const prefix = hipsNode?.name.startsWith('mixamorig:') ? 'mixamorig:' : 'mixamorig';
  const v = new THREE.Vector3();
  const vrmHips = vrm.humanoid.getNormalizedBoneNode('hips').getWorldPosition(v).y - vrm.scene.getWorldPosition(new THREE.Vector3()).y;
  const scale = hipsNode ? vrmHips / hipsNode.position.y : 1;
  const restInv = new THREE.Quaternion(), parentRest = new THREE.Quaternion(), q = new THREE.Quaternion();
  const vrm0 = vrm.meta?.metaVersion === '0';
  const tracks = [];
  for (const track of src.tracks) {
    const [rig, prop] = track.name.split('.');
    const bone = MIXAMO[rig.replace(prefix, '')];
    const node = bone && vrm.humanoid.getNormalizedBoneNode(bone);
    const rigNode = asset.getObjectByName(rig);
    if (!node || !rigNode) continue;
    rigNode.getWorldQuaternion(restInv).invert();
    rigNode.parent.getWorldQuaternion(parentRest);
    if (track instanceof THREE.QuaternionKeyframeTrack) {
      const values = track.values.slice();
      for (let i = 0; i < values.length; i += 4) {
        q.fromArray(values, i).premultiply(parentRest).multiply(restInv).toArray(values, i);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${node.name}.${prop}`, track.times, values.map((x, i) => (vrm0 && i % 2 === 0 ? -x : x))));
    } else if (track instanceof THREE.VectorKeyframeTrack && bone === 'hips') {
      // Pas de déplacement au sol : on garde la hauteur, on retire la dérive X/Z.
      const x0 = track.values[0], z0 = track.values[2];
      const values = track.values.map((x, i) => {
        const c = i % 3;
        const base = c === 0 ? x - x0 : c === 2 ? x - z0 : x;
        return (vrm0 && c !== 1 ? -base : base) * scale;
      });
      tracks.push(new THREE.VectorKeyframeTrack(`${node.name}.${prop}`, track.times, values));
    }
  }
  return new THREE.AnimationClip(name, src.duration, tracks);
}

export async function loadExternalClip(file, buffer, vrm) {
  const name = file.split(/[\\/]/).pop();
  if (/\.vmd$/i.test(name)) return vmdToClip(buffer, vrm, name);
  if (/\.fbx$/i.test(name)) {
    const asset = new FBXLoader().parse(buffer, '');
    return mixamoClip(asset, vrm, name);
  }
  const loader = new GLTFLoader();
  loader.register(p => new VRMAnimationLoaderPlugin(p));
  const gltf = await loader.parseAsync(buffer, '');
  const anim = gltf.userData.vrmAnimations?.[0];
  if (!anim) throw new Error('aucune animation VRM dans ce fichier');
  const clip = createVRMAnimationClip(anim, vrm);
  clip.name = name;
  return clip;
}

// ---- Lecteur ----------------------------------------------------------------
export class Motion {
  constructor(vrm, { log = () => {} } = {}) {
    this.vrm = vrm;
    this.log = log;
    this.mixer = new THREE.AnimationMixer(vrm.scene);
    this.base = this.mixer.clipAction(buildClip('idle', IDLE_LOOP, vrm));
    this.base.play();
    this.variants = Object.entries(VARIANTS).map(([id, def]) => ({
      id, def, label: def.label, weight: def.weight, sleepy: def.sleepy ?? 0,
      category: id === 'wave' ? 'greeting' : def.sleepy ? 'sleepy' : 'idle',
      action: this.mixer.clipAction(buildClip(id, def, vrm)),
    }));
    this.external = [];
    this.current = null;      // variante en cours
    this.elapsed = 0;          // temps dans la variante
    this.wait = 4 + Math.random() * 4;
    this.liveliness = 1;       // 0.5 calme … 2 vif
    this.useBuiltin = true;
    this.hold = null;          // débogage : { id, t }
    this.fixed = null;         // pose imposée par une scène : { entry, hold }
    this.calm = false;         // scène : respiration seule, sans variantes
    this.faceKeys = new Set(Object.values(VARIANTS).flatMap(v => Object.keys(v.face ?? {})));
  }

  setOptions({ liveliness, useBuiltin } = {}) {
    if (liveliness !== undefined) this.liveliness = liveliness;
    if (useBuiltin !== undefined) this.useBuiltin = useBuiltin;
  }

  // meta : { id, label, category: idle|greeting|sleepy|talk, weight: 0.5..3 }
  addExternal(clip, meta = {}) {
    const action = this.mixer.clipAction(clip);
    const category = meta.category ?? 'idle';
    const w = meta.weight ?? 1.5;
    this.external.push({
      id: meta.id ?? clip.name, label: meta.label ?? clip.name, category, def: null, action,
      weight: category === 'idle' ? w : category === 'greeting' ? w * 0.2 : 0,
      sleepy: category === 'sleepy' ? w * 1.5 : 0,
    });
  }

  // Entrée jouable à partir d'un clip (animation fournie par une scène).
  entryFor(clip) { return { id: clip.name, label: clip.name, def: null, action: this.mixer.clipAction(clip) }; }
  find(id) { return [...this.variants, ...this.external].find(x => x.id === id) ?? null; }

  // Pose fixe en boucle (ou figée à `hold` secondes) ; null rend la main aux animations de repos.
  setFixed(entry, hold = null) {
    const fade = 0.6;
    if (!entry) {
      if (!this.fixed) return;
      this.fixed.entry.action.fadeOut(fade);
      this.base.reset().fadeIn(fade).play();
      this.fixed = null;
      this.wait = 3;
      return;
    }
    if (this.current) { this.current.action.fadeOut(fade); this.current = null; }
    if (this.fixed && this.fixed.entry.action !== entry.action) this.fixed.entry.action.fadeOut(fade);
    const a = entry.action;
    if (this.fixed?.entry.action !== a) a.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(this.fixed ? fade : 0.3).play();
    a.clampWhenFinished = false;
    if (hold !== null) { a.time = Math.min(hold, a.getClip().duration); a.timeScale = 0; } else a.timeScale = 1;
    if (!this.fixed) this.base.fadeOut(fade);
    this.fixed = { entry, hold };
  }

  clearExternal() {
    if (this.fixed && this.external.includes(this.fixed.entry)) this.setFixed(null);
    for (const e of this.external) { e.action.stop(); this.mixer.uncacheClip(e.action.getClip()); }
    this.external = [];
  }

  // Une animation externe en cours qui ferme les paupières (clé « Yeux fermés »
  // du studio, .vrma…) : le clignement automatique doit la laisser faire.
  animatesBlink() {
    for (const e of [this.current, this.fixed?.entry]) {
      const a = e?.action;
      if (!a || !a.isRunning() || a.getEffectiveWeight() < 0.5) continue;
      const clip = a.getClip();
      clip.userData ??= {};
      clip.userData.blink ??= clip.tracks.some(tr => /blink[^.]*\.weight$/i.test(tr.name) && tr.values.some(v => v > 0.01));
      if (clip.userData.blink) return true;
    }
    return false;
  }

  list() {
    return [...this.variants, ...this.external].map(v => ({ id: v.id, label: v.label, category: v.category, external: !v.def }));
  }

  #pool() {
    const night = (() => { const h = new Date().getHours(); return h >= 23 || h < 6; })();
    const all = [...(this.useBuiltin ? this.variants : []), ...this.external];
    return all.map(v => ({ v, w: v.weight + (night ? v.sleepy : 0) })).filter(x => x.w > 0 && x.v !== this.current && (all.length < 2 || x.v.id !== this.lastId));
  }

  play(id) {
    const v = [...this.variants, ...this.external].find(x => x.id === id);
    if (!v || this.fixed) return false;
    const fade = 0.8;
    if (this.current) this.current.action.fadeOut(fade);
    v.action.reset().setLoop(THREE.LoopOnce, 1).fadeIn(fade).play();
    v.action.clampWhenFinished = false;
    this.base.fadeOut(fade);
    this.current = v;
    this.lastId = v.id;
    this.elapsed = 0;
    this.log(`animation : ${v.label}`);
    return true;
  }

  // Salut quand l'utilisateur revient : une animation de la catégorie « greeting ».
  greet() {
    const all = [...(this.useBuiltin ? this.variants : []), ...this.external].filter(v => v.category === 'greeting');
    if (!all.length) return false;
    return this.play(all[Math.floor(Math.random() * all.length)].id);
  }

  // Animation pendant que le personnage parle (fenêtre de discussion).
  talk() {
    const all = this.external.filter(v => v.category === 'talk');
    if (!all.length || this.current) return false;
    return this.play(all[Math.floor(Math.random() * all.length)].id);
  }

  #pick() {
    const pool = this.#pool();
    const total = pool.reduce((s, x) => s + x.w, 0);
    let r = Math.random() * total;
    for (const x of pool) { if ((r -= x.w) <= 0) return this.play(x.v.id); }
  }

  #finish() {
    const fade = 0.9;
    this.current.action.fadeOut(fade);
    this.base.reset().fadeIn(fade).play();
    this.current = null;
    this.wait = (5 + Math.random() * 10) / this.liveliness;
  }

  // Expressions et yeux fermés demandés par la variante en cours.
  face() {
    const out = {};
    const def = this.current?.def;
    for (const k of this.faceKeys) out[k] = 0;
    let closeEyes = false;
    if (def) {
      const t = this.elapsed;
      for (const [k, keys] of Object.entries(def.face ?? {})) out[k] = sample(keys.map(([tt, v]) => [tt, v, 0, 0]), t)[0];
      closeEyes = (def.closeEyes ?? []).some(([a, b]) => t >= a && t <= b);
    }
    return { expressions: out, closeEyes };
  }

  update(dt) {
    if (this.hold) {
      // Pose figée pour les captures de contrôle.
      if (this.current?.id !== this.hold.id && !this.play(this.hold.id)) { this.hold = null; return; }
      for (const v of [...this.variants, ...this.external]) {
        if (v !== this.current) v.action.stopFading().setEffectiveWeight(0);
      }
      this.base.stopFading().setEffectiveWeight(0);
      this.current.action.stopFading().setEffectiveWeight(1);
      this.current.action.time = this.hold.t;
      this.elapsed = this.hold.t;
      this.mixer.update(0);
      return;
    }
    this.mixer.update(dt);
    if (this.fixed) return;
    if (this.current) {
      this.elapsed += dt;
      if (this.elapsed >= this.current.action.getClip().duration - 0.9) this.#finish();
    } else if (!this.calm && (this.wait -= dt) <= 0) {
      this.#pick();
    }
  }

  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.vrm.scene); }
}
