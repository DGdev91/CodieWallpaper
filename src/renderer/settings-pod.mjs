// Réglages › Pod : appareil, écran, intelligence (comptes et rôles), à propos
// de toi et consigne globale, langue, proactivité, alarmes et rappels, lumières.
// Tout est lu et écrit sur le Pod actif par l'API locale.
import { t } from './i18n.mjs';
import { renderAt, layout } from '../shared/lights-engine.mjs';

const $ = id => document.getElementById(id);
const api = window.codie;
const A = (method, sub, body) => api.api(method, sub, body);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const btn = (text, cls, onclick, title) => { const b = el('button', cls, text); if (onclick) b.onclick = onclick; if (title) b.title = title; return b; };
const status = (text, err) => window.dispatchEvent(new CustomEvent('settings:status', { detail: { text, err } }));
const fail = e => status(e?.message ?? String(e), true);

const AI_LANGS = { en: 'English', zh: '简体中文', 'zh-TW': '繁體中文', ja: '日本語', fr: 'Français', es: 'Español', de: 'Deutsch', ko: '한국어', it: 'Italiano', pt: 'Português' };
const CAPS = { llm: ['Converser', 'Le cerveau : comprend et répond.'], vlm: ['Voir', 'Décrit les photos et les captures.'], asr: ['Entendre', 'Transcrit ta voix.'], tts: ['Parler', 'Sa voix.'], realtime_conversation: ['Conversation en temps réel', 'Voix directe, sans étapes (avancé).'], live_conversation: ['Conversation en direct', 'Mode « live » du Pod (avancé).'] };
const CRED = { valid: 'clé valide', invalid: 'clé refusée', missing: 'sans clé', untested: 'clé non testée', unavailable: 'service indisponible' };
const PROVIDER_COLORS = { anthropic: '#c96442', openai: '#10a37f', gemini: '#4285f4', deepseek: '#4d6bfe', qwen: '#615ced', xai: '#222', elevenlabs: '#000', custom_openai_compatible: '#666' };
const COOLDOWNS = [[0, 'à chaque fois'], [300, 'au plus toutes les 5 min'], [600, 'au plus toutes les 10 min'], [1800, 'au plus toutes les 30 min'], [3600, 'au plus une fois par heure'], [21600, 'au plus toutes les 6 heures'], [86400, 'au plus une fois par jour']];
const TRIGGERS = {
  time_greeting: ['Bonjour et bonsoir', 'Elle te salue le matin et le soir.'],
  idle_recovery: ['Retour après une absence', 'Elle te parle quand tu reviens après un moment sans lui parler.'],
  character_changed: ['Changement de personnage', 'Le nouveau personnage se présente.'],
  outfit_changed: ['Nouvelle tenue', 'Elle réagit à sa nouvelle tenue.'],
  vision_smile: ['Ton sourire', 'Elle remarque que tu souris.', true],
  vision_proximity: ['Tu t’approches', 'Tu viens près du Pod.', true],
  vision_gesture: ['Un geste de la main', 'Coucou, pouce levé…', true],
};
const DAYS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const RINGTONES = [['ringtone_default', 'Sonnerie normale'], ['ringtone_soft', 'Douce'], ['ringtone_nature', 'Nature']];

let D = null;          // dernières données lues
let loaded = false;
let device = null;
const tested = new Map(); // profil -> modèles proposés par le test de connexion

function kv(box, rows) {
  box.replaceChildren(...rows.filter(([, v]) => v != null && v !== '').flatMap(([k, v]) => [el('dt', '', t(k)), el('dd', '', String(v))]));
}
function showErrors(errs) {
  const p = $('podError');
  p.hidden = !errs.length;
  p.textContent = errs.length ? t('Certains réglages du Pod sont indisponibles : {error}', { error: errs.join(' · ') }) : '';
}

