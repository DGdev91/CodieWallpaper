// Several screens: scene of each one, and character going from one to the other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ScreenRelay, sceneOf, screensConfig, withScene, withoutScene } from '../src/main/screens.mjs';
import { evaluate, newPerfState, perfConfig } from '../src/main/perf-rules.mjs';

const A = { id: 1, label: 'Grand' }, B = { id: 2, label: 'Petit' };

test('réglages absents ou abîmés : un seul écran, valeurs bornées', () => {
  assert.deepEqual(screensConfig(undefined), { mode: 'single', character: 'alternate', every: 60, scenes: {} });
  const c = screensConfig({ mode: 'zzz', character: 3, every: 1, scenes: 'x' });
  assert.deepEqual(c, { mode: 'single', character: 'alternate', every: 10, scenes: {} });
});

test('scène de chaque écran selon le mode', () => {
  const same = screensConfig({ mode: 'same', scenes: { 2: { scene: 'plage' } } });
  assert.equal(sceneOf(same, B, A, 'nuit'), 'nuit');
  const diff = screensConfig({ mode: 'different', scenes: { 2: { scene: 'plage' } } });
  assert.equal(sceneOf(diff, A, A, 'nuit'), 'nuit');
  assert.equal(sceneOf(diff, B, A, 'nuit'), 'plage');
  assert.equal(sceneOf(diff, { id: 3, label: 'Autre' }, A, 'nuit'), null);
});

test('écran reconnu par son nom quand son identifiant change, sauf si deux portent ce nom', () => {
  const c = withScene(screensConfig({ mode: 'different' }), B, 'plage'), moved = { id: 99, label: 'Petit' };
  assert.equal(sceneOf(c, moved, A, null), 'plage');
  const again = withScene(c, moved, 'neige');
  assert.deepEqual(Object.keys(again.scenes), ['99']);
  const twins = screensConfig({ mode: 'different', scenes: { 5: { label: 'Petit', scene: 'a' }, 6: { label: 'Petit', scene: 'b' } } });
  assert.equal(sceneOf(twins, moved, A, null), null);
  assert.equal(sceneOf(withoutScene(c, 'plage'), B, A, null), null);
});

test('alternance : un seul écran à la fois, et seul l’écran actif peut passer la main', () => {
  const moves = [], r = new ScreenRelay({ onMove: id => moves.push(id) });
  r.sync([1, 2], true);
  assert.deepEqual([r.here(1), r.here(2)], [true, false]);
  assert.equal(r.done(2), false);
  assert.equal(r.done(1), true);
  assert.deepEqual([r.here(1), r.here(2)], [false, true]);
  assert.equal(r.done(2), true);
  assert.deepEqual(moves, [2, 1]);
});

test('écran caché par un jeu : elle va sur l’autre et y reste', () => {
  const r = new ScreenRelay();
  r.sync([1, 2], true);
  r.setPaused(1, true);
  assert.equal(r.active, 2);
  assert.equal(r.done(2), false);
  r.setPaused(2, true); // everything is hidden: no useless move
  assert.equal(r.active, 2);
  r.setPaused(1, false);
  assert.equal(r.active, 1);
});

test('en double, ou avec un seul écran, elle est partout ; écran débranché', () => {
  const r = new ScreenRelay();
  r.sync([1, 2], false);
  assert.ok(r.here(1) && r.here(2) && !r.done(1));
  r.sync([1, 2], true);
  r.done(1);
  r.sync([1], true);
  assert.ok(r.here(1) && r.active === 1 && !r.done(1));
});

test('pause par écran : un jeu sur un écran n’arrête pas l’autre, une charge GPU arrête les deux', () => {
  const cfg = perfConfig({}), state = newPerfState();
  const at = (now, coverage, load) => evaluate(cfg, { now, coverage, processes: new Map(), gpu: { load, byPid: new Map() } }, state);
  const game = { fullscreen: true, covered: true, window: { exe: 'jeu.exe' } };
  assert.deepEqual([at(0, game, 10).paused, at(0, null, 10).paused], [true, false]);
  assert.deepEqual([at(1000, null, 90).paused, at(1000, null, 90).paused], [false, false]);
  assert.deepEqual([at(4500, null, 90).reason, at(4500, null, 90).reason], ['gpu', 'gpu']);
});
