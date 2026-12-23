import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { AnimationLibrary } from '../src/main/animations.mjs';

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'cwp-anim-')); }

test('importe un fichier seul et devine sa catégorie', () => {
  const root = tmp(), lib = new AnimationLibrary(path.join(root, 'lib'));
  const src = path.join(root, 'Happy_Wave.fbx');
  fs.writeFileSync(src, 'x');
  const r = lib.import([src]);
  assert.deepEqual(r.skipped, []);
  const [a] = lib.list();
  assert.equal(a.id, 'Happy_Wave.fbx');
  assert.equal(a.category, 'greeting');
  assert.equal(a.label, 'Happy Wave');
  assert.equal(a.enabled, true);
});

test('importe un pack avec pack.json', () => {
  const root = tmp(), lib = new AnimationLibrary(path.join(root, 'lib'));
  const zip = path.join(root, 'pack.zip');
  fs.writeFileSync(zip, zipSync({
    'pack.json': strToU8(JSON.stringify({
      name: 'Idles de test', author: 'Moi', license: 'CC0', url: 'https://example.org',
      animations: [{ file: 'anims/a.vrma', label: 'Regarder le ciel', category: 'idle', weight: 3 },
                   { file: 'b.fbx', category: 'sleepy' }],
    })),
    'anims/a.vrma': strToU8('a'),
    'b.fbx': strToU8('b'),
    'notes.txt': strToU8('ignoré'),
  }));
  lib.import([zip]);
  const list = lib.list();
  assert.equal(list.length, 2);
  const a = list.find(x => x.id === 'Idles de test/a.vrma');
  assert.equal(a.label, 'Regarder le ciel');
  assert.equal(a.weight, 3);
  assert.equal(a.packInfo.author, 'Moi');
  assert.equal(list.find(x => x.id === 'Idles de test/b.fbx').category, 'sleepy');
  lib.removePack('Idles de test');
  assert.equal(lib.list().length, 0);
});

test('refuse les formats inconnus et les packs vides', () => {
  const root = tmp(), lib = new AnimationLibrary(path.join(root, 'lib'));
  const txt = path.join(root, 'a.txt'); fs.writeFileSync(txt, 'x');
  const zip = path.join(root, 'vide.zip'); fs.writeFileSync(zip, zipSync({ 'a.txt': strToU8('x') }));
  const r = lib.import([txt, zip]);
  assert.equal(r.added.length, 0);
  assert.equal(r.skipped.length, 2);
});

test('met à jour, borne la fréquence et supprime', () => {
  const root = tmp(), lib = new AnimationLibrary(path.join(root, 'lib'));
  const src = path.join(root, 'idle.vrma'); fs.writeFileSync(src, 'x');
  lib.import([src]);
  lib.update('idle.vrma', { enabled: false, category: 'talk', weight: 99 });
  const [a] = lib.list();
  assert.equal(a.enabled, false);
  assert.equal(a.category, 'talk');
  assert.equal(a.weight, 3);
  assert.throws(() => lib.update('idle.vrma', { category: 'nope' }));
  lib.remove('idle.vrma');
  assert.equal(lib.list().length, 0);
});

test('un pack ne peut pas écrire hors de son dossier', () => {
  const root = tmp(), lib = new AnimationLibrary(path.join(root, 'lib'));
  const zip = path.join(root, 'evil.zip');
  fs.writeFileSync(zip, zipSync({ '../../evil.fbx': strToU8('x') }));
  lib.import([zip]);
  assert.equal(fs.existsSync(path.join(root, 'evil.fbx')), false);
  for (const a of lib.list()) assert.ok(a.file.startsWith(path.join(root, 'lib')));
});
