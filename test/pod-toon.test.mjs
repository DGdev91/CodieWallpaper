import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MToonMaterial } from '@pixiv/three-vrm';
import { applyPodToon, outline, toonBand } from '../src/renderer/pod-toon.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

test('the toon band is the same as in MToon 1.0', () => {
  for (const [toony, shift] of [[0.9, 0], [0.95, -0.05], [0.5, 0.2]]) {
    const { shadeShift, shadeToony } = toonBand(toony, shift);
    near(shadeShift, -1 + toony - shift);                             // completely in the shade
    near(1 + (shadeShift - 1) * shadeToony, 1 - toony - shift);       // completely lit
  }
});

test('outline: width units of MToon 0.x', () => {
  assert.deepEqual(outline('worldCoordinates', 0.002), { mode: 1, width: 0.2 });
  assert.deepEqual(outline('screenCoordinates', 0.005), { mode: 2, width: 1 });
  assert.deepEqual(outline('none', 0.005), { mode: 0, width: 0 });
});

test('every MToon material is replaced, shared ones stay shared, the others are kept', () => {
  const skin = new MToonMaterial(), line = new MToonMaterial(), plain = new THREE.MeshBasicMaterial();
  line.isOutline = true; // without a width: nothing to draw
  const geo = new THREE.BufferGeometry(), group = new THREE.Group();
  const a = new THREE.Mesh(geo, [skin, line]), b = new THREE.Mesh(geo, skin), c = new THREE.Mesh(geo, plain);
  group.add(a, b, c);
  assert.equal(applyPodToon({ scene: group }), 2);
  assert.ok(a.material.every(m => m.userData.podToon));
  assert.equal(a.material[0], b.material);
  assert.equal(a.material[1].visible, false);
  assert.equal(c.material, plain);
});

test('expressions still act on the colours and the opacity', () => {
  const m = new MToonMaterial(), mesh = new THREE.Mesh(new THREE.BufferGeometry(), m), group = new THREE.Group().add(mesh);
  applyPodToon({ scene: group });
  m.color.setRGB(1, 0.5, 0.5);        // what a blush does
  m.shadeColorFactor.setRGB(0.2, 0, 0);
  m.opacity = 0.4;
  m.uvAnimationScrollXSpeedFactor = 2;
  m.update(0.5);
  const u = mesh.material.uniforms;
  assert.deepEqual(u.litColor.value.toArray(), [1, 0.5, 0.5]);
  assert.deepEqual(u.shadeColor.value.toArray(), [0.2, 0, 0]);
  assert.equal(u.opacity.value, 0.4);
  assert.equal(u.uvAnimScrollX.value, 1);
});
