// Automatic breathing of the studio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breathCycles, breathValue, withBreath, withoutBreath } from '../src/studio/breath.mjs';

const anim = (duration, bpm, extra = {}) => ({ duration, loop: true, breath: { on: true, intensity: 1, bpm }, ...extra });

test('cycles : nombre le plus proche du rythme, tous de la même durée', () => {
  // 15/min over 10 s = 2.5 → 3 cycles of 3.33 s.
  let c = breathCycles(10, 15);
  assert.equal(c.n, 3);
  assert.ok(c.cycles.every(([, d]) => Math.abs(d - 10 / 3) < 1e-9));
  // 9 s at 15/min = 2.25 → 2 cycles of 4.5 s.
  c = breathCycles(9, 15);
  assert.deepEqual(c.cycles, [[0, 4.5], [4.5, 4.5]]);
  // Very short: at least one cycle over the whole duration.
  assert.deepEqual(breathCycles(1, 14).cycles, [[0, 1]]);
  for (const d of [3, 7.3, 12.9, 60]) {
    const { cycles } = breathCycles(d, 14);
    assert.ok(Math.abs(cycles.reduce((n, [, x]) => n + x, 0) - d) < 1e-9, `durée ${d}`);
  }
});

test('souffle : repos au début, entre les cycles et à la fin', () => {
  const a = anim(9, 15); // cycles of 4.5 s
  assert.equal(breathValue(a, 0), 0);
  assert.ok(breathValue(a, 4.5) < 1e-9, 'repos entre deux cycles');
  assert.ok(breathValue(a, 9 - 1e-6) < 1e-6, 'fin = repos');
  assert.ok(breathValue({ ...a, loop: false }, 9) < 1e-9, 'dernière image = repos (sans boucle)');
  assert.ok(Math.abs(breathValue(a, 0.4 * 4.5) - 1) < 1e-9, 'sommet à 40 % du cycle');
  assert.equal(breathValue({ ...a, breath: { on: false } }, 1.8), 0);
});

test('pose : torse bombé, clé d’origine intacte, inverse exact', () => {
  const a = anim(4, 15); // 1 cycle of 4 s, peak at 1.6 s
  const fk = { hp: [0, 1, 0], r: { chest: [0, 0, 0, 1], neck: [0.1, 0, 0, Math.sqrt(1 - 0.01)] } };
  const out = withBreath(a, fk, 1.6);
  assert.ok(out.r.chest[0] < 0, 'poitrine vers l’arrière');
  assert.ok(out.r.neck[0] > fk.r.neck[0], 'tête compensée');
  assert.ok(out.r.leftShoulder[2] > 0 && out.r.rightShoulder[2] < 0, 'épaules levées');
  assert.deepEqual(Object.keys(fk.r), ['chest', 'neck'], 'la pose d’entrée n’est pas modifiée');
  assert.equal(withBreath(a, fk, 0), fk);
  const twice = withBreath({ ...a, breath: { on: true, intensity: 2, bpm: 15 } }, fk, 1.6);
  assert.ok(Math.abs(twice.r.chest[0] - 2 * out.r.chest[0]) < 1e-4, 'intensité proportionnelle');
  for (const b of ['chest', 'neck']) {
    const back = withoutBreath(a, 1.6, b, out.r[b]);
    back.forEach((v, i) => assert.ok(Math.abs(v - fk.r[b][i]) < 1e-12, `${b} retrouvé`));
  }
});
