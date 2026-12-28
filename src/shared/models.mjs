// List and export of the custom models (VRM) from the Codie.
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { API, appHome } from './device.mjs';
import { t } from './i18n.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
export const modelsDir = () => path.join(appHome(), 'models');

// One model per (slot, outfit) having a custom binding.
export async function listCustomModels(dev) {
  const chars = await dev.get(`${API}/character/list`);
  const out = [];
  for (const c of chars ?? []) {
    const lines = String(c.custom_cloths ?? '').split('\n');
    const names = c.presentation?.outfit_names ?? {};
    lines.forEach((binding, i) => {
      if (!binding.trim()) return;
      const cloth = i + 1;
      out.push({
        slot: c.slot_number, cloth, character: c.presentation?.name || c.name,
        outfit: names[cloth] || names[String(cloth)] || t('Tenue {n}', { n: cloth }),
        binding: binding.trim(), selected: c.selected_cloth === cloth,
        local: localModel(c.slot_number, cloth),
      });
    });
  }
  return out;
}

export function localModel(slot, cloth) {
  const dir = path.join(modelsDir(), `slot${slot}-cloth${cloth}`);
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
    return fs.existsSync(meta.vrm) ? meta : null;
  } catch { return null; }
}

function findFiles(dir, re, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) findFiles(p, re, acc); else if (re.test(e.name)) acc.push(p);
  }
  return acc;
}

// async -> status -> result, each step signed.
export async function exportModel(dev, { slot, cloth, character, outfit }, onProgress = () => {}) {
  const job = await dev.request('POST', `${API}/cloth/download/async`, { slot_number: slot, cloth_id: cloth });
  const jobId = job?.job_id;
  if (!jobId) throw new Error('Le Codie n’a pas renvoyé de tâche d’export');
  const deadline = Date.now() + 5 * 60_000;
  let st;
  for (;;) {
    st = await dev.get(`${API}/cloth/download/status?job_id=${encodeURIComponent(jobId)}`);
    onProgress(st.status);
    if (st.status === 'SUCCESS') break;
    if (['FAILED', 'CANCELED'].includes(st.status)) throw new Error(`Export ${st.status}: ${st.error_code || ''} ${st.message || ''}`);
    if (Date.now() > deadline) throw new Error('Export trop long (5 min)');
    await sleep(1500);
  }
  const zip = await dev.getBinary(`${API}/cloth/download/result?job_id=${encodeURIComponent(jobId)}`);
  const dir = path.join(modelsDir(), `slot${slot}-cloth${cloth}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'export.zip'), zip);
  const files = unzipSync(new Uint8Array(zip));
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('/')) continue;
    const target = path.join(dir, 'files', name);
    if (!target.startsWith(path.join(dir, 'files'))) continue; // no path outside the folder
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  const vrm = findFiles(path.join(dir, 'files'), /\.(vrm|glb)$/i)[0];
  if (!vrm) throw new Error(t('Aucun fichier VRM dans l’export ({files})', { files: Object.keys(files).join(', ') }));
  const portrait = findFiles(path.join(dir, 'files'), /\.(png|jpe?g|webp)$/i)[0] ?? null;
  const meta = { slot, cloth, character, outfit, vrm, portrait, exportedAt: Date.now(), filename: st.filename };
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
  return meta;
}

// VRM models added by hand (dragging a file into the control window).
export function importLocalVrm(file) {
  const dir = path.join(modelsDir(), 'local');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, path.basename(file));
  fs.copyFileSync(file, target);
  return { slot: 0, cloth: 0, character: path.basename(file, path.extname(file)), outfit: 'Fichier local', vrm: target };
}

export function listLocalVrms() {
  const dir = path.join(modelsDir(), 'local');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => /\.(vrm|glb)$/i.test(f))
    .map(f => ({ slot: 0, cloth: 0, character: path.basename(f, path.extname(f)), outfit: 'Fichier local', vrm: path.join(dir, f) }));
}
