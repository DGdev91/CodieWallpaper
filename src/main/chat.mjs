// Conversation with the character, through the Pod API:
// POST /chat/turns (text, or image + text as multipart) then the turn is read until
// its final state; assistant_text grows during generation.
// Voice: 'client' = played on the PC (audio WebSocket), 'device' = on the Pod,
// 'none' = text only.
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { API } from '../shared/device.mjs';
import { localModel } from '../shared/models.mjs';
import { t } from '../shared/i18n.mjs';
import { openTurnAudio } from './turn-audio.mjs';

const TERMINAL = new Set(['completed', 'failed', 'cancelled']);
const SPEECH = new Set(['client', 'device', 'none']);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// SECURITY RULE: content coming from outside (Twitch or other platform chat, game
// or stream screenshot, image) must NEVER be able to trigger a tool: neither the
// Pod's, nor the external integrations (MCP, coding agents, Waifu Bridge…).
// A viewer or a text shown on screen could otherwise dictate actions (prompt
// injection).
// Only a message written by the user, without an image, keeps the tools.
// Do not make this choice adjustable by the caller.
// The PC microphone (source 'mic') is the user's voice: tools allowed.
// externalContext: the message carries a recap of exchanges coming from external
// content (off-memory conversation): no tools either. Can only restrict.
// Label of a game comment: [key, parameters] translated by the chat window.
export function gameLabel(game) {
  return game ? ['🎮 À propos de {game}', { game }] : '🎮 À propos de ton jeu';
}

export function toolsFor({ source, image, externalContext = false }) {
  return (source === 'chat' || source === 'mic') && !image && !externalContext ? 'all' : 'none';
}

export class ChatService {
  constructor({ dev, emit, log = () => {} }) {
    this.dev = dev;     // () => Device
    this.emit = emit;   // (channel, data) => void
    this.log = log;
    this.active = new Map(); // turnId -> { audio, source }
    this.stateTimer = null;
    this.lastState = null;
  }

  get busy() { return this.active.size > 0; }

  async info() {
    const d = this.dev();
    const slot = await d.get(`${API}/slot`);
    const chars = await d.get(`${API}/character/list`);
    const c = (chars ?? []).find(x => x.slot_number === slot.slot_number) ?? {};
    const portraitOf = cloth => { const p = localModel(slot.slot_number, cloth)?.portrait; return p ? pathToFileURL(p).href : null; };
    // Portrait of the outfit worn; that of another outfit is only a last resort.
    const portrait = portraitOf(slot.selected_cloth);
    const fallbackPortrait = [1, 2, 3, 4, 5].map(portraitOf).find(Boolean) ?? null;
    return { slot: slot.slot_number, cloth: slot.selected_cloth, name: c.presentation?.name || c.name || 'Personnage', portrait, fallbackPortrait };
  }

  // One page of history, from oldest to newest.
  async history(slot, cursor) {
    const q = new URLSearchParams({ slot: String(slot), direction: 'older' });
    if (cursor) q.set('cursor', cursor);
    const page = await this.dev().get(`${API}/chat/history?${q}`);
    // The Pod stores a photo and its text as two messages: "image" (the photo) and
    // "image_text" ("[image]text", linked to the photo by metadata.image_chat_id).
    // Game companion comment kept in memory: our request ("[Capture de mon jeu] …")
    // and the capture are hidden, only her answer is shown, marked as a game comment.
    const raw = page?.items ?? [];
    const bare = c => String(c ?? '').replace(/^\[image\]\s*/, '');
    const gameTag = `[${t('Capture de mon jeu')}]`;
    const isGame = i => i.role === 'user' && (bare(i.content).startsWith(gameTag) || bare(i.content).startsWith('[Capture de mon jeu]'));
    const linked = i => { try { return JSON.parse(i.metadata || '{}').image_chat_id ?? null; } catch { return null; } };
    const gameTurns = new Set(raw.filter(isGame).map(i => i.turn_id).filter(Boolean));
    // Game name, read from our request ("Jeu : Name.", in French or in the app language).
    const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nameRes = [...new Set(['Jeu : {name}.', t('Jeu : {name}.')])].map(k => new RegExp(esc(k).replace(esc('{name}'), '(.+?)') + '(?:\\s|$)'));
    const gameName = new Map(raw.filter(isGame).map(i => [i.turn_id, nameRes.map(r => bare(i.content).match(r)?.[1]).find(Boolean)]).filter(([k, v]) => k && v));
    const hidden = new Set(raw.filter(isGame).flatMap(i => [i.chat_id, linked(i)]).filter(Boolean));
    // The photo of a "photo + text" message is already announced by the text (📷).
    const photoWithText = new Set(raw.filter(i => i.content_type === 'image_text').map(linked).filter(Boolean));
    // The image itself is downloaded by its identifier (content of the "image" message).
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const photoOf = new Map(raw.filter(i => i.content_type === 'image' && UUID.test(String(i.content ?? '').trim())).map(i => [i.chat_id, String(i.content).trim()]));
    const imageIdOf = i => (i.content_type === 'image' ? photoOf.get(i.chat_id) : i.content_type === 'image_text' ? photoOf.get(linked(i)) : null) ?? null;
    const items = raw
      .filter(i => i.content || /image/i.test(i.content_type ?? ''))
      .filter(i => !hidden.has(i.chat_id) && !(gameTurns.has(i.turn_id) && i.role === 'user') && !photoWithText.has(i.chat_id))
      .map(i => ({
        id: i.chat_id, role: i.role === 'user' ? 'user' : 'bot', at: i.created_at, turnId: i.turn_id,
        text: i.content_type === 'image' ? '' : i.content_type === 'image_text' ? bare(i.content) : i.content,
        imageId: i.role === 'user' ? imageIdOf(i) : null,
        ...(gameTurns.has(i.turn_id) && i.role !== 'user' ? { tag: gameLabel(gameName.get(i.turn_id)) } : {}),
      }))
      // seq is often 0: sorted by date (ISO, same format everywhere).
      .sort((a, b) => String(a.at).localeCompare(String(b.at)) || (a.role === 'user' ? -1 : 1));
    return { items, cursor: page?.has_more ? page.next_cursor : null };
  }

