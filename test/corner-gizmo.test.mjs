// Transformateur du coin du studio : calculs du glissement.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { axisDrag, planeDrag, ringDrag } from '../src/studio/corner-gizmo.mjs';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const right = v(1, 0, 0), up = v(0, 1, 0); // vue de face (la caméra regarde vers -Z)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);

test('flèche : la distance suit la souris le long de l’axe seulement', () => {
  near(axisDrag(v(1, 0, 0), right, up, 50, 0, 0.01), 0.5);
  near(axisDrag(v(1, 0, 0), right, up, 0, 50, 0.01), 0);
  near(axisDrag(v(0, 1, 0), right, up, 10, -20, 0.01), -0.2);
});
test('flèche presque dans l’axe de la vue : pas de saut', () => {
  assert.ok(Math.abs(axisDrag(v(0.01, 0, 1).normalize(), right, up, 100, 0, 0.01)) < 0.1);
});
test('carré : le point suit la souris dans le plan, sans sortir du plan', () => {
  const p = planeDrag(v(1, 0, 0), v(0, 1, 0), right, up, 30, -20, 0.01);
  near(p.x, 0.3); near(p.y, -0.2); near(p.z, 0);
  const s = Math.SQRT1_2, tilted = planeDrag(v(s, 0, s), v(0, 1, 0), right, up, 30, 10, 0.01);
  near(tilted.x, 0.3); near(tilted.y, 0.1); // même position à l'écran
});
test('anneau : tirer le bord du haut vers la gauche tourne dans le sens direct', () => {
  const a = ringDrag(v(0, 0, 1), v(0, 1, 0), right, up, -10, 0, 100);
  near(a, 0.1);
  near(ringDrag(v(0, 0, 1), v(0, 1, 0), right, up, 0, 25, 100), 0); // mouvement radial : rien
});
