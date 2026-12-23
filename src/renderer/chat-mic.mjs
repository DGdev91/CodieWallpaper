// Discussion › micro (aperçu, ?preview dans le storybook). Simule l'écoute :
// rien n'est enregistré ni envoyé. États d'histoire : ?mic=listening|menu|handsfree|wake|sent.
import { t, keyLabel } from './i18n.mjs';

const q = new URLSearchParams(location.search);
const PREVIEW = q.has('preview');
const $ = id => document.getElementById(id);
const api = window.codie;

const MODES = [
  ['ptt', 'Maintenir pour parler', 'Garde le bouton (ou le raccourci) enfoncé pendant que tu parles, ou clique une fois : j’écoute jusqu’à ce que tu te taises.'],
  ['toggle', 'Appuyer pour parler', 'Un clic pour commencer ; la phrase part après un court silence.'],
  ['handsfree', 'Mains libres', 'Elle écoute tout le temps et répond quand tu as fini de parler.'],
  ['wake', 'Nom d’appel (bêta)', 'Elle écoute tout le temps, mais ne répond que si tu commences par son nom.'],
];
let v = { mode: 'ptt', hotkey: 'Ctrl+Alt+Espace', wakeName: 'Lilya', muteWhileSpeaking: true, interrupt: 'cancel' };
let live = null; // { start, timer, anim }
let paused = false;

const save = patch => { v = { ...v, ...patch }; return api.setSettings({ voiceInput: v }); };

function renderMode() {
  const btn = $('micBtn');
  const m = MODES.find(x => x[0] === v.mode) ?? MODES[0];
  btn.title = v.mode === 'ptt' ? t('Maintiens pour parler ({key})', { key: keyLabel(v.hotkey) })
    : v.mode === 'toggle' ? t('Clique pour parler ({key})', { key: keyLabel(v.hotkey) })
    : paused ? t('Reprendre l’écoute') : t('Mettre l’écoute en pause');
  btn.classList.toggle('armed', (v.mode === 'handsfree' || v.mode === 'wake') && !paused);
  const st = $('micStatus');
  const always = v.mode === 'handsfree' || v.mode === 'wake';
  st.hidden = !always;
  st.classList.toggle('paused', paused);
  $('micStatusText').textContent = paused ? t('Micro en pause')
    : v.mode === 'wake' ? t('Dis « {name}, … » pour lui parler', { name: v.wakeName }) : t('Mains libres : je t’écoute');
  $('micStatusBtn').textContent = paused ? t('Reprendre') : t('Pause');
  $('hint').textContent = {
    ptt: t('Maintiens 🎙 ou {key} pour lui parler · Entrée pour envoyer un message écrit', { key: keyLabel(v.hotkey) }),
    toggle: t('Clique sur 🎙 ou appuie sur {key} pour lui parler · Entrée pour envoyer un message écrit', { key: keyLabel(v.hotkey) }),
    handsfree: t('Parle quand tu veux : ta phrase part après un court silence · Échap pour annuler'),
    wake: t('Commence ta phrase par « {name} » · le reste n’est pas envoyé', { name: v.wakeName }),
  }[v.mode];
  $('micModes').replaceChildren(...MODES.map(([k, title, help]) => {
    const b = document.createElement('button');
    b.className = `mic-mode${k === v.mode ? ' sel' : ''}`;
    b.innerHTML = '<span class="radio"></span><b></b><small></small>';
    b.querySelector('b').textContent = t(title);
    if (k === 'ptt' || k === 'toggle') b.querySelector('b').insertAdjacentHTML('beforeend', `<kbd></kbd>`), b.querySelector('kbd').textContent = keyLabel(v.hotkey);
    b.querySelector('small').textContent = t(help);
    b.onclick = () => { save({ mode: k }); paused = false; renderMode(); };
    return b;
  }));
  $('mmMute').checked = !!v.muteWhileSpeaking;
  $('mmNoInterrupt').checked = v.interrupt === 'cancel';
}

