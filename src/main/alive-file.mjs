// Diagram of the Alive mode (<appHome>/alive.json), read by the studio, the
// wallpaper and the OBS page. Without a file, it is created once from the choices
// made in the settings before 2.2 (categories, emotion gestures).
import fs from 'node:fs';
import { defaultAlive, normalizeAlive } from '../shared/alive.mjs';

export class AliveFile {
  constructor(file, { library, settings, t = s => s }) { Object.assign(this, { file, library, settings, t }); }
  defaults() {
    const s = this.settings() ?? {};
    return defaultAlive({ library: this.library(), emotions: s.emotions?.map ?? {}, builtin: s.animBuiltin !== false, t: this.t });
  }
  load() {
    if (fs.existsSync(this.file)) {
      let saved = null;
      try { saved = normalizeAlive(JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch { /* unreadable */ }
      if (saved) return saved;
      fs.copyFileSync(this.file, `${this.file}.illisible`); // kept, instead of being overwritten
    }
    return this.save(this.defaults());
  }
  save(data) {
    const a = normalizeAlive(data);
    if (!a) throw new Error('il faut au moins une boucle');
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(a, null, 2));
    fs.renameSync(`${this.file}.tmp`, this.file);
    return a;
  }
}
