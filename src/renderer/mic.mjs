// Fenêtre invisible du micro : capture, conversion en PCM 16 kHz (mic-worklet.js),
// niveau, détection de la parole (mains libres) et envoi des blocs au
// processus principal (main/mic.mjs). Rien n'est enregistré sur le disque.
import { Vad, rms } from '../shared/vad.mjs';

const api = window.codie;
let ctx = null, node = null, src = null, stream = null, deviceId = 'default';
let armed = false, handsfree = false, suppressed = false, monitor = false;
let vad = new Vad();
let lastLevel = 0;
let opening = null, closeTimer = null;
// Le micro n'est ouvert que lorsqu'on écoute vraiment : phrase en cours, mains libres
// (hors pause) ou test des réglages. Sinon Windows le montrerait « utilisé » pour rien.
const CLOSE_AFTER_MS = 3000;
const wanted = () => armed || handsfree || monitor;

// Contexte audio et convertisseur : préparés une fois (sans micro) pour rouvrir vite.
async function ensureCtx() {
  if (ctx) return;
  ctx = new AudioContext();
  await ctx.audioWorklet.addModule('mic-worklet.js');
  node = new AudioWorkletNode(ctx, 'pcm16k');
  node.port.onmessage = e => onFrame(new Int16Array(e.data));
  // Le nœud doit être relié à la sortie pour être appelé ; gain nul : aucun son.
  const mute = ctx.createGain(); mute.gain.value = 0;
  node.connect(mute).connect(ctx.destination);
}
async function open() {
  if (stream || opening) return opening;
  opening = (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId === 'default' ? undefined : { exact: deviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch (e) {
      api.micEvent({ type: 'error', message: `micro indisponible : ${e.message}` });
      return;
    }
    await ensureCtx();
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    src = ctx.createMediaStreamSource(stream);
    src.connect(node);
    listDevices();
  })().finally(() => { opening = null; sync(); });
  return opening;
}
function close() {
  try { src?.disconnect(); } catch { /* déjà débranché */ }
  stream?.getTracks().forEach(t => t.stop());
  src = stream = null;
  ctx?.suspend().catch(() => {});
}
// Ouvre ou ferme le micro selon le besoin (fermeture différée : deux phrases de suite restent rapides).
function sync() {
  if (wanted()) { clearTimeout(closeTimer); closeTimer = null; if (!stream) open(); return; }
  if (stream && !closeTimer) closeTimer = setTimeout(() => { closeTimer = null; if (!wanted()) close(); }, CLOSE_AFTER_MS);
}
async function listDevices() {
  const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput')
    .map(d => ({ id: d.deviceId, label: d.label || 'Micro' }));
  api.micEvent({ type: 'devices', list });
}

function onFrame(frame) {
  const level = rms(frame);
  const now = performance.now();
  if ((monitor || armed || handsfree) && now - lastLevel > 80) { lastLevel = now; api.micEvent({ type: 'level', level: Math.min(1, level * 6) }); }
  if (armed && !handsfree) {
    api.micPush(new Uint8Array(frame.buffer));
    // Appuyer pour parler : la fin de la phrase est détectée au silence.
    const r = vad.feed(frame, level);
    if (r?.type === 'start') api.micEvent({ type: 'speech' });
    if (r?.type === 'end') api.micEvent({ type: 'end' });
    return;
  }
  if (!handsfree || suppressed) return;
  const r = vad.feed(frame, level);
  if (!r) return;
  if (r.type === 'start') { api.micEvent({ type: 'start' }); for (const f of r.frames) api.micPush(new Uint8Array(f.buffer)); }
  else if (r.type === 'frame') api.micPush(new Uint8Array(r.frame.buffer));
  else if (r.type === 'end') { api.micPush(new Uint8Array(r.frame.buffer)); api.micEvent({ type: 'end' }); }
}

api.on('mic:cmd', async c => {
  if (c.type === 'config') {
    vad = new Vad({ silenceMs: c.silenceMs ?? 800 });
    const id = c.deviceId || 'default';
    if (id !== deviceId) { deviceId = id; if (stream) { close(); sync(); } }
    if (!stream) listDevices();
  }
  if (c.type === 'arm') { armed = !!c.on; vad.reset(); if (armed && !c.waitSpeech) vad.speaking = true; }
  if (c.type === 'handsfree') { handsfree = !!c.on; vad.reset(); }
  if (c.type === 'suppress') { suppressed = !!c.on; if (suppressed) vad.reset(); }
  if (c.type === 'monitor') monitor = !!c.on;
  if (c.type === 'devices') listDevices();
  sync();
});
