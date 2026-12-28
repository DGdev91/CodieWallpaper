// Hôte d'outils du Pod (API « tool-integrations », protocole v1) : Codie
// Wallpaper déclare un catalogue d'outils (16 au plus), puis reçoit les appels
// du modèle du Pod sur la WebSocket exécutrice et y répond.
//
// SÉCURITÉ (voir CLAUDE.md) : une conversation (session_id) qui a reçu un
// contenu extérieur (chat d'une plateforme, capture d'écran, image, résultat
// d'un outil de lecture) est « contaminée » : tout outil qui n'est pas
// explicitement sûr y est refusé jusqu'à la conversation suivante.
import WebSocket from 'ws';
import { keepAlive } from './ws-alive.mjs';
import { createHash } from 'node:crypto';

// Limites constatées sur le Pod (absentes de l'OpenAPI) : description d'un outil de
// 512 caractères au plus (sinon 400 INVALID_ARGUMENT), et une définition modifiée
// sous la même version est refusée (409 TOOL_VERSION_CONFLICT).
export const POD_DESCRIPTION_MAX = 512;
// Résultat d'un appel : 16 384 octets au plus (limits.result_data_bytes de l'OpenAPI), JSON compris.
export const POD_RESULT_MAX = 16384;
const NOTE = '\n… (résultat tronqué)';
// Ramène les données d'un résultat sous la limite en coupant les plus longs textes.
export function fitData(data, max = POD_RESULT_MAX - 1024) {
  const size = d => Buffer.byteLength(JSON.stringify(d));
  if (!data || typeof data !== 'object' || size(data) <= max) return data;
  const out = { ...data };
  for (let i = 0; i < 8 && size(out) > max; i++) {
    const k = Object.keys(out).filter(x => typeof out[x] === 'string').sort((a, b) => out[b].length - out[a].length)[0];
    if (!k) break;
    const ratio = max / size(out);
    out[k] = [...out[k]].slice(0, Math.max(0, Math.floor(out[k].length * ratio * 0.95) - NOTE.length)).join('') + NOTE;
  }
  return out;
}
// Définition prête pour le Pod : description bornée, version liée au contenu.
export function podReady(spec) {
  const { version = '1', ...rest } = spec;
  const description = [...String(rest.description ?? '')].slice(0, POD_DESCRIPTION_MAX).join('');
  const hash = createHash('sha1').update(JSON.stringify({ ...rest, description })).digest('hex').slice(0, 8);
  return { ...rest, description, version: `${String(version).slice(0, 20)}.${hash}` };
}

// L'identifiant d'intégration doit être un UUID (le Pod refuse les autres, 400 INVALID_ARGUMENT).

export class ToolHost {
  // dev() : Device ; tools() : [{ spec, handler(args, ctx), safeWhenTainted? }] ; log
  // id() : UUID de l'intégration (un par installation, gardé dans les réglages).
  constructor({ dev, tools, id, log = () => {} }) {
    Object.assign(this, { dev, tools, id, log });
    this.ws = null;
    this.wanted = false;
    this.retry = 1000;
    this.timer = null;
    this.tainted = new Map(); // session_id -> raison
    this.status = { state: 'off', error: null, tools: [] };
    this.lastKey = null;
  }

  // level 'external' : contenu extérieur (tout outil non sûr refusé) ;
  // 'toolresult' : résultat d'un outil de lecture (outils non « lecture » confirmés sur le PC).
  taint(sessionId, why, level = 'external') {
    if (!sessionId) return;
    if (this.tainted.get(sessionId)?.level === 'external') return;
    this.tainted.set(sessionId, { why, level });
    if (this.tainted.size > 500) this.tainted.delete(this.tainted.keys().next().value);
  }
  levelOf(sessionId) { return this.tainted.get(sessionId)?.level ?? null; }
  isTainted(sessionId) { return this.levelOf(sessionId) === 'external'; }

  // (Re)déclare le catalogue si la liste a changé, et connecte l'exécutrice.
  async sync() {
    const list = this.tools();
    // Une seule déclaration à la fois : les appels rapprochés attendent la précédente.
    const run = (this.syncing ?? Promise.resolve()).catch(() => {}).then(() => this.#sync());
    this.syncing = run;
    return run;
  }
  async #sync() {
    const list = this.tools();
    const specs = list.map(x => podReady(x.spec));
    const key = JSON.stringify(specs);
    if (!list.length) { await this.disable(); return; }
    if (key !== this.lastKey) {
      try { await this.register(specs); }
      catch (e) { this.status = { ...this.status, state: 'error', error: `${e.code ?? e.status ?? ''} ${e.message}`.trim() }; throw e; }
      this.lastKey = key;
      // Le catalogue est lu à la connexion : on remplace la liaison tout de suite.
      if (this.ws) { const old = this.ws; this.ws = null; try { old.close(); } catch { /* fermé */ } }
    }
    this.wanted = true;
    if (!this.ws) this.connect();
  }