  // image: { data: Buffer, mime } optional (JPEG or PNG, 1 MiB at most).
  // source: 'chat', 'screen' (screen comment) or 'twitch'; source and meta are
  // returned as is in the events.
  // audio: true for a turn whose input is the PC microphone (send then returns
  // { turnId, input: { push, complete } }).
  async send({ slot, text = '', speech = 'client', image = null, audio = false, retention = 'full', interrupt = true, source = 'chat', meta = null }) {
    if (!SPEECH.has(speech)) speech = 'client';
    // Each turn says whether the Pod retains it; what you wrote is used for the off-memory conversation (PC).
    meta = { ...(meta ?? {}), retention, slot, said: meta?.said ?? (source === 'chat' && text ? String(text).slice(0, 4000) : undefined) };
    const dev = this.dev();
    const req = {
      request_id: crypto.randomUUID(), slot,
      input: audio ? { type: 'audio_stream', audio: { format: 'pcm_s16le', sample_rate: 16000, channels: 1, container: 'raw' } }
        : image ? { type: 'image_text', text } : { type: 'text', text },
      output: { speech }, retention, interrupt,
      tools: toolsFor({ source, image, externalContext: !!meta.externalContext }),
    };
    let snap;
    if (image) {
      if (image.data.length > 1024 * 1024) throw Object.assign(new Error('Image trop lourde (1 Mo au plus)'), { code: 'IMAGE_TOO_LARGE' });
      const form = new FormData();
      form.append('request', JSON.stringify(req));
      form.append('image', new Blob([image.data], { type: image.mime }), image.mime === 'image/png' ? 'image.png' : 'image.jpg');
      snap = await dev.postForm(`${API}/chat/turns`, form);
    } else {
      snap = await dev.request('POST', `${API}/chat/turns`, req);
    }
    const turnId = snap.turn_id;
    const entry = { audio: null, source, meta };
    this.active.set(turnId, entry);
    if (speech === 'client' || audio) {
      // To be opened within 15 s: without this connection the turn does not finish.
      entry.audio = openTurnAudio(dev, turnId, {
        input: audio,
        onSegment: seg => this.emit('voice:segment', { turnId, segment: seg.segment, format: seg.audio?.format, data: seg.data }),
        onEnd: () => this.emit('voice:end', { turnId }),
        onError: e => { this.log(`audio ${turnId} : ${e.message}`); this.emit('voice:end', { turnId, error: e.message }); },
        log: this.log,
      });
    }
    this.emit('chat:turn', { ...this.#view(snap), source, meta });
    this.#follow(turnId, source, meta).catch(e => this.emit('chat:turn', { turnId, source, meta, state: 'failed', text: '', error: e.message }));
    return audio ? { turnId, input: { push: pcm => entry.audio?.push(pcm), complete: () => entry.audio?.complete() } } : { turnId };
  }

  async cancel(turnId) {
    const t = this.active.get(turnId);
    t?.audio?.cancel();
    await this.dev().request('POST', `${API}/chat/turns/${encodeURIComponent(turnId)}/cancel`);
  }

  #view(s) {
    return {
      turnId: s.turn_id, state: s.state, text: s.assistant_text ?? '', transcript: s.transcript ?? null,
      error: s.error ? (s.error.message || s.error.code || t('erreur')) : null,
      errorCode: s.error?.code ?? null,
    };
  }

  async #follow(turnId, source, meta) {
    const deadline = Date.now() + 200_000;
    let last = '';
    try {
      while (Date.now() < deadline) {
        await sleep(350);
        const s = await this.dev().get(`${API}/chat/turns/${encodeURIComponent(turnId)}`);
        const v = { ...this.#view(s), source, meta };
        const key = `${v.state}|${v.text}`;
        if (key !== last) { last = key; this.emit('chat:turn', v); }
        if (TERMINAL.has(s.state)) return v;
      }
      this.emit('chat:turn', { turnId, source, meta, state: 'failed', text: '', error: 'Pas de réponse du Pod (délai dépassé)' });
    } finally {
      this.active.get(turnId)?.audio?.close();
      this.active.delete(turnId);
    }
  }

  // Pod state (Idle, Thinking, Talking…): chat status and character animation
  // when the Pod speaks, including by voice.
  startStatePolling() {
    if (this.stateTimer) return;
    let delay = 1000;
    const tick = async () => {
      try {
        const s = await this.dev().get(`${API}/conversation/state`, { timeout: 4000 });
        delay = 1000;
        if (s?.state !== this.lastState) {
          this.lastState = s?.state ?? null;
          this.emit('character:state', { state: this.lastState });
        }
      } catch (e) {
        delay = Math.min(delay * 2, 15000);
        if (this.lastState !== 'Offline') {
          this.lastState = 'Offline';
          this.emit('character:state', { state: 'Offline', error: e.message });
        }
      }
      this.stateTimer = setTimeout(tick, delay);
    };
    tick();
  }

  stopStatePolling() { clearTimeout(this.stateTimer); this.stateTimer = null; }
}
