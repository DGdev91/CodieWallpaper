// Liste les bibliothèques livrées avec l'application et leurs licences.
//   node scripts/third-party.mjs > THIRD_PARTY_NOTICES.txt
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const tree = JSON.parse(execSync('npm ls --omit=dev --all --json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const seen = new Map();
(function walk(deps = {}) {
  for (const [name, d] of Object.entries(deps)) {
    const key = `${name}@${d.version}`;
    if (!seen.has(key) && d.version) seen.set(key, name);
    walk(d.dependencies);
  }
})(tree.dependencies);

let out = 'Codie Wallpaper includes the following third-party software.\n\n';
out += 'Electron (MIT) — https://github.com/electron/electron — Copyright (c) Electron contributors, GitHub Inc.\n';
out += 'Chromium and Node.js are distributed with Electron under their own licenses (see LICENSES.chromium.html in the installation folder).\n\n';
out += 'MediaPipe Pose Landmarker model (src/studio/models/pose_landmarker_full.task, Apache-2.0) — https://ai.google.dev/edge/mediapipe — Copyright Google LLC. Used by the animation studio for pose capture.\n\n';
for (const [key, name] of [...seen].sort()) {
  const dir = path.join('node_modules', ...name.split('/'));
  let pkg = {};
  try { pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch { continue; }
  const lic = fs.readdirSync(dir).find(f => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  out += `${'='.repeat(78)}\n${key} — ${pkg.license ?? 'see license'}${pkg.homepage ? ` — ${pkg.homepage}` : ''}\n${'-'.repeat(78)}\n`;
  out += lic ? `${fs.readFileSync(path.join(dir, lic), 'utf8').trim()}\n\n` : '(no license file in package)\n\n';
}
process.stdout.write(out);
