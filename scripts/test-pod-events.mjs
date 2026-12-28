// Écoute les événements en direct du Pod, sans rien modifier ni lancer de conversation.
// N'affiche que des types, des états et des tailles : jamais le texte des messages.
//   npx electron scripts/test-pod-events.mjs [secondes]
import { app, safeStorage } from 'electron';
import WebSocket from 'ws';
import { API, Device, appHome, setProtector } from '../src/shared/device.mjs';
import * as vault from '../src/main/vault.mjs';

const TOPICS = ['chat_turn', 'chat_history', 'character_model'];
const PATH = '/v1/ws/events';
const seconds = Number(process.argv.at(-1)) || 20;
const t0 = Date.now();
const log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(2).padStart(8)} s`, ...a);
const len = v => (typeof v === 'string' ? v.length : 0);

function describe(type, d) {
  if (type === 'chat_turn') return `état=${d.state} entrée=${d.input_type} voix=${d.output?.speech} réponse=${len(d.assistant_text)} car. transcription=${len(d.transcript)} car. v${d.version} tour=${String(d.turn_id).slice(0, 6)}`;
  if (type === 'chat_history') return `${d.event} portée=${d.scope} personnage=${d.slot_number} ids=${d.chat_ids?.length ?? 0} v${d.version} ${(d.items ?? []).map(i => `[${i.role}/${i.content_type} ${len(i.content)} car. tour=${String(i.turn_id).slice(0, 6)}]`).join(' ')}`;
  if (type === 'character_model') return `personnage=${d.slot_number} tenue=${d.cloth_number} chargement=${d.loading} erreur=${d.load_error} v${d.version}`;
  return `champs : ${Object.keys(d).join(', ')}`;
}

app.disableHardwareAcceleration();
app.setPath('userData', appHome());
app.whenReady().then(async () => {
  let ws = null, stop = false;
  try {
    if (await vault.init(safeStorage, appHome())) setProtector(vault);
    const dev = Device.fromSaved();
    if (!dev) throw new Error('Pas appairé');
    const sys = await dev.get(`${API}/system`);
    log('capacités :', JSON.stringify(sys.capabilities ?? {}));
    const slot = await dev.get(`${API}/slot`);
    log(`actif : personnage=${slot.slot_number} tenue=${slot.selected_cloth}`);
    ws = new WebSocket(`ws://${dev.host}:${dev.port}${PATH}?${dev.signedWsQuery(PATH)}`, { handshakeTimeout: 10000 });
    ws.on('open', () => log('liaison ouverte'));
    ws.on('close', c => log('liaison fermée', c));
    ws.on('error', e => log('erreur de liaison', e.message));
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw.toString()); } catch { return log('message illisible', raw.length); }
      if (m.type === 'ready') { log('prête'); ws.send(JSON.stringify({ type: 'subscribe', request_id: 'essai-1', data: { events: TOPICS } })); return; }
      if (TOPICS.includes(m.type)) return log(`${m.type} (${raw.length} o)`, describe(m.type, m.data ?? {}));
      log(m.type, JSON.stringify(m).slice(0, 300));
    });
    // Comparaison avec la lecture actuelle de l'état du Pod.
    let last = null;
    while (!stop && Date.now() - t0 < seconds * 1000) {
      const s = await dev.get(`${API}/conversation/state`, { timeout: 4000 }).then(r => r.state, e => `injoignable (${e.code ?? e.name})`);
      if (s !== last) { last = s; log('  état lu par HTTP :', s); }
      await new Promise(r => setTimeout(r, 500));
    }
  } catch (e) { log('ERREUR', e.status ?? '', e.code ?? '', e.message); process.exitCode = 1; }
  try { ws?.close(); } catch { /* fermée */ }
  setTimeout(() => app.exit(process.exitCode ?? 0), 500);
});
