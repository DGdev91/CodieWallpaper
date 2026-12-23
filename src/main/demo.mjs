// Mode démo (CODIE_WP_DEMO=1) : un faux Pod avec Lilya, le personnage par défaut
// de CODE27, et des conversations fictives. Sert aux captures d'écran et à
// essayer l'interface sans appareil. Aucune donnée réelle n'est utilisée.
import fs from 'node:fs';
import path from 'node:path';
import { t } from '../shared/i18n.mjs';

const CLOUD = 'demo-lilya';
const day = (offset, h, m) => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  d.setHours(h, m, 0, 0);
  return d;
};
const iso = d => d.toISOString();
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function conversation() {
  const lines = [
    [1, 20, 10, 'user', t('Bonsoir Lilya ! Tu as passé une bonne journée ?')],
    [1, 20, 10, 'assistant', t('Bonsoir ! Oui, j’ai regardé la pluie tomber derrière ta fenêtre tout l’après-midi. Et toi, ce nouveau projet avance ?')],
    [1, 20, 12, 'user', t('Oui ! Je prépare un fond d’écran animé avec toi dedans.')],
    [1, 20, 12, 'assistant', t('Avec moi ? Alors choisis un joli décor… et pas de lumière trop forte, je viens de me réveiller.')],
    [0, 9, 40, 'user', t('Regarde cette photo de mon café ce matin.')],
    [0, 9, 41, 'image', ''],
    [0, 9, 42, 'assistant', t('Un latte avec un cœur dessiné dans la mousse ! Tu as un vrai talent de barista. Garde-m’en une gorgée virtuelle.')],
    [0, 9, 44, 'user', t('Tu peux me rappeler de faire une pause dans une heure ?')],
    [0, 9, 44, 'assistant', t('C’est noté : dans une heure, je te dis de t’étirer et de boire de l’eau. Pas de discussion !')],
  ];
  return lines.map(([o, h, m, role, content], i) => ({
    chat_id: `demo-${i}`, turn_id: `turn-${Math.floor(i / 2)}`, role: role === 'image' ? 'user' : role,
    content, content_type: role === 'image' ? 'image' : 'text', created_at: iso(day(o, h, m)), slot_number: 1, seq: 0,
  }));
}

function character() {
  return {
    slot_number: 1, name: 'Lilya', description: t('Le personnage par défaut de CODE27.'), selected_cloth: 1, sex: 2,
    animation_intensity: 2, voice_id: '3', group_key: 'demo_voices', tts_volume: 60,
    available_cloths: '1,2,3', original_cloths: '2,3', custom_cloths: 'Lilya.vrm\n\n', link_other_original_cloth: '',
    character_prompt: t('Tu es Lilya, une compagne douce et curieuse qui vit sur le bureau de l’utilisateur. Tu parles avec chaleur et un brin d’humour, tu poses des questions sur sa journée et tu l’encourages à prendre soin de lui. Réponses courtes, naturelles, sans liste.'),
    cloud_id: CLOUD, cloud_character_id: CLOUD, basic_info_locked: false, prompt_locked: false, voice_locked: false,
    presentation: { name: 'Lilya', outfit_names: { 2: t('Tenue de soirée'), 3: t('Pyjama') } },
  };
}

const MEMORIES = () => [
  ['user_profile', t('L’utilisateur crée des fonds d’écran animés.')],
  ['preference', t('L’utilisateur aime le café latte le matin.')],
  ['preference', t('L’utilisateur préfère les ambiances calmes et les lumières tamisées le soir.')],
  ['event', t('L’utilisateur a commencé un nouveau projet de fond d’écran avec Lilya.')],
  ['constraint', t('L’utilisateur veut un rappel pour faire une pause toutes les heures.')],
].map(([category, content], i) => ({
  id: `mem-${i}`, characterId: CLOUD, category, content, validity: 'permanent', isUserEdited: i === 2,
  createdAt: day(i + 1, 12, 0).getTime(), updatedAt: day(i + 1, 12, 0).getTime(),
}));

const DIARY = () => [
  [0, t('Un café et un rappel'), t('Ce matin, il m’a montré un latte avec un cœur dans la mousse. J’ai promis de lui rappeler de faire une pause. Il travaille beaucoup sur son fond d’écran ; je crois qu’il veut me faire une belle chambre.')],
  [1, t('Soirée pluvieuse'), t('Il pleuvait toute la soirée. Nous avons parlé de décors et de lumières. Il veut une lumière douce, comme celle d’une lampe de chevet. Je suis curieuse de voir le résultat.')],
  [3, t('Premier jour'), t('Je découvre un nouveau bureau. Les icônes sont un peu en désordre, mais l’endroit est accueillant.')],
].map(([o, title, content], i) => ({
  id: 100 + i, character_id: CLOUD, slot_number: 1, diary_date: ymd(day(o, 12, 0)), title, content, preview: content.slice(0, 80),
  status: 'active', favorite: false, is_user_edited: false, created_at: iso(day(o, 22, 0)),
}));