export function reloadPod() { loaded = false; }
export async function loadPod(dev) {
  device = dev;
  if (!dev?.paired) { kv($('podInfo'), [['État', t('Aucun Pod appairé : va dans Connexion.')]]); return; }
  if (loaded) return;
  loaded = true;
  const errs = [];
  const get = (sub, label) => A('GET', sub).catch(e => { errs.push(`${t(label)} (${e.message})`); return null; });
  const [system, brightness, screen, lang, backend, profiles, catalog, routes, about, prompt, proactive, alarms, memos, lights, applied, master] = await Promise.all([
    get('/system', 'appareil'), get('/device/brightness', 'luminosité'), get('/device/screen', 'écran'), get('/ai-language', 'langue'),
    get('/ai/backend', 'service'), get('/ai/provider-profiles', 'comptes'), get('/ai/providers/catalog', 'fournisseurs'), get('/ai/capability-routes', 'rôles'),
    get('/ai/about-me', 'à propos'), get('/ai/system-prompt', 'consigne'), get('/proactive/config', 'proactivité'), get('/alarm/list', 'alarmes'), get('/memos', 'rappels'),
    get('/light-projects', 'lumières'), get('/light-projects/applied', 'lumière appliquée'), get('/light-master-switch', 'interrupteur des lumières'),
  ]);
  const st = await api.state().catch(() => null);
  D = { globalPrompt: st?.settings?.globalPrompt ?? null, system, brightness, screen, lang, backend, profiles: profiles ?? [], catalog: catalog ?? [], routes: routes ?? [], about: about?.about_me ?? null, prompt, proactive: proactive?.config ?? null, alarms: alarms ?? [], memos: memos ?? [], lights: lights ?? [], applied, master };
  showErrors(errs);
  renderAll();
}
function renderAll() { renderInfo(); renderScreen(); renderAi(); renderAbout(); renderLang(); renderProactive(); renderAlarms(); renderLights(); }

// ---- Appareil, écran, langue --------------------------------------------------------------
function renderInfo() {
  const s = D.system;
  kv($('podInfo'), [['Nom', device.name], ['Adresse', device.host], ['Compte', s?.username], ['Langue de l’écran', s?.language], ['Fuseau horaire', s?.timezone], ['Version', [s?.build_type, s?.feature_tag].filter(Boolean).join(' · ')]]);
}
function renderScreen() {
  $('podScreen').checked = D.screen?.on !== false;
  $('podScreen').disabled = !D.screen;
  const b = $('podBrightness');
  b.value = D.brightness?.level ?? 50;
  b.disabled = !D.brightness || D.brightness.writable === false;
  b.nextElementSibling.textContent = D.brightness?.level == null ? '—' : `${D.brightness.level} %`;
}
function renderLang() {
  const langs = D.lang?.supported_languages?.length ? D.lang.supported_languages : Object.keys(AI_LANGS);
  $('podAiLang').replaceChildren(...langs.map(l => new Option(AI_LANGS[l] ?? l, l)));
  $('podAiLang').value = D.lang?.ai_language ?? '';
  $('podAiLang').disabled = !D.lang;
}
const put = (method, sub, body, ok) => A(method, sub, body).then(r => { if (ok) status(t(ok)); return r; }).catch(e => { fail(e); throw e; });
$('podScreen').onchange = e => put('PUT', '/device/screen', { on: e.target.checked }, e.target.checked ? 'Écran du Pod allumé.' : 'Écran du Pod éteint.').catch(() => {});
$('podBrightness').addEventListener('input', e => { e.target.nextElementSibling.textContent = `${e.target.value} %`; });
$('podBrightness').addEventListener('change', e => put('PUT', '/device/brightness', { level: Number(e.target.value) }).catch(() => {}));
$('podAiLang').onchange = e => put('PUT', '/ai-language', { ai_language: e.target.value }, 'Langue enregistrée (prise en compte à la prochaine conversation).').catch(() => {});

