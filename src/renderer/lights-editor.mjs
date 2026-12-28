// Pod light editor: segment timeline, layers (effects or painted frames), animated
// preview of the 17 LEDs and over time. The rendering here is an approximation;
// "Preview on the Pod" plays the draft on the device.
import { t } from './i18n.mjs';
import { LED_COUNT, LIMITS, TYPES, PRESETS, validate, budget, renderAt, layout, procedural, sparkles, hex, fromHex, C } from '../shared/lights-engine.mjs';

const $ = id => document.getElementById(id);
const api = window.codie;
const q = new URLSearchParams(location.search);

const TYPE_INFO = {
  STATIC: ['Fixe', 'Une couleur, sans mouvement.'],
  BREATHE: ['Respiration', 'Monte et descend doucement entre les deux couleurs.'],
  CHASE: ['Chenillard', 'Un groupe de LED allumées court le long de la plage, avec une traîne.'],
  PULSE: ['Pulsation', 'Un éclair bref puis un fondu, comme un battement.'],
  BLINK: ['Clignotement', 'Alterne entre les deux couleurs.'],
};
const PRIO_INFO = { IDLE: 'Au repos', MUSIC: 'Musique', INTERACTION: 'Conversation', ALERT: 'Alerte' };

let project = (PRESETS[q.get('preset')] ?? PRESETS.christmas)[1]();
let onPod = false; // the project already exists on the Pod (update rather than creation)
let segIdx = 0, layerIdx = 0;
let playing = true, t0 = performance.now(), pausedAt = 0;
let layoutMode = 'arc';
let brush = '#ffffff', paintFrame = 0;

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const seg = () => project.segments[segIdx];
const layer = () => seg()?.layers[layerIdx];
const now = () => playing ? (performance.now() - t0) % Math.max(1, project.durationMs) : pausedAt;
function status(text, err) { $('status').textContent = text; $('status').style.color = err ? 'var(--danger)' : ''; clearTimeout(status.t); status.t = setTimeout(() => { $('status').textContent = ''; }, 5000); }
function changed() { layout(project); render(); }

// ---- LEDs ---------------------------------------------------------------------------
function placeLeds() {
  const box = $('leds');
  box.className = `leds ${layoutMode}`;
  if (box.children.length !== LED_COUNT) box.replaceChildren(...Array.from({ length: LED_COUNT }, (_, i) => { const d = el('div', 'led'); d.dataset.i = String(i); return d; }));
  const W = box.clientWidth || 700, H = box.clientHeight || 120;
  [...box.children].forEach((d, i) => {
    const k = i / (LED_COUNT - 1);
    let x, y;
    if (layoutMode === 'strip') { x = 30 + k * (W - 60); y = H / 2; }
    else if (layoutMode === 'ring') { const a = -Math.PI / 2 + (i / LED_COUNT) * Math.PI * 2; x = W / 2 + Math.cos(a) * 48; y = H / 2 + Math.sin(a) * 48; }
    else { const a = Math.PI * (0.92 - k * 0.84); x = W / 2 + Math.cos(a) * Math.min(W / 2 - 30, 330); y = H - 14 - Math.sin(a) * (H - 40); }
    d.style.left = `${x}px`; d.style.top = `${y}px`;
  });
}
function paintLeds(time) {
  const colors = renderAt(project, time);
  [...$('leds').children].forEach((d, i) => {
    const c = colors[i], lit = (c.r + c.g + c.b) > 12;
    d.style.background = lit ? hex(c) : '#111';
    d.style.boxShadow = lit ? `0 0 14px 3px ${hex(c)}88, 0 0 3px ${hex(c)}` : 'none';
  });
  $('time').textContent = `${(time / 1000).toFixed(1).replace('.', ',')} s`;
  const film = $('film');
  $('playhead').style.left = `${(time / project.durationMs) * film.clientWidth}px`;
}
function loop() { paintLeds(now()); requestAnimationFrame(loop); }

