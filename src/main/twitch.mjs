// Lecture du chat Twitch, en anonyme (aucun compte ni jeton : lecture seule).
// Connexion IRC sur WebSocket, comme le fait un lecteur de chat public.
// Les messages supprimés par la modération (CLEARMSG) et ceux des personnes
// exclues ou mises en sourdine (CLEARCHAT) sont retirés de la file : le
// personnage ne lit jamais ce que les modérateurs ont effacé.
import WebSocket from 'ws';
import { t } from '../shared/i18n.mjs';

const URL = 'wss://irc-ws.chat.twitch.tv:443';

export const DEFAULT_BOTS = 'nightbot, streamelements, streamlabs, moobot, fossabot, wizebot, soundalerts, sery_bot, botrixoficial, kofistreambot';

// --- Analyse IRC ---------------------------------------------------------------
const unescapeTag = v => v.replace(/\\(.)/g, (_m, c) => ({ s: ' ', ':': ';', '\\': '\\', r: '\r', n: '\n' }[c] ?? c));

export function parseIrc(line) {
  let rest = line;
  const tags = {};
  if (rest.startsWith('@')) {
    const sp = rest.indexOf(' ');
    for (const kv of rest.slice(1, sp).split(';')) {
      const i = kv.indexOf('=');
      tags[i < 0 ? kv : kv.slice(0, i)] = i < 0 ? '' : unescapeTag(kv.slice(i + 1));
    }
    rest = rest.slice(sp + 1);
  }
  let prefix = null;
  if (rest.startsWith(':')) {
    const sp = rest.indexOf(' ');
    prefix = rest.slice(1, sp);
    rest = rest.slice(sp + 1);
  }
  let trailing = null;
  const ti = rest.indexOf(' :');
  if (ti >= 0) { trailing = rest.slice(ti + 2); rest = rest.slice(0, ti); }
  else if (rest.startsWith(':')) { trailing = rest.slice(1); rest = ''; }
  const [command, ...params] = rest.split(' ').filter(Boolean);
  const nick = prefix?.includes('!') ? prefix.slice(0, prefix.indexOf('!')) : null;
  return { tags, prefix, nick, command, params, trailing };
}

function roles(tags) {
  const b = tags.badges ?? '';
  return {
    broadcaster: /(^|,)broadcaster\//.test(b),
    mod: tags.mod === '1' || /(^|,)moderator\//.test(b),
    vip: /(^|,)vip\//.test(b) || 'vip' in tags,
    sub: tags.subscriber === '1' || /(^|,)(subscriber|founder)\//.test(b),
  };
}