// ---- Intelligence : comptes et rôles -------------------------------------------------------
const providerOf = id => D.catalog.find(p => p.id === id);
function renderAi() {
  $('aiProfiles').replaceChildren(...(D.profiles.length ? D.profiles : [null]).map(p => {
    if (!p) return el('p', 'muted', t('Aucun compte personnel : le Pod utilise le modèle de CODE27.'));
    const card = el('div', 'card');
    const head = el('div', 'head');
    const logo = el('div', 'logo', (providerOf(p.provider_id)?.display_name ?? p.provider_id ?? '?').slice(0, 2));
    logo.style.background = PROVIDER_COLORS[p.provider_id] ?? '#555';
    const title = el('div');
    title.append(el('b', '', p.display_name || providerOf(p.provider_id)?.display_name || p.provider_id),
      el('div', 'sub', `${providerOf(p.provider_id)?.display_name ?? p.provider_id} · ${(p.capabilities ?? []).map(c => t(CAPS[c]?.[0] ?? c)).join(', ')}`));
    head.append(logo, title, el('span', `state ${p.credential_status === 'valid' ? 'ok' : p.credential_status === 'invalid' ? 'err' : ''}`, t(CRED[p.credential_status] ?? p.credential_status ?? '')));
    const acts = el('div', 'acts');
    acts.append(
      btn(t('Tester la clé'), 'ghost', async () => {
        status(t('Test de la connexion…'));
        try {
          const r = await A('POST', `/ai/provider-profiles/${encodeURIComponent(p.id)}/test`);
          if (r?.models?.length) tested.set(p.id, r.models);
          status(t('Connexion réussie.'));
        } catch (e) { fail(e); }
        reloadProfiles();
      }),
      btn(t('Retirer'), 'ghost', async () => {
        if (!confirm(t('Retirer le compte « {name} » du Pod ? Sa clé sera effacée.', { name: p.display_name || p.provider_id }))) return;
        try { await A('DELETE', `/ai/provider-profiles/${encodeURIComponent(p.id)}`); status(t('Compte retiré.')); reloadProfiles(); } catch (e) { fail(e); }
      }));
    card.append(head, acts);
    return card;
  }));
  // Formulaire d'ajout
  $('aiProvider').replaceChildren(...D.catalog.map(p => new Option(p.display_name ?? p.id, p.id)));
  const syncForm = () => {
    const pr = providerOf($('aiProvider').value);
    $('aiUrlRow').hidden = !pr?.editable_base_url;
    $('aiUrl').placeholder = pr?.default_base_url || 'https://…/v1';
    $('aiCaps').replaceChildren(el('span', 'sub', `${t('Capacités')} :`), ...(pr?.capabilities ?? []).map(c => {
      const b = btn(t(CAPS[c]?.[0] ?? c), `chip ${['llm', 'vlm'].includes(c) ? 'on' : ''}`);
      b.dataset.cap = c;
      b.onclick = () => b.classList.toggle('on');
      return b;
    }));
  };
  $('aiProvider').onchange = syncForm;
  syncForm();
  // Rôles
  const main = ['llm', 'vlm', 'asr', 'tts'];
  const rows = [...main, ...D.routes.map(r => r.capability).filter(c => !main.includes(c))].filter((c, i, a) => a.indexOf(c) === i);
  $('aiRoutes').replaceChildren(...rows.map(cap => {
    const r = D.routes.find(x => x.capability === cap) ?? { capability: cap, target_type: 'company_cloud', profile_id: '', model: '' };
    const row = el('div', 'route');
    const [name, help] = CAPS[cap] ?? [cap, ''];
    const nm = el('span'); nm.append(t(name), el('small', '', t(help)));
    const ps = el('select');
    ps.append(new Option(t('CODE27 (par défaut)'), ''), ...D.profiles.filter(p => (p.capabilities ?? []).includes(cap)).map(p => new Option(p.display_name || p.provider_id, p.id)));
    ps.value = r.target_type === 'provider' ? r.profile_id : '';
    const model = el('input');
    model.placeholder = t('modèle');
    model.value = r.model ?? '';
    model.disabled = !ps.value;
    const dl = el('datalist'); dl.id = `models-${cap}`;
    for (const m of tested.get(ps.value) ?? []) dl.append(new Option(m, m));
    model.setAttribute('list', dl.id);
    const save = btn(t('Enregistrer'), 'ghost mini');
    save.hidden = true;
    const dirty = () => { save.hidden = false; model.disabled = !ps.value; };
    ps.onchange = dirty; model.oninput = dirty;
    save.onclick = async () => {
      const prof = D.profiles.find(p => p.id === ps.value);
      const body = ps.value
        ? { target_type: 'provider', profile_id: ps.value, model: model.value.trim(), api_format: providerOf(prof?.provider_id)?.default_api_formats?.[cap] ?? '' }
        : { target_type: 'company_cloud', profile_id: '', model: '' };
      try { await A('PUT', `/ai/capability-routes/${encodeURIComponent(cap)}`, body); status(t('« {cap} » enregistré : effet à la prochaine conversation.', { cap: t(name) })); D.routes = await A('GET', '/ai/capability-routes'); renderAi(); } catch (e) { fail(e); }
    };
    const right = el('span', 'route-model'); right.append(model, dl, save);
    row.append(nm, ps, right);
    return row;
  }));
  $('aiBackend').textContent = D.backend ? t('Service actuel : {b}.', { b: D.backend.backend === 'local_harness' ? t('local (tes comptes)') : t('cloud de CODE27') }) : '';
}
async function reloadProfiles() { try { D.profiles = await A('GET', '/ai/provider-profiles'); renderAi(); } catch (e) { fail(e); } }
$('aiAdd').onclick = () => { $('aiForm').hidden = !$('aiForm').hidden; $('aiKey').value = ''; };
$('aiCancel').onclick = () => { $('aiForm').hidden = true; $('aiKey').value = ''; };
$('aiCreate').onclick = async () => {
  const provider = $('aiProvider').value;
  const caps = [...$('aiCaps').querySelectorAll('.chip.on')].map(b => b.dataset.cap);
  if (!$('aiKey').value.trim()) return status(t('Entre la clé d’API.'), true);
  const body = { provider_id: provider, display_name: $('aiName').value.trim() || providerOf(provider)?.display_name, api_key: $('aiKey').value.trim(), capabilities: caps, enabled: true };
  if (!$('aiUrlRow').hidden && $('aiUrl').value.trim()) body.base_url = $('aiUrl').value.trim();
  try {
    status(t('Ajout du compte…'));
    const p = await A('POST', '/ai/provider-profiles', body);
    $('aiKey').value = '';
    $('aiForm').hidden = true;
    if (p?.id) { const r = await A('POST', `/ai/provider-profiles/${encodeURIComponent(p.id)}/test`).catch(e => { fail(e); return null; }); if (r?.models?.length) tested.set(p.id, r.models); }
    status(t('Compte ajouté. Choisis-le ci-dessous pour les capacités voulues.'));
    reloadProfiles();
  } catch (e) { fail(e); }
};

