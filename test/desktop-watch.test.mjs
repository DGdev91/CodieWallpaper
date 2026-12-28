import test from 'node:test';
import assert from 'node:assert/strict';
import { DesktopWatch, desktopFault } from '../src/main/desktop-watch.mjs';

const ok = { explorer: true, alive: true, parent: 5, host: 5, visible: true };

test('fond d’écran : chaque cause de disparition est reconnue', () => {
  assert.equal(desktopFault(ok), null);
  assert.equal(desktopFault({ explorer: false, alive: false }), 'wait');
  assert.match(desktopFault({ explorer: true, alive: false }), /détruite/);
  assert.match(desktopFault({ ...ok, parent: 0 }), /détachée/);
  assert.match(desktopFault({ ...ok, host: 9 }), /recréé/);
  assert.match(desktopFault({ ...ok, visible: false }), /cachée/);
});

test('réparé une fois quand Explorer est revenu ; rien pendant un chargement', () => {
  let state = { explorer: false, alive: false }, n = 0;
  const w = new DesktopWatch({ probe: () => state, repair: () => { n++; state = null; } });
  w.check(); assert.equal(n, 0);
  state = { explorer: true, alive: false };
  w.check(); w.check(); assert.equal(n, 1);
  state = ok; w.check(); assert.equal(n, 1);
});

test('réparation qui ne tient pas : essais espacés, puis remis à zéro', () => {
  let t = 0, n = 0, state = { ...ok, visible: false };
  const w = new DesktopWatch({ probe: () => state, repair: () => { n++; }, now: () => t });
  for (; t < 600000; t += 5000) w.check();
  assert.ok(n >= 10 && n <= 15, `${n} essais en 10 min`);
  state = ok; w.check();
  state = { ...ok, visible: false }; w.check();
  assert.equal(w.tries, 1);
});
