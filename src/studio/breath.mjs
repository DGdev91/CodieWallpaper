// Respiration automatique : une couche ajoutée par-dessus les clés, au rendu
// et à l'export (.vrma), jamais enregistrée dans les clés.
//
// À chaque inspiration le torse se bombe (dos et poitrine basculent un peu
// vers l'arrière, la tête est compensée pour garder le regard), les épaules
// montent légèrement et les bras sont compensés pour ne pas balancer.
//
// Réglages (anim.breath) : on, intensity (1 = normal, 0…2), bpm (respirations
// par minute visées). La durée de l'animation est découpée en cycles égaux :
// leur nombre est celui qui approche le mieux le rythme demandé. Chaque cycle
// part du repos et y revient, l'animation finit donc sur sa pose de départ.

export const BREATH_DEFAULT = { on: false, intensity: 1, bpm: 14 };

// Amplitude à intensité 1, en radians, rotations locales (repère VRM 1 normalisé :
// x < 0 bascule vers l'arrière ; épaule gauche levée : z > 0).
const AMP = { spine: -0.02, chest: -0.045, upperChest: -0.03, shoulder: 0.04 };

export const breathSettings = anim => ({ ...BREATH_DEFAULT, ...(anim.breath ?? {}) });

// Cycles sur [0, duration] : { n, period, cycles: [[début, durée], …] }.
export function breathCycles(duration, bpm) {
  if (!(duration > 0)) return { n: 0, period: 0, cycles: [] };
  const n = Math.max(1, Math.round(duration * Math.max(1, bpm) / 60));
  const period = duration / n;
  return { n, period, cycles: Array.from({ length: n }, (_, i) => [i * period, period]) };
}

// Souffle à l'instant t : 0 (repos) … 1 (poumons pleins). Inspiration 40 %,
// expiration 60 % du cycle, courbe en cosinus : départ et fin à vitesse nulle.
export function breathValue(anim, t) {
  const b = breathSettings(anim);
  if (!b.on || !(b.intensity > 0)) return 0;
  const D = anim.duration;
  if (!(D > 0)) return 0;
  const tt = anim.loop ? ((t % D) + D) % D : Math.min(Math.max(t, 0), D);
  const { period } = breathCycles(D, b.bpm);
  let phi = tt / period;
  phi -= Math.floor(phi);
  if (tt >= D - 1e-9) phi = 0;
  const w = phi < 0.4 ? phi / 0.4 * 0.5 : 0.5 + (phi - 0.4) / 0.6 * 0.5;
  return (1 - Math.cos(2 * Math.PI * w)) / 2;
}

const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qinv = q => [-q[0], -q[1], -q[2], q[3]];
const rx = a => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
const rz = a => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];

// Rotations ajoutées à l'instant t, par os : { post } dans le repère de l'os,
// { pre } dans celui du parent (annule pour les enfants la rotation ajoutée au parent).
export function breathOps(anim, t, bones = null) {
  const v = breathValue(anim, t);
  if (v === 0) return null;
  const k = v * breathSettings(anim).intensity;
  const has = b => !bones || bones.includes(b);
  const ops = {};
  let pitch = 0;
  for (const b of ['spine', 'chest', 'upperChest']) if (has(b)) { ops[b] = { post: rx(AMP[b] * k) }; pitch += AMP[b] * k; }
  const set = (b, op) => { if (has(b)) ops[b] = op; };
  set('neck', { pre: rx(-pitch * 0.6) });
  set('head', { pre: rx(-pitch * 0.4) });
  set('leftShoulder', { post: rz(AMP.shoulder * k) });
  set('rightShoulder', { post: rz(-AMP.shoulder * k) });
  set('leftUpperArm', { pre: rz(-AMP.shoulder * k) });
  set('rightUpperArm', { pre: rz(AMP.shoulder * k) });
  return ops;
}

// Copie de la pose FK avec la respiration de l'instant t.
export function withBreath(anim, fk, t, bones = null) {
  const ops = fk && breathOps(anim, t, bones);
  if (!ops) return fk;
  const r = { ...fk.r };
  for (const [b, op] of Object.entries(ops)) {
    const q = r[b] ?? [0, 0, 0, 1];
    r[b] = op.post ? qmul(q, op.post) : qmul(op.pre, q);
  }
  return { ...fk, r };
}

// Inverse pour un os : rotation locale avec respiration -> rotation de la clé.
// (Sert quand on tourne un os depuis sa poignée, affichée avec la respiration.)
export function withoutBreath(anim, t, bone, q, bones = null) {
  const op = breathOps(anim, t, bones)?.[bone];
  if (!op) return q;
  return op.post ? qmul(q, qinv(op.post)) : qmul(qinv(op.pre), q);
}
