// Rassemble tout ce qu'il faut pour publier dans ../Publication :
// installateur (.zip), descriptions, annonces et changelog, captures, scènes
// d'exemple, icônes, licences, code source et sommes de contrôle.
//   node scripts/make-release.mjs [dossier des captures composées]
// Le dossier n'est pas vidé : les fichiers des versions précédentes et ceux
// ajoutés à la main restent ; ceux de cette version sont remplacés.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const dest = path.resolve(root, '..', 'Publication');
const shots = process.argv[2];
const r = (...p) => path.join(root, ...p);
const d = (...p) => path.join(dest, ...p);
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');

fs.mkdirSync(dest, { recursive: true });

// Installateur, dans un .zip (certains sites refusent les .exe)
const setup = `Codie-Wallpaper-Setup-${pkg.version}.exe`;
const setupZip = `Codie-Wallpaper-Setup-${pkg.version}.zip`;
const setupBytes = fs.readFileSync(r('dist', setup));
fs.writeFileSync(d(setupZip), zipSync({ [setup]: [setupBytes, { level: 6 }] }));

// Guide, descriptions, annonces et changelog
copy(r('release-src', 'GUIDE-PUBLICATION.fr.md'), d('LISEZ-MOI - guide de publication.md'));
// description.<langue>.md, annonce.<langue>.md, changelog-<version>.<langue>.md
const TEXT = { annonce: 'annonce-discord', description: 'description-codiehub' };
for (const f of fs.readdirSync(r('release-src'))) {
  const m = /^(description|annonce|changelog-[\d.]+)\.([\w-]+)\.md$/.exec(f);
  if (m) copy(r('release-src', f), d('textes', m[2], `${TEXT[m[1]] ?? m[1]}.md`));
}

// Captures
if (shots && fs.existsSync(shots)) fs.cpSync(shots, d('captures'), { recursive: true });

// Bannières de présentation (5 langues) et leur source modifiable
for (const f of fs.readdirSync(r('release-src', 'banner'))) {
  if (/^banniere-.*\.jpg$/.test(f)) copy(r('release-src', 'banner', f), d('banniere', f));
  else copy(r('release-src', 'banner', f), d('banniere', 'source', f));
}

// Scènes d'exemple, icônes, licences
for (const f of fs.readdirSync(r('examples', 'scenes'))) copy(r('examples', 'scenes', f), d('scenes', f));
copy(r('build', 'icon.png'), d('icone', 'icon-1024.png'));
copy(r('build', 'icon.ico'), d('icone', 'icon.ico'));
copy(r('LICENSE'), d('licences', 'LICENSE.txt'));
copy(r('THIRD_PARTY_NOTICES.txt'), d('licences', 'THIRD_PARTY_NOTICES.txt'));
copy(r('README.md'), d('README.md'));
copy(r('README.fr.md'), d('README.fr.md'));

// Code source (licence MIT) : sans node_modules ni fichiers générés.
const source = `codie-wallpaper-${pkg.version}-source.zip`;
const files = {};
const add = (rel, abs = r(rel)) => {
  const st = fs.statSync(abs);
  if (st.isDirectory()) { for (const f of fs.readdirSync(abs)) add(path.posix.join(rel, f), path.join(abs, f)); return; }
  files[`codie-wallpaper-${pkg.version}/${rel}`] = [fs.readFileSync(abs), { level: /\.(png|jpe?g|ico|codiescene|zip)$/i.test(rel) ? 0 : 6 }];
};
for (const p of ['src', 'scripts', 'test', 'examples', 'build', 'release-src', 'package.json', 'package-lock.json', 'README.md', 'README.fr.md', 'CONTRIBUTING.md', 'docs', 'LICENSE', 'THIRD_PARTY_NOTICES.txt']) if (fs.existsSync(r(p))) add(p);
fs.writeFileSync(d(source), zipSync(files));

// Sommes de contrôle de cette version (l'.exe : celui contenu dans le .zip)
const sums = [
  `${sha(fs.readFileSync(d(setupZip)))}  ${setupZip}`,
  `${sha(setupBytes)}  ${setup} (dans ${setupZip})`,
  `${sha(fs.readFileSync(d(source)))}  ${source}`,
  ...fs.readdirSync(d('scenes')).map(f => `${sha(fs.readFileSync(d('scenes', f)))}  scenes/${f}`),
];
fs.writeFileSync(d(`SHA256SUMS-${pkg.version}.txt`), `${sums.join('\n')}\n`);
console.log(dest);