// ---- Timeline --------------------------------------------------------------------------
function renderTimeline() {
  const total = project.durationMs;
  const ruler = $('ruler');
  ruler.replaceChildren();
  const step = total > 30000 ? 5000 : total > 12000 ? 2000 : 1000;
  for (let s = 0; s <= total; s += step) { const sp = el('span', '', `${s / 1000} s`); sp.style.left = `${(s / total) * 100}%`; ruler.append(sp); }
  $('segments').replaceChildren(...project.segments.map((s, i) => {
    const b = el('button', `segblk${i === segIdx ? ' sel' : ''}`);
    b.style.flex = `${s.durationMs} 0 0`;
    b.append(el('b', '', String(i + 1)), el('span', '', s.layers.map(l => l.kind === 'frame_patch' ? t('peint') : t(TYPE_INFO[l.type]?.[0] ?? l.type)).join(' + ') || t('vide')), el('small', '', `${(s.durationMs / 1000).toFixed(1).replace('.', ',')} s`));
    b.onclick = () => { segIdx = i; layerIdx = 0; seek(s.startMs); render(); };
    return b;
  }), Object.assign(el('button', 'segadd', '＋'), { title: t('Ajouter un segment'), onclick: addSegment }));
  // Image of the project: 17 rows (LEDs) × width (time).
  const film = $('film');
  const W = Math.max(200, Math.floor(film.clientWidth || 900));
  film.width = W; film.height = LED_COUNT * 6;
  const ctx = film.getContext('2d');
  const img = ctx.createImageData(W, LED_COUNT);
  for (let x = 0; x < W; x++) {
    const colors = renderAt(project, (x / W) * total);
    for (let i = 0; i < LED_COUNT; i++) { const o = (i * W + x) * 4, c = colors[i]; img.data[o] = c.r; img.data[o + 1] = c.g; img.data[o + 2] = c.b; img.data[o + 3] = 255; }
  }
  const tmp = new OffscreenCanvas(W, LED_COUNT);
  tmp.getContext('2d').putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp, 0, 0, W, LED_COUNT * 6);
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  for (const s of project.segments.slice(1)) ctx.fillRect(Math.round((s.startMs / total) * W), 0, 1, film.height);
}
function seek(time) { pausedAt = time; t0 = performance.now() - time; paintLeds(time); }
$('film').onclick = e => { const r = e.target.getBoundingClientRect(); const time = ((e.clientX - r.left) / r.width) * project.durationMs; seek(time); const i = project.segments.findIndex(s => time >= s.startMs && time < s.startMs + s.durationMs); if (i >= 0 && i !== segIdx) { segIdx = i; layerIdx = 0; render(); } };