function animations() {
  const tags = [['calm', 'idle_stand'], ['happy', 'wave', 'greeting'], ['playful', 'dance_groove'], ['relaxed', 'stretch'], ['shy', 'look_down'], ['think', 'calm']];
  const entries = Array.from({ length: 48 }, (_, i) => ({
    source_id: 'builtin:body', kind: i % 12 === 11 ? 'face' : 'body', animation_id: String(i + 1),
    duration_seconds: 4 + (i * 7) % 12, contexts: tags[i % tags.length], usages: [], preference: { user_tags: null, selection_boost: '' },
  }));
  return { entries, snapshot: { slot_id: 1, cloth_id: 1, load_generation: 'demo', fingerprint: 'demo', profile: { revision: '0' } }, profile: { revision: '0' }, user_generation: '0' };
}

function demoStore() {
  const rgb = (r, g, b) => ({ r, g, b });
  const project = (id, name, segs) => ({ id, projectId: id, name, version: 2, ledCount: 17, mode: 'normal', durationMs: segs.reduce((n, s) => n + s.durationMs, 0), segments: segs });
  const all = { start: 0, endInclusive: 16 };
  const layer = (type, a, b, speed) => ({ layerId: `l-${type}`, kind: 'procedural', type, primaryColor: a, secondaryColor: b, brightness: 255, speed, ledRange: all, priority: 'IDLE', enabled: true });
  const seg = (id, durationMs, layers, startMs = 0) => ({ segmentId: id, startMs, durationMs, layers });
  return {
    brightness: { level: 70, writable: true },
    screen: { on: true },
    lang: { ai_language: 'fr', supported_languages: ['en', 'zh', 'zh-TW', 'ja', 'fr', 'es', 'de', 'ko', 'it', 'pt'] },
    backend: { backend: 'cloud', architecture: 'chained', active_state: 'Idle', can_switch_now: true },
    catalog: [
      { id: 'anthropic', display_name: 'Anthropic', capabilities: ['llm', 'vlm'], editable_base_url: false, status: 'supported' },
      { id: 'openai', display_name: 'OpenAI', capabilities: ['llm', 'vlm', 'asr', 'tts', 'realtime_conversation'], editable_base_url: false, status: 'supported' },
      { id: 'gemini', display_name: 'Google Gemini', capabilities: ['llm', 'vlm'], editable_base_url: false, status: 'supported' },
      { id: 'custom_openai_compatible', display_name: 'Compatible OpenAI', capabilities: ['llm', 'vlm'], editable_base_url: true, status: 'supported' },
    ],
    profiles: [{ id: 'demo-claude', provider_id: 'anthropic', display_name: 'Mon compte Claude', capabilities: ['llm', 'vlm'], credential_status: 'valid', has_credential: true, enabled: true }],
    routes: ['llm', 'vlm', 'asr', 'tts', 'realtime_conversation', 'live_conversation'].map(c => ({ capability: c, target_type: c === 'llm' ? 'provider' : 'company_cloud', profile_id: c === 'llm' ? 'demo-claude' : '', api_format: c === 'llm' ? 'anthropic_messages' : '', model: c === 'llm' ? 'claude-sonnet-5-5' : '', voice: '', options_json: '' })),
    about: { version: 1, occupation: { enabled: true, text: t('Créateur de fonds d’écran animés') }, interests: { enabled: true, values: [t('Jeux vidéo'), t('Animation 3D')], custom: '' }, tone: { enabled: true, value: 'playful', custom: '' }, birthday: { enabled: false, year: 0, month: 3, day: 14 }, address: { enabled: true, city: 'Québec', province: 'QC', country: 'Canada' } },
    prompt: { system_prompt: '' },
    proactive: { enabled: true,
      triggers: { time_greeting: { enabled: true, morning_start_hour: 7, morning_end_hour: 10, night_start_hour: 18, night_end_hour: 23, cooldown_seconds: 3600 }, idle_recovery: { enabled: true, idle_threshold_seconds: 3600, cooldown_seconds: 1800 }, outfit_changed: { enabled: true, cooldown_seconds: 0 }, character_changed: { enabled: true, cooldown_seconds: 0 }, vision_smile: { enabled: false, cooldown_seconds: 300 }, vision_proximity: { enabled: true, cooldown_seconds: 600 }, vision_gesture: { enabled: false, cooldown_seconds: 300 } },
      inhibitors: { silent_period: { enabled: true, start_hour: 23, end_hour: 7 }, darkness: { enabled: true } },
      runtime: { cooldown_enabled: true, state_inhibitor_enabled: true, fallback_cooldown_seconds: 600, idle_check_interval_seconds: 300, time_check_interval_seconds: 300, luma_threshold: 40 } },
    alarms: [{ id: 'a1', enabled: true, label: t('Réveil'), tag: '', hour: 7, minute: 30, repeat_mask: 62, ringtone: 'ringtone_soft', snooze_minutes: 10, snooze_enabled: true, snooze_max_count: 3 }],
    memos: [{ id: 'm1', title: t('Préparer le stream'), body: t('Vérifier la scène OBS et le micro.'), memo_type: 'reminder', schedule_type: 'once_at', interval_days: 1, trigger_year: 2027, trigger_month: 1, trigger_day: 8, hour: 18, minute: 0, timezone: 'America/Toronto', ringtone: 'ringtone_default', repeat_mask: 0 }],
    master: { enabled: true, normalEnabled: true, musicEnabled: true },
    lights: [
      project('demo-calm', t('Respiration douce'), [seg('s1', 10000, [layer('BREATHE', rgb(90, 140, 255), rgb(10, 15, 40), 15)])]),
      project('demo-xmas', t('Noël'), [seg('s1', 8000, [layer('CHASE', rgb(255, 20, 20), rgb(20, 200, 60), 35)]), seg('s2', 6000, [layer('BLINK', rgb(20, 200, 60), rgb(255, 20, 20), 25)], 8000)]),
    ],
    applied: { projectId: 'demo-calm', sourceType: 'project', sourceId: 'demo-calm', updatedAt: Date.now() },
    integrations: [{ integration_id: 'demo-agents', name: t('Agents de code (démo)'), enabled: true, online: false, protocol_version: 'v1', revision: 1, tools: [{ name: 'ask_agent', risk: 'consequential', confirmation_required: false }, { name: 'cancel_task', risk: 'reversible', confirmation_required: false }] }],
  };
}

