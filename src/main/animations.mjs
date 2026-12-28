// Library of community animations.
//
// Folder: <appHome>/animations. A single file (.vrma, .fbx, .vmd) or a pack (.zip)
// that is imported is copied there; a pack is extracted into its own subfolder.
// The settings of each animation (enabled, category, frequency) are in
// library.json, indexed by relative path.
//
// Format of a pack (.zip):
//   pack.json      (optional)
//   *.vrma / *.fbx / *.vmd (anywhere in the archive)
// pack.json:
//   { "name": "Someone's idles", "author": "Someone", "license": "CC-BY 4.0",
//     "url": "https://…",
//     "animations": [ { "file": "idle_01.fbx", "label": "Scratch head",
//                       "category": "idle", "weight": 1.5 } ] }
// Categories: idle (rest, at random), greeting (when the mouse comes back),
// sleepy (at night), talk (while the character speaks), gesture (only as the
// gesture of an emotion, never at random).
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { t } from '../shared/i18n.mjs';

export const CATEGORIES = ['idle', 'greeting', 'sleepy', 'talk', 'gesture'];
const EXT = /\.(vrma|fbx|vmd)$/i;

export class AnimationLibrary {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'library.json');
    fs.mkdirSync(dir, { recursive: true });
    this.status = {}; // id -> { ok, error } reported by the renderer
  }

  #read() {
    try { return JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { return { items: {}, packs: {} }; }
  }
  #write(db) { fs.writeFileSync(this.file, JSON.stringify(db, null, 2)); }

  #scan(dir = this.dir, acc = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) this.#scan(p, acc);
      else if (EXT.test(e.name)) acc.push(p);
    }
    return acc;
  }

  // Full list, with default values for new files.
  list() {
    const db = this.#read();
    db.items ??= {}; db.packs ??= {};
    let changed = false;
    const out = [];
    for (const file of this.#scan().sort()) {
      const id = path.relative(this.dir, file).split(path.sep).join('/');
      let it = db.items[id];
      if (!it) {
        it = { enabled: true, category: guessCategory(id), weight: 1.5, label: prettyName(id) };
        db.items[id] = it; changed = true;
      }
      const pack = id.includes('/') ? id.split('/')[0] : null;
      out.push({ id, file, ...it, pack, packInfo: pack ? db.packs[pack] ?? null : null, status: this.status[id] ?? null });
    }
    // Entries whose file has disappeared.
    for (const id of Object.keys(db.items)) {
      if (!out.some(a => a.id === id)) { delete db.items[id]; changed = true; }
    }
    if (changed) this.#write(db);
    return out;
  }

  update(id, patch) {
    const db = this.#read();
    if (!db.items?.[id]) throw new Error(`animation inconnue : ${id}`);
    const it = db.items[id];
    if (patch.enabled !== undefined) it.enabled = !!patch.enabled;
    if (patch.category !== undefined) {
      if (!CATEGORIES.includes(patch.category)) throw new Error('catégorie invalide');
      it.category = patch.category;
    }
    if (patch.weight !== undefined) it.weight = Math.min(3, Math.max(0.2, Number(patch.weight) || 1));
    if (patch.project) it.project = String(patch.project); // studio project, to reopen it
    if (patch.label !== undefined) it.label = String(patch.label).slice(0, 80);
    this.#write(db);
  }

  remove(id) {
    const file = path.join(this.dir, ...id.split('/'));
    if (!file.startsWith(this.dir + path.sep)) throw new Error('chemin invalide');
    fs.rmSync(file, { force: true });
    // Empty pack folder: it is removed.
    const pack = id.includes('/') ? path.join(this.dir, id.split('/')[0]) : null;
    if (pack && !this.#scan(pack).length) {
      fs.rmSync(pack, { recursive: true, force: true });
      const db = this.#read();
      delete db.packs?.[id.split('/')[0]];
      this.#write(db);
    }
    this.list();
  }

  removePack(pack) {
    const dir = path.join(this.dir, pack);
    if (!dir.startsWith(this.dir + path.sep) || pack.includes('/') || pack.includes('\\')) throw new Error('pack invalide');
    fs.rmSync(dir, { recursive: true, force: true });
    const db = this.#read();
    delete db.packs?.[pack];
    this.#write(db);
    this.list();
  }

  // Imports .vrma / .fbx / .vmd / .zip files. Returns a summary.
  import(files) {
    const added = [], skipped = [];
    for (const src of files) {
      const name = path.basename(src);
      if (/\.zip$/i.test(name)) {
        try { added.push(...this.#importPack(src)); } catch (e) { skipped.push(`${name} : ${e.message}`); }
      } else if (EXT.test(name)) {
        const target = uniquePath(path.join(this.dir, name));
        fs.copyFileSync(src, target);
        added.push(path.basename(target));
      } else {
        skipped.push(t('{name} : format non pris en charge', { name }));
      }
    }
    this.list();
    return { added, skipped };
  }

  #importPack(zipFile) {
    const entries = unzipSync(new Uint8Array(fs.readFileSync(zipFile)));
    const names = Object.keys(entries).filter(n => !n.endsWith('/'));
    const anims = names.filter(n => EXT.test(n));
    if (!anims.length) throw new Error('aucune animation .vrma, .fbx ou .vmd dans l’archive');
    let info = {};
    const manifest = names.find(n => /(^|\/)pack\.json$/i.test(n));
    if (manifest) {
      try { info = JSON.parse(new TextDecoder().decode(entries[manifest])); } catch { throw new Error('pack.json illisible'); }
    }
    const folder = safeName(info.name || path.basename(zipFile, path.extname(zipFile)));
    const dir = uniquePath(path.join(this.dir, folder));
    fs.mkdirSync(dir, { recursive: true });
    const packId = path.basename(dir);
    const db = this.#read();
    db.items ??= {}; db.packs ??= {};
    const meta = new Map((info.animations ?? []).map(a => [String(a.file).replace(/\\/g, '/'), a]));
    const out = [];
    for (const n of anims) {
      const base = path.basename(n);
      const target = path.join(dir, base);
      if (!target.startsWith(dir + path.sep)) continue;
      fs.writeFileSync(target, entries[n]);
      const m = meta.get(n) ?? meta.get(base) ?? {};
      const id = `${packId}/${base}`;
      db.items[id] = {
        enabled: true,
        category: CATEGORIES.includes(m.category) ? m.category : guessCategory(base),
        weight: Math.min(3, Math.max(0.2, Number(m.weight) || 1.5)),
        label: String(m.label || prettyName(base)).slice(0, 80),
      };
      out.push(id);
    }
    db.packs[packId] = {
      name: String(info.name || packId).slice(0, 80),
      author: info.author ? String(info.author).slice(0, 80) : null,
      license: info.license ? String(info.license).slice(0, 80) : null,
      url: typeof info.url === 'string' && /^https:\/\//.test(info.url) ? info.url : null,
      importedAt: Date.now(),
    };
    this.#write(db);
    return out;
  }
}

function prettyName(id) {
  return path.basename(id).replace(EXT, '').replace(/[_-]+/g, ' ').trim();
}

// Guesses the category from the file name (in English or French).
function guessCategory(id) {
  const n = id.toLowerCase();
  if (/(wave|greet|hello|salut|coucou|bonjour)/.test(n)) return 'greeting';
  if (/(sleep|yawn|tired|doze|dormir|bailler|bâiller|fatigu)/.test(n)) return 'sleepy';
  if (/(talk|speak|explain|parler|discut)/.test(n)) return 'talk';
  return 'idle';
}

function safeName(s) {
  return String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^\.+/, '').slice(0, 60).trim() || 'pack';
}

function uniquePath(p) {
  if (!fs.existsSync(p)) return p;
  const ext = path.extname(p), base = p.slice(0, p.length - ext.length);
  for (let i = 2; ; i++) { const c = `${base} (${i})${ext}`; if (!fs.existsSync(c)) return c; }
}