// ---- À propos de toi et consigne globale ------------------------------------------------------
function renderAbout() {
  const a = D.about;
  const box = $('aboutMe');
  if (!a) { box.replaceChildren(el('p', 'muted', t('Indisponible sur ce Pod.'))); $('aboutSave').hidden = true; return; }
  const row = (key, label, field) => {
    const r = el('div', `about-row ${a[key]?.enabled ? '' : 'off'}`);
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!a[key]?.enabled; cb.dataset.k = key; cb.title = t('Partager avec le personnage');
    cb.onchange = () => r.classList.toggle('off', !cb.checked);
    r.append(cb, el('span', '', t(label)), field);
    return r;
  };
  const inp = (v, k, ph = '') => { const i = el('input'); i.value = v ?? ''; i.dataset.k = k; i.placeholder = ph; return i; };
  const bday = el('div', 'row');
  bday.style.margin = '0';
  bday.append(inp(a.birthday?.day || '', 'birthday.day', t('jour')), inp(a.birthday?.month || '', 'birthday.month', t('mois')), inp(a.birthday?.year || '', 'birthday.year', t('année')));
  const place = el('div', 'row');
  place.style.margin = '0';
  place.append(inp(a.address?.city, 'address.city', t('ville')), inp(a.address?.province, 'address.province', t('province')), inp(a.address?.country, 'address.country', t('pays')));
  box.replaceChildren(
    row('occupation', 'Métier', inp(a.occupation?.text, 'occupation.text')),
    row('interests', 'Centres d’intérêt', inp([...(a.interests?.values ?? []), a.interests?.custom].filter(Boolean).join(', '), 'interests', t('séparés par des virgules'))),
    row('tone', 'Ton préféré', inp(a.tone?.custom || a.tone?.value, 'tone', t('ex. complice, avec humour'))),
    row('birthday', 'Anniversaire', bday),
    row('address', 'Lieu', place));
  if (document.activeElement !== $('sysPrompt')) $('sysPrompt').value = D.globalPrompt ?? stripOurs(D.prompt?.system_prompt ?? '');
}
// Partie ajoutée par le Prompt Studio dans la consigne globale (voir main.mjs).
const OURS = '\n\n⟦Codie Wallpaper⟧';
const stripOurs = s => { const i = s.indexOf(OURS.trim()); return (i >= 0 ? s.slice(0, i) : s).trim(); };
$('aboutSave').onclick = async () => {
  const a = structuredClone(D.about);
  for (const cb of $('aboutMe').querySelectorAll('input[type=checkbox]')) a[cb.dataset.k] = { ...a[cb.dataset.k], enabled: cb.checked };
  const val = k => $('aboutMe').querySelector(`[data-k="${k}"]`)?.value.trim() ?? '';
  a.occupation = { ...a.occupation, text: val('occupation.text') };
  const ints = val('interests').split(',').map(x => x.trim()).filter(Boolean);
  a.interests = { ...a.interests, values: ints, custom: '' };
  a.tone = { ...a.tone, custom: val('tone') };
  a.birthday = { ...a.birthday, day: Number(val('birthday.day')) || 0, month: Number(val('birthday.month')) || 0, year: Number(val('birthday.year')) || 0 };
  a.address = { ...a.address, city: val('address.city'), province: val('address.province'), country: val('address.country') };
  try { const r = await A('PUT', '/ai/about-me', { about_me: a }); D.about = r?.about_me ?? a; status(t('Enregistré sur le Pod.')); renderAbout(); } catch (e) { fail(e); }
};
// La consigne globale est gardée par l'app, qui la combine avec le Prompt Studio avant de l'envoyer au Pod.
$('sysPrompt').onchange = async e => {
  D.globalPrompt = e.target.value.trim();
  try { await api.setSettings({ globalPrompt: D.globalPrompt }); status(t('Consigne enregistrée.')); } catch (err) { fail(err); }
};