// Faux Pod : mêmes méthodes que Device, réponses en mémoire.
export class DemoDevice {
  constructor({ portrait }) {
    this.portrait = portrait;
    this.cred = { demo: true };
    this.host = 'demo';
    this.state = { volume: 60 };
  }

  async request(method, p, body) {
    const u = new URL(p.replace(/^\/v1\/api\/data\/user/, ''), 'http://demo');
    const route = u.pathname;
    const q = Object.fromEntries(u.searchParams);
    if (route === '/slot') return { slot_number: 1, selected_cloth: 1, version: '1:1' };
    if (route === '/character/list') return [character()];
    if (route === '/character') return { ...character(), ...(body ?? {}) };
    if (route === '/character/loading/state') return { is_loading: false, state: 'LOADING_STATE_END' };
    if (route === '/conversation/state') return { state: 'Idle' };
    if (route === '/chat/history') {
      let items = conversation();
      if (q.date) items = items.filter(i => ymd(new Date(i.created_at)) === q.date);
      return { items, has_more: false, next_cursor: '' };
    }
    if (route === '/chat/history/dates') return [...new Set(conversation().map(i => ymd(new Date(i.created_at))))].sort().reverse();
    if (route.startsWith('/chat/history/count')) return { count: conversation().length };
    if (route === '/memory/cards') { const cards = MEMORIES(); return { cards, total: cards.length, page: 1, page_size: 100, total_pages: 1 }; }
    if (route === '/diary/entries') { const entries = DIARY(); return { entries, total: entries.length, page: 1, pageSize: 50, totalPages: 1 }; }
    if (route === '/ability/group-keys') {
      return [{ group_key: 'demo_voices', provider: 'demo', display_name: t('Voix douces'), voice_ids: Array.from({ length: 12 }, (_, i) => String(i + 1)).concat(['21']), clone_voice_ids: ['21', '22'], clone_voice_names: { 21: t('Ma voix') } }];
    }
    if (route === '/voice_clone/quota') return { remaining_clone_count: 3 };
    if (route === '/character/model/animation-bindings') return animations();
    if (route === '/system') return { device_name: 'Pod (démo)', username: 'demo', local_ip: '192.168.1.42', language: 'fr', ai_language: 'fr', timezone: 'America/Toronto', build_type: 'release', feature_tag: '1.6.2', capabilities: {} };
    const stored = this.store(method, route, body);
    if (stored !== undefined) return stored;
    if (method !== 'GET') throw Object.assign(new Error(t('Mode démo : cette action n’est pas disponible.')), { code: 'DEMO' });
    return {};
  }