// ---- Layers -------------------------------------------------------------------------
function renderLayers() {
  const s = seg();
  $('segTitle').textContent = t('Segment {n}', { n: segIdx + 1 });
  $('segDur').value = (s.durationMs / 1000).toFixed(1);
  $('layerList').replaceChildren(...s.layers.map((l, i) => {
    const row = el('div', `layer${i === layerIdx ? ' sel' : ''}${l.enabled === false ? ' off' : ''}`);
    const eye = el('span', 'eye', l.enabled === false ? '◌' : '👁');
    eye.title = t('Afficher ou masquer');
    eye.onclick = e => { e.stopPropagation(); l.enabled = l.enabled === false; changed(); };
    const lt = el('div', 'lt');
    const r = l.ledRange;
    lt.append(el('b', '', l.kind === 'frame_patch' ? t('Images peintes') : t(TYPE_INFO[l.type]?.[0] ?? l.type)),
      el('small', '', `${t('LED {a} à {b}', { a: r.start, b: r.endInclusive })} · ${l.kind === 'frame_patch' ? t('{n} images, {f} i/s', { n: l.frames.length, f: l.fps }) : t('vitesse {v}', { v: l.speed })}`));
    const chips = el('div', 'chip-row');
    for (const c of l.kind === 'frame_patch' ? [] : [l.primaryColor, l.secondaryColor]) { const i2 = el('i'); i2.style.background = hex(c); chips.append(i2); }
    const acts = el('div', 'acts');
    const mv = (d) => e => { e.stopPropagation(); const L = s.layers; const j = i + d; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; layerIdx = j; changed(); };
    acts.append(Object.assign(el('button', '', '↑'), { onclick: mv(-1), title: t('Monter') }), Object.assign(el('button', '', '↓'), { onclick: mv(1), title: t('Descendre') }),
      Object.assign(el('button', '', '✕'), { onclick: e => { e.stopPropagation(); s.layers.splice(i, 1); layerIdx = Math.max(0, layerIdx - 1); changed(); }, title: t('Supprimer') }));
    row.append(eye, lt, chips, acts);
    row.onclick = () => { layerIdx = i; render(); };
    return row;
  }));
  if (!s.layers.length) $('layerList').append(el('p', 'hint', t('Segment vide : ajoute un effet ou des images peintes.')));
  $('addEffect').disabled = $('addPaint').disabled = s.layers.length >= LIMITS.layersPerSegment;
}
$('segDur').onchange = e => { seg().durationMs = Math.round(Math.min(60, Math.max(0.3, Number(e.target.value) || 1)) * 1000); changed(); };
$('addEffect').onclick = () => { seg().layers.push(procedural('STATIC', C.blue)); layerIdx = seg().layers.length - 1; changed(); };
$('addPaint').onclick = () => { seg().layers.push(sparkles(C.white, { seconds: Math.min(4, seg().durationMs / 1000), density: 0.12 })); layerIdx = seg().layers.length - 1; changed(); };
$('dupSeg').onclick = () => { if (project.segments.length >= LIMITS.segments) return status(t('6 segments au plus.'), true); project.segments.splice(segIdx + 1, 0, structuredClone(seg())); segIdx++; changed(); };
$('delSeg').onclick = () => { if (project.segments.length <= 1) return; project.segments.splice(segIdx, 1); segIdx = Math.max(0, segIdx - 1); layerIdx = 0; changed(); };
function addSegment() {
  if (project.segments.length >= LIMITS.segments) return status(t('6 segments au plus.'), true);
  project.segments.push({ segmentId: `s${Date.now()}`, startMs: 0, durationMs: 4000, layers: [procedural('BREATHE', C.purple)] });
  segIdx = project.segments.length - 1; layerIdx = 0; changed();
}

