// The importmap of wallpaper.html is allowed by its hash in the CSP: changing one
// without the other prevents the wallpaper from starting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';

test('l’empreinte CSP de wallpaper.html correspond à son importmap', () => {
  const html = fs.readFileSync(new URL('../src/renderer/wallpaper.html', import.meta.url), 'utf8');
  const map = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1].replace(/\r\n/g, '\n');
  const sha = `'sha256-${crypto.createHash('sha256').update(map).digest('base64')}'`;
  assert.ok(html.includes(sha), `CSP à mettre à jour : ${sha}`);
});

test('les modules three/addons de l’importmap existent', () => {
  for (const f of ['loaders/GLTFLoader.js', 'loaders/FBXLoader.js', 'controls/OrbitControls.js', 'controls/TransformControls.js']) {
    assert.ok(fs.existsSync(new URL(`../src/vendor/three/addons/${f}`, import.meta.url)), f);
  }
});