// ---- Écoute simulée ----------------------------------------------------------------
function startListening({ auto = false } = {}) {
  if (live) return;
  $('box').hidden = true;
  $('micLive').hidden = false;
  $('micBtn').classList.add('on');
  $('micLiveTitle').textContent = auto ? t('Je t’entends…') : t('Je t’écoute…');
  $('micLiveSub').textContent = v.mode === 'ptt' ? t('Relâche pour envoyer') : t('Envoi automatique après un silence');
  const wave = $('micWave');
  wave.replaceChildren(...Array.from({ length: 48 }, () => document.createElement('i')));
  const start = Date.now();
  live = {
    start,
    anim: setInterval(() => {
      const k = (Date.now() - start) / 1000;
      const bars = [...wave.children];
      bars.forEach((b, i) => { b.style.height = `${Math.max(3, 4 + 22 * Math.abs(Math.sin(k * 6 + i * 0.5)) * Math.abs(Math.sin(k * 1.7 + i * 0.13)))}px`; });
      $('micTimer').textContent = `0:${String(Math.floor(k)).padStart(2, '0')} / 0:30`;
      if (k >= 30) stopListening(true);
    }, 70),
  };
}
function stopListening(send) {
  if (!live) return;
  clearInterval(live.anim);
  const secs = Math.max(1, Math.round((Date.now() - live.start) / 1000));
  live = null;
  $('micLive').hidden = true;
  $('box').hidden = false;
  $('micBtn').classList.remove('on');
  if (send) voiceBubble(secs);
}
// Message vocal : la transcription vient du Pod, puis sa réponse.
function voiceBubble(secs, transcript = t('Lilya, tu vois la porte cachée derrière la cascade ?')) {
  const row = document.createElement('div');
  row.className = 'msg user';
  const wrap = document.createElement('div');
  const body = document.createElement('div');
  body.className = 'body';
  const tag = document.createElement('div');
  tag.className = 'msg-voice';
  tag.innerHTML = '🎙 <span class="bars"></span> <span></span>';
  tag.querySelector('.bars').append(...Array.from({ length: 14 }, (_, i) => { const b = document.createElement('i'); b.style.height = `${3 + (i * 7) % 11}px`; return b; }));
  tag.lastElementChild.textContent = `0:${String(secs).padStart(2, '0')}`;
  const text = document.createElement('div');
  text.className = 'transcribing';
  text.textContent = t('Transcription par le Pod…');
  body.append(tag, text);
  const time = document.createElement('div');
  time.className = 'time';
  time.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  wrap.append(body, time);
  row.append(wrap);
  $('messages').append(row);
  row.scrollIntoView({ block: 'end' });
  setTimeout(() => { text.className = ''; text.textContent = transcript; row.scrollIntoView({ block: 'end' }); }, 900);
}