// ---- Inspector ----------------------------------------------------------------------
function slider(label, value, min, max, step, onInput, fmt = v => v) {
  const l = el('label'); l.append(t(label));
  const r = el('input'); Object.assign(r, { type: 'range', min, max, step, value });
  const o = el('output', '', fmt(value));
  r.oninput = () => { o.textContent = fmt(r.value); onInput(Number(r.value)); };
  l.append(r, o);
  return l;
}
function colorField(label, c, onInput) {
  const l = el('label'); l.append(t(label));
  const inp = el('input'); inp.type = 'color'; inp.value = hex(c);
  inp.oninput = () => onInput(fromHex(inp.value));
  l.append(inp, el('span'));
  return l;
}
function rangePicker(l) {
  const box = el('div', 'range-pick');
  let anchor = null;
  for (let i = 0; i < LED_COUNT; i++) {
    const b = el('button', i >= l.ledRange.start && i <= l.ledRange.endInclusive ? 'in' : '', String(i));
    b.onclick = () => {
      if (anchor == null) { anchor = i; l.ledRange = { start: i, endInclusive: i }; }
      else { l.ledRange = { start: Math.min(anchor, i), endInclusive: Math.max(anchor, i) }; anchor = null; }
      if (l.kind === 'frame_patch') resizeFrames(l);
      changed();
    };
    box.append(b);
  }
  return box;
}
function resizeFrames(l) {
  const n = l.ledRange.endInclusive - l.ledRange.start + 1;
  for (const f of l.frames) { f.colors = Array.from({ length: n }, (_, i) => f.colors[i] ?? { r: 0, g: 0, b: 0 }); }
}
function renderInspector() {
  const box = $('inspector');
  const l = layer();
  box.replaceChildren();
  if (!l) { box.append(el('h3', '', t('Aucun calque')), el('p', 'help', t('Ajoute un effet ou des images peintes au segment.'))); return; }
  box.append(el('h3', '', l.kind === 'frame_patch' ? t('Images peintes') : t('Effet')));
  box.append(el('p', 'help', t('LED concernées : clique sur la première puis la dernière.')), rangePicker(l));
  if (l.kind !== 'frame_patch') {
    const types = el('div', 'types');
    for (const ty of TYPES) types.append(Object.assign(el('button', ty === l.type ? 'on' : '', t(TYPE_INFO[ty][0])), { onclick: () => { l.type = ty; changed(); } }));
    box.append(types, el('p', 'help', t(TYPE_INFO[l.type][1])));
    box.append(colorField('Couleur', l.primaryColor, c => { l.primaryColor = c; changed(); }));
    if (l.type !== 'STATIC') box.append(colorField(l.type === 'CHASE' ? 'Fond' : 'Seconde couleur', l.secondaryColor, c => { l.secondaryColor = c; changed(); }));
    if (l.type !== 'STATIC') box.append(slider('Vitesse', l.speed, 1, 100, 1, v => { l.speed = v; changed(); }));
  } else {
    box.append(slider('Images/s', l.fps, 1, 30, 1, v => { l.fps = v; changed(); }));
    const tools = el('div', 'paint-tools');
    const bc = el('input'); bc.type = 'color'; bc.value = brush; bc.oninput = () => { brush = bc.value; };
    tools.append(t('Pinceau'), bc,
      Object.assign(el('button', 'ghost', t('Gomme')), { onclick: () => { brush = '#000000'; bc.value = brush; } }),
      Object.assign(el('button', 'ghost', t('＋ Image')), { onclick: () => { if (budget(project).frames >= LIMITS.framesMax) return; const n = l.ledRange.endInclusive - l.ledRange.start + 1; l.frames.splice(paintFrame + 1, 0, { colors: structuredClone(l.frames[paintFrame]?.colors ?? Array.from({ length: n }, () => ({ r: 0, g: 0, b: 0 }))) }); paintFrame++; changed(); } }),
      Object.assign(el('button', 'ghost', t('Étincelles')), { onclick: () => { const s2 = sparkles(fromHex(brush === '#000000' ? '#ffffff' : brush), { fps: l.fps, seconds: l.frames.length / l.fps, density: 0.15, seed: Date.now() % 1000 }); l.frames = s2.frames.map(f => ({ colors: f.colors.slice(l.ledRange.start, l.ledRange.endInclusive + 1) })); changed(); } }));
    box.append(tools);
    // Grid: one column per frame, one row per LED of the range.
    const grid = el('div', 'paint');
    const n = l.ledRange.endInclusive - l.ledRange.start + 1;
    let down = false;
    for (let i = 0; i < n; i++) {
      const pr = el('div', 'pr');
      l.frames.forEach((f, fi) => {
        const c = f.colors[i] ?? { r: 0, g: 0, b: 0 };
        const cell = el('div', `pc${fi === paintFrame ? ' cur' : ''}`);
        cell.style.background = (c.r + c.g + c.b) ? hex(c) : '#111';
        const paint = () => { f.colors[i] = fromHex(brush); cell.style.background = brush === '#000000' ? '#111' : brush; paintFrame = fi; };
        cell.onmousedown = () => { down = true; paint(); };
        cell.onmouseenter = () => { if (down) paint(); };
        pr.append(cell);
      });
      grid.append(pr);
    }
    window.onmouseup = () => { if (down) { down = false; changed(); } };
    box.append(el('p', 'help', t('{n} images · une colonne par image, une ligne par LED. Glisse pour peindre.', { n: l.frames.length })), grid);
  }
  box.append(slider('Luminosité', l.brightness, 0, 255, 1, v => { l.brightness = v; changed(); }, v => `${Math.round(v / 2.55)} %`));
  const pl = el('label'); pl.append(t('Priorité'));
  const ps = el('select');
  for (const [v, txt] of Object.entries(PRIO_INFO)) ps.append(new Option(t(txt), v));
  ps.value = l.priority ?? 'IDLE'; ps.onchange = () => { l.priority = ps.value; };
  pl.append(ps, el('span'));
  box.append(pl, el('p', 'help', t('« Alerte » passe devant la musique et la conversation (raid, rappel). « Au repos » est l’ambiance normale.')));
}