  async register(specs) {
    const dev = this.dev();
    const path = `/v1/api/data/user/tool-integrations/${this.id()}`;
    let revision = 0;
    try { revision = (await dev.request('GET', path))?.revision ?? 0; } catch (e) { if (e.status !== 404) throw e; }
    const body = { protocol_version: 'v1', expected_revision: revision, name: 'Codie Wallpaper', enabled: true, tools: specs };
    try { await dev.request('PUT', path, body); }
    catch (e) {
      if (e.status !== 409) throw e;
      const cur = await dev.request('GET', path);
      await dev.request('PUT', path, { ...body, expected_revision: cur?.revision ?? 0 });
    }
    this.status = { ...this.status, tools: specs.map(s => s.name) };
    this.log(`outils déclarés au Pod : ${specs.map(s => s.name).join(', ')}`);
  }

  async disable() {
    this.wanted = false;
    clearTimeout(this.timer);
    try { this.ws?.close(); } catch { /* fermé */ }
    this.ws = null;
    if (this.lastKey !== null) {
      try { await this.dev().request('DELETE', `/v1/api/data/user/tool-integrations/${this.id()}`); } catch { /* déjà retirée */ }
      this.lastKey = null;
    }
    this.status = { state: 'off', error: null, tools: [] };
  }

  // Sortie de veille : la liaison peut sembler ouverte alors que le Pod l'a fermée.
  reconnect() {
    if (!this.wanted) return;
    const old = this.ws;
    this.ws = null;
    try { old?.terminate(); } catch { /* fermé */ }
    this.retry = 1000;
    this.connect();
  }

  connect() {
    clearTimeout(this.timer);
    const dev = this.dev();
    const path = `/v1/ws/tool-integrations/${this.id()}/executor`;
    const ws = new WebSocket(`ws://${dev.host}:${dev.port}${path}?${dev.signedWsQuery(path)}`, { handshakeTimeout: 10000 });
    this.ws = ws;
    keepAlive(ws);
    ws.on('message', data => {
      let m; try { m = JSON.parse(data.toString()); } catch { return; }
      if (m.type === 'ready') { this.retry = 1000; this.status = { ...this.status, state: 'online', error: null }; this.log('outils : exécutrice en ligne'); }
      // Enveloppe du Pod : { type, data } ; l'appel et l'erreur sont dans data.
      else if (m.type === 'invoke') this.#invoke(ws, m.data ?? {});
      else if (m.type === 'error') { this.status = { ...this.status, error: m.message ?? m.code ?? 'erreur' }; this.log(`outils : erreur du Pod ${JSON.stringify(m).slice(0, 400)}`); }
    });
    ws.on('close', () => {
      // Une liaison remplacée (redéclaration, ou nouvelle connexion qui prend la place) ne
      // relance rien : sinon deux liaisons se chassent l'une l'autre chaque seconde.
      if (this.ws !== ws) return;
      this.ws = null;
      this.status = { ...this.status, state: this.wanted ? 'reconnecting' : 'off' };
      if (this.wanted) { clearTimeout(this.timer); this.timer = setTimeout(() => this.connect(), this.retry); this.retry = Math.min(30000, this.retry * 2); }
    });
    ws.on('error', e => { this.status = { ...this.status, error: e.message }; });
  }

  async #invoke(ws, m) {
    const t0 = Date.now();
    // Journal : outil, statut, taille et durée seulement (jamais le contenu).
    const reply = (status, data, code) => {
      const fit = fitData(data);
      const bytes = Buffer.byteLength(JSON.stringify(fit));
      this.log(`outils : appel ${m.name} → ${status}${code ? ` (${code})` : ''}, ${bytes} octets${fit !== data ? ' (tronqué)' : ''}, ${Date.now() - t0} ms${ws.readyState === WebSocket.OPEN ? '' : ', liaison fermée : réponse perdue'}`);
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'result', data: { invocation_id: m.invocation_id, status, data: fit, ...(code ? { code, message: String(data?.message ?? code).slice(0, 200) } : {}) } }));
    };
    const tool = this.tools().find(x => x.spec.name === m.name);
    if (!tool) return reply('failed', { message: 'unknown tool' }, 'UNKNOWN_TOOL');
    // Règle de sécurité : pas d'outil dans une conversation contaminée (sauf outil déclaré sûr).
    if (this.isTainted(m.session_id) && !tool.safeWhenTainted) {
      this.log(`outils : ${m.name} refusé (conversation contaminée : ${this.tainted.get(m.session_id)?.why})`);
      return reply('failed', { message: 'Blocked: this conversation contains outside content (stream chat or screenshot). Tools are disabled until a new conversation.' }, 'BLOCKED_UNTRUSTED_CONTEXT');
    }
    try {
      const out = await tool.handler(m.arguments ?? {}, { sessionId: m.session_id, turnId: m.turn_id, host: this });
      reply(out?.status ?? 'succeeded', out?.data ?? out ?? {});
    } catch (e) {
      this.log(`outils : ${m.name} a échoué (${e.message})`);
      reply('failed', { message: e.message }, e.code ?? 'TOOL_FAILED');
    }
  }
}
