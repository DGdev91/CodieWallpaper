import { t, tn, lang } from './i18n.mjs';
import { mergeHistory } from './chat-merge.mjs';

const LOCALE = lang === 'fr' ? 'fr-CA' : lang;
const $ = id => document.getElementById(id);
const api = window.codie;

let info = null;            // { slot, name, portrait }
let cursor = null;          // page d'historique suivante
let pending = null;         // tour lancé depuis cette fenêtre : { turnId, el }
let attachment = null;      // data URL JPEG/PNG prête à envoyer
let speech = 'client';
let reloadWanted = false;   // personnage changé sur le Pod pendant une réponse
let initRun = 0;            // seul le dernier chargement s'affiche
const screenTurns = new Map(); // turnId -> bulle d'un commentaire d'écran

const STATUS = {
  Idle: ['ok', 'Disponible'], Thinking: ['busy', 'Réfléchit…'], Talking: ['busy', 'Parle…'],
  Recording: ['busy', 'T’écoute…'], Working: ['busy', 'Occupé·e…'], Error: ['err', 'Erreur sur le Pod'],
  Offline: ['err', 'Pod injoignable'],
};
const VOICE = {
  client: ['🔊', 'Voix sur le PC'],
  device: ['📢', 'Voix sur le Pod'],
  none: ['🔇', 'Texte seulement'],
};

function setStatus(state) {
  const [cls, text] = STATUS[state] ?? ['', state ?? '…'];
  $('dot').className = `dot ${cls}`;
  $('statusText').textContent = text;
}

function setAvatar(el) {
  if (info?.portrait) { el.style.backgroundImage = `url("${info.portrait}")`; el.textContent = ''; }
  else { el.style.backgroundImage = ''; el.textContent = (info?.name ?? '?').trim().charAt(0).toUpperCase(); }
}

