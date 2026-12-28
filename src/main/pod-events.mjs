// Événements en direct du Pod (/v1/ws/events) : une liaison, réabonnée après chaque coupure.
// SÉCURITÉ : un événement est une donnée, jamais une consigne. Il ne lance ni outil, ni tour
// de discussion. Le journal ne note jamais le contenu.
import WebSocket from 'ws';
import { keepAlive } from './ws-alive.mjs';

const PATH = '/v1/ws/events';
const UNSUPPORTED_RETRY = 10 * 60000; // Pod trop ancien : inutile d'insister

export class PodEvents {
  // onReady() : abonnement accepté (l'état a pu changer pendant la coupure : le relire).
  constructor({ dev, topics, onEvent, onReady = () => {}, log = () => {}, pingEvery = 20000 }) {
    Object.assign(this, { dev, topics, onEvent, onReady, log, pingEvery });
    this.ws = null;
    this.wanted = false;
    this.retry = 1000;
    this.timer = null;
  }

  start() { this.wanted = true; if (!this.ws) this.#connect(); }

  stop() {
    this.wanted = false;
    clearTimeout(this.timer);
    this.#drop();
  }

  // Changement de Pod ou sortie de veille : l'ancienne liaison ne vaut plus rien.
  restart() { this.stop(); this.retry = 1000; this.start(); }

  #drop() { const old = this.ws; this.ws = null; try { old?.terminate(); } catch { /* fermée */ } }

  #later(ms) { clearTimeout(this.timer); if (this.wanted) this.timer = setTimeout(() => this.#connect(), ms); }

  #connect() {
    clearTimeout(this.timer);
    let ws;
    try {
      const dev = this.dev();
      ws = new WebSocket(`ws://${dev.host}:${dev.port}${PATH}?${dev.signedWsQuery(PATH)}`, { handshakeTimeout: 10000 });
    } catch { this.#later(30000); return; } // pas encore appairé
    this.ws = ws;
    let unsupported = false;
    keepAlive(ws, { every: this.pingEvery });
    ws.on('message', raw => {
      if (this.ws !== ws) return;
      let m; try { m = JSON.parse(raw.toString()); } catch { return; }
      if (m.type === 'ready') ws.send(JSON.stringify({ type: 'subscribe', request_id: 'codie-wallpaper', data: { events: this.topics } }));
      else if (m.type === 'result') {
        if (m.success === false) { this.log('événements : abonnement refusé par le Pod'); return; }
        this.retry = 1000;
        this.log('événements : en direct');
        this.onReady();
      } else if (this.topics.includes(m.type)) this.onEvent(m.type, m.data ?? {});
    });
    ws.on('unexpected-response', (req, res) => {
      unsupported = res.statusCode === 404;
      this.log(`événements : refusés par le Pod (${res.statusCode})`);
      req.destroy();
      ws.terminate();
    });
    ws.on('error', () => { /* « close » suit toujours */ });
    ws.on('close', () => {
      if (this.ws !== ws) return; // liaison remplacée
      this.ws = null;
      this.#later(unsupported ? UNSUPPORTED_RETRY : this.retry);
      this.retry = Math.min(30000, this.retry * 2);
    });
  }
}
