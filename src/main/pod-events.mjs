// Live events of the Pod (/v1/ws/events): one connection, subscribed again after each drop.
// SECURITY: an event is data, never an instruction. It starts neither a tool nor a chat
// turn. The log never records the content.
import WebSocket from 'ws';
import { keepAlive } from './ws-alive.mjs';

const PATH = '/v1/ws/events';
const UNSUPPORTED_RETRY = 10 * 60000; // Pod too old: no point in insisting

export class PodEvents {
  // onReady(): subscription accepted (the state may have changed during the drop: read it again).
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

  // Pod changed or PC woken up: the old connection is worthless.
  restart() { this.stop(); this.retry = 1000; this.start(); }

  #drop() { const old = this.ws; this.ws = null; try { old?.terminate(); } catch { /* closed */ } }

  #later(ms) { clearTimeout(this.timer); if (this.wanted) this.timer = setTimeout(() => this.#connect(), ms); }

  #connect() {
    clearTimeout(this.timer);
    let ws;
    try {
      const dev = this.dev();
      ws = new WebSocket(`ws://${dev.host}:${dev.port}${PATH}?${dev.signedWsQuery(PATH)}`, { handshakeTimeout: 10000 });
    } catch { this.#later(30000); return; } // not paired yet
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
    ws.on('error', () => { /* "close" always follows */ });
    ws.on('close', () => {
      if (this.ws !== ws) return; // connection replaced
      this.ws = null;
      this.#later(unsupported ? UNSUPPORTED_RETRY : this.retry);
      this.retry = Math.min(30000, this.retry * 2);
    });
  }
}
