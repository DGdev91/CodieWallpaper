import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, validate, budget, renderAt, filmstrip, layout, procedural, sparkles, C, LED_COUNT, periodMs } from '../src/shared/lights-engine.mjs';

test('les modèles respectent les limites du Pod', () => {
  for (const [key, [, make]] of Object.entries(PRESETS)) {
    const p = make();
    assert.deepEqual(validate(p), [], key);
    assert.equal(p.ledCount, 17);
    assert.ok(p.durationMs > 0 && p.durationMs <= 60000, key);
  }
});

test('Noël : trois segments enchaînés, durée totale', () => {
  const p = PRESETS.christmas[1]();
  assert.deepEqual(p.segments.map(s => s.startMs), [0, 10000, 16000]);
  assert.equal(p.durationMs, 24000);
  assert.equal(budget(p).segments, 3);
});

test('rendu : 17 LED, calque peint transparent sur le noir', () => {
  const base = procedural('STATIC', C.green);
  const top = sparkles(C.white, { seconds: 1, density: 0 }); // aucune étincelle : laisse voir le vert
  const p = layout({ segments: [{ durationMs: 1000, layers: [base, top] }] });
  const leds = renderAt(p, 500);
  assert.equal(leds.length, LED_COUNT);
  assert.ok(leds.every(c => c.g === C.green.g));
  assert.deepEqual(renderAt(p, 5000).every(c => !c.r && !c.g && !c.b), true); // après la fin : éteint
});

test('clignotement et luminosité', () => {
  const l = procedural('BLINK', C.red, C.off, { speed: 50, brightness: 128 });
  const p = layout({ segments: [{ durationMs: 10000, layers: [l] }] });
  const P = periodMs(50);
  assert.equal(renderAt(p, P * 0.25)[0].r, Math.round(C.red.r * 128 / 255));
  assert.equal(renderAt(p, P * 0.75)[0].r, 0);
});

test('validation : dépassements signalés', () => {
  const tooMany = layout({ segments: Array.from({ length: 7 }, () => ({ durationMs: 200, layers: [] })) });
  const issues = validate(tooMany);
  assert.ok(issues.some(x => x.includes('7 segments')));
  assert.ok(issues.some(x => x.includes('300 à 60000')));
  assert.equal(filmstrip(PRESETS.calm[1](), 1000).length, 10);
});
