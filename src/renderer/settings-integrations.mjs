// Réglages › Intégrations : outils externes déclarés sur le Pod (API
// /tool-integrations, protocole v1). Lecture seule pour l'instant : on voit ce
// que d'autres programmes (plugin d'agents, Waifu Bridge…) ont déclaré.
import { t, tn } from './i18n.mjs';

const $ = id => document.getElementById(id);
const A = (method, sub, body) => window.codie.api(method, sub, body);
const RISK = { read: 'lecture', reversible: 'réversible', consequential: 'important' };

let loadSeq = 0;
// quiet : rafraîchissement automatique, sans le message « Lecture… » ni effacer la liste en cas d'échec.
export async function loadIntegrations(device, { quiet = false } = {}) {
  const seq = ++loadSeq;
  const box = $('intList');
  if (!device?.paired) { box.innerHTML = ''; box.append(Object.assign(document.createElement('p'), { className: 'muted', textContent: t('Aucun Pod appairé.') })); return; }
  if (!quiet) box.innerHTML = `<p class="muted">${t('Lecture des intégrations du Pod…')}</p>`;
  let list;
  try { list = await A('GET', '/tool-integrations'); } catch (e) {
    if (seq !== loadSeq || quiet) return;
    box.innerHTML = '';
    box.append(Object.assign(document.createElement('p'), { className: 'muted', textContent: e.status === 404 || e.code === 'CAPABILITY_REQUIRED'
      ? t('Ce Pod ne gère pas encore les intégrations (logiciel 1.6.0 ou plus récent requis).') : t('Intégrations illisibles : {error}', { error: e.message }) }));
    return;
  }
  if (seq !== loadSeq) return; // une lecture plus récente est en cours
  list = Array.isArray(list) ? list : [];
  const used = list.reduce((n, i) => n + (i.tools?.length ?? 0), 0);
  if (!list.length) { box.innerHTML = ''; box.append(Object.assign(document.createElement('p'), { className: 'muted', textContent: t('Aucune intégration déclarée sur ce Pod.') })); return; }
  box.replaceChildren(...list.map(i => {
    const el = document.createElement('div');
    el.className = 'int';
    const head = document.createElement('div');
    head.className = 'head';
    const name = document.createElement('span');
    name.textContent = i.name || i.integration_id;
    name.translate = false;
    const st = document.createElement('span');
    st.className = `state ${i.online ? 'ok' : ''}`;
    st.textContent = [i.enabled ? null : t('désactivée'), i.online ? t('en ligne') : t('hors ligne')].filter(Boolean).join(' · ');
    head.append(name, st);
    const tools = document.createElement('div');
    tools.className = 'tools';
    tools.translate = false;
    tools.textContent = (i.tools ?? []).map(x => `${x.name} (${t(RISK[x.risk] ?? String(x.risk ?? ''))}${x.confirmation_required ? `, ${t('confirmation')}` : ''})`).join(' · ') || t('aucun outil');
    el.append(head, tools);
    return el;
  }));
  const note = document.createElement('p');
  note.className = 'muted small';
  note.textContent = t('{used} outil(s) sur 16 utilisés.', { used }) + ' ' + tn(list.length, '{n} intégration.', '{n} intégrations.');
  box.append(note);
}

$('intRefresh').onclick = () => window.dispatchEvent(new CustomEvent('settings:reload-integrations'));