// ---- Proactivité ------------------------------------------------------------------------------
let proTimer = null;
const saveProactive = () => { clearTimeout(proTimer); proTimer = setTimeout(() => put('PUT', '/proactive/config', { config: D.proactive }, 'Conversation proactive enregistrée.').then(r => { if (r?.config) D.proactive = r.config; }).catch(() => {}), 400); };
function cooldownSelect(value, onChange) {
  const sel = el('select');
  const opts = COOLDOWNS.some(([v]) => v === value) ? COOLDOWNS : [...COOLDOWNS, [value, t('toutes les {n} s', { n: value })]];
  for (const [v, l] of opts) sel.append(new Option(t(l), String(v)));
  sel.value = String(value ?? 0);
  sel.onchange = () => onChange(Number(sel.value));
  return sel;
}
const hourInput = (v, on) => { const i = el('input'); i.type = 'number'; i.min = '0'; i.max = '24'; i.value = v ?? 0; i.className = 'hour'; i.onchange = () => on(Math.max(0, Math.min(24, Number(i.value) || 0))); return i; };
function renderProactive() {
  const c = D.proactive;
  $('proOn').checked = !!c?.enabled;
  $('proOn').disabled = !c;
  $('proOn').onchange = () => { c.enabled = $('proOn').checked; renderProactive(); saveProactive(); };
  if (!c) { $('proTriggers').replaceChildren(el('p', 'muted', t('Indisponible sur ce Pod.'))); $('proInhibitors').replaceChildren(); return; }
  $('proTriggers').replaceChildren(...Object.entries(TRIGGERS).filter(([k]) => c.triggers?.[k]).map(([k, [name, help, cam]]) => {
    const tr = c.triggers[k];
    const row = el('div', `trig ${tr.enabled && c.enabled ? '' : 'off'}`);
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!tr.enabled; cb.disabled = !c.enabled;
    cb.onchange = () => { tr.enabled = cb.checked; renderProactive(); saveProactive(); };
    const tt = el('span', 'tt');
    const b = el('b', '', t(name));
    if (cam) b.append(el('span', 'cam', t('caméra du Pod')));
    let detail = t(help);
    tt.append(b, el('small', '', detail));
    if (k === 'time_greeting') {
      const h = el('small', 'hours');
      h.append(t('matin'), hourInput(tr.morning_start_hour, v => { tr.morning_start_hour = v; saveProactive(); }), '–', hourInput(tr.morning_end_hour, v => { tr.morning_end_hour = v; saveProactive(); }),
        t('h, soir'), hourInput(tr.night_start_hour, v => { tr.night_start_hour = v; saveProactive(); }), '–', hourInput(tr.night_end_hour, v => { tr.night_end_hour = v; saveProactive(); }), t('h'));
      tt.append(h);
    }
    if (k === 'idle_recovery') {
      const h = el('small', 'hours');
      const sel = el('select');
      for (const [v, l] of [[600, '10 min'], [1800, '30 min'], [3600, '1 heure'], [7200, '2 heures'], [14400, '4 heures']]) sel.append(new Option(t(l), String(v)));
      if (![600, 1800, 3600, 7200, 14400].includes(tr.idle_threshold_seconds)) sel.append(new Option(`${Math.round(tr.idle_threshold_seconds / 60)} min`, String(tr.idle_threshold_seconds)));
      sel.value = String(tr.idle_threshold_seconds);
      sel.onchange = () => { tr.idle_threshold_seconds = Number(sel.value); saveProactive(); };
      h.append(t('absence d’au moins'), sel);
      tt.append(h);
    }
    row.append(cb, tt, cooldownSelect(tr.cooldown_seconds, v => { tr.cooldown_seconds = v; saveProactive(); }));
    return row;
  }));
  const inh = c.inhibitors ?? {};
  const rows = [];
  if (inh.silent_period) {
    const sp = inh.silent_period;
    const row = el('div', `trig ${sp.enabled ? '' : 'off'}`);
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!sp.enabled;
    cb.onchange = () => { sp.enabled = cb.checked; renderProactive(); saveProactive(); };
    const tt = el('span', 'tt');
    const h = el('small', 'hours');
    h.append(t('de'), hourInput(sp.start_hour, v => { sp.start_hour = v; saveProactive(); }), t('h à'), hourInput(sp.end_hour, v => { sp.end_hour = v; saveProactive(); }), t('h'));
    tt.append(el('b', '', t('Heures calmes')), el('small', '', t('Elle ne lance pas la conversation.')), h);
    row.append(cb, tt, el('span'));
    rows.push(row);
  }
  if (inh.darkness) {
    const row = el('div', `trig ${inh.darkness.enabled ? '' : 'off'}`);
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!inh.darkness.enabled;
    cb.onchange = () => { inh.darkness.enabled = cb.checked; renderProactive(); saveProactive(); };
    const tt = el('span', 'tt');
    const b = el('b', '', t('Pièce sombre')); b.append(el('span', 'cam', t('caméra du Pod')));
    tt.append(b, el('small', '', t('Lumière éteinte : elle te laisse dormir.')));
    row.append(cb, tt, el('span'));
    rows.push(row);
  }
  $('proInhibitors').replaceChildren(...rows);
}