// --- Nettoyage du texte lu à voix haute ------------------------------------------
export function sanitize(text, max = 200) {
  let t = String(text ?? '')
    .replace(/^\u0001ACTION (.*)\u0001$/, '$1')                      // /me
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[lien]')
    .replace(/\b[\w-]+\.(?:com|net|org|tv|gg|io|ly|me|fr|ca|xyz|ru|co)(?:\/\S*)?\b/gi, '[lien]')
    .replace(/(.)\1{4,}/gu, '$1$1$1')                                // aaaaaaa → aaa
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length > max) t = `${t.slice(0, max - 1).trimEnd()}…`;
  return t;
}
const cleanName = s => sanitize(s, 25).replace(/[«»"]/g, '') || t('quelqu’un');

const listOf = s => String(s ?? '').split(/[,\n]/).map(x => x.trim().toLowerCase()).filter(Boolean);

// --- File de messages --------------------------------------------------------------
// Décide quels messages méritent une réaction et dans quel ordre.
export class ChatQueue {
  constructor(config) {
    this.config = config;     // () => réglages Twitch
    this.items = [];
    this.answered = new Map(); // login -> dernière réponse (ms)
  }

  // Renvoie true si le message est retenu.
  push(item) {
    const cfg = this.config();
    if (item.kind === 'msg') {
      if (!item.text) return false;
      // Commandes seulement : « !lilya question » (le préfixe est retiré).
      if (cfg.commandsOnly) {
        const cmd = `!${String(cfg.trigger ?? '').toLowerCase().split(/\s+/)[0]}`;
        if (cmd.length < 2 || !item.raw.toLowerCase().startsWith(cmd)) return false;
        item = { ...item, text: item.text.replace(new RegExp(`^!\\S+\\s*`), '').trim(), mention: true };
        if (!item.text) return false;
      } else if (cfg.ignoreCommands !== false && /^[!/]/.test(item.raw)) return false;
      if (listOf(cfg.ignoreUsers ?? DEFAULT_BOTS).includes(item.login)) return false;
      const lower = item.raw.toLowerCase();
      if (listOf(cfg.blockWords).some(w => lower.includes(w))) return false;
      const r = item.roles;
      if (cfg.minRole === 'subs' && !(r.sub || r.vip || r.mod || r.broadcaster)) return false;
      if (cfg.minRole === 'mods' && !(r.mod || r.broadcaster)) return false;
      if (cfg.onlyBroadcaster && !r.broadcaster) return false;
      // Interventions spontanées : parfois, un message qui ne la nomme pas.
      if (cfg.onlyMentions && !item.mention && !item.bits && !(cfg.interjectPct > 0 && Math.random() * 100 < cfg.interjectPct)) return false;
      if (cfg.skipBroadcaster && r.broadcaster) return false;
    } else if (cfg.events === false) {
      return false;
    }
    this.items.push(item);
    if (this.items.length > 60) this.items.splice(0, this.items.length - 60);
    return true;
  }

  removeMessage(id) { this.items = this.items.filter(i => i.id !== id); }
  removeUser(login) { this.items = this.items.filter(i => i.login !== login); }
  clear() { this.items = []; }

  #prune(now) {
    const maxAge = (this.config().maxAge ?? 120) * 1000;
    this.items = this.items.filter(i => now - i.at < (i.kind === 'event' ? maxAge * 3 : maxAge));
  }

  score(i, now) {
    let s = 0;
    if (i.kind === 'event') s += 100;
    if (i.bits) s += 40 + Math.min(40, Math.log10(i.bits + 1) * 15);
    if (i.mention) s += 30;
    if (i.roles?.broadcaster && this.config().streamerFirst) s += 60;
    if (i.roles?.mod || i.roles?.broadcaster) s += 8;
    if (i.roles?.vip) s += 6;
    if (i.roles?.sub) s += 5;
    if (i.first) s += 10;                                   // premier message sur la chaîne
    if (i.text?.includes('?')) s += 6;                      // une question
    s += Math.min(6, (i.text?.length ?? 0) / 20);           // un vrai message plutôt qu'un emote
    s -= (now - i.at) / 6000;                               // fraîcheur
    return s;
  }

  get pending() { this.#prune(Date.now()); return this.eligible(Date.now()).length; }

  eligible(now) {
    const cool = (this.config().userCooldown ?? 60) * 1000;
    return this.items.filter(i => i.kind === 'event' || now - (this.answered.get(i.login) ?? 0) >= cool);
  }

  // Choisit jusqu'à `max` messages de personnes différentes.
  take(max = 3) {
    const now = Date.now();
    this.#prune(now);
    const ranked = this.eligible(now).sort((a, b) => this.score(b, now) - this.score(a, now));
    const picked = [], who = new Set();
    for (const i of ranked) {
      if (picked.length >= max) break;
      if (i.kind === 'msg' && who.has(i.login)) continue;
      picked.push(i);
      who.add(i.login);
    }
    if (!picked.length) return [];
    for (const i of picked) if (i.kind === 'msg') this.answered.set(i.login, now);
    // Ce qui est plus ancien que le dernier message choisi a défilé : on l'oublie
    // (sauf les événements, qui attendent leur tour).
    const newest = Math.max(...picked.map(i => i.at));
    const ids = new Set(picked.map(i => i.id));
    this.items = this.items.filter(i => !ids.has(i.id) && (i.kind === 'event' || i.at > newest));
    return picked.sort((a, b) => a.at - b.at);
  }
}

// --- Connexion -----------------------------------------------------------------------
export class TwitchChat {
  // onMessage(item) ; onStatus({ state, channel, error })
  constructor({ onMessage, onStatus, names = () => [], log = () => {} }) {
    Object.assign(this, { onMessage, onStatus, names, log });
    this.ws = null;
    this.channel = null;
    this.retry = 0;
    this.timer = null;
    this.state = 'off';
  }

  #status(state, error = null) {
    this.state = state;
    this.onStatus?.({ state, channel: this.channel, error });
  }

  connect(channel) {
    this.disconnect();
    this.channel = String(channel ?? '').trim().replace(/^#/, '').replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '').split(/[/?#]/)[0].toLowerCase();
    if (!/^[a-z0-9_]{2,25}$/.test(this.channel)) { this.#status('error', 'Nom de chaîne invalide'); return; }
    this.wanted = true;
    this.#open();
  }

  #open() {
    this.#status('connecting');
    const ws = new WebSocket(URL);
    this.ws = ws;
    ws.on('open', () => {
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      ws.send('PASS SCHMOOPIIE');
      ws.send(`NICK justinfan${10000 + Math.floor(Math.random() * 80000)}`);
      ws.send(`JOIN #${this.channel}`);
    });
    ws.on('message', buf => {
      for (const line of buf.toString('utf8').split('\r\n')) if (line) this.#line(line);
    });
    ws.on('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (!this.wanted) return;
      const wait = Math.min(30000, 1000 * 2 ** this.retry++);
      this.#status('reconnecting', null);
      this.timer = setTimeout(() => this.#open(), wait);
    });
    ws.on('error', e => { this.log(`twitch : ${e.message}`); });
  }

  #line(line) {
    const m = parseIrc(line);
    switch (m.command) {
      case 'PING': this.ws?.send(`PONG :${m.trailing ?? 'tmi.twitch.tv'}`); break;
      case 'RECONNECT': this.ws?.terminate(); break;
      case '366': this.retry = 0; this.#status('connected'); break; // fin de la liste : salon rejoint
      case 'NOTICE': if (/login|authentication/i.test(m.trailing ?? '')) this.#status('error', m.trailing); break;
      case 'CLEARMSG': this.onMessage?.({ kind: 'delete', id: m.tags['target-msg-id'] }); break;
      case 'CLEARCHAT': this.onMessage?.(m.trailing ? { kind: 'purge', login: m.trailing.toLowerCase() } : { kind: 'clear' }); break;
      case 'PRIVMSG': this.#privmsg(m); break;
      case 'USERNOTICE': this.#usernotice(m); break;
      default: break;
    }
  }

  #mentions(text) {
    const low = text.toLowerCase();
    return this.names().some(n => n && low.includes(n.toLowerCase()));
  }

  #privmsg(m) {
    const raw = m.trailing ?? '';
    const text = sanitize(raw);
    const display = cleanName(m.tags['display-name'] || m.nick);
    this.onMessage?.({
      kind: 'msg', id: m.tags.id || `${Date.now()}-${Math.random()}`, at: Date.now(),
      login: (m.nick ?? '').toLowerCase(), user: display, raw, text,
      roles: roles(m.tags), bits: Number(m.tags.bits) || 0, first: m.tags['first-msg'] === '1',
      mention: this.#mentions(raw), color: m.tags.color || null,
    });
  }

  #usernotice(m) {
    const kind = m.tags['msg-id'];
    const user = cleanName(m.tags['display-name'] || m.tags.login);
    const months = Number(m.tags['msg-param-cumulative-months']) || 0;
    const msg = {
      sub: t('{user} vient de s’abonner', { user }),
      resub: months > 1 ? t('{user} renouvelle son abonnement ({n} mois)', { user, n: months }) : t('{user} renouvelle son abonnement', { user }),
      subgift: t('{user} offre un abonnement à {to}', { user, to: cleanName(m.tags['msg-param-recipient-display-name']) }),
      submysterygift: t('{user} offre {n} abonnements à la communauté', { user, n: Number(m.tags['msg-param-mass-gift-count']) || '?' }),
      raid: t('{user} lance un raid avec {n} spectateurs', { user, n: Number(m.tags['msg-param-viewerCount']) || '?' }),
      announcement: null,
    }[kind];
    if (msg === undefined) return;
    // Un lot d'abonnements offerts arrive en deux temps : l'annonce (submysterygift),
    // puis un message par abonnement. Seule l'annonce compte.
    if (kind === 'subgift' && m.tags['msg-param-community-gift-id']) return;
    const said = sanitize(m.trailing ?? '');
    const count = kind === 'submysterygift' ? Number(m.tags['msg-param-mass-gift-count']) || 1
      : kind === 'subgift' ? 1 : kind === 'raid' ? Number(m.tags['msg-param-viewerCount']) || 0
      : Number(m.tags['msg-param-cumulative-months']) || 1;
    this.onMessage?.({
      kind: msg ? 'event' : 'msg', event: kind, count, said, id: m.tags.id || `${Date.now()}-${Math.random()}`, at: Date.now(),
      login: (m.tags.login ?? '').toLowerCase(), user, raw: m.trailing ?? '',
      text: msg ? (said ? t('{event} et dit : « {text} »', { event: msg, text: said }) : msg) : said,
      roles: roles(m.tags), bits: 0, first: false, mention: this.#mentions(m.trailing ?? ''),
    });
  }

  disconnect() {
    this.wanted = false;
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    try { ws?.close(); } catch { /* déjà fermé */ }
    if (this.state !== 'off') this.#status('off');
  }
}
