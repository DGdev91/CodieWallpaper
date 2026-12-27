import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { zipSync } from 'fflate';
import { sanitizeScene, assetPath, SceneStore, FORMAT } from '../src/main/scenes.mjs';

test('sanitizeScene borne les valeurs et garantit un calque personnage', () => {
  const s = sanitizeScene({
    name: 'x'.repeat(200),
    layers: [
      { type: 'image', src: '../../evil.png', opacity: 7, blend: 'nope' },
      { type: 'script', src: 'assets/a.js' },
      { type: 'gradient', colors: ['#ff0000'] },
    ],
    character: { spots: [{ x: 99, pose: { type: 'asset', src: 'C:/Windows/x.vrma' } }] },
  });
  assert.equal(s.name.length, 80);
  assert.equal(s.layers.filter(l => l.type === 'character').length, 1);
  const img = s.layers.find(l => l.type === 'image');
  assert.equal(img.src, null);
  assert.equal(img.opacity, 1);
  assert.equal(img.blend, 'normal');
  assert.ok(!s.layers.some(l => l.type === 'script'));
  assert.equal(s.layers.find(l => l.type === 'gradient').colors.length, 2);
  assert.equal(s.character.spots[0].x, 1.5);
  assert.deepEqual(s.character.spots[0].pose, { type: 'idle' });
});

test('assetPath refuse les chemins dangereux', () => {
  assert.equal(assetPath('assets/fond.png'), 'assets/fond.png');
  assert.equal(assetPath('assets\\fond.png'), 'assets/fond.png');
  for (const bad of ['../x.png', 'assets/../x.png', '/etc/x.png', 'C:/x.png', 'assets/sub/x.png', 'assets/x.exe', 'assets/x.svg']) {
    assert.equal(assetPath(bad), null, bad);
  }
});

test('export puis import d’une scène, en ignorant les fichiers étrangers', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scenes-'));
  try {
    const store = new SceneStore(path.join(root, 'scenes'));
    const img = path.join(root, 'ciel.png');
    fs.writeFileSync(img, Buffer.from([137, 80, 78, 71]));
    const id = store.create({ name: 'Test' });
    const src = store.addAsset(id, img);
    store.save(id, { ...store.get(id), layers: [{ type: 'image', src }, { type: 'character' }] });
    const out = path.join(root, 'test.codiescene');
    store.exportTo(id, out);
    const id2 = store.importFrom(out);
    assert.notEqual(id2, id);
    assert.equal(store.get(id2).layers[0].src, 'assets/ciel.png');
    assert.ok(fs.existsSync(path.join(store.dir(id2), 'assets', 'ciel.png')));

    // Booby-trapped archive: paths outside the folder and unauthorized files.
    const evil = path.join(root, 'evil.codiescene');
    fs.writeFileSync(evil, zipSync({
      'scene.json': new TextEncoder().encode(JSON.stringify({ format: FORMAT, version: 1, name: 'Piège' })),
      '../../outside.png': new Uint8Array([1]),
      'assets/run.exe': new Uint8Array([1]),
      'assets/ok.webp': new Uint8Array([1]),
    }));
    const id3 = store.importFrom(evil);
    assert.ok(!fs.existsSync(path.join(root, 'outside.png')));
    assert.deepEqual(fs.readdirSync(path.join(store.dir(id3), 'assets')), ['ok.webp']);
    assert.equal(store.list().length, 3);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
