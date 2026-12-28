// Characters of the Pod: selection (slots 1 to 5), outfits, automatic download
// of the model for the wallpaper and character settings.
import fs from 'node:fs';
import path from 'node:path';
import { API } from '../shared/device.mjs';
import { exportModel, localModel, modelsDir } from '../shared/models.mjs';
import { t } from '../shared/i18n.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const csv = s => String(s ?? '').split(',').map(x => x.trim()).filter(Boolean).map(Number);

// An outfit: custom model (exportable), official (encrypted on the Pod, not
// exportable) or linked to the official outfit of another character.
function outfitsOf(c, all) {
  const custom = String(c.custom_cloths ?? '').split('\n');
  const links = String(c.link_other_original_cloth ?? '').split(',');
  const original = new Set(csv(c.original_cloths));
  const available = new Set(csv(c.available_cloths));
  const names = c.presentation?.outfit_names ?? {};
  return [1, 2, 3].map(n => {
    const binding = (custom[n - 1] ?? '').trim();
    const link = (links[n - 1] ?? '').trim();
    let kind = 'none', label = '';
    if (binding) { kind = 'custom'; label = binding.replace(/\.(vrm|glb)$/i, ''); }
    else if (link) {
      const [s, k] = link.split(':').map(Number);
      const other = all.find(x => x.slot_number === s);
      kind = 'linked';
      label = `${(other?.presentation?.name || other?.name || t('Personnage {n}', { n: s })).trim()} – ${t('tenue {n}', { n: k })}`;
    } else if (original.has(n)) { kind = 'official'; label = names[n] || names[String(n)] || t('Tenue officielle {n}', { n }); }
    return {
      cloth: n, kind, label, binding, link, available: available.has(n), selected: c.selected_cloth === n,
      downloaded: kind === 'custom' && !!localModel(c.slot_number, n),
    };
  });
}

function view(c, all, current) {
  return {
    slot: c.slot_number, name: (c.presentation?.name || c.name || t('Personnage {n}', { n: c.slot_number })).trim(),
    rawName: c.name ?? '', description: c.description ?? '', sex: c.sex, cloudId: c.cloud_id || c.cloud_character_id,
    selectedCloth: c.selected_cloth, current: c.slot_number === current,
    prompt: c.character_prompt ?? '', animationIntensity: c.animation_intensity ?? 2,
    voiceId: c.voice_id ?? '', groupKey: c.group_key ?? '', ttsVolume: c.tts_volume ?? 50,
    locks: { basic: !!c.basic_info_locked, prompt: !!c.prompt_locked, voice: !!c.voice_locked },
    originalCloths: csv(c.original_cloths), availableCloths: c.available_cloths ?? '',
    linkOther: c.link_other_original_cloth ?? '',
    outfits: outfitsOf(c, all),
  };
}

export class CharacterService {
  // dev(): Device; onModel(meta): new model to display; emit(channel, data);
  // onActive({ slot, cloth }): active character of the Pod changed from the app.
  constructor({ dev, onModel, emit, onActive = () => {}, log = () => {} }) {
    Object.assign(this, { dev, onModel, emit, onActive, log });
    this.thumbs = new Map();
    this.busy = null;
  }

  #progress(step, extra = {}) { this.emit('character:progress', { step, ...extra }); }

  async list() {
    const d = this.dev();
    const [chars, slot] = await Promise.all([d.get(`${API}/character/list`), d.get(`${API}/slot`)]);
    const all = chars ?? [];
    return { current: slot.slot_number, cloth: slot.selected_cloth, characters: all.map(c => view(c, all, slot.slot_number)) };
  }

  async get(slot) {
    const { characters } = await this.list();
    const c = characters.find(x => x.slot === slot);
    if (!c) throw new Error(`personnage ${slot} introuvable`);
    return c;
  }

  // Thumbnail of a custom outfit (PNG), otherwise portrait of the local export.
  async thumb(slot, cloth, fresh = false) {
    const key = `${slot}:${cloth}`;
    if (!fresh && this.thumbs.has(key)) return this.thumbs.get(key);
    let url = null;
    try {
      const png = await this.dev().getBinary(`${API}/character/outfit/thumbnail?slot_number=${slot}&cloth_number=${cloth}`);
      if (Buffer.isBuffer(png) && png.length) url = `data:image/png;base64,${png.toString('base64')}`;
    } catch { /* no thumbnail */ }
    if (!url) {
      const m = localModel(slot, cloth);
      if (m?.portrait) try { url = `data:image/png;base64,${fs.readFileSync(m.portrait).toString('base64')}`; } catch { /* ignored */ }
    }
    this.thumbs.set(key, url);
    return url;
  }