// Mise en forme légère : **gras**, *italique*, `code`, liens https.
function render(text) {
  const esc = text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return esc
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
    .replace(/(https:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
}

const fmtTime = at => {
  const d = at ? new Date(at) : new Date();
  return isNaN(d) ? '' : d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
};
const dayKey = at => { const d = at ? new Date(at) : new Date(); return isNaN(d) ? '' : d.toDateString(); };
function dayLabel(key) {
  const d = new Date(key), today = new Date(), y = new Date(Date.now() - 864e5);
  if (d.toDateString() === today.toDateString()) return t('Aujourd’hui');
  if (d.toDateString() === y.toDateString()) return t('Hier');
  return d.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
}

function bubble({ id = null, role, text = '', at, typing = false, image = null, imageId = null, tag = null }) {
  const row = document.createElement('div');
  row.className = `msg ${role}`;
  row.dataset.day = dayKey(at);
  row.dataset.at = String((at && Date.parse(at)) || Date.now());
  if (id) row.dataset.id = id;
  if (role === 'bot') {
    const av = document.createElement('div');
    av.className = 'avatar';
    setAvatar(av);
    row.append(av);
  }
  const wrap = document.createElement('div');
  if (tag) {
    const tg = document.createElement('div');
    tg.className = 'tag';
    tg.textContent = Array.isArray(tag) ? t(tag[0], tag[1]) : t(tag);
    wrap.append(tg);
  }
  const body = document.createElement('div');
  body.className = 'body';
  if (image) {
    const img = document.createElement('img');
    img.className = 'photo';
    img.src = image;
    body.append(img);
  } else if (imageId) {
    // Photo de l'historique : demandée au Pod ; si elle n'y est plus, « 📷 Photo ».
    const img = document.createElement('img');
    img.className = 'photo loading';
    img.alt = t('📷 Photo');
    body.append(img);
    api.chatImage(imageId).then(url => { img.src = url; img.classList.remove('loading'); })
      .catch(() => { const n = document.createElement('span'); n.className = 'muted'; n.textContent = t('📷 Photo'); img.replaceWith(n); });
  } else if (role === 'user' && !text) {
    const n = document.createElement('span'); n.textContent = t('📷 Photo'); body.append(n);
  }
  const content = document.createElement('span');
  content.className = 'content';
  if (typing) content.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
  else content.innerHTML = render(text);
  if (text || typing) body.append(content);
  const time = document.createElement('div');
  time.className = 'time';
  time.textContent = fmtTime(at);
  wrap.append(body, time);
  row.append(wrap);
  return row;
}
const contentOf = el => {
  let c = el.querySelector('.content');
  if (!c) { c = document.createElement('span'); c.className = 'content'; el.querySelector('.body').append(c); }
  return c;
};

function daySep(key) {
  const sep = document.createElement('div');
  sep.className = 'day';
  sep.textContent = dayLabel(key);
  return sep;
}
function withDays(nodes) {
  const out = [];
  let prev = null;
  for (const n of nodes) {
    if (n.dataset.day && n.dataset.day !== prev) { out.push(daySep(n.dataset.day)); prev = n.dataset.day; }
    out.push(n);
  }
  return out;
}

function scrollToEnd() { const s = $('scroller'); s.scrollTop = s.scrollHeight; }
function updateEmpty() { $('empty').hidden = $('messages').children.length > 0; }

// ---- Mémoire : historique du Pod, ou conversation hors mémoire (gardée sur ce PC) ----------------
let memory = { mode: 'on', reason: null };
function offlineBanner() {
  const b = document.createElement('div');
  b.className = 'offline-banner';
  const h = document.createElement('b'); h.textContent = `🕶 ${t('Conversation hors mémoire')}`;
  const p = document.createElement('span');
  p.textContent = memory.reason === 'stream' ? t('Pendant le stream, le Pod ne retient rien. Ces échanges restent seulement sur ce PC.')
    : t('Pendant {game}, le Pod ne retient rien (option « Se souvenir des échanges » décochée). Ces échanges restent seulement sur ce PC.', { game: memory.game ?? t('le jeu') });
  const clear = document.createElement('button');
  clear.textContent = t('Effacer');
  clear.title = t('Effacer la conversation hors mémoire de ce PC');
  clear.onclick = async () => { await api.chatOfflineClear().catch(() => {}); showOffline(); };
  b.append(h, p, clear);
  return b;
}
async function showOffline() {
  const items = await api.chatOffline(info?.slot).catch(() => []);
  const nodes = [];
  for (const it of items) {
    if (it.user) nodes.push(bubble({ role: 'user', text: it.user, at: it.at }));
    if (it.bot) nodes.push(bubble({ role: 'bot', text: it.bot, at: it.at }));
  }
  const box = $('messages');
  box.replaceChildren(offlineBanner(), ...withDays(nodes));
  for (const c of confirmCards.values()) box.append(c.card);
  $('more').hidden = true;
  updateEmpty();
  requestAnimationFrame(scrollToEnd);
}
// Le réglage ou le stream change : la discussion bascule d'elle-même.
function applyMemory(m = { mode: 'on' }) {
  const changed = m.mode !== memory.mode || m.reason !== memory.reason || m.game !== memory.game;
  memory = m;
  document.body.classList.toggle('offline-mode', m.mode === 'off');
  if (!changed || !info) return;
  cursor = null;
  if (m.mode === 'off') showOffline(); else loadHistory();
  if (!pending) $('input').placeholder = m.mode === 'off' ? t('Écris un message (hors mémoire)…') : t('Écris un message…');
}

async function loadHistory(older = false) {
  try {
    const page = await api.chatHistory(info.slot, older ? cursor : null);
    cursor = page.cursor;
    $('more').hidden = !cursor;
    const nodes = page.items.map(m => bubble(m));
    const box = $('messages');
    if (older) {
      const s = $('scroller'), before = s.scrollHeight;
      box.replaceChildren(...withDays([...nodes, ...[...box.children].filter(n => !n.classList.contains('day'))]));
      s.scrollTop = s.scrollHeight - before;
    } else {
      box.replaceChildren(...withDays(nodes));
      for (const c of confirmCards.values()) box.append(c.card); // demande d'autorisation en attente : elle reste
      requestAnimationFrame(scrollToEnd);
    }
    updateEmpty();
  } catch (e) {
    setStatus('Offline');
    $('statusText').textContent = t('Historique indisponible : {error}', { error: e.message });
  }
}

// Nouveaux messages sur le Pod (téléphone, voix) : ajoutés à leur place. Affichage seulement :
// ils ne déclenchent ni voix, ni réaction, ni outil.
const liveTurns = new Set(); // tours déjà affichés en direct ici
let mergeWanted = false, merging = false;
async function mergeNew() {
  if (!mergeWanted || merging || !info || memory.mode === 'off' || pending || micTurns.size || screenTurns.size) return;
  mergeWanted = false;
  merging = true;
  const run = initRun, slot = info.slot;
  try {
    const page = await api.chatHistory(slot, null);
    if (run !== initRun || slot !== info.slot || memory.mode === 'off') return;
    // Un tour a démarré entre-temps : on reprendra quand il sera fini.
    if (pending || micTurns.size || screenTurns.size) { mergeWanted = true; return; }
    const box = $('messages'), sc = $('scroller');
    const shown = [...box.querySelectorAll('[data-id]')].map(n => ({ id: n.dataset.id, at: Number(n.dataset.at) }));
    const r = mergeHistory({ shown, items: page.items, live: liveTurns });
    if (r.reload) { await loadHistory(); return; }
    if (!r.add.length && !r.remove.length) return;
    const atEnd = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80;
    const gone = new Set(r.remove);
    const nodes = [...box.children].filter(n => !n.classList.contains('day') && !gone.has(n.dataset.id));
    for (const m of r.add) {
      const node = bubble(m);
      const i = nodes.findIndex(n => n.dataset.at && Number(n.dataset.at) > Number(node.dataset.at));
      nodes.splice(i < 0 ? nodes.length : i, 0, node);
    }
    const top = sc.scrollTop;
    box.replaceChildren(...withDays(nodes));
    updateEmpty();
    if (atEnd) requestAnimationFrame(scrollToEnd); else sc.scrollTop = top;
  } catch { /* Pod injoignable : la reconnexion redemandera */ }
  finally { merging = false; if (mergeWanted) setTimeout(mergeNew, 0); }
}
api.on('chat:history-changed', () => { mergeWanted = true; mergeNew(); });

function append(node) {
  const box = $('messages');
  const last = [...box.querySelectorAll('[data-day]')].pop();
  if (!last || last.dataset.day !== node.dataset.day) box.append(daySep(node.dataset.day));
  box.append(node);
  updateEmpty();
  scrollToEnd();
}

function setBusy(busy) {
  $('sendBtn').hidden = busy;
  $('stopBtn').hidden = !busy;
  $('input').placeholder = busy ? t('{name} répond…', { name: info?.name ?? t('Le personnage') }) : memory.mode === 'off' ? t('Écris un message (hors mémoire)…') : t('Écris un message…');
  refreshSend();
}
function refreshSend() { $('sendBtn').disabled = (!$('input').value.trim() && !attachment) || !!pending; }

async function send() {
  const text = $('input').value.trim();
  if ((!text && !attachment) || pending) return;
  const image = attachment;
  $('input').value = '';
  clearAttachment();
  autosize();
  append(bubble({ role: 'user', text, image }));
  const el = bubble({ role: 'bot', typing: true });
  append(el);
  pending = { turnId: null, el };
  setBusy(true);
  try {
    const { turnId } = await api.chatSend(info.slot, text, image);
    if (pending) pending.turnId = turnId;
  } catch (e) {
    finish(el, { state: 'failed', error: explain(e) });
  }
}

function explain(e) {
  const code = e.code || e.errorCode;
  if (code === 'DEVICE_BUSY') return t('Le Pod est occupé. Réessaie dans un instant.');
  if (code === 'NOT_PAIRED') return t('Le Pod n’est pas appairé : ouvre les réglages.');
  if (code === 'IMAGE_TOO_LARGE') return t('Image trop lourde (1 Mo au plus).');
  if (/locked|LOCK/i.test(code ?? '')) return t('Le Pod est verrouillé.');
  return t(e.message || e.error || 'Erreur inconnue');
}

function finish(el, turn) {
  const c = contentOf(el);
  if (turn.state === 'failed') { el.classList.add('error'); c.textContent = explain(turn); }
  else if (turn.state === 'cancelled') { el.classList.add('cancelled'); el.querySelector('.body').dataset.note = t('interrompu'); if (!turn.text) c.textContent = '…'; }
  else if (!turn.text) c.innerHTML = `<span class="muted">${t('(pas de réponse)')}</span>`;
  if (pending?.el === el) { pending = null; setBusy(false); $('input').focus(); }
  setTimeout(softReload, 0);
}

const TERMINAL = ['completed', 'failed', 'cancelled'];
// Tours du micro du PC : ta phrase (transcrite par le Pod), puis sa réponse.
const micTurns = new Map(); // turnId -> { user, bot }
// Reprise de phrase : la bulle de la première phrase est reprise par le tour fusionné.
const mergedAway = new Set();
let carried = null;
api.on('mic:merged', ({ from }) => {
  const m = from && micTurns.get(from);
  if (from) mergedAway.add(from);
  if (!m) return;
  micTurns.delete(from);
  m.bot?.remove();
  m.bot = null;
  m.said.className = 'transcribing';
  m.said.textContent = t('Tu continues ta phrase…');
  carried = m;
});
function micTurn(tu) {
  if (mergedAway.has(tu.turnId)) return;
  let m = micTurns.get(tu.turnId);
  if (!m && tu.meta?.mergedFrom && carried) { m = carried; carried = null; micTurns.set(tu.turnId, m); }
  if (!m) {
    const user = bubble({ role: 'user', text: '' });
    const body = contentOf(user);
    body.innerHTML = '';
    const tag = document.createElement('div');
    tag.className = 'msg-voice';
    tag.textContent = '🎙';
    const said = document.createElement('div');
    said.className = 'transcribing';
    said.textContent = t('Transcription par le Pod…');
    body.append(tag, said);
    append(user);
    m = { user, said, bot: null };
    micTurns.set(tu.turnId, m);
  }
  if (tu.transcript) { m.said.className = ''; m.said.textContent = tu.transcript; }
  if (!m.bot && (tu.text || ['thinking', 'responding'].includes(tu.state))) { m.bot = bubble({ role: 'bot', typing: true }); append(m.bot); }
  if (m.bot && tu.text) contentOf(m.bot).innerHTML = render(tu.text);
  if (TERMINAL.includes(tu.state)) {
    // Annulé avant d'avoir rien dit (clic trop bref, Échap) : la bulle disparaît.
    if (tu.state === 'cancelled' && !tu.transcript && !tu.text) { m.user.remove(); m.bot?.remove(); micTurns.delete(tu.turnId); return; }
    if (!tu.transcript && m.said.classList.contains('transcribing')) m.said.textContent = t('(rien compris)');
    if (m.bot) finish(m.bot, tu);
    micTurns.delete(tu.turnId);
  }
  scrollToEnd();
}

// Demande d'autorisation d'un outil (MCP) : carte avec boutons. Seul un clic ici répond.
const confirmCards = new Map();
api.on('confirm:ask', c => showConfirm(c));
function showConfirm(c) {
  const card = document.createElement('div');
  card.className = 'confirm-card';
  card.dataset.day = dayKey();
  const h = document.createElement('div'); h.className = 'cc-title'; h.textContent = `🔐 ${c.title}`;
  const p = document.createElement('div'); p.className = 'cc-body'; p.textContent = c.body;
  card.append(h, p);
  if (c.detail && c.detail !== '{}') { const pre = document.createElement('pre'); pre.className = 'cc-detail'; pre.textContent = c.detail; card.append(pre); }
  const row = document.createElement('div'); row.className = 'cc-actions';
  const yes = document.createElement('button'); yes.className = 'primary'; yes.textContent = t('Autoriser');
  const no = document.createElement('button'); no.textContent = t('Refuser');
  const left = document.createElement('span'); left.className = 'cc-time';
  row.append(no, yes, left);
  card.append(row);
  let n = c.seconds;
  const tick = () => { left.textContent = t('{n} s', { n }); n -= 1; };
  tick();
  const timer = setInterval(() => { if (n < 0) clearInterval(timer); else tick(); }, 1000);
  const answer = v => { yes.disabled = no.disabled = true; api.confirmAnswer(v, c.id); };
  yes.onclick = () => answer(true);
  no.onclick = () => answer(false);
  confirmCards.set(c.id, { card, row, timer });
  append(card);
}
// Storybook : ?preview&confirm=1 affiche une demande fictive.
if (new URLSearchParams(location.search).get('confirm')) setTimeout(() => showConfirm({ id: 'demo', title: t('Autoriser « {tool} » ?', { tool: 'browser_navigate' }), body: t('Le Pod veut utiliser {server}.', { server: 'Navigateur' }), detail: '{\n "url": "https://www.google.ca"\n}', seconds: 10 }), 0);
if (new URLSearchParams(location.search).get('confirm')) setTimeout(scrollToEnd, 3000);
api.on('confirm:done', ({ id, yes, why }) => {
  const c = confirmCards.get(id);
  if (!c) return;
  confirmCards.delete(id);
  clearInterval(c.timer);
  const r = document.createElement('div');
  r.className = `cc-result ${yes ? 'ok' : 'no'}`;
  r.textContent = yes ? t('Autorisé') : why === 'timeout' ? t('Délai dépassé : refusé') : t('Refusé');
  c.row.replaceWith(r);
  c.card.classList.add('answered');
});

api.on('chat:turn', t => {
  if (t.source === 'mic') { micTurn(t); return; }
  if (t.source === 'fool') return; // réaction affichée dans la fenêtre du Jeu du Fou
  // Commentaire du partage d'écran : sa propre bulle, marquée.
  if (t.source === 'screen' || t.source === 'twitch' || t.source === 'event' || t.source === 'game') {
    let el = screenTurns.get(t.turnId);
    if (!el) {
      el = bubble({ role: 'bot', typing: true, tag: t.source === 'twitch' ? '📺 Chat Twitch' : t.source === 'game' ? (t.meta?.game ? ['🎮 À propos de {game}', { game: t.meta.game }] : '🎮 À propos de ton jeu') : t.meta?.kind === 'break' ? '⏰ Pause' : t.source === 'event' ? '⭐ Remerciement' : '👁 À propos de ton écran' });
      // Les messages du chat auxquels elle répond.
      const tag = el.querySelector('.tag');
      for (const p of t.meta?.picked ?? []) {
        const q = document.createElement('div');
        q.className = 'quote';
        if (p.event) q.textContent = `⭐ ${p.text}`;
        else { const b = document.createElement('b'); b.textContent = p.user; q.append(b, ` : ${p.text}`); }
        tag?.after(q);
      }
      screenTurns.set(t.turnId, el);
      append(el);
    }
    if (t.text) contentOf(el).innerHTML = render(t.text);
    if (TERMINAL.includes(t.state)) {
      // Rien à dire : on retire la bulle plutôt que d'afficher un vide.
      if (t.state === 'completed' && !t.text) el.remove();
      else if (t.state !== 'completed') finish(el, t);
      screenTurns.delete(t.turnId);
    }
    scrollToEnd();
    return;
  }
  if (!pending || (pending.turnId && pending.turnId !== t.turnId)) return;
  if (!pending.turnId) pending.turnId = t.turnId;
  if (t.text) contentOf(pending.el).innerHTML = render(t.text);
  if (TERMINAL.includes(t.state)) finish(pending.el, t);
  scrollToEnd();
});

// Tour terminé, même sans bulle finale : un changement de personnage en attente peut s'afficher.
api.on('chat:turn', tu => { liveTurns.add(tu.turnId); if (TERMINAL.includes(tu.state)) setTimeout(() => { softReload(); mergeNew(); }, 0); });
api.on('character:state', s => setStatus(s.state));

// ---- Pièces jointes -----------------------------------------------------------
// Les images sont réduites (1600 px max) et compressées en JPEG sous 1 Mo,
// la limite du Pod.
async function prepareImage(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  for (const q of [0.86, 0.75, 0.62, 0.5]) {
    const url = c.toDataURL('image/jpeg', q);
    if (url.length * 0.75 < 1000 * 1024) return url;
  }
  return c.toDataURL('image/jpeg', 0.4);
}
async function attachBlob(blob) {
  if (!blob?.type?.startsWith('image/')) return;
  const url = URL.createObjectURL(blob);
  try { setAttachment(await prepareImage(url)); } finally { URL.revokeObjectURL(url); }
}
function setAttachment(url) {
  attachment = url;
  $('attachImg').src = url;
  $('attachments').hidden = false;
  refreshSend();
  $('input').focus();
}
function clearAttachment() {
  attachment = null;
  $('attachments').hidden = true;
  $('attachImg').removeAttribute('src');
  refreshSend();
}
$('attachBtn').onclick = () => $('fileInput').click();
$('fileInput').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) attachBlob(f); };
$('attachRemove').onclick = clearAttachment;
$('snapBtn').onclick = async () => {
  $('snapBtn').disabled = true;
  try { setAttachment(await prepareImage(await api.screenSnapshot(shareSource))); }
  catch (e) { setStatus('Error'); $('statusText').textContent = t('Capture impossible : {error}', { error: e.message }); }
  $('snapBtn').disabled = false;
};
document.addEventListener('paste', e => {
  const item = [...(e.clipboardData?.items ?? [])].find(i => i.type.startsWith('image/'));
  if (item) { e.preventDefault(); attachBlob(item.getAsFile()); }
});
document.addEventListener('dragover', e => { e.preventDefault(); $('box').classList.add('drop'); });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('box').classList.remove('drop'); });
document.addEventListener('drop', e => {
  e.preventDefault();
  $('box').classList.remove('drop');
  const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/'));
  if (f) attachBlob(f);
});
// Clic sur une photo : agrandissement.
document.addEventListener('click', e => {
  const img = e.target.closest('.msg .photo');
  if (img) {
    const v = document.createElement('div');
    v.className = 'viewer';
    v.innerHTML = '<img alt="">';
    v.firstChild.src = img.src;
    v.onclick = () => v.remove();
    document.body.append(v);
  }
  const a = e.target.closest('a[href^="https://"]');
  if (a) { e.preventDefault(); api.openExternal(a.href); }
});