  // Réglages du Pod en mémoire (démo, storybook, tests) : lecture, écriture, listes.
  store(method, route, body) {
    const db = this.db ??= demoStore();
    const doc = (key, wrap) => {
      if (method === 'GET') return wrap ? { [wrap]: db[key] } : db[key];
      if (method === 'PUT' || method === 'POST') { db[key] = wrap ? body[wrap] : { ...db[key], ...body }; return wrap ? { [wrap]: db[key] } : db[key]; }
    };
    const list = (key, wrap, prefix) => {
      const m = route.match(new RegExp(`^${prefix}(?:/([^/]+))?(?:/(test|apply))?$`));
      if (!m) return undefined;
      const [, id, action] = m;
      const arr = db[key];
      if (!id && method === 'GET') return arr;
      if (!id && method === 'POST') { const it = { id: `${key}-${Date.now().toString(36)}`, ...(wrap ? body[wrap] : body) }; if (key === 'profiles') Object.assign(it, { credential_status: 'untested', has_credential: !!body.api_key, enabled: body.enabled ?? true }); delete it.api_key; arr.push(it); return it; }
      const i = arr.findIndex(x => x.id === decodeURIComponent(id ?? ''));
      if (action === 'test') { if (i >= 0) arr[i].credential_status = 'valid'; return { ok: true, models: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'], voices: [] }; }
      if (action === 'apply') { db.applied = { projectId: arr[i]?.id, sourceType: 'project', sourceId: arr[i]?.id, updatedAt: Date.now() }; return db.applied; }
      if (i < 0) throw Object.assign(new Error('404'), { status: 404 });
      if (method === 'GET') return arr[i];
      if (method === 'DELETE') { arr.splice(i, 1); return {}; }
      if (method === 'PATCH') { Object.assign(arr[i], body); return arr[i]; }
      if (method === 'PUT') { arr[i] = { ...arr[i], ...(wrap ? body[wrap] : body), id: arr[i].id }; return arr[i]; }
    };
    if (route === '/device/brightness') return doc('brightness');
    if (route === '/device/screen') return doc('screen');
    if (route === '/ai-language') return method === 'GET' ? db.lang : (db.lang = { ...db.lang, ai_language: body.ai_language });
    if (route === '/ai/backend') return db.backend;
    if (route === '/ai/providers/catalog') return db.catalog;
    if (route === '/ai/about-me') return doc('about', 'about_me');
    if (route === '/ai/system-prompt') return doc('prompt');
    if (route === '/proactive/config') return doc('proactive', 'config');
    if (route === '/light-master-switch') return doc('master');
    if (route === '/light-projects/applied') return db.applied;
    if (route === '/light-projects/preview' || route === '/light-projects/preview/stop') return { ok: true };
    if (route === '/ai/capability-routes') return db.routes;
    if (route.startsWith('/ai/capability-routes/')) { const cap = route.split('/').pop(); const r = db.routes.find(x => x.capability === cap); Object.assign(r, body); return r; }
    if (route === '/tool-integrations') return db.integrations;
    if (route.startsWith('/memory/cards')) return { cards: MEMORIES(), total: 5, page: 1, page_size: 20, total_pages: 1 };
    return list('profiles', null, '/ai/provider-profiles') ?? list('alarms', 'alarm', '/alarm(?:/list)?') ?? list('memos', 'memo', '/memos') ?? list('lights', 'project', '/light-projects');
  }

  get(p) { return this.request('GET', p); }

  async getBinary(p) {
    if (p.includes('/outfit/thumbnail') && /cloth_number=1\b/.test(p) && this.portrait) return fs.readFileSync(this.portrait);
    throw Object.assign(new Error('404'), { status: 404 });
  }

  postForm() { throw Object.assign(new Error(t('Mode démo : cette action n’est pas disponible.')), { code: 'DEMO' }); }
}

// Prépare le dossier de démo : modèle Lilya (dossier extrait du zip CODE27) et réglages.
export function prepareDemoHome(home, lilyaDir) {
  const vrm = fs.readdirSync(lilyaDir).find(f => /\.vrm$/i.test(f));
  if (!vrm) throw new Error(`aucun VRM dans ${lilyaDir}`);
  const dir = path.join(home, 'models', 'slot1-cloth1', 'files');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, 'Lilya.vrm');
  if (!fs.existsSync(target)) fs.copyFileSync(path.join(lilyaDir, vrm), target);
  const cover = ['cover_cropped.jpg', 'cover.png'].map(f => path.join(lilyaDir, f)).find(f => fs.existsSync(f));
  const portrait = cover ? path.join(dir, `portrait${path.extname(cover)}`) : null;
  if (cover && !fs.existsSync(portrait)) fs.copyFileSync(cover, portrait);
  const meta = { slot: 1, cloth: 1, character: 'Lilya', outfit: 'Lilya', vrm: target, portrait, exportedAt: Date.now(), filename: 'Lilya.vrm', binding: 'Lilya.vrm' };
  fs.writeFileSync(path.join(home, 'models', 'slot1-cloth1', 'meta.json'), JSON.stringify(meta, null, 2));
  return { meta, portrait };
}
