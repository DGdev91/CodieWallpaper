// Conversation avec le personnage, via l'API du Pod :
// POST /chat/turns (texte, ou image + texte en multipart) puis lecture du tour
// jusqu'à son état final ; assistant_text grandit pendant la génération.
// Voix : 'client' = jouée sur le PC (WebSocket audio), 'device' = sur le Pod,
// 'none' = texte seulement.
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { API } from '../shared/device.mjs';
import { localModel } from '../shared/models.mjs';
import { t } from '../shared/i18n.mjs';
import { openTurnAudio } from './turn-audio.mjs';

const TERMINAL = new Set(['completed', 'failed', 'cancelled']);
const SPEECH = new Set(['client', 'device', 'none']);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// RÈGLE DE SÉCURITÉ : un contenu venu de l'extérieur (chat Twitch ou autre
// plateforme, capture d'écran de jeu ou de stream, image) ne doit JAMAIS
// pouvoir déclencher un outil : ni ceux du Pod, ni les intégrations externes
// (MCP, agents de code, Waifu Bridge…). Un viewer ou un texte affiché à
// l'écran pourrait sinon dicter des actions (injection de consignes).
// Seul un message écrit par l'utilisateur, sans image, garde les outils.
// Ne pas rendre ce choix réglable par l'appelant.
// Le micro du PC (source 'mic') est la voix de l'utilisateur : outils permis.
// externalContext : le message porte un rappel d'échanges venus d'un contenu extérieur
// (conversation hors mémoire) : pas d'outils non plus. Ne peut que restreindre.
// Étiquette d'un commentaire du jeu : [clé, paramètres] traduite par la fenêtre de discussion.
export function gameLabel(game) {
  return game ? ['🎮 À propos de {game}', { game }] : '🎮 À propos de ton jeu';
}

export function toolsFor({ source, image, externalContext = false }) {
  return (source === 'chat' || source === 'mic') && !image && !externalContext ? 'all' : 'none';
}

export class ChatService {
  constructor({ dev, emit, log = () => {} }) {
    this.dev = dev;     // () => Device
    this.emit = emit;   // (canal, données) => void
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
    // Portrait de la tenue portée ; celui d'une autre tenue ne sert que de dernier recours.
    const portrait = portraitOf(slot.selected_cloth);
    const fallbackPortrait = [1, 2, 3, 4, 5].map(portraitOf).find(Boolean) ?? null;
    return { slot: slot.slot_number, cloth: slot.selected_cloth, name: c.presentation?.name || c.name || 'Personnage', portrait, fallbackPortrait };
  }

  // Une page d'historique, du plus ancien au plus récent.
  async history(slot, cursor) {
    const q = new URLSearchParams({ slot: String(slot), direction: 'older' });
    if (cursor) q.set('cursor', cursor);
    const page = await this.dev().get(`${API}/chat/history?${q}`);
    // Le Pod enregistre une photo et son texte en deux messages : « image » (la photo) et
    // « image_text » (« [image]texte », relié à la photo par metadata.image_chat_id).
    // Commentaire du compagnon de jeu gardé en mémoire : notre demande (« [Capture de mon jeu] … »)
    // et la capture sont masquées, seule sa réponse s'affiche, marquée comme un commentaire du jeu.
    const raw = page?.items ?? [];
    const bare = c => String(c ?? '').replace(/^\[image\]\s*/, '');
    const gameTag = `[${t('Capture de mon jeu')}]`;
    const isGame = i => i.role === 'user' && (bare(i.content).startsWith(gameTag) || bare(i.content).startsWith('[Capture de mon jeu]'));
    const linked = i => { try { return JSON.parse(i.metadata || '{}').image_chat_id ?? null; } catch { return null; } };
    const gameTurns = new Set(raw.filter(isGame).map(i => i.turn_id).filter(Boolean));
    // Nom du jeu, lu dans notre demande (« Jeu : Nom. », en français ou dans la langue de l'app).
    const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nameRes = [...new Set(['Jeu : {name}.', t('Jeu : {name}.')])].map(k => new RegExp(esc(k).replace(esc('{name}'), '(.+?)') + '(?:\\s|$)'));
    const gameName = new Map(raw.filter(isGame).map(i => [i.turn_id, nameRes.map(r => bare(i.content).match(r)?.[1]).find(Boolean)]).filter(([k, v]) => k && v));
    const hidden = new Set(raw.filter(isGame).flatMap(i => [i.chat_id, linked(i)]).filter(Boolean));
    // La photo d'un message « photo + texte » est déjà annoncée par le texte (📷).
    const photoWithText = new Set(raw.filter(i => i.content_type === 'image_text').map(linked).filter(Boolean));
    // L'image elle-même se télécharge par son identifiant (contenu du message « image »).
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
      // seq vaut souvent 0 : on trie par date (ISO, même format partout).
      .sort((a, b) => String(a.at).localeCompare(String(b.at)) || (a.role === 'user' ? -1 : 1));
    return { items, cursor: page?.has_more ? page.next_cursor : null };
  }

  // image : { data: Buffer, mime } facultatif (JPEG ou PNG, 1 Mio au plus).
  // source : 'chat', 'screen' (commentaire d'écran) ou 'twitch' ; source et meta
  // sont renvoyés tels quels dans les événements.
  // audio : true pour un tour dont l'entrée est le micro du PC (send renvoie
  // alors { turnId, input: { push, complete } }).
  async send({ slot, text = '', speech = 'client', image = null, audio = false, retention = 'full', interrupt = true, source = 'chat', meta = null }) {
    if (!SPEECH.has(speech)) speech = 'client';
    // Chaque tour dit s'il est retenu par le Pod ; ce que tu as écrit sert à la conversation hors mémoire (PC).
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
      // À ouvrir dans les 15 s : sans cette connexion le tour ne se termine pas.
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
      error: s.error ? (s.error.message || s.error.code || 'erreur') : null,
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

  // État du Pod (Idle, Thinking, Talking…) : statut de la discussion et
  // animation du personnage quand le Pod parle, y compris à la voix.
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
