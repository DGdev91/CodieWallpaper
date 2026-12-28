import test from 'node:test';
import assert from 'node:assert/strict';
import { cropPlan, scaleCrop } from '../src/shared/capture-crop.mjs';

test('recadrage : jeu plein écran sur l’écran principal 4K à 150 %', () => {
  const full = { width: 3840, height: 2160 };
  const plan = cropPlan({ x: 0, y: 0, width: 3840, height: 2160 }, { x: 0, y: 0 }, full);
  assert.deepEqual({ ...plan, request: undefined }, { left: 0, top: 0, width: 3840, height: 2160, request: undefined });
  assert.deepEqual(plan.request, { width: 1600, height: 900 }); // requested at the useful size
  assert.deepEqual(scaleCrop(plan, full, { width: 1600, height: 900 }), { x: 0, y: 0, width: 1600, height: 900 });
});

test('recadrage : fenêtre sur le second écran, en partie hors de l’écran', () => {
  const full = { width: 1920, height: 1080 };
  // Screen on the right (origin 1920), window overflowing on the left and bottom.
  const plan = cropPlan({ x: 1800, y: 600, width: 1000, height: 700 }, { x: 1920, y: 0 }, full);
  assert.equal(plan.left, 0); assert.equal(plan.top, 600);
  assert.equal(plan.width, 880); assert.equal(plan.height, 480);
  const c = scaleCrop(plan, full, { width: 1920, height: 1080 });
  assert.ok(c.x + c.width <= 1920 && c.y + c.height <= 1080);
  assert.equal(cropPlan({ x: 0, y: 0, width: 800, height: 600 }, { x: 1920, y: 0 }, full), null); // not on this screen
});