// ---- Alarmes et rappels ------------------------------------------------------------------------
const pad = n => String(n).padStart(2, '0');
function renderAlarms() {
  const cards = [];
  for (const a of D.alarms) {
    const card = el('div', 'card alarm');
    const head = el('div', 'head');
    const left = el('div');
    left.append(el('div', 'time', `${pad(a.hour)}:${pad(a.minute)}`), el('div', 'sub', `⏰ ${a.label || t('Alarme')}`));
    const days = el('div', 'days');
    DAYS.forEach((d, i) => days.append(el('span', a.repeat_mask & (1 << i) ? 'on' : '', d)));
    if (!a.repeat_mask) days.append(el('span', 'on once', t('une fois')));
    left.append(days);
    const sw = el('label', 'switch mini-switch');
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!a.enabled;
    cb.onchange = () => A('PATCH', `/alarm/${encodeURIComponent(a.id)}`, { enabled: cb.checked }).then(() => { a.enabled = cb.checked; }).catch(e => { cb.checked = !cb.checked; fail(e); });
    sw.append(cb, el('span'));
    const acts = el('div', 'acts');
    acts.append(btn(t('Modifier…'), 'ghost', () => alarmForm(a)), btn(t('Supprimer'), 'ghost', () => removeItem('alarm', a.id, a.label)));
    head.append(left, el('span', 'spacer'), sw);
    card.append(head, acts);
    cards.push(card);
  }
  for (const m of D.memos) {
    const card = el('div', 'card alarm');
    const head = el('div', 'head');
    const left = el('div');
    const when = m.memo_type !== 'reminder' ? t('note') : m.schedule_type === 'once_at' ? `${pad(m.trigger_day)}/${pad(m.trigger_month)}/${m.trigger_year} ${pad(m.hour)}:${pad(m.minute)}`
      : m.schedule_type === 'every_n_days' ? t('tous les {n} jours à {h}', { n: m.interval_days, h: `${pad(m.hour)}:${pad(m.minute)}` }) : m.schedule_type;
    left.append(el('div', 'time', m.memo_type === 'reminder' ? `${pad(m.hour)}:${pad(m.minute)}` : '📝'), el('div', 'sub', `📝 ${m.title}`), el('div', 'sub', `${when}${m.is_expired ? ` · ${t('passé')}` : ''}`));
    const acts = el('div', 'acts');
    acts.append(btn(t('Supprimer'), 'ghost', () => removeItem('memo', m.id, m.title)));
    head.append(left);
    card.append(head, acts);
    cards.push(card);
  }
  $('alarms').replaceChildren(...(cards.length ? cards : [el('p', 'muted', t('Aucune alarme ni aucun rappel.'))]));
}
async function removeItem(kind, id, label) {
  if (!confirm(t('Supprimer « {name} » ?', { name: label || '' }))) return;
  try {
    await A('DELETE', kind === 'alarm' ? `/alarm/${encodeURIComponent(id)}` : `/memos/${encodeURIComponent(id)}`);
    if (kind === 'alarm') D.alarms = await A('GET', '/alarm/list'); else D.memos = await A('GET', '/memos');
    renderAlarms();
  } catch (e) { fail(e); }
}
function alarmForm(a = null) {
  const f = $('alarmForm');
  f.hidden = false;
  const cur = a ?? { enabled: true, label: '', tag: '', hour: 8, minute: 0, repeat_mask: 62, ringtone: 'ringtone_default', snooze_minutes: 10, snooze_enabled: true, snooze_max_count: 3 };
  let mask = cur.repeat_mask;
  const time = el('input'); time.type = 'time'; time.value = `${pad(cur.hour)}:${pad(cur.minute)}`;
  const label = el('input'); label.value = cur.label; label.placeholder = t('Nom de l’alarme');
  const days = el('div', 'days-pick');
  DAYS.forEach((d, i) => { const b = btn(d, mask & (1 << i) ? 'on' : ''); b.onclick = () => { mask ^= 1 << i; b.classList.toggle('on'); }; days.append(b); });
  const ring = el('select'); for (const [v, l] of RINGTONES) ring.append(new Option(t(l), v)); ring.value = cur.ringtone;
  const snooze = el('input'); snooze.type = 'checkbox'; snooze.checked = !!cur.snooze_enabled;
  const L = (txt, node) => { const l = el('label'); l.append(t(txt), node, el('span')); return l; };
  const sl = el('label', 'check'); sl.append(snooze, ` ${t('Répétition (snooze)')}`);
  f.replaceChildren(el('b', '', a ? t('Modifier l’alarme') : t('Nouvelle alarme')), L('Heure', time), L('Nom', label), el('p', 'help', t('Jours (aucun : une seule fois)')), days, L('Sonnerie', ring), sl,
    (() => { const r = el('div', 'row'); r.append(el('span', 'spacer'), btn(t('Annuler'), 'ghost', () => { f.hidden = true; }), btn(t('Enregistrer'), '', async () => {
      const [h, m] = time.value.split(':').map(Number);
      const alarm = { ...cur, hour: h || 0, minute: m || 0, label: label.value.trim(), repeat_mask: mask, ringtone: ring.value, snooze_enabled: snooze.checked };
      delete alarm.id;
      for (const k of ['next_fire_at_ms', 'last_fired_at_ms', 'snooze_until_ms', 'snooze_count', 'update_time', 'create_time']) delete alarm[k];
      try {
        if (a) await A('PUT', `/alarm/${encodeURIComponent(a.id)}`, { alarm }); else await A('POST', '/alarm', { alarm });
        D.alarms = await A('GET', '/alarm/list'); f.hidden = true; renderAlarms(); status(t('Alarme enregistrée.'));
      } catch (e) { fail(e); }
    })); return r; })());
}
function memoForm() {
  const f = $('alarmForm');
  f.hidden = false;
  const title = el('input'); title.placeholder = t('Titre du rappel');
  const body = el('input'); body.placeholder = t('Détail (facultatif)');
  const when = el('input'); when.type = 'datetime-local';
  const d = new Date(Date.now() + 3600000); d.setMinutes(0, 0, 0);
  when.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  const rep = el('select'); for (const [v, l] of [['once', 'Une seule fois'], ['1', 'Tous les jours'], ['7', 'Toutes les semaines']]) rep.append(new Option(t(l), v));
  const L = (txt, node) => { const l = el('label'); l.append(t(txt), node, el('span')); return l; };
  f.replaceChildren(el('b', '', t('Nouveau rappel')), L('Titre', title), L('Détail', body), L('Quand', when), L('Répéter', rep),
    (() => { const r = el('div', 'row'); r.append(el('span', 'spacer'), btn(t('Annuler'), 'ghost', () => { f.hidden = true; }), btn(t('Enregistrer'), '', async () => {
      if (!title.value.trim()) return status(t('Donne un titre au rappel.'), true);
      const dt = new Date(when.value);
      const memo = { title: title.value.trim(), body: body.value.trim(), memo_type: 'reminder', schedule_type: rep.value === 'once' ? 'once_at' : 'every_n_days', interval_days: rep.value === 'once' ? 1 : Number(rep.value),
        trigger_year: dt.getFullYear(), trigger_month: dt.getMonth() + 1, trigger_day: dt.getDate(), hour: dt.getHours(), minute: dt.getMinutes(), timezone: D.system?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone, ringtone: 'ringtone_default' };
      try { await A('POST', '/memos', { memo }); D.memos = await A('GET', '/memos'); f.hidden = true; renderAlarms(); status(t('Rappel enregistré.')); } catch (e) { fail(e); }
    })); return r; })());
}
$('alarmAdd').onclick = () => alarmForm();
$('memoAdd').onclick = () => memoForm();

