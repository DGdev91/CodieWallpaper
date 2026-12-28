import test from 'node:test';
import assert from 'node:assert/strict';
import { ModelRest, speaksUp } from '../src/renderer/model-rest.mjs';

const held = now => ({ paused: true, held: true, ready: true, now });
const live = now => ({ paused: false, held: false, ready: true, now });

test('unloads once after a long pause, reloads once when the screen comes back', () => {
  const r = new ModelRest(1000);
  assert.equal(r.update(live(0)), null);
  assert.equal(r.update(held(100)), null);
  assert.equal(r.update(held(1099)), null);
  assert.equal(r.update(held(1100)), 'unload');
  assert.equal(r.update(held(9000)), null);
  assert.equal(r.update({ ...live(9100), ready: false }), 'load');
  assert.equal(r.update({ ...live(9101), ready: false }), null);
});

test('a short pause starts the count again', () => {
  const r = new ModelRest(1000);
  r.update(held(0)); r.update(live(900));
  assert.equal(r.update(held(1000)), null);
  assert.equal(r.update(held(1999)), null);
  assert.equal(r.update(held(2000)), 'unload');
});

test('a model still loading is not unloaded', () => {
  const r = new ModelRest(1000);
  r.update(held(0));
  assert.equal(r.update({ ...held(5000), ready: false }), null);
  assert.equal(r.update(held(5001)), 'unload');
});

test('speech never reloads the model during a pause', () => {
  const r = new ModelRest(0);
  assert.equal(r.update(held(0)), 'unload');
  assert.equal(r.update({ paused: true, held: false, ready: false, now: 10 }), null);
  assert.equal(r.out, true);
  assert.equal(r.update({ ...live(20), ready: false }), 'load');
});

test('she comes to life to speak only where she can be seen, with a loaded model', () => {
  const s = { talking: true, reason: 'gpu', here: true, out: false };
  assert.equal(speaksUp(s), true);
  for (const reason of ['fullscreen', 'covered', 'locked']) assert.equal(speaksUp({ ...s, reason }), false);
  assert.equal(speaksUp({ ...s, here: false }), false);
  assert.equal(speaksUp({ ...s, out: true }), false);
  assert.equal(speaksUp({ ...s, talking: false }), false);
});