// ---- Version réelle : le service du micro (main/mic.mjs) ---------------------------------
const baseHint = $('hint')?.textContent ?? '';
async function realMic() {
  const st0 = await api.state().catch(() => null);
  v = { ...v, ...st0?.settings?.voiceInput };
  const show = on => { for (const n of document.querySelectorAll('.mic, #micStatus, #micMenu')) n.classList.toggle('mic-off', !on); };
  let status = (await api.micStatus().catch(() => null)) ?? { state: 'off' };
  let wave = null, t0 = 0;
  const startLive = () => {
    $('box').hidden = true; $('micLive').hidden = false; $('micBtn').classList.add('on');
    $('micLiveTitle').textContent = t('Je t’écoute…');
    $('micLiveSub').textContent = v.mode === 'ptt' && !status.latched ? t('Relâche pour envoyer') : t('Envoi automatique après un silence');
    if (!wave) { wave = Array.from({ length: 48 }, () => document.createElement('i')); $('micWave').replaceChildren(...wave); }
    t0 = status.startedAt ?? Date.now();
  };
  const stopLive = () => { $('micLive').hidden = true; $('box').hidden = false; $('micBtn').classList.remove('on'); };
  const apply = s => {
    status = s;
    v = { ...v, mode: s.mode, hotkey: s.hotkey ?? v.hotkey, wakeName: s.wakeName ?? v.wakeName };
    show(s.state !== 'off');
    paused = !!s.paused;
    if (s.state === 'off') { $('hint').textContent = baseHint; $('micStatus').hidden = true; return; }
    renderMode();
    if (s.state === 'listening' && (v.mode === 'ptt' || v.mode === 'toggle')) startLive(); else stopLive();
    $('micStatus').classList.toggle('hearing', s.state === 'listening');
  };
  apply(status);
  api.on('mic:state', apply);
  api.on('mic:level', lvl => {
    if (!wave || $('micLive').hidden) return;
    wave.push(wave.shift());
    wave[wave.length - 1].style.height = `${Math.max(3, Math.round(lvl * 28))}px`;
    $('micWave').append(wave[wave.length - 1]);
    const k = Math.floor((Date.now() - t0) / 1000);
    $('micTimer').textContent = `0:${String(k).padStart(2, '0')} / 0:30`;
  });
  api.on('mic:error', msg => { $('hint').textContent = `⚠ ${msg}`; });
  api.on('state', st => { const nv = st.settings?.voiceInput; if (nv) { v = { ...v, ...nv }; renderMode(); } });
  const btn = $('micBtn');
  btn.onmousedown = () => { if (v.mode === 'ptt') api.micPtt(true); };
  btn.onmouseup = () => { if (v.mode === 'ptt') api.micPtt(false); };
  btn.onmouseleave = () => { if (v.mode === 'ptt' && status.state === 'listening') api.micPtt(false); };
  btn.onclick = () => {
    if (v.mode === 'toggle') api.micToggle();
    if (v.mode === 'handsfree' || v.mode === 'wake') api.micPause(!paused);
  };
  $('micStatusBtn').onclick = () => api.micPause(!paused);
  $('micCancel').onclick = () => api.micCancel();
  $('micSend').onclick = () => (v.mode === 'ptt' ? api.micPtt(false) : api.micToggle());
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && status.state === 'listening') api.micCancel(); });
  const menu = $('micMenu');
  $('micCaret').onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; };
  document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true; });
  $('mmMute').onchange = e => save({ muteWhileSpeaking: e.target.checked });
  $('mmNoInterrupt').onchange = e => save({ interrupt: e.target.checked ? 'cancel' : 'wait' });
  $('mmSettings').onclick = () => api.openSettings('micro');
}

if (!PREVIEW) realMic();

if (PREVIEW) {
  document.body.classList.add('show-preview');
  document.querySelector('.mic')?.classList.remove('mic-off');
  const st = await api.state().catch(() => null);
  v = { ...v, ...st?.settings?.voiceInput };
  renderMode();
  const btn = $('micBtn');
  btn.onmousedown = () => { if (v.mode === 'ptt') startListening(); };
  btn.onmouseup = () => { if (v.mode === 'ptt') stopListening(true); };
  btn.onmouseleave = () => { if (v.mode === 'ptt' && live) stopListening(true); };
  btn.onclick = () => {
    if (v.mode === 'toggle') { if (live) stopListening(true); else startListening(); }
    if (v.mode === 'handsfree' || v.mode === 'wake') { paused = !paused; renderMode(); }
  };
  $('micStatusBtn').onclick = () => { paused = !paused; renderMode(); };
  $('micCancel').onclick = () => stopListening(false);
  $('micSend').onclick = () => stopListening(true);
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && live) stopListening(false); });
  const menu = $('micMenu');
  $('micCaret').onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; };
  document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true; });
  $('mmMute').onchange = e => save({ muteWhileSpeaking: e.target.checked });
  $('mmNoInterrupt').onchange = e => save({ interrupt: e.target.checked ? 'cancel' : 'wait' });
  $('mmSettings').onclick = () => api.openSettings('micro');

  // États figés pour les captures.
  const want = q.get('mic');
  // Attendre que l'historique de la discussion soit affiché (il remplace la liste).
  for (let i = 0; i < 80 && !$('messages').children.length; i++) await new Promise(r => setTimeout(r, 50));
  setTimeout(() => {
    if (want === 'menu') menu.hidden = false;
    if (want === 'listening') { startListening(); live.start -= 4000; }
    if (want === 'hearing') { $('micStatus').classList.add('hearing'); startListening({ auto: true }); live.start -= 2000; }
    if (want === 'sent') setTimeout(() => voiceBubble(4), 800);
  }, 400);
}
