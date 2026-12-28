// Gathers everything needed to publish into ../Publication:
// installer (.zip), descriptions, announcements and changelog, captures, example
// scenes, icons, licences, source code and checksums.
//   node scripts/make-release.mjs [folder of composed captures]
// The folder is not emptied: files of previous versions and those added by hand
// stay; those of this version are replaced.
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

// Installer, in a .zip (some sites refuse .exe files)
const setup = `Codie-Wallpaper-Setup-${pkg.version}.exe`;
const setupZip = `Codie-Wallpaper-Setup-${pkg.version}.zip`;
const setupBytes = fs.readFileSync(r('dist', setup));
fs.writeFileSync(d(setupZip), zipSync({ [setup]: [setupBytes, { level: 6 }] }));

// Guide, descriptions, announcements and changelog
copy(r('release-src', 'GUIDE-PUBLICATION.fr.md'), d('LISEZ-MOI - guide de publication.md'));
// description.<language>.md, annonce.<language>.md, changelog-<version>.<language>.md
const TEXT = { annonce: 'annonce-discord', description: 'description-codiehub' };
for (const f of fs.readdirSync(r('release-src'))) {
  const m = /^(description|annonce|changelog-[\d.]+)\.([\w-]+)\.md$/.exec(f);
  if (m) copy(r('release-src', f), d('textes', m[2], `${TEXT[m[1]] ?? m[1]}.md`));
}

// Captures
if (shots && fs.existsSync(shots)) fs.cpSync(shots, d('captures'), { recursive: true });

// Presentation banners (5 languages) and their editable source
for (const f of fs.readdirSync(r('release-src', 'banner'))) {
  if (/^banniere-.*\.jpg$/.test(f)) copy(r('release-src', 'banner', f), d('banniere', f));
  else copy(r('release-src', 'banner', f), d('banniere', 'source', f));
}

// Example scenes, icons, licences
for (const f of fs.readdirSync(r('examples', 'scenes'))) copy(r('examples', 'scenes', f), d('scenes', f));
copy(r('build', 'icon.png'), d('icone', 'icon-1024.png'));
copy(r('build', 'icon.ico'), d('icone', 'icon.ico'));
copy(r('LICENSE'), d('licences', 'LICENSE.txt'));
copy(r('THIRD_PARTY_NOTICES.txt'), d('licences', 'THIRD_PARTY_NOTICES.txt'));
copy(r('README.md'), d('README.md'));
copy(r('README.fr.md'), d('README.fr.md'));

// Source code (MIT licence): without node_modules or generated files.
const source = `codie-wallpaper-${pkg.version}-source.zip`;
const files = {};
const add = (rel, abs = r(rel)) => {
  const st = fs.statSync(abs);
  if (st.isDirectory()) { for (const f of fs.readdirSync(abs)) add(path.posix.join(rel, f), path.join(abs, f)); return; }
  files[`codie-wallpaper-${pkg.version}/${rel}`] = [fs.readFileSync(abs), { level: /\.(png|jpe?g|ico|codiescene|zip)$/i.test(rel) ? 0 : 6 }];
};
for (const p of ['src', 'scripts', 'test', 'examples', 'build', 'release-src', 'package.json', 'package-lock.json', 'README.md', 'README.fr.md', 'CONTRIBUTING.md', 'docs', 'LICENSE', 'THIRD_PARTY_NOTICES.txt']) if (fs.existsSync(r(p))) add(p);
fs.writeFileSync(d(source), zipSync(files));

// Checksums of this version (the .exe: the one inside the .zip)
const sums = [
  `${sha(fs.readFileSync(d(setupZip)))}  ${setupZip}`,
  `${sha(setupBytes)}  ${setup} (dans ${setupZip})`,
  `${sha(fs.readFileSync(d(source)))}  ${source}`,
  ...fs.readdirSync(d('scenes')).map(f => `${sha(fs.readFileSync(d('scenes', f)))}  scenes/${f}`),
];
fs.writeFileSync(d(`SHA256SUMS-${pkg.version}.txt`), `${sums.join('\n')}\n`);
console.log(dest);
