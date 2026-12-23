import { t, tn, lang } from './i18n.mjs';

const $ = id => document.getElementById(id);
const api = window.codie;
const A = (method, sub, body) => api.api(method, sub, body);

let data = null;        // { current, characters }
let cur = null;         // personnage affiché
let tab = 'info';
const loaded = new Set(); // onglets déjà chargés pour ce personnage

// ---- Utilitaires ----------------------------------------------------------------
let toastTimer = null;
function toast(text, err = false) {
  const t = $('toast');
  t.textContent = text;
  t.className = `toast${err ? ' err' : ''}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, err ? 7000 : 3000);
}
const fail = e => toast(e?.message || String(e), true);
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function btn(text, cls, onclick, title) {
  const b = el('button', cls, text);
  if (onclick) b.onclick = onclick;
  if (title) b.title = title;
  return b;
}
async function busy(button, fn) {
  if (button) button.disabled = true;
  try { return await fn(); } catch (e) { fail(e); } finally { if (button) button.disabled = false; }
}
const LOCALE = lang === 'fr' ? 'fr-CA' : lang;
const fmtDate = (d, opts) => new Date(d).toLocaleDateString(LOCALE, opts);
const fmtTime = d => new Date(d).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
// Pluriels : chaque forme est une phrase à traduire.
const PLURAL = {
  animation: ['{n} animation', '{n} animations'], message: ['{n} message', '{n} messages'],
  souvenir: ['{n} souvenir', '{n} souvenirs'], page: ['{n} page', '{n} pages'],
};
const plural = (n, w) => tn(n, ...PLURAL[w]);

// ---- Personnage choisi ----------------------------------------------------------------
async function loadData(slot) {
  data = await api.charList();
  const s = slot ?? cur?.slot ?? data.current;
  cur = data.characters.find(c => c.slot === s) ?? data.characters[0];
  $('charSelect').replaceChildren(...data.characters.map(c => new Option(`${c.name}${c.current ? ' ●' : ''}`, String(c.slot))));
  $('charSelect').value = String(cur.slot);
  $('activeBadge').hidden = !cur.current;
  document.title = t('Personnage – {name}', { name: cur.name });
  const av = $('avatar');
  av.textContent = cur.name.charAt(0).toUpperCase();
  av.style.backgroundImage = '';
  api.charThumb(cur.slot, cur.selectedCloth).then(u => { if (u) { av.style.backgroundImage = `url("${u}")`; av.textContent = ''; } }).catch(() => {});
}

async function refresh(slot) {
  await loadData(slot);
  loaded.clear();
  show(tab);
}

$('charSelect').onchange = e => refresh(Number(e.target.value)).catch(fail);

function show(name) {
  tab = name;
  for (const b of $('nav').querySelectorAll('button')) b.classList.toggle('sel', b.dataset.tab === name);
  for (const s of document.querySelectorAll('.tab')) s.hidden = s.id !== `tab-${name}`;
  if (!loaded.has(name)) {
    loaded.add(name);
    Promise.resolve(LOADERS[name]?.()).catch(e => { loaded.delete(name); fail(e); });
  }
}
$('nav').onclick = e => { const b = e.target.closest('button[data-tab]'); if (b) show(b.dataset.tab); };

// ---- Informations ----------------------------------------------------------------------
function loadInfo() {
  $('fName').value = cur.rawName.trim();
  $('fDesc').value = cur.description;
  $('fSex').value = String(cur.sex || 2);
  const locked = cur.locks.basic;
  $('infoLock').hidden = !locked;
  for (const id of ['fName', 'fDesc', 'fSex', 'infoSave']) $(id).disabled = locked;
}
$('infoSave').onclick = () => busy($('infoSave'), async () => {
  const name = $('fName').value.trim();
  if (!name) { toast('Le nom ne peut pas être vide.', true); return; }
  await api.charUpdate(cur.slot, { name, description: $('fDesc').value.trim(), sex: Number($('fSex').value) });
  await loadData(cur.slot);
  toast('Informations enregistrées.');
});

// ---- Personnalité ------------------------------------------------------------------------
// Le Pod n'annonce pas sa limite : on la découvre si un enregistrement est refusé.
let promptLimit = Number(localStorage.getItem('promptLimit')) || null;
function countPrompt() {
  const n = $('fPrompt').value.length;
  $('promptCount').textContent = promptLimit ? t('{n} / {max} caractères', { n: n.toLocaleString(LOCALE), max: promptLimit.toLocaleString(LOCALE) }) : tn(n, '{n} caractère', '{n} caractères', { n: n.toLocaleString(LOCALE) });
  const m = $('promptBar').parentElement;
  m.hidden = !promptLimit;
  if (promptLimit) {
    $('promptBar').style.width = `${Math.min(100, (n / promptLimit) * 100)}%`;
    m.className = `meter${n > promptLimit ? ' over' : n > promptLimit * 0.9 ? ' warn' : ''}`;
  }
  const dirty = $('fPrompt').value !== cur.prompt;
  $('promptSave').disabled = !dirty || cur.locks.prompt;
  $('promptRevert').hidden = !dirty;
}
function loadPersona() {
  $('fPrompt').value = cur.prompt;
  $('fPrompt').disabled = cur.locks.prompt;
  $('promptLock').hidden = !cur.locks.prompt;
  countPrompt();
}
$('fPrompt').oninput = countPrompt;
$('promptRevert').onclick = () => { $('fPrompt').value = cur.prompt; countPrompt(); };
$('promptSave').onclick = () => busy($('promptSave'), async () => {
  try {
    await api.charUpdate(cur.slot, { character_prompt: $('fPrompt').value });
  } catch (e) {
    const n = /(\d[\d\s.,]{2,})/.exec(e.message ?? '');
    if (n) { promptLimit = Number(n[1].replace(/\D/g, '')); localStorage.setItem('promptLimit', String(promptLimit)); countPrompt(); }
    throw new Error(t('Le Pod a refusé la personnalité : {error}', { error: e.message }));
  }
  await loadData(cur.slot);
  countPrompt();
  toast('Personnalité enregistrée.');
});

// ---- Tenues -------------------------------------------------------------------------------
const KIND = { custom: 'Personnalisée', official: 'Officielle', linked: 'Liée', none: 'Vide' };
function linkOptions() {
  const opts = [new Option('— Aucun lien —', '')];
  for (const c of data.characters) {
    if (c.slot === cur.slot) continue;
    for (const k of c.originalCloths) opts.push(new Option(t('{name} – tenue officielle {n}', { name: c.name, n: k }), `${c.slot}:${k}`));
  }
  return opts;
}
function loadOutfits() {
  const box = $('outfits');
  box.replaceChildren(...cur.outfits.map(o => {
    const card = el('div', `ocard${o.selected ? ' sel' : ''}`);
    const img = el('div', 'img', o.kind === 'custom' ? '👗' : o.kind === 'official' ? '🔒' : o.kind === 'linked' ? '🔗' : '＋');
    if (o.kind === 'custom') api.charThumb(cur.slot, o.cloth).then(u => { if (u) { img.style.backgroundImage = `url("${u}")`; img.textContent = ''; } }).catch(() => {});
    const body = el('div', 'body');
    const head = el('div', 'head');
    head.append(el('b', '', t('Tenue {n}', { n: o.cloth })), el('span', `kind ${o.kind}`, KIND[o.kind]));
    if (o.selected) head.append(el('span', 'kind custom', 'Portée'));
    body.append(head);
    if (o.label) body.append(el('div', 'label', o.label));
    if (o.kind === 'custom' && cur.current) body.append(el('div', 'label', o.downloaded ? '✓ Téléchargée pour le fond d’écran' : 'Pas encore téléchargée'));

    const av = el('label', 'check');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = o.available;
    cb.disabled = o.selected;
    cb.onchange = () => busy(cb, async () => { await api.charConfigure(cur.slot, o.cloth, { available: cb.checked }); await refresh(); });
    av.append(cb, ' Proposée sur le Pod');
    body.append(av);

    const btns = el('div', 'btns');
    if (!o.selected && o.kind !== 'none') btns.append(btn('Porter', 'primary', e => busy(e.target, async () => {
      const r = await api.charWear(cur.slot, o.cloth);
      toast(r?.official ? 'Tenue officielle portée sur le Pod (le fond d’écran garde son modèle).' : 'Tenue changée.');
      await refresh();
    })));
    if (o.kind === 'custom' && cur.current) btns.append(btn(o.downloaded ? 'Re-télécharger' : 'Télécharger', 'ghost', e => busy(e.target, async () => {
      await api.charDownload(cur.slot, o.cloth);
      toast('Modèle téléchargé et affiché sur le fond d’écran.');
      await refresh();
    }), 'Récupérer le modèle depuis le Pod pour le fond d’écran'));
    btns.append(btn(o.kind === 'custom' ? 'Remplacer le VRM…' : 'Importer un VRM…', 'ghost', e => busy(e.target, async () => {
      if (await api.charUploadOutfit(cur.slot, o.cloth)) { toast('Modèle envoyé et appliqué.'); await refresh(); }
    })));
    if (o.kind === 'custom') btns.append(btn('Supprimer', 'ghost danger', e => {
      if (!confirm(t('Supprimer le modèle « {name} » de la tenue {n} sur le Pod ?\nLe fichier est effacé du Pod ; cette action est définitive.', { name: o.label, n: o.cloth }))) return;
      busy(e.target, async () => { await api.charRemoveOutfit(cur.slot, o.cloth); toast('Modèle supprimé.'); await refresh(); });
    }));
    body.append(btns);

    if (o.kind !== 'custom') {
      const opts = linkOptions();
      if (opts.length > 1) {
        const sel = el('select');
        sel.append(...opts);
        sel.value = o.link || '';
        sel.title = 'Utiliser la tenue officielle d’un autre personnage';
        sel.onchange = () => busy(sel, async () => { await api.charConfigure(cur.slot, o.cloth, { link: sel.value }); toast('Lien enregistré.'); await refresh(); });
        const lab = el('label', '', 'Emprunter une tenue officielle');
        lab.style.cssText = 'display:grid;gap:4px;font-size:12px';
        lab.append(sel);
        body.append(lab);
      }
    }
    card.append(img, body);
    return card;
  }));
}
api.on('character:progress', p => {
  const msg = { switch: 'Changement de personnage…', outfit: 'Application de la tenue…', download: 'Téléchargement du modèle…', upload: 'Envoi du modèle…' }[p.step];
  if (msg) toast(`${t(msg)}${p.status && p.status !== 'SUCCESS' ? ` (${String(p.status).toLowerCase()})` : ''}`);
});

// ---- Animations ------------------------------------------------------------------------------
const TAGS = {
  calm: 'calme', relaxed: 'détendue', playful: 'joueuse', confident: 'confiante', happy: 'joyeuse', dance_groove: 'danse',
  raise_arms: 'bras levés', sway: 'balancement', excited: 'excitée', talk: 'parler', wave_arms: 'agiter les bras', pose: 'pose',
  lean_forward: 'pencher en avant', greeting: 'salutation', stretch: 'étirement', idle_stand: 'repos', open_hands: 'mains ouvertes',
  wave: 'coucou', nervous: 'nerveuse', look_around: 'regarder autour', open_arms: 'bras ouverts', walk: 'marche', lean_back: 'pencher en arrière',
  body_wiggle: 'se trémousser', upset: 'contrariée', hands_on_hips: 'mains sur les hanches', exercise: 'exercice', think: 'réfléchir',
  displeased: 'mécontente', angry: 'fâchée', sleepy: 'endormie', surprised: 'surprise', turn_around: 'se retourner', reach_forward: 'tendre la main',
  lean_side: 'pencher de côté', embarrassed: 'gênée', shy: 'timide', explain: 'expliquer', look_down: 'regarder en bas', puzzled: 'perplexe',
  sad: 'triste', laugh: 'rire', clap: 'applaudir', nod: 'acquiescer', shake_head: 'non de la tête', bow: 'révérence', jump: 'sauter',
  sit: 'assise', point: 'montrer', cute: 'mignonne', proud: 'fière', tired: 'fatiguée', bored: 'ennuyée', cheer: 'encourager', shrug: 'hausser les épaules',
};
const tagName = t => TAGS[t] ?? t.replace(/_/g, ' ');
let anim = { bindings: null, filter: null, kind: 'body', shown: 60 };

function renderIntensity() {
  for (const b of $('intensity').querySelectorAll('button')) b.classList.toggle('sel', Number(b.dataset.v) === cur.animationIntensity);
}
$('intensity').onclick = e => {
  const b = e.target.closest('button[data-v]');
  if (!b) return;
  busy(null, async () => {
    await api.charUpdate(cur.slot, { animation_intensity: Number(b.dataset.v) });
    cur.animationIntensity = Number(b.dataset.v);
    renderIntensity();
    toast('Intensité enregistrée.');
  });
};

async function loadAnims() {
  renderIntensity();
  $('animsInactive').hidden = cur.current;
  $('animsLib').hidden = !cur.current;
  if (!cur.current) return;
  $('animList').innerHTML = '<p class="muted">Chargement de la bibliothèque…</p>';
  anim.bindings = await A('GET', '/character/model/animation-bindings');
  anim.shown = 60;
  renderTags();
  renderAnims();
}
function entries() {
  return (anim.bindings?.entries ?? []).filter(e => e.kind === anim.kind && (!anim.filter || e.contexts?.includes(anim.filter)));
}
function renderTags() {
  const count = new Map();
  for (const e of anim.bindings?.entries ?? []) if (e.kind === anim.kind) for (const c of e.contexts ?? []) count.set(c, (count.get(c) ?? 0) + 1);
  const top = [...count].sort((a, b) => b[1] - a[1]).slice(0, 36);
  const all = btn('Toutes', `chip${anim.filter ? '' : ' sel'}`, () => { anim.filter = null; anim.shown = 60; renderTags(); renderAnims(); });
  $('animTags').replaceChildren(all, ...top.map(([t, n]) => {
    const c = btn(tagName(t), `chip${anim.filter === t ? ' sel' : ''}`, () => { anim.filter = t; anim.shown = 60; renderTags(); renderAnims(); });
    c.append(el('small', '', String(n)));
    return c;
  }));
}
function renderAnims() {
  const list = entries();
  $('animCount').textContent = plural(list.length, 'animation');
  $('animList').replaceChildren(...list.slice(0, anim.shown).map(e => {
    const row = el('div', 'anim');
    const tx = el('div', 't');
    tx.append(el('b', '', t(e.kind === 'face' ? 'Visage n° {n}' : 'Animation n° {n}', { n: e.animation_id })));
    const tags = (e.contexts ?? []).map(tagName).join(', ');
    tx.append(el('span', '', [e.duration_seconds ? `${Math.round(e.duration_seconds)} s` : '', tags].filter(Boolean).join(' · ') || '—'));
    tx.title = tags;
    const play = btn('▶', 'icon-btn', ev => preview(e, row, ev.currentTarget), 'Jouer sur le Pod');
    row.append(tx, play);
    return row;
  }));
  $('animMore').hidden = list.length <= anim.shown;
}
$('animMore').onclick = () => { anim.shown += 120; renderAnims(); };
$('animKind').onchange = e => { anim.kind = e.target.value; anim.filter = null; anim.shown = 60; renderTags(); renderAnims(); };
async function preview(e, row, button) {
  const b = anim.bindings, s = b.snapshot ?? {};
  await busy(button, async () => {
    await A('POST', '/character/model/animation-bindings', {
      action: 'preview', slot_id: s.slot_id, cloth_id: s.cloth_id, load_generation: s.load_generation,
      fingerprint: s.fingerprint, revision: s.profile?.revision ?? b.profile?.revision ?? '0',
      expected_user_generation: b.user_generation ?? '0',
      item: { source_id: e.source_id, kind: e.kind, animation_id: e.animation_id },
    });
    document.querySelectorAll('.anim.playing').forEach(x => x.classList.remove('playing'));
    row.classList.add('playing');
  });
}

// ---- Voix ---------------------------------------------------------------------------------------
let voice = { groups: [], sample: null };
const groupOf = key => voice.groups.find(g => g.group_key === key);
async function loadVoice() {
  voice.groups = await A('GET', '/ability/group-keys');
  $('voiceGroup').replaceChildren(...voice.groups.map(g => new Option(`${g.display_name}${g.group_key === cur.groupKey ? ` ${t('(actuelle)')}` : ''}`, g.group_key)));
  $('voiceGroup').value = groupOf(cur.groupKey) ? cur.groupKey : voice.groups[0]?.group_key;
  $('ttsVolume').value = cur.ttsVolume;
  $('ttsVolumeOut').textContent = Math.round(cur.ttsVolume);
  $('voiceLock').hidden = !cur.locks.voice;
  renderVoices();
}
function voiceName(g, id) {
  if (g.clone_voice_ids?.includes(id)) return g.clone_voice_names?.[id] || t('Voix clonée {n}', { n: id });
  return t('Voix {n}', { n: id });
}
function renderVoices() {
  const g = groupOf($('voiceGroup').value);
  if (!g) { $('voices').replaceChildren(); return; }
  $('voices').replaceChildren(...g.voice_ids.map(id => {
    const isCur = g.group_key === cur.groupKey && id === cur.voiceId;
    const v = el('div', `voice${isCur ? ' sel' : ''}`);
    const t = el('div', 't', voiceName(g, id));
    if (g.clone_voice_ids?.includes(id)) t.append(el('span', '', 'personnalisée'));
    const play = btn('▶', 'icon-btn', ev => busy(ev.currentTarget, () => A('POST', '/tts_audition', { voice_id: id, group_key: g.group_key })), 'Écouter sur le Pod');
    v.append(t, play);
    if (isCur) v.append(el('span', 'muted small', '✓'));
    else {
      const use = btn('Choisir', 'ghost', ev => busy(ev.currentTarget, async () => {
        await api.charUpdate(cur.slot, { voice_id: id, group_key: g.group_key });
        cur.voiceId = id; cur.groupKey = g.group_key;
        renderVoices();
        toast(t('{name} choisie.', { name: voiceName(g, id) }));
      }));
      use.disabled = cur.locks.voice;
      v.append(use);
    }
    return v;
  }));
  // Clonage
  const clone = g.clone_voice_ids ?? [];
  $('cloneCard').hidden = !clone.length;
  if (clone.length) {
    const prev = $('cloneSlot').value;
    $('cloneSlot').replaceChildren(...clone.map(id => new Option(`${id} – ${voiceName(g, id)}`, id)));
    if (clone.includes(prev)) $('cloneSlot').value = prev;
    $('cloneQuota').textContent = '';
    A('GET', `/voice_clone/quota?group_key=${encodeURIComponent(g.group_key)}`)
      .then(q => { const n = q?.remaining_clone_count; $('cloneQuota').textContent = n === -1 ? 'Clonages illimités.' : n != null ? t('Clonages restants ce mois-ci : {n}.', { n }) : ''; })
      .catch(() => {});
  }
}
$('voiceGroup').onchange = renderVoices;
$('ttsVolume').oninput = e => { $('ttsVolumeOut').textContent = e.target.value; };
$('ttsVolume').onchange = e => busy(null, async () => { await api.charUpdate(cur.slot, { tts_volume: Number(e.target.value) }); cur.ttsVolume = Number(e.target.value); toast('Volume enregistré.'); });

function setSample(s) {
  voice.sample = s;
  $('sampleInfo').textContent = s ? (s.file ? t('Fichier : {name}', { name: s.file.split(/[\\/]/).pop() }) : t('Enregistrement de {n} s', { n: Math.round(s.duration / 1000) })) : t('Aucun échantillon');
  $('clonePreview').disabled = !s;
  $('cloneConfirm').disabled = true;
}
let recTimer = null;
$('recBtn').onclick = () => busy(null, async () => {
  if (recTimer) {
    clearInterval(recTimer); recTimer = null;
    const r = await A('POST', '/voice_clone/device_record/stop');
    $('recBtn').textContent = '🎙 Enregistrer sur le Pod';
    if (!r?.audio_base64) throw new Error(r?.error_message || 'Aucun son reçu du Pod');
    setSample({ audioBase64: r.audio_base64, format: r.audio_format || 'wav', duration: r.duration_ms || 0 });
    return;
  }
  await A('POST', '/voice_clone/device_record/start');
  const t0 = Date.now();
  $('recBtn').textContent = t('⏹ Arrêter ({n} s)', { n: 0 });
  recTimer = setInterval(async () => {
    const s = Math.round((Date.now() - t0) / 1000);
    $('recBtn').textContent = t('⏹ Arrêter ({n} s)', { n: s });
    if (s >= 31) $('recBtn').click(); // le Pod s'arrête de lui-même à 30 s
  }, 500);
});
$('fileBtn').onclick = () => busy($('fileBtn'), async () => { const f = await api.voicePickFile(); if (f) setSample({ file: f }); });
$('clonePreview').onclick = () => busy($('clonePreview'), async () => {
  const g = groupOf($('voiceGroup').value);
  if (!confirm('L’échantillon sera envoyé au service de clonage de voix du Pod (en ligne) et utilisera un clonage de ton quota mensuel. Continuer ?')) return;
  toast('Création de l’aperçu… (peut prendre une minute)');
  const r = await api.voiceUpload({
    voiceId: $('cloneSlot').value, groupKey: g.group_key, file: voice.sample.file, audioBase64: voice.sample.audioBase64,
    format: voice.sample.format, text: $('cloneText').value.trim(), name: $('cloneName').value.trim(),
  });
  if (r?.audio_base64) new Audio(`data:audio/${r.audio_format || 'mp3'};base64,${r.audio_base64}`).play().catch(() => {});
  $('cloneConfirm').disabled = false;
  toast('Aperçu prêt : écoute-le, puis confirme.');
});
$('cloneConfirm').onclick = () => busy($('cloneConfirm'), async () => {
  const g = groupOf($('voiceGroup').value), id = $('cloneSlot').value;
  await A('POST', '/voice_clone/confirm', { voice_id: id, group_key: g.group_key, apply: cur.current });
  if (!cur.current) await api.charUpdate(cur.slot, { voice_id: id, group_key: g.group_key });
  if ($('cloneName').value.trim()) await A('PUT', '/voice_clone/display_name', { voice_id: id, group_key: g.group_key, display_name: $('cloneName').value.trim() }).catch(() => {});
  setSample(null);
  await loadData(cur.slot);
  await loadVoice();
  toast('Voix clonée et utilisée.');
});
$('cloneRename').onclick = () => busy($('cloneRename'), async () => {
  const g = groupOf($('voiceGroup').value), id = $('cloneSlot').value;
  const name = $('cloneName').value.trim();
  await A('PUT', '/voice_clone/display_name', { voice_id: id, group_key: g.group_key, display_name: name });
  await loadVoice();
  toast(name ? 'Voix renommée.' : 'Nom par défaut rétabli.');
});
$('cloneDelete').onclick = () => {
  const g = groupOf($('voiceGroup').value), id = $('cloneSlot').value;
  if (!confirm(t('Supprimer la voix clonée « {name} » ? Les personnages qui l’utilisent devront changer de voix.', { name: voiceName(g, id) }))) return;
  busy($('cloneDelete'), async () => { await A('POST', '/voice_clone/delete', { voice_id: id, group_key: g.group_key }); await loadVoice(); toast('Voix supprimée.'); });
};

// ---- Historique -----------------------------------------------------------------------------------
let hist = { date: null, cursor: null, selected: new Set() };
async function loadHistory() {
  const [dates, count] = await Promise.all([
    A('GET', `/chat/history/dates?slot=${cur.slot}`),
    A('GET', `/chat/history/count/slot/${cur.slot}`).catch(() => null),
  ]);
  const n = typeof count === 'number' ? count : count?.count ?? count?.total;
  $('histCount').textContent = n != null ? plural(n, 'message') : '';
  const box = $('histDates');
  box.replaceChildren();
  let month = null;
  for (const d of dates ?? []) {
    const m = d.slice(0, 7);
    if (m !== month) { month = m; box.append(el('div', 'month', fmtDate(`${d}T12:00`, { month: 'long', year: 'numeric' }))); }
    const b = btn(fmtDate(`${d}T12:00`, { weekday: 'long', day: 'numeric' }), d === hist.date ? 'sel' : '', () => openDay(d));
    b.dataset.date = d;
    box.append(b);
  }
  if (!dates?.length) box.append(el('p', 'muted pad', 'Aucune conversation.'));
  $('histLog').replaceChildren();
  $('histTitle').textContent = 'Choisis une date';
  $('histDelete').hidden = true;
  $('histMore').hidden = true;
  if (dates?.length) openDay(hist.date && dates.includes(hist.date) ? hist.date : dates[0]);
}
async function openDay(d, more = false) {
  hist.date = d;
  if (!more) { hist.cursor = null; hist.selected.clear(); $('histLog').replaceChildren(); }
  for (const b of $('histDates').querySelectorAll('button')) b.classList.toggle('sel', b.dataset.date === d);
  $('histTitle').textContent = fmtDate(`${d}T12:00`, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const q = new URLSearchParams({ slot: String(cur.slot), date: d, limit: '100', direction: 'newer' });
  if (more && hist.cursor) q.set('cursor', hist.cursor);
  const page = await A('GET', `/chat/history?${q}`);
  const items = (page?.items ?? []).slice().sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  $('histLog').append(...items.map(i => {
    const line = el('div', `line ${i.role === 'user' ? 'user' : 'bot'}`);
    const cb = el('input');
    cb.type = 'checkbox';
    cb.title = 'Sélectionner';
    cb.onchange = () => { cb.checked ? hist.selected.add(i.chat_id) : hist.selected.delete(i.chat_id); renderHistSel(); };
    const isImg = /image/i.test(i.content_type ?? '');
    line.append(cb, el('div', 'bub', isImg ? t('📷 Photo') : i.content || '…'), el('div', 'time', fmtTime(i.created_at)));
    return line;
  }));
  hist.cursor = page?.has_more ? page.next_cursor : null;
  $('histMore').hidden = !hist.cursor;
  renderHistSel();
}
function renderHistSel() {
  const n = hist.selected.size;
  $('histDelete').hidden = !n;
  $('histDelete').textContent = t('Supprimer la sélection ({n})', { n });
}
$('histMore').onclick = () => openDay(hist.date, true).catch(fail);
$('histDelete').onclick = () => {
  const n = hist.selected.size;
  if (!confirm(t('Supprimer {count} de l’historique ? Le personnage les oubliera aussi dans la conversation.', { count: plural(n, 'message') }))) return;
  busy($('histDelete'), async () => {
    await A('DELETE', '/chat/history/items', { chat_ids: [...hist.selected], slot_number: cur.slot });
    toast('Messages supprimés.');
    await loadHistory();
  });
};
$('histClear').onclick = () => {
  if (!confirm(t('Effacer TOUT l’historique de conversation de {name} ?\nCette action est définitive.', { name: cur.name }))) return;
  if (!confirm('Vraiment tout effacer ?')) return;
  busy($('histClear'), async () => { await A('DELETE', `/chat/history/slot/${cur.slot}`); hist.date = null; toast('Historique effacé.'); await loadHistory(); });
};

// ---- Mémoire ----------------------------------------------------------------------------------------
const CATS = {
  user_profile: 'Profil', preference: 'Préférence', relationship: 'Relation', constraint: 'Habitude', event: 'Événement',
  fact: 'Fait', goal: 'Objectif', emotion: 'Émotion', experience: 'Expérience', plan: 'Projet', interest: 'Intérêt', health: 'Santé',
  work: 'Travail', schedule: 'Agenda', other: 'Autre',
};
const catName = c => CATS[c] ?? (c ? c.replace(/_/g, ' ') : 'Sans catégorie');
let mem = [];
async function loadMemory() {
  if (!cur.cloudId) throw new Error('Identité du personnage inconnue');
  mem = [];
  $('memList').innerHTML = '<p class="muted">Chargement…</p>';
  for (let page = 1; page <= 20; page++) {
    const r = await A('GET', `/memory/cards?characterId=${encodeURIComponent(cur.cloudId)}&page=${page}&pageSize=100`);
    mem.push(...(r?.cards ?? []));
    if (page >= (r?.total_pages ?? 1)) break;
  }
  mem.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const cats = [...new Set(mem.map(m => m.category))].sort((a, b) => catName(a).localeCompare(catName(b)));
  const prev = $('memCat').value;
  $('memCat').replaceChildren(new Option('Toutes les catégories', ''), ...cats.map(c => new Option(catName(c), c)));
  if (cats.includes(prev)) $('memCat').value = prev;
  renderMemory();
}
function renderMemory() {
  const q = $('memSearch').value.trim().toLowerCase(), cat = $('memCat').value;
  const list = mem.filter(m => (!cat || m.category === cat) && (!q || m.content.toLowerCase().includes(q)));
  $('memCount').textContent = list.length === mem.length ? plural(mem.length, 'souvenir') : t('{n} sur {total}', { n: list.length, total: mem.length });
  $('memList').replaceChildren(...list.map(m => {
    const card = el('div', 'mem');
    const top = el('div', 'top');
    top.append(el('span', 'cat', catName(m.category)), el('span', '', fmtDate(m.updatedAt || m.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })));
    if (m.isUserEdited) top.append(el('span', 'edited', '✎ modifié par toi'));
    top.append(el('span', 'spacer'));
    const val = el('select');
    val.append(new Option('Permanent', '0'), new Option('Temporaire', '1'));
    val.value = m.validity === 'temporary' ? '1' : '0';
    val.title = 'Durée du souvenir';
    const save = btn('Enregistrer', 'primary');
    save.hidden = true;
    const del = btn('🗑', 'icon-btn', null, 'Oublier ce souvenir');
    top.append(val, save, del);
    const ta = el('textarea');
    ta.value = m.content;
    ta.rows = Math.min(6, Math.max(1, Math.ceil(m.content.length / 90)));
    const dirty = () => { const d = ta.value.trim() !== m.content; save.hidden = !d; card.classList.toggle('dirty', d); };
    ta.oninput = dirty;
    save.onclick = () => busy(save, async () => {
      const content = ta.value.trim();
      if (!content) throw new Error('Un souvenir ne peut pas être vide (utilise 🗑 pour l’oublier).');
      await A('PUT', `/memory/cards/${encodeURIComponent(m.id)}`, { characterId: cur.cloudId, content });
      Object.assign(m, { content, isUserEdited: true, updatedAt: Date.now() });
      dirty();
      toast('Souvenir corrigé.');
    });
    val.onchange = () => busy(val, async () => {
      await A('PUT', `/memory/cards/${encodeURIComponent(m.id)}`, { characterId: cur.cloudId, validity: Number(val.value) });
      m.validity = val.value === '1' ? 'temporary' : 'permanent';
      toast('Durée modifiée.');
    });
    del.onclick = () => {
      if (!confirm(t('Oublier ce souvenir ?\n\n« {text} »', { text: m.content }))) return;
      busy(del, async () => {
        await A('DELETE', `/memory/cards/${encodeURIComponent(m.id)}?characterId=${encodeURIComponent(cur.cloudId)}`);
        mem = mem.filter(x => x !== m);
        renderMemory();
        toast('Souvenir oublié.');
      });
    };
    card.append(top, ta);
    return card;
  }));
  if (!list.length) $('memList').append(el('p', 'muted', mem.length ? 'Aucun souvenir ne correspond.' : 'Aucun souvenir pour l’instant.'));
}
$('memSearch').oninput = renderMemory;
$('memCat').onchange = renderMemory;

// ---- Journal --------------------------------------------------------------------------------------------
let diary = { entries: [], page: 0, pages: 1, open: null };
async function loadDiary(more = false) {
  if (!cur.cloudId) throw new Error('Identité du personnage inconnue');
  if (!more) { diary = { entries: [], page: 0, pages: 1, open: null }; showEntry(null); }
  const r = await A('GET', `/diary/entries?characterId=${encodeURIComponent(cur.cloudId)}&slot=${cur.slot}&page=${diary.page + 1}&pageSize=50`);
  diary.page = r?.page ?? diary.page + 1;
  diary.pages = r?.totalPages ?? 1;
  diary.entries.push(...(r?.entries ?? []).filter(e => e.status !== 'deleted' && !e.tombstone));
  diary.entries.sort((a, b) => String(b.diary_date).localeCompare(String(a.diary_date)) || b.id - a.id);
  $('diaryCount').textContent = r?.total != null ? plural(r.total, 'page') : '';
  $('diaryMore').hidden = diary.page >= diary.pages;
  renderDiaryList();
  if (!more && diary.entries[0]) showEntry(diary.entries[0]);
}
function renderDiaryList() {
  const box = $('diaryList');
  box.replaceChildren();
  let month = null;
  for (const e of diary.entries) {
    const m = String(e.diary_date).slice(0, 7);
    if (m !== month) { month = m; box.append(el('div', 'month', fmtDate(`${e.diary_date}T12:00`, { month: 'long', year: 'numeric' }))); }
    const b = btn(fmtDate(`${e.diary_date}T12:00`, { weekday: 'long', day: 'numeric' }), diary.open?.id === e.id ? 'sel' : '', () => showEntry(e));
    b.append(el('span', '', e.title && e.title !== 'Today\'s diary' ? e.title : (e.preview || e.content || '').replace(/^\[[^\]]*\]:\s*/, '').slice(0, 60)));
    box.append(b);
  }
  if (!diary.entries.length) box.append(el('p', 'muted pad', 'Le journal est vide.'));
}
function showEntry(e) {
  diary.open = e;
  $('diaryEmpty').hidden = !!e;
  $('diaryEditor').hidden = !e;
  if (!e) return;
  $('diaryDate').textContent = fmtDate(`${e.diary_date}T12:00`, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('diaryMeta').textContent = e.is_user_edited ? '· modifié par toi' : '';
  $('diaryTitle').value = e.title === 'Today\'s diary' ? '' : e.title ?? '';
  $('diaryContent').value = e.content ?? '';
  $('diarySave').disabled = true;
  renderDiaryList();
}
const diaryDirty = () => {
  const e = diary.open;
  const title = $('diaryTitle').value.trim(), orig = e.title === 'Today\'s diary' ? '' : e.title ?? '';
  $('diarySave').disabled = title === orig && $('diaryContent').value === (e.content ?? '');
};
$('diaryTitle').oninput = diaryDirty;
$('diaryContent').oninput = diaryDirty;
$('diarySave').onclick = () => busy($('diarySave'), async () => {
  const e = diary.open;
  const content = $('diaryContent').value;
  if (!content.trim()) throw new Error('La page ne peut pas être vide.');
  const body = { content };
  const title = $('diaryTitle').value.trim();
  if (title) body.title = title;
  const r = await A('PUT', `/diary/entries/${e.id}?characterId=${encodeURIComponent(cur.cloudId)}`, body);
  Object.assign(e, r && typeof r === 'object' && r.id ? r : { content, title: title || e.title, is_user_edited: true });
  showEntry(e);
  toast('Page du journal enregistrée.');
});
$('diaryDelete').onclick = () => {
  const e = diary.open;
  if (!confirm('Supprimer cette page du journal ?')) return;
  busy($('diaryDelete'), async () => {
    await A('DELETE', `/diary/entries/${e.id}?characterId=${encodeURIComponent(cur.cloudId)}`);
    diary.entries = diary.entries.filter(x => x !== e);
    showEntry(diary.entries[0] ?? null);
    toast('Page supprimée.');
  });
};
$('diaryMore').onclick = () => loadDiary(true).catch(fail);

// ---- Démarrage -------------------------------------------------------------------------------------------
const LOADERS = { info: loadInfo, persona: loadPersona, outfits: loadOutfits, anims: loadAnims, voice: loadVoice, history: loadHistory, memory: loadMemory, diary: () => loadDiary() };

api.on('character:changed', () => refresh().catch(fail));
api.on('character:focus', ({ slot, tab: t }) => { if (t) tab = t; refresh(slot ?? undefined).catch(fail); });

(async () => {
  const env = await api.windowEnv();
  if (!env.mica) document.body.classList.add('solid');
  const q = new URLSearchParams(location.search);
  if (q.get('tab')) tab = q.get('tab');
  try {
    await loadData(q.get('slot') ? Number(q.get('slot')) : undefined);
    show(tab);
  } catch (e) {
    $('content').innerHTML = '';
    $('content').append(el('p', 'pad', t('Pod injoignable : {error}', { error: e.message })));
  }
})();
