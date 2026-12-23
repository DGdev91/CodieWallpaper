// Premier démarrage : choix du personnage affiché, une fois le Pod appairé.
// Seules les tenues personnalisées (VRM) peuvent s'afficher sur le PC : les
// tenues officielles restent chiffrées sur le Pod.
import { t } from './i18n.mjs';

const $ = id => document.getElementById(id);
const api = window.codie;
api.windowEnv().then(env => { if (!env.mica) document.body.classList.add('solid'); });

let busy = false;
function status(text, error = false) {
  $('status').textContent = text;
  $('status').className = error ? 'error' : 'muted';
}
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function setBusy(on) {
  busy = on;
  for (const b of document.querySelectorAll('button')) b.disabled = on;
}

async function choose(c, o, current) {
  if (busy) return;
  setBusy(true);
  status(t('Préparation de {name}…', { name: c.name }));
  try {
    // Personnage déjà actif : changer de tenue suffit (le modèle est téléchargé).
    // Sinon, on règle d'abord la tenue, puis on active le personnage.
    if (c.slot === current) await api.charWear(c.slot, o.cloth);
    else {
      if (c.selectedCloth !== o.cloth) await api.charWear(c.slot, o.cloth);
      await api.charSelect(c.slot);
    }
    await api.welcomeDone();
  } catch (e) {
    status(e.message, true);
    setBusy(false);
  }
}

function card(c, current) {
  const box = el('div', 'card' + (c.slot === current ? ' current' : ''));
  const img = el('div', 'img', (c.name[0] ?? '?').toUpperCase());
  img.translate = false;
  const body = el('div', 'body');
  const name = el('div', 'name', c.name);
  name.translate = false;
  body.append(name);
  const usable = c.outfits.filter(o => o.kind === 'custom');
  if (usable.length) {
    const list = el('div', 'outfits');
    for (const o of usable) {
      const b = el('button', 'primary', usable.length > 1 ? t('Afficher : {outfit}', { outfit: o.label }) : t('Afficher'));
      b.onclick = () => choose(c, o, current);
      list.append(b);
    }
    body.append(list);
    // Miniature de la première tenue affichable.
    api.charThumb(c.slot, (usable.find(o => o.cloth === c.selectedCloth) ?? usable[0]).cloth).then(url => {
      if (url) { img.style.backgroundImage = `url("${url}")`; img.textContent = ''; }
    }).catch(() => {});
  } else {
    body.append(el('div', 'note muted', t('Tenues officielles seulement : elles ne peuvent pas s’afficher sur le PC. Ajoute une tenue VRM à ce personnage.')));
    const b = el('button', 'ghost', t('Ajouter une tenue…'));
    b.onclick = () => api.charOpen(c.slot, 'outfits');
    body.append(b);
  }
  box.append(img, body);
  return box;
}

async function load() {
  try {
    const { current, characters } = await api.charList();
    const list = characters.filter(c => c.outfits.some(o => o.kind !== 'none'));
    $('list').replaceChildren(...list.map(c => card(c, current)));
    if (!list.length) $('list').replaceChildren(el('p', 'muted', t('Aucun personnage sur le Pod.')));
    status('');
  } catch (e) {
    $('list').replaceChildren();
    status(t('Pod injoignable : {error}', { error: e.message }), true);
  }
}

api.on('character:progress', p => {
  if (p.step === 'download') status(t('Téléchargement du modèle de {name}…', { name: p.name ?? '' }));
  else if (p.step === 'switch' || p.step === 'outfit') status(t('Changement de personnage…'));
});
// Une tenue ajoutée dans la fenêtre du personnage apparaît ici.
api.on('character:changed', () => { if (!busy) load(); });
window.addEventListener('focus', () => { if (!busy) load(); });

$('laterBtn').onclick = () => api.welcomeDone();
$('importBtn').onclick = async () => {
  try {
    const m = await api.importModel();
    if (!m) return;
    await api.setSettings({ model: m });
    await api.welcomeDone();
  } catch (e) { status(e.message, true); }
};

load();
