// Plateformes de stream (bêta) : bot Twitch (réponses écrites), YouTube (chat
// d'un live), Kick (lecture du chat, non officielle), Streamer.bot (relais
// local de plusieurs plateformes). Chaque adaptateur produit des messages au
// format de twitch.mjs (kind 'msg' | 'event'), avec `platform`.
// Tout ce qui arrive d'une plateforme est du contenu extérieur (règle de sécurité) :
// il ne sert qu'à des tours sans outils.
import WebSocket from 'ws';
import { sanitize } from './twitch.mjs';

const json = async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.message || j.error?.message || `HTTP ${r.status}`), { status: r.status }); return j; };
const NO_ROLES = { sub: false, vip: false, mod: false, broadcaster: false };

// ---- Bot Twitch : connexion par code (application « Public » de l'utilisateur) ------------------
export const TWITCH_SCOPES = 'user:read:chat user:write:chat';
export async function twitchDeviceStart(clientId) {
  const body = new URLSearchParams({ client_id: clientId, scopes: TWITCH_SCOPES });
  return json(await fetch('https://id.twitch.tv/oauth2/device', { method: 'POST', body })); // { device_code, user_code, verification_uri, interval, expires_in }
}
// Attend que l'utilisateur ait accepté (ou abandonne après expiration).
export async function twitchDeviceWait(clientId, start, { signal } = {}) {
  const end = Date.now() + (start.expires_in ?? 1800) * 1000;
  while (Date.now() < end) {
    if (signal?.aborted) throw new Error('annulé');
    await new Promise(r => setTimeout(r, Math.max(2, start.interval ?? 5) * 1000));
    const body = new URLSearchParams({ client_id: clientId, scopes: TWITCH_SCOPES, device_code: start.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' });
    const r = await fetch('https://id.twitch.tv/oauth2/token', { method: 'POST', body });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j; // { access_token, refresh_token, expires_in }
    if (!/authorization_pending|slow_down/.test(j.message ?? '')) throw new Error(j.message || `HTTP ${r.status}`);
  }
  throw new Error('code expiré');
}
export class TwitchBot {
  // tokens() / setTokens(t) : jetons chiffrés par l'appelant ; clientId()
  constructor({ clientId, tokens, setTokens, log = () => {} }) { Object.assign(this, { clientId, tokens, setTokens, log }); this.me = null; this.ids = new Map(); }
  async refresh() {
    const t = this.tokens();
    if (!t?.refresh_token) throw new Error('bot non connecté');
    const body = new URLSearchParams({ client_id: this.clientId(), grant_type: 'refresh_token', refresh_token: t.refresh_token });
    const j = await json(await fetch('https://id.twitch.tv/oauth2/token', { method: 'POST', body }));
    this.setTokens({ ...t, ...j });
  }
  async api(method, url, body, retry = true) {
    const t = this.tokens();
    const r = await fetch(`https://api.twitch.tv/helix${url}`, { method, headers: { Authorization: `Bearer ${t?.access_token}`, 'Client-Id': this.clientId(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401 && retry) { await this.refresh(); return this.api(method, url, body, false); }
    return json(r);
  }
  async whoami() {
    const t = this.tokens();
    const r = await fetch('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: `OAuth ${t?.access_token}` } });
    if (r.status === 401) { await this.refresh(); return this.whoami(); }
    this.me = await json(r); // { login, user_id }
    return this.me;
  }
  async userId(login) {
    if (this.ids.has(login)) return this.ids.get(login);
    const j = await this.api('GET', `/users?login=${encodeURIComponent(login)}`);
    const id = j.data?.[0]?.id;
    if (!id) throw new Error(`chaîne ${login} introuvable`);
    this.ids.set(login, id);
    return id;
  }
  async say(channel, message) {
    const me = this.me ?? await this.whoami();
    const broadcaster_id = await this.userId(channel);
    const j = await this.api('POST', '/chat/messages', { broadcaster_id, sender_id: me.user_id, message: sanitize(message, 480) });
    if (j.data?.[0]?.is_sent === false) throw new Error(j.data[0].drop_reason?.message ?? 'message refusé par Twitch');
  }
}

// ---- YouTube : chat d'un live (clé d'API de l'utilisateur, quota quotidien limité) -------------------
export function youtubeVideoId(input) {
  const s = String(input ?? '').trim();
  const m = /(?:v=|youtu\.be\/|\/live\/|\/shorts\/)([\w-]{11})/.exec(s);
  return m ? m[1] : /^[\w-]{11}$/.test(s) ? s : null;
}
export class YouTubeChat {
  constructor({ key, video, onMessage, onStatus, log = () => {} }) { Object.assign(this, { key, video, onMessage, onStatus, log }); this.timer = null; this.page = null; this.chatId = null; this.first = true; }
  async start() {
    const id = youtubeVideoId(this.video);
    if (!id) throw new Error('adresse du live YouTube invalide');
    const v = await json(await fetch(`https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails&id=${id}&key=${encodeURIComponent(this.key)}`));
    this.chatId = v.items?.[0]?.liveStreamingDetails?.activeLiveChatId;
    if (!this.chatId) throw new Error('ce live n’a pas de chat actif');
    this.onStatus?.({ state: 'connected' });
    this.poll();
  }
  async poll() {
    try {
      const u = `https://www.googleapis.com/youtube/v3/liveChat/messages?liveChatId=${encodeURIComponent(this.chatId)}&part=snippet,authorDetails&maxResults=200${this.page ? `&pageToken=${this.page}` : ''}&key=${encodeURIComponent(this.key)}`;
      const j = await json(await fetch(u));
      this.page = j.nextPageToken;
      // Premier passage : l'historique n'est pas relu.
      if (!this.first) for (const it of j.items ?? []) this.emit(it);
      this.first = false;
      this.timer = setTimeout(() => this.poll(), Math.max(5000, j.pollingIntervalMillis ?? 8000));
    } catch (e) { this.onStatus?.({ state: 'error', error: e.message }); this.timer = setTimeout(() => this.poll(), 30000); }
  }
  emit(it) {
    const a = it.authorDetails ?? {}, s = it.snippet ?? {};
    const roles = { ...NO_ROLES, broadcaster: !!a.isChatOwner, mod: !!a.isChatModerator, sub: !!a.isChatSponsor };
    const base = { id: it.id, at: Date.now(), login: a.channelId, user: sanitize(a.displayName ?? '', 40), roles, bits: 0, platform: 'youtube', mention: false };
    if (s.type === 'superChatEvent') return this.onMessage({ ...base, kind: 'event', event: 'superchat', count: Math.round((s.superChatDetails?.amountMicros ?? 0) / 1e6), amount: s.superChatDetails?.amountDisplayString, said: sanitize(s.superChatDetails?.userComment ?? ''), raw: '', text: `${base.user} : Super Chat ${s.superChatDetails?.amountDisplayString ?? ''}` });
    if (s.type === 'newSponsorEvent' || s.type === 'memberMilestoneChatEvent') return this.onMessage({ ...base, kind: 'event', event: 'member', count: 1, said: '', raw: '', text: `${base.user} : nouveau membre` });
    if (s.type === 'textMessageEvent') { const raw = s.displayMessage ?? ''; this.onMessage({ ...base, kind: 'msg', raw, text: sanitize(raw) }); }
  }
  stop() { clearTimeout(this.timer); this.timer = null; this.onStatus?.({ state: 'off' }); }
}

// ---- Kick : lecture du chat (WebSocket publique, non officielle) ----------------------------------
const KICK_PUSHER = 'wss://ws-us2.pusher.com/app/32cbd69e4b950bf97679?protocol=7&client=js&version=8.4.0&flash=false';
export class KickChat {
  constructor({ channel, onMessage, onStatus, log = () => {} }) { Object.assign(this, { channel, onMessage, onStatus, log }); this.ws = null; this.wanted = false; }
  async start() {
    this.wanted = true;
    const j = await json(await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(String(this.channel).toLowerCase())}`, { headers: { Accept: 'application/json' } }));
    const room = j.chatroom?.id;
    if (!room) throw new Error('chaîne Kick introuvable');
    this.connect(room);
  }
  connect(room) {
    const ws = new WebSocket(KICK_PUSHER);
    this.ws = ws;
    ws.on('open', () => ws.send(JSON.stringify({ event: 'pusher:subscribe', data: { auth: '', channel: `chatrooms.${room}.v2` } })));
    ws.on('message', buf => {
      let m; try { m = JSON.parse(buf.toString()); } catch { return; }
      if (m.event === 'pusher_internal:subscription_succeeded') this.onStatus?.({ state: 'connected' });
      if (m.event === 'pusher:ping') ws.send(JSON.stringify({ event: 'pusher:pong', data: {} }));
      let d; try { d = typeof m.data === 'string' ? JSON.parse(m.data) : m.data; } catch { return; }
      if (m.event === 'App\\Events\\ChatMessageEvent') {
        const badges = (d.sender?.identity?.badges ?? []).map(b => b.type);
        const raw = d.content ?? '';
        this.onMessage({ kind: 'msg', id: d.id, at: Date.now(), login: d.sender?.slug, user: sanitize(d.sender?.username ?? '', 40), raw, text: sanitize(raw), roles: { ...NO_ROLES, broadcaster: badges.includes('broadcaster'), mod: badges.includes('moderator'), vip: badges.includes('vip'), sub: badges.includes('subscriber') }, bits: 0, platform: 'kick', mention: false });
      }
      if (m.event === 'App\\Events\\GiftedSubscriptionsEvent') this.onMessage({ kind: 'event', event: 'submysterygift', count: (d.gifted_usernames ?? []).length || 1, said: '', id: `kick-gift-${Date.now()}`, at: Date.now(), login: d.gifter_username, user: d.gifter_username, raw: '', text: '', roles: NO_ROLES, bits: 0, platform: 'kick' });
      if (m.event === 'App\\Events\\SubscriptionEvent') this.onMessage({ kind: 'event', event: 'sub', count: d.months ?? 1, said: '', id: `kick-sub-${Date.now()}`, at: Date.now(), login: d.username, user: d.username, raw: '', text: '', roles: NO_ROLES, bits: 0, platform: 'kick' });
    });
    ws.on('close', () => { this.onStatus?.({ state: this.wanted ? 'reconnecting' : 'off' }); if (this.wanted) setTimeout(() => this.connect(room), 5000); });
    ws.on('error', e => this.onStatus?.({ state: 'error', error: e.message }));
  }
  stop() { this.wanted = false; try { this.ws?.close(); } catch { /* fermé */ } this.ws = null; }
}

// ---- Streamer.bot : WebSocket locale, plusieurs plateformes d'un coup --------------------------------
export class StreamerBot {
  constructor({ host = '127.0.0.1', port = 8080, onMessage, onStatus, log = () => {} }) { Object.assign(this, { host, port, onMessage, onStatus, log }); this.ws = null; this.wanted = false; }
  start() {
    this.wanted = true;
    const ws = new WebSocket(`ws://${this.host}:${this.port}/`);
    this.ws = ws;
    ws.on('open', () => {
      ws.send(JSON.stringify({ request: 'Subscribe', id: 'codie', events: { YouTube: ['Message', 'SuperChat', 'NewSponsor'], Kick: ['ChatMessage', 'Subscription', 'GiftSubscription'], General: ['Custom'] } }));
      this.onStatus?.({ state: 'connected' });
    });
    ws.on('message', buf => {
      let m; try { m = JSON.parse(buf.toString()); } catch { return; }
      const src = m.event?.source, type = m.event?.type, d = m.data ?? {};
      if (!src || !type) return;
      const platform = String(src).toLowerCase();
      const user = sanitize(d.user?.name ?? d.user?.display_name ?? d.userName ?? d.message?.username ?? '', 40);
      const raw = d.message?.message ?? d.message?.text ?? d.text ?? (typeof d.message === 'string' ? d.message : '');
      const base = { id: `sb-${Date.now()}-${Math.random()}`, at: Date.now(), login: user.toLowerCase(), user, roles: NO_ROLES, bits: 0, platform: platform === 'general' ? 'tiktok' : platform, mention: false };
      if (/^(Message|ChatMessage)$/.test(type) && raw) this.onMessage({ ...base, kind: 'msg', raw, text: sanitize(raw) });
      else if (type === 'SuperChat') this.onMessage({ ...base, kind: 'event', event: 'superchat', count: Math.round(Number(d.amount ?? 0)), amount: d.amountDisplay ?? d.amount, said: sanitize(raw), raw: '', text: '' });
      else if (/Sponsor|Subscription/.test(type)) this.onMessage({ ...base, kind: 'event', event: type.startsWith('Gift') ? 'submysterygift' : 'sub', count: Number(d.count ?? d.months ?? 1), said: '', raw: '', text: '' });
    });
    ws.on('close', () => { this.onStatus?.({ state: this.wanted ? 'reconnecting' : 'off' }); if (this.wanted) setTimeout(() => this.start(), 5000); });
    ws.on('error', e => this.onStatus?.({ state: 'error', error: e.message }));
  }
  stop() { this.wanted = false; try { this.ws?.close(); } catch { /* fermé */ } this.ws = null; }
}