// ---- Saisie ---------------------------------------------------------------
function autosize() { const t = $('input'); t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 180)}px`; }
$('input').addEventListener('input', () => { autosize(); refreshSend(); });
$('input').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  if (e.key === 'Escape' && pending?.turnId) api.chatCancel(pending.turnId);
});
$('sendBtn').onclick = send;
$('stopBtn').onclick = () => pending?.turnId && api.chatCancel(pending.turnId).catch(() => {});
$('moreBtn').onclick = () => loadHistory(true);
$('settingsBtn').onclick = () => api.openSettings();

function renderVoice() {
  const [icon, label] = VOICE[speech] ?? VOICE.client;
  $('voiceBtn').textContent = icon;
  $('voiceBtn').title = t('{label} (cliquer pour changer)', { label: t(label) });
}
$('voiceBtn').onclick = () => {
  const order = ['client', 'device', 'none'];
  speech = order[(order.indexOf(speech) + 1) % order.length];
  api.setSettings({ speech });
  renderVoice();
};

// ---- Mode streaming : bandeau « en direct » (les réglages sont dans Réglages › Streaming)
let shareStatus = { enabled: false };
let shareSource = null; // source d'écran choisie (Réglages › Streaming), pour la capture jointe
const SHARE_TEXT = { watching: 'En direct', waiting: 'En direct : en attente que tu aies fini de parler', commenting: 'Réagit…' };

function renderShare() {
  const on = !!shareStatus.enabled;
  $('shareBtn').setAttribute('aria-pressed', String(on));
  $('shareBanner').hidden = !on;
  $('scroller').classList.toggle('with-banner', on);
  $('shareBanner').classList.toggle('waiting', shareStatus.state === 'waiting');
  const tw = shareStatus.twitch ?? {};
  const parts = [shareStatus.watchScreen !== false && 'écran', tw.state === 'connected' && t('chat de {channel}', { channel: tw.channel })].filter(Boolean);
  const base = SHARE_TEXT[shareStatus.state] ?? SHARE_TEXT.watching;
  $('shareText').textContent = shareStatus.error ? t('Mode streaming : {error}', { error: shareStatus.error })
    : tw.state === 'error' ? t('Twitch : {error}', { error: tw.error })
    : `${t(base)}${parts.length && shareStatus.state !== 'waiting' ? ` · ${parts.map(p => t(p)).join(' + ')}` : ''}`;
  const n = shareStatus.pending ?? 0;
  $('sharePending').hidden = !on || !n;
  $('sharePending').textContent = tn(n, '{n} message', '{n} messages');
  $('shareChatBtn').hidden = !(on && tw.state === 'connected');
  $('shareNowBtn').hidden = !(on && shareStatus.watchScreen !== false);
}

$('shareBtn').onclick = () => api.openSettings('streaming');
const commentNow = () => api.screenNow().catch(e => { shareStatus = { ...shareStatus, error: e.message }; renderShare(); });
$('shareNowBtn').onclick = commentNow;
$('shareChatBtn').onclick = () => api.screenChatNow().catch(e => { shareStatus = { ...shareStatus, error: e.message }; renderShare(); });
$('shareStopBtn').onclick = async () => { shareStatus = await api.screenToggle(false); renderShare(); };
api.on('screen:status', s => { shareStatus = s; renderShare(); });

// ---- Sélecteur de personnage et de tenue -------------------------------------
const PROGRESS = {
  switch: 'Changement de personnage…', outfit: 'Changement de tenue…',
  download: 'Téléchargement du modèle…', upload: 'Envoi du modèle…',
};
let charData = null;
let charBusy = false;

function thumbInto(el, slot, cloth, letter) {
  el.textContent = letter;
  api.charThumb(slot, cloth).then(url => { if (url) { el.style.backgroundImage = `url("${url}")`; el.textContent = ''; } }).catch(() => {});
}

function renderCharMenu() {
  const list = $('charList');
  list.replaceChildren(...charData.characters.map(c => {
    const b = document.createElement('button');
    b.className = 'cm-item' + (c.current ? ' current' : '');
    b.disabled = charBusy;
    b.innerHTML = '<div class="avatar"></div><div class="t"><b></b><span></span></div>';
    b.querySelector('b').textContent = c.name;
    b.querySelector('.t span').textContent = c.description || t('Emplacement {n}', { n: c.slot });
    if (c.current) b.insertAdjacentHTML('beforeend', '<span class="check">✓</span>');
    thumbInto(b.querySelector('.avatar'), c.slot, c.selectedCloth, c.name.charAt(0).toUpperCase());
    b.onclick = () => { if (!c.current) chooseCharacter(c); };
    return b;
  }));
  const cur = charData.characters.find(c => c.current);
  $('outfitLabel').textContent = cur ? t('Tenue de {name}', { name: cur.name }) : t('Tenue');
  $('outfitList').replaceChildren(...(cur?.outfits ?? []).map(o => {
    const b = document.createElement('button');
    b.className = 'outfit' + (o.selected ? ' sel' : '');
    b.disabled = charBusy || (!o.available && !o.selected) || o.kind === 'none';
    b.title = o.kind === 'custom' ? o.label : o.kind === 'official' ? 'Tenue officielle : visible sur le Pod, pas sur le fond d’écran'
      : o.kind === 'linked' ? t('Liée : {label}', { label: o.label }) : 'Aucune tenue';
    b.innerHTML = '<div class="img"></div><span></span>';
    b.querySelector('span').textContent = o.kind === 'none' ? t('Tenue {n} (vide)', { n: o.cloth }) : o.label || t('Tenue {n}', { n: o.cloth });
    if (o.kind === 'custom') thumbInto(b.querySelector('.img'), cur.slot, o.cloth, '👗');
    else b.querySelector('.img').textContent = o.kind === 'official' ? '🔒' : o.kind === 'linked' ? '🔗' : '—';
    b.onclick = () => { if (!o.selected) chooseOutfit(cur, o); };
    return b;
  }));
  const sel = cur?.outfits.find(o => o.selected);
  const note = $('charNote');
  note.hidden = !sel || sel.kind === 'custom';
  note.textContent = sel && sel.kind !== 'custom'
    ? 'Cette tenue est officielle : le Pod ne permet pas de la télécharger. Le fond d’écran garde le dernier modèle personnalisé.' : '';
}

async function openCharMenu() {
  const m = $('charMenu');
  if (!m.hidden) { closeCharMenu(); return; }
  m.hidden = false;
  $('whoBtn').setAttribute('aria-expanded', 'true');
  $('charList').innerHTML = `<div class="cm-label">${t('Chargement…')}</div>`;
  $('outfitList').replaceChildren();
  try { charData = await api.charList(); renderCharMenu(); }
  catch (e) { $('charList').innerHTML = ''; $('charNote').hidden = false; $('charNote').textContent = explain(e); }
}
function closeCharMenu() { $('charMenu').hidden = true; $('whoBtn').setAttribute('aria-expanded', 'false'); }

async function runChange(fn) {
  charBusy = true;
  renderCharMenu();
  try { await fn(); closeCharMenu(); }
  catch (e) {
    $('charNote').hidden = false;
    $('charNote').textContent = t('Impossible : {error}', { error: explain(e) });
    setStatus('Error'); $('statusText').textContent = explain(e);
  } finally {
    charBusy = false;
    charData = await api.charList().catch(() => charData);
    if (!$('charMenu').hidden) renderCharMenu();
  }
}
function chooseCharacter(c) {
  if (pending) return;
  return runChange(async () => {
    const r = await api.charSelect(c.slot);
    if (r?.official) notice(t('{name} porte une tenue officielle : elle s’affiche sur le Pod, mais le fond d’écran garde le modèle actuel.', { name: c.name }));
  });
}
function chooseOutfit(c, o) {
  return runChange(async () => {
    const r = await api.charWear(c.slot, o.cloth);
    if (r?.official) notice(t('Tenue officielle : visible sur le Pod, mais pas téléchargeable pour le fond d’écran.'));
  });
}
function notice(text) {
  const el = document.createElement('div');
  el.className = 'day';
  el.textContent = text;
  $('messages').append(el);
  scrollToEnd();
}

$('whoBtn').onclick = openCharMenu;
$('charConfigBtn').onclick = () => { closeCharMenu(); api.charOpen(info?.slot ?? null); };
$('settingsBtn').title = 'Réglages de l’application';
document.addEventListener('mousedown', e => {
  if (!$('charMenu').hidden && !e.target.closest('#charMenu') && !e.target.closest('#whoBtn')) closeCharMenu();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('charMenu').hidden) closeCharMenu(); });
api.on('character:progress', p => {
  if (p.step === 'done') { api.characterState().then(s => s && setStatus(s.state)).catch(() => {}); return; }
  setStatus('Working');
  $('statusText').textContent = `${t(PROGRESS[p.step] ?? 'Un instant…')}${p.status && p.status !== 'SUCCESS' ? ` (${String(p.status).toLowerCase()})` : ''}`;
});

// ---- Démarrage ----------------------------------------------------------------
async function init() {
  const run = ++initRun;
  const env = await api.windowEnv();
  if (!env.mica) document.body.classList.add('solid');
  const st = await api.state();
  speech = st.settings.speech ?? 'client';
  shareSource = st.settings.screenShare?.sourceId ?? null;
  renderVoice();
  shareStatus = await api.screenStatus();
  renderShare();
  let next;
  try {
    next = await api.chatInfo();
    if (!next.portrait) next.portrait = await api.charThumb(next.slot, next.cloth).catch(() => null) || next.fallbackPortrait;
  } catch (e) {
    if (run !== initRun) return;
    $('name').textContent = 'Pod non connecté';
    setStatus('Offline');
    $('statusText').textContent = explain(e);
    $('input').disabled = true;
    return;
  }
  if (run !== initRun) return;
  info = next;
  $('input').disabled = false;
  $('name').textContent = info.name;
  $('emptyName').textContent = info.name;
  document.title = t('Discussion – {name}', { name: info.name });
  setAvatar($('avatar'));
  setAvatar($('emptyAvatar'));
  memory = st.memory ?? { mode: 'on' };
  document.body.classList.toggle('offline-mode', memory.mode === 'off');
  if (memory.mode === 'off') $('input').placeholder = t('Écris un message (hors mémoire)…');
  if (memory.mode === 'off') await showOffline(); else await loadHistory();
  api.characterState().then(s => s && setStatus(s.state));
  $('input').focus();
}

// Changement venu du Pod : attendre la fin d'une réponse en cours, pour ne pas effacer sa bulle.
function softReload() {
  if (!reloadWanted || pending || micTurns.size || screenTurns.size) return;
  reloadWanted = false;
  reload();
}
function reload() {
  cursor = null;
  init();
  // Menu ouvert : le personnage et la tenue cochés suivent aussi.
  if (!$('charMenu').hidden && !charBusy) api.charList().then(d => { charData = d; renderCharMenu(); }).catch(() => {});
}
api.on('chat:reload', o => { if (o?.soft) { reloadWanted = true; softReload(); } else { reloadWanted = false; reload(); } });
api.on('state', st => { applyMemory(st.memory); shareSource = st.settings.screenShare?.sourceId ?? null; if (st.settings.speech !== speech) { speech = st.settings.speech; renderVoice(); } });
init();
