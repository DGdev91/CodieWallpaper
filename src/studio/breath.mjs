// Automatic breathing: a layer added on top of the keys, at rendering and export
// (.vrma), never saved in the keys.
//
// At each inhale the torso swells (back and chest tip slightly backwards, the head is
// compensated to keep the gaze), the shoulders rise slightly and the arms are
// compensated so as not to swing.
//
// Settings (anim.breath): on, intensity (1 = normal, 0…2), bpm (targeted breaths per
// minute). The duration of the animation is split into equal cycles: their number is
// the one that best approaches the requested rhythm. Each cycle starts from rest and
// returns to it, so the animation ends on its start pose.

export const BREATH_DEFAULT = { on: false, intensity: 1, bpm: 14 };

// Amplitude at intensity 1, in radians, local rotations (normalized VRM 1 frame:
// x < 0 tips backwards; left shoulder raised: z > 0).
const AMP = { spine: -0.02, chest: -0.045, upperChest: -0.03, shoulder: 0.04 };

export const breathSettings = anim => ({ ...BREATH_DEFAULT, ...(anim.breath ?? {}) });

// Cycles over [0, duration]: { n, period, cycles: [[start, duration], …] }.
export function breathCycles(duration, bpm) {
  if (!(duration > 0)) return { n: 0, period: 0, cycles: [] };
  const n = Math.max(1, Math.round(duration * Math.max(1, bpm) / 60));
  const period = duration / n;
  return { n, period, cycles: Array.from({ length: n }, (_, i) => [i * period, period]) };
}

// Breath at time t: 0 (rest) … 1 (lungs full). Inhale 40 %, exhale 60 % of the
// cycle, cosine curve: start and end at zero speed.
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

// Rotations added at time t, per bone: { post } in the bone frame, { pre } in the
// parent frame (cancels for the children the rotation added to the parent).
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

// Copy of the FK pose with the breathing at time t.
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

// Inverse for one bone: local rotation with breathing -> rotation of the key.
// (Used when a bone is rotated from its handle, displayed with breathing.)
export function withoutBreath(anim, t, bone, q, bones = null) {
  const op = breathOps(anim, t, bones)?.[bone];
  if (!op) return q;
  return op.post ? qmul(q, qinv(op.post)) : qmul(qinv(op.pre), q);
}