  async #waitLoaded(timeout = 90000) {
    const end = Date.now() + timeout;
    await sleep(800);
    while (Date.now() < end) {
      const st = await this.dev().get(`${API}/character/loading/state`).catch(() => null);
      if (st && !st.is_loading) return;
      await sleep(1000);
    }
  }

  async #exclusive(fn) {
    if (this.busy) throw new Error('Un changement de personnage est déjà en cours');
    this.busy = fn();
    try { return await this.busy; } finally { this.busy = null; }
  }

  // Waits for the end of a change started from the app.
  async idle() { while (this.busy) await Promise.resolve(this.busy).catch(() => {}); }

  // The Pod changed character or outfit on its side: the wallpaper follows.
  follow(slot, cloth) {
    return this.#exclusive(async () => {
      try { return await this.ensureModel(slot, cloth); }
      finally { this.#progress('done', { slot }); }
    });
  }

  // Wallpaper model: downloaded once, then reused.
  async ensureModel(slot, cloth, { force = false } = {}) {
    const c = await this.get(slot);
    const o = c.outfits.find(x => x.cloth === cloth);
    if (o?.kind !== 'custom') return { official: true, outfit: o };
    let meta = force ? null : localModel(slot, cloth);
    // The model has changed on the Pod since the last download.
    if (meta?.binding && meta.binding !== o.binding) meta = null;
    if (!meta) {
      this.#progress('download', { slot, cloth, name: c.name });
      meta = await exportModel(this.dev(), { slot, cloth, character: c.name, outfit: o.label },
        status => this.#progress('download', { slot, cloth, name: c.name, status }));
      meta.binding = o.binding;
      fs.writeFileSync(path.join(modelsDir(), `slot${slot}-cloth${cloth}`, 'meta.json'), JSON.stringify(meta, null, 2));
      this.thumbs.delete(`${slot}:${cloth}`);
    }
    this.onModel(meta);
    return { meta };
  }

  // Changes the active character of the Pod, then updates the wallpaper.
  select(slot) {
    return this.#exclusive(async () => {
      this.#progress('switch', { slot });
      const cur = await this.dev().get(`${API}/slot`);
      if (cur.slot_number !== slot) {
        await this.dev().request('PUT', `${API}/slot`, { slot_number: slot });
        await this.#waitLoaded();
      }
      const c = await this.get(slot);
      this.onActive({ slot, cloth: c.selectedCloth });
      const r = await this.ensureModel(slot, c.selectedCloth);
      this.#progress('done', { slot });
      this.emit('character:changed', { slot });
      return r;
    });
  }

  // Applies an outfit (and possibly changes the availability or the links).
  async #apply(c, { selected = c.selectedCloth, available, links, remove } = {}) {
    const avail = new Set(csv(available ?? c.availableCloths));
    avail.add(selected);
    const body = {
      slot_number: c.slot, selected_cloth: selected,
      available_cloths: [...avail].sort().join(','),
      link_other_original_cloth: links ?? c.linkOther,
    };
    if (remove?.length) body.remove_custom_cloths = remove;
    await this.dev().request('POST', `${API}/character/outfit/apply`, body, { timeout: 120000 });
    await this.#waitLoaded();
  }

  wear(slot, cloth) {
    return this.#exclusive(async () => {
      this.#progress('outfit', { slot, cloth });
      const c = await this.get(slot);
      if (c.selectedCloth !== cloth) await this.#apply(c, { selected: cloth });
      if (c.current) this.onActive({ slot, cloth });
      const r = c.current ? await this.ensureModel(slot, cloth) : { meta: null };
      this.#progress('done', { slot });
      this.emit('character:changed', { slot });
      return r;
    });
  }

  // Availability of an outfit and link to the official outfit of another character.
  configureOutfit(slot, cloth, { available, link }) {
    return this.#exclusive(async () => {
      const c = await this.get(slot);
      const avail = new Set(csv(c.availableCloths));
      if (available === false) {
        if (c.selectedCloth === cloth) throw new Error('Impossible de masquer la tenue portée');
        avail.delete(cloth);
      } else if (available === true) avail.add(cloth);
      let links = c.linkOther;
      if (link !== undefined) {
        const parts = String(c.linkOther ?? '').split(',');
        while (parts.length < 3) parts.push('');
        parts[cloth - 1] = link || '';
        links = parts.slice(0, 3).join(',');
      }
      await this.#apply(c, { available: [...avail].join(','), links });
      this.emit('character:changed', { slot });
    });
  }

  // Replaces an outfit with a VRM file: upload, validation, application.
  uploadOutfit(slot, cloth, file) {
    return this.#exclusive(async () => {
      const d = this.dev();
      const stat = fs.statSync(file);
      if (stat.size > 200 * 1024 * 1024) throw new Error('Modèle trop lourd (200 Mo au plus)');
      const filename = path.basename(file);
      this.#progress('upload', { slot, cloth, status: 'PENDING_UPLOAD' });
      const job = await d.request('POST', `${API}/cloth/upload/job`, { slot_number: slot, cloth_id: cloth, filename, transport_encoding: 'identity' });
      const form = new FormData();
      form.append('file', new Blob([fs.readFileSync(file)], { type: 'application/octet-stream' }), filename);
      this.#progress('upload', { slot, cloth, status: 'UPLOADING' });
      await d.postForm(`${API}/cloth/upload/job/${encodeURIComponent(job.job_id)}/file`, form, 5 * 60000);
      const end = Date.now() + 5 * 60000;
      for (;;) {
        const st = await d.get(`${API}/cloth/upload/status?job_id=${encodeURIComponent(job.job_id)}`);
        this.#progress('upload', { slot, cloth, status: st.status });
        if (st.status === 'SUCCESS') break;
        if (['FAILED', 'CANCELED'].includes(st.status)) throw new Error(t('Envoi refusé : {error}', { error: `${st.error_code || ''} ${st.message || ''}`.trim() }));
        if (Date.now() > end) throw new Error('Envoi trop long (5 min)');
        await sleep(1500);
      }
      const c = await this.get(slot);
      this.#progress('outfit', { slot, cloth });
      await this.#apply(c, { selected: c.selectedCloth });
      this.thumbs.delete(`${slot}:${cloth}`);
      // The file is already here: no need to download it again from the Pod.
      const dir = path.join(modelsDir(), `slot${slot}-cloth${cloth}`);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
      const vrm = path.join(dir, 'files', filename);
      fs.copyFileSync(file, vrm);
      const meta = { slot, cloth, character: c.name, outfit: filename, vrm, portrait: null, exportedAt: Date.now(), filename, binding: filename };
      fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
      if (c.current && c.selectedCloth === cloth) this.onModel(meta);
      this.#progress('done', { slot });
      this.emit('character:changed', { slot });
    });
  }

  removeOutfit(slot, cloth) {
    return this.#exclusive(async () => {
      await this.dev().request('DELETE', `${API}/cloth/model?slot_number=${slot}&cloth_id=${cloth}`);
      fs.rmSync(path.join(modelsDir(), `slot${slot}-cloth${cloth}`), { recursive: true, force: true });
      this.thumbs.delete(`${slot}:${cloth}`);
      this.emit('character:changed', { slot });
    });
  }

  async update(slot, patch) {
    const allowed = ['name', 'description', 'sex', 'character_prompt', 'animation_intensity', 'voice_id', 'group_key', 'tts_volume'];
    const body = { slot_number: slot };
    for (const k of allowed) if (patch[k] !== undefined) body[k] = patch[k];
    await this.dev().request('PUT', `${API}/character`, body);
    this.emit('character:changed', { slot });
    return this.get(slot);
  }

  // Voice cloning: sends the sample (local file or base64 recorded on the Pod).
  async uploadVoice({ voiceId, groupKey, file, audioBase64, format = 'wav', text, name }) {
    const data = file ? fs.readFileSync(file) : Buffer.from(audioBase64, 'base64');
    if (data.length > 10 * 1024 * 1024) throw new Error('Échantillon trop lourd (10 Mo au plus)');
    const fname = file ? path.basename(file) : `enregistrement.${format}`;
    const form = new FormData();
    form.append('voice_id', String(voiceId));
    form.append('group_key', groupKey);
    if (text) form.append('text', text);
    if (name) form.append('voice_name', name);
    form.append('file', new Blob([data]), fname);
    return this.dev().postForm(`${API}/voice_clone/upload`, form, 3 * 60000);
  }
}
