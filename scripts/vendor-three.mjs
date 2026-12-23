// Copie dans src/vendor/three/addons les modules de three/examples/jsm utilisés
// par l'app, avec leurs imports relatifs. electron-builder écarte tout dossier
// « examples » des dépendances : sans cette copie, l'app installée ne charge
// ni les modèles (GLTFLoader) ni les animations Mixamo (FBXLoader).
//   node scripts/vendor-three.mjs   (lancé aussi avant npm run dist)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'node_modules', 'three', 'examples', 'jsm');
const dest = path.join(root, 'src', 'vendor', 'three', 'addons');

// Modules importés en « three/addons/… » dans src (hors vendor).
const entries = new Set();
(function scan(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (p !== path.join(root, 'src', 'vendor')) scan(p); }
    else if (/\.(m?js|html)$/.test(e.name)) for (const m of fs.readFileSync(p, 'utf8').matchAll(/three\/addons\/([\w/.-]+\.js)/g)) entries.add(m[1]);
  }
})(path.join(root, 'src'));

// Fermeture par les imports relatifs.
const todo = [...entries], done = new Set();
while (todo.length) {
  const rel = path.normalize(todo.pop());
  if (done.has(rel)) continue;
  done.add(rel);
  const code = fs.readFileSync(path.join(src, rel), 'utf8');
  for (const m of code.matchAll(/(?:import|export)[^'"]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|import\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    todo.push(path.join(path.dirname(rel), m[1] ?? m[2]));
  }
}
fs.rmSync(dest, { recursive: true, force: true });
for (const rel of done) {
  fs.mkdirSync(path.dirname(path.join(dest, rel)), { recursive: true });
  fs.copyFileSync(path.join(src, rel), path.join(dest, rel));
}
fs.copyFileSync(path.join(root, 'node_modules', 'three', 'LICENSE'), path.join(dest, 'LICENSE'));
console.log(`three/addons : ${done.size} fichiers copiés (${[...entries].join(', ')})`);