// ---- Whole --------------------------------------------------------------------------
function renderBudget() {
  const b = budget(project);
  const chip = (txt, warn) => el('span', warn ? 'warn' : '', txt);
  $('budget').replaceChildren(
    chip(t('{n}/6 segments', { n: b.segments }), b.segments > LIMITS.segments),
    chip(t('{s}/60 s', { s: (b.durationMs / 1000).toFixed(1).replace('.', ',') }), b.durationMs > LIMITS.totalMax),
    chip(t('{n}/16 calques', { n: b.layers }), b.layers > LIMITS.layersPerSegment),
    chip(t('{n}/10800 images', { n: b.frames }), b.frames > LIMITS.framesMax));
  $('issues').textContent = validate(project, t).join(' · ');
}
function render() {
  if (segIdx >= project.segments.length) segIdx = project.segments.length - 1;
  if (layerIdx >= (seg()?.layers.length ?? 0)) layerIdx = Math.max(0, (seg()?.layers.length ?? 1) - 1);
  $('name').value = project.name;
  renderBudget(); renderTimeline(); renderLayers(); renderInspector();
}
$('name').onchange = e => { project.name = e.target.value.trim() || t('Sans nom'); };
$('play').onclick = () => { if (playing) { pausedAt = now(); playing = false; } else { t0 = performance.now() - pausedAt; playing = true; } $('play').textContent = playing ? '⏸' : '▶'; };
window.addEventListener('keydown', e => { if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) { e.preventDefault(); $('play').click(); } });
for (const b of $('layoutPick').querySelectorAll('button')) b.onclick = () => { layoutMode = b.dataset.v; for (const x of $('layoutPick').querySelectorAll('button')) x.classList.toggle('on', x === b); placeLeds(); };
$('layoutPick').querySelector('[data-v="arc"]').classList.add('on');
$('presets').replaceChildren(...Object.entries(PRESETS).map(([k, [label, make]]) => {
  const b = el('button');
  const sw = el('span', 'sw');
  const sample = make();
  for (let i = 0; i < 6; i++) { const c = renderAt(sample, (i / 6) * sample.durationMs)[8]; const s = el('i'); s.style.background = hex(c); sw.append(s); }
  b.append(sw, t(label));
  b.onclick = () => { project = make(); onPod = false; segIdx = 0; layerIdx = 0; $('presets').hidden = true; seek(0); render(); };
  return b;
}));
$('presetsBtn').onclick = e => { e.stopPropagation(); $('presets').hidden = !$('presets').hidden; };
document.addEventListener('click', e => { if (!$('presets').contains(e.target)) $('presets').hidden = true; });
const toPod = (method, sub, body, ok) => api.api(method, sub, body).then(() => status(t(ok))).catch(e => status(e.message, true));
$('podPreview').onclick = () => toPod('POST', '/light-projects/preview', { project }, 'Aperçu lancé sur le Pod.');
async function saveToPod() {
  const issues = validate(project, t);
  if (issues.length) throw new Error(issues.join(' · '));
  const body = { project: { ...project, updatedAt: Date.now() } };
  if (onPod) await api.api('PUT', `/light-projects/${encodeURIComponent(project.projectId)}`, body);
  else { await api.api('POST', '/light-projects', body); onPod = true; }
  api.lightsSaved?.();
}
$('save').onclick = () => saveToPod().then(() => status(t('Projet enregistré sur le Pod.'))).catch(e => status(e.message, true));
// Opened from Settings › Pod › Edit: loads the Pod project.
api.on?.('lights:load', async id => {
  try {
    const full = await api.api('GET', `/light-projects/${encodeURIComponent(id)}`);
    project = layout({ ...full, projectId: full.projectId ?? full.id ?? id });
    onPod = true; segIdx = 0; layerIdx = 0; seek(0); render();
    status(t('« {name} » chargé depuis le Pod.', { name: project.name }));
  } catch (e) { status(e.message, true); }
});
$('apply').onclick = async () => {
  try { await saveToPod(); await api.api('POST', `/light-projects/${encodeURIComponent(project.projectId)}/apply`, {}); status(t('Projet enregistré et appliqué.')); }
  catch (e) { status(e.message, true); }
};
window.addEventListener('resize', () => { placeLeds(); renderTimeline(); });