// ---- Lumières ------------------------------------------------------------------------------------
async function renderLights() {
  const m = D.master;
  $('lightsOn').checked = m ? m.normalEnabled ?? m.enabled : false;
  $('lightsMusic').checked = !!m?.musicEnabled;
  $('lightsOn').disabled = $('lightsMusic').disabled = !m;
  const box = $('lightProjects');
  if (!D.lights.length) { box.replaceChildren(el('p', 'muted', t('Aucun projet de lumières sur ce Pod : crée le premier avec l’éditeur.'))); return; }
  renderLightEvents();
  box.replaceChildren(...D.lights.slice(0, 12).map(p => {
    const id = p.id ?? p.projectId;
    const applied = D.applied?.projectId === id;
    const card = el('div', `lp ${applied ? 'applied' : ''}`);
    const cv = el('canvas'); cv.width = 120; cv.height = 17;
    card.append(cv, el('b', '', p.name || id), el('small', '', `${Math.round((p.durationMs ?? 0) / 1000)} s · ${applied ? t('appliqué') : t('cliquer pour appliquer')}`));
    const acts = el('div', 'acts');
    acts.append(btn(t('Modifier'), 'ghost', e => { e.stopPropagation(); api.openLights(id); }));
    card.append(acts);
    card.onclick = async () => {
      try { await A('POST', `/light-projects/${encodeURIComponent(id)}/apply`); D.applied = { ...D.applied, projectId: id }; status(t('« {name} » appliqué.', { name: p.name })); renderLights(); } catch (e) { fail(e); }
    };
    // Aperçu : le projet complet n'est donné que projet par projet.
    A('GET', `/light-projects/${encodeURIComponent(id)}`).then(full => {
      const proj = layout(structuredClone(full));
      const ctx = cv.getContext('2d');
      for (let x = 0; x < 120; x++) { const cols = renderAt(proj, (x / 120) * proj.durationMs); cols.forEach((c, i) => { ctx.fillStyle = `rgb(${c.r},${c.g},${c.b})`; ctx.fillRect(x, i, 1, 1); }); }
    }).catch(() => {});
    return card;
  }));
}
// Pendant un live : un projet par événement (settings.lightsLive).
const LIVE_EVENTS = [['raid', 'Raid'], ['giftsub', 'Abonnements offerts (au-dessus du seuil)'], ['sub', 'Nouvel abonnement'], ['bits', 'Bits (au-dessus du seuil)'], ['patience', 'Elle râle (interrompue trop souvent)']];
async function renderLightEvents() {
  const st = await api.state().catch(() => null);
  const map = { ...st?.settings?.lightsLive };
  $('lightEvents').replaceChildren(...LIVE_EVENTS.map(([k, label]) => {
    const row = el('div', `trig ${map[k] ? '' : 'off'}`);
    const tt = el('span', 'tt'); tt.append(el('b', '', t(label)));
    const sel = el('select');
    sel.append(new Option(t('Ne rien changer'), ''), ...D.lights.map(p => new Option(p.name || p.id, p.id ?? p.projectId)));
    sel.value = map[k] ?? '';
    sel.onchange = async () => { map[k] = sel.value || undefined; await api.setSettings({ lightsLive: map }); row.classList.toggle('off', !sel.value); };
    row.append(el('span', 'ev-ico', '💡'), tt, sel);
    return row;
  }));
}
$('lightsOn').onchange = e => put('POST', '/light-master-switch', { normalEnabled: e.target.checked }, e.target.checked ? 'Lumières allumées.' : 'Lumières éteintes.').then(r => { D.master = r ?? D.master; }).catch(() => {});
$('lightsMusic').onchange = e => put('POST', '/light-master-switch', { musicEnabled: e.target.checked }).then(r => { D.master = r ?? D.master; }).catch(() => {});
$('lightsEditor').onclick = () => api.openLights();
api.on('lights:saved', () => { loaded = false; if (device) loadPod(device); });
