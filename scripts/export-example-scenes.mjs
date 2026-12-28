// Exports the example scenes (in French, the source language) to
// examples/scenes, with a thumbnail taken from the preview captures.
//   node scripts/export-example-scenes.mjs <images folder> <thumbnails folder>
// The thumbnails folder contains <scene name>.jpg (480 px wide).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { SceneStore } from '../src/main/scenes.mjs';

const [images, thumbs] = process.argv.slice(2);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'codie-scenes-'));
execFileSync(process.execPath, ['scripts/make-example-scene.mjs', images, tmp], { stdio: 'ignore' });
const store = new SceneStore(tmp);
const FILES = {
  'Exemple : coucher de soleil': 'coucher-de-soleil',
  'Chambre douillette, nuit de pluie': 'chambre-nuit-pluie',
  'Toit de l’école au coucher du soleil': 'toit-coucher-soleil',
  'Ruelle néon sous la pluie': 'ruelle-neon',
};
for (const s of store.list()) {
  const th = path.join(thumbs, `${FILES[s.name]}.jpg`);
  if (fs.existsSync(th)) store.setThumbnail(s.id, fs.readFileSync(th));
  console.log(store.exportTo(s.id, path.resolve('examples/scenes', `${FILES[s.name]}.codiescene`)), fs.existsSync(th) ? '(miniature)' : '');
}
fs.rmSync(tmp, { recursive: true, force: true });