placeLeds();
render();
if (q.has('paint')) { const i = seg().layers.findIndex(l => l.kind === 'frame_patch'); if (i >= 0) { layerIdx = i; render(); } }
if (q.has('pause')) { playing = false; pausedAt = Number(q.get('pause')) || 2500; }
requestAnimationFrame(loop);
// ---- Commands of the MCP server (codie-lights), through the application bridge ------------
// Colours exchanged as "#rrggbb"; the internal project keeps the Pod format ({ r, g, b }).
const isHex = v => typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v);
function inColors(v) {
  if (isHex(v)) return fromHex(v);
  if (Array.isArray(v)) return v.map(inColors);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, inColors(x)]));
  return v;
}
function outColors(v) {
  if (v && typeof v === 'object' && !Array.isArray(v) && 'r' in v && 'g' in v && 'b' in v && Object.keys(v).length === 3) return hex(v);
  if (Array.isArray(v)) return v.map(outColors);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, outColors(x)]));
  return v;
}
function makeLayer(spec = {}) {
  const sp = inColors(spec);
  if (sp.kind === 'frame_patch' || sp.frames) {
    const r = sp.ledRange ?? { start: 0, endInclusive: LED_COUNT - 1 };
    const n = r.endInclusive - r.start + 1;
    const frames = (sp.frames ?? [[]]).map(f => ({ colors: Array.from({ length: n }, (_, i) => (Array.isArray(f) ? f : f.colors ?? [])[i] ?? { r: 0, g: 0, b: 0 }) }));
    return { layerId: `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, kind: 'frame_patch', fps: sp.fps ?? 12, frames, contentDurationMs: Math.round(frames.length / (sp.fps ?? 12) * 1000), keyframes: [], ledRange: r, priority: sp.priority ?? 'IDLE', enabled: sp.enabled ?? true, brightness: sp.brightness ?? 255 };
  }
  return { ...procedural(sp.type ?? 'STATIC', sp.primaryColor ?? C.white, sp.secondaryColor ?? C.off), ...sp, kind: 'procedural' };
}
const segAt = i => { const sg = project.segments[i ?? segIdx]; if (!sg) throw new Error(t('segment {i} introuvable (0 à {max})', { i, max: project.segments.length - 1 })); return sg; };
function snapshot() { return { project: outColors(project), budget: budget(project), issues: validate(project, t), selection: { segment: segIdx, layer: layerIdx }, time: Math.round(now()) }; }
function filmPng(width = 960) {
  const W = Math.min(1600, Math.max(200, width)), H = LED_COUNT * 8;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  for (let x = 0; x < W; x++) { const cols = renderAt(project, (x / W) * project.durationMs); cols.forEach((c, i) => { ctx.fillStyle = `rgb(${c.r},${c.g},${c.b})`; ctx.fillRect(x, i * 8, 1, 7); }); }
  ctx.fillStyle = '#fff';
  for (const sg of project.segments.slice(1)) ctx.fillRect(Math.round((sg.startMs / project.durationMs) * W), 0, 1, H);
  return cv.toDataURL('image/png').split(',')[1];
}
const COMMANDS = {
  get_project: () => snapshot(),
  list_presets: () => Object.entries(PRESETS).map(([k, [label]]) => ({ name: k, label })),
  apply_preset: ({ name }) => { const p = PRESETS[name]; if (!p) throw new Error(t('modèle inconnu : {name}', { name })); project = p[1](); onPod = false; segIdx = 0; layerIdx = 0; render(); return snapshot(); },
  set_project: ({ project: p }) => {
    const next = { projectId: project.projectId, version: 2, ledCount: 17, mode: 'normal', durationMs: 0, name: p.name ?? project.name,
      segments: (p.segments ?? []).map((sg, i) => ({ segmentId: `s${i}${Date.now().toString(36)}`, startMs: 0, durationMs: sg.durationMs ?? 4000, layers: (sg.layers ?? []).map(makeLayer) })) };
    if (!next.segments.length) throw new Error('au moins un segment');
    project = layout(next); segIdx = 0; layerIdx = 0; render(); return snapshot();
  },
  segment: ({ action, index, at, to, durationMs }) => {
    const L = project.segments;
    if (action === 'add') { if (L.length >= LIMITS.segments) throw new Error('6 segments au plus'); L.splice(at ?? L.length, 0, { segmentId: `s${Date.now()}`, startMs: 0, durationMs: durationMs ?? 4000, layers: [] }); segIdx = at ?? L.length - 1; }
    else if (action === 'update') { segAt(index).durationMs = durationMs; }
    else if (action === 'remove') { if (L.length <= 1) throw new Error('il faut garder un segment'); segAt(index); L.splice(index, 1); segIdx = Math.min(segIdx, L.length - 1); }
    else if (action === 'duplicate') { if (L.length >= LIMITS.segments) throw new Error('6 segments au plus'); L.splice(index + 1, 0, structuredClone(segAt(index))); }
    else if (action === 'move') { const [x] = L.splice(index, 1); L.splice(to, 0, x); }
    changed(); return snapshot();
  },
  layer: ({ action, segment: si, index, to, at, layer: spec }) => {
    const sg = segAt(si);
    const L = sg.layers;
    if (action === 'add') { if (L.length >= LIMITS.layersPerSegment) throw new Error('16 calques au plus'); L.splice(at ?? L.length, 0, makeLayer(spec)); layerIdx = at ?? L.length - 1; }
    else if (action === 'update') { const cur = L[index]; if (!cur) throw new Error(t('calque {id} introuvable', { id: index })); L[index] = spec?.frames || spec?.kind === 'frame_patch' ? makeLayer({ ...outColors(cur), ...spec }) : { ...cur, ...inColors(spec ?? {}) }; layerIdx = index; }
    else if (action === 'remove') { L.splice(index, 1); layerIdx = Math.max(0, layerIdx - 1); }
    else if (action === 'move') { const [x] = L.splice(index, 1); L.splice(to, 0, x); layerIdx = to; }
    segIdx = si ?? segIdx;
    changed(); return snapshot();
  },
  render: ({ width, time }) => ({ image: filmPng(width), ...(time != null ? { leds_at_time: renderAt(project, time).map(hex) } : {}), durationMs: project.durationMs }),
  select: ({ segment: si, layer: li, time }) => { if (si != null) { segAt(si); segIdx = si; } if (li != null) layerIdx = li; if (time != null) seek(time); render(); return { selection: { segment: segIdx, layer: layerIdx }, time: Math.round(now()) }; },
  pod: async ({ action }) => {
    const r = action === 'preview' ? await api.api('POST', '/light-projects/preview', { project })
      : action === 'stop_preview' ? await api.api('POST', '/light-projects/preview/stop', {})
      : action === 'save' ? await saveToPod()
      : action === 'apply' ? (await saveToPod(), await api.api('POST', `/light-projects/${encodeURIComponent(project.projectId)}/apply`, {}))
      : (() => { throw new Error(t('action inconnue : {name}', { name: action })); })();
    return { ok: true, action, result: r ?? null };
  },
};
window.lightsEditor = {
  get project() { return project; }, set project(p) { project = layout(p); render(); }, render,
  async call(tool, args) { const f = COMMANDS[tool]; if (!f) throw new Error(t('commande inconnue : {name}', { name: tool })); return f(args ?? {}); },
};
