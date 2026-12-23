// Remerciements du stream : type d'événement, seuil, action, regroupement des
// rafales et limite des interruptions (Réglages › Streaming › Remerciements).

// [clé, seuil par défaut, action par défaut, geste (émotion), phrase par défaut]
export const EVENT_DEFAULTS = {
  sub: { min: 1, action: 'free', gesture: 'joy', phrase: 'Merci {user} pour l’abonnement !' },
  resub: { min: 6, action: 'sentence', gesture: 'proud', phrase: '{user}, {count} mois avec nous, merci !' },
  giftsub: { min: 5, action: 'interrupt', gesture: 'excited', phrase: 'Waouh, {user} offre {count} abonnements ! Merci !' },
  bits: { min: 500, action: 'sentence', gesture: 'joy', phrase: 'Merci {user} pour les {count} bits !' },
  donation: { min: 10, action: 'interrupt', gesture: 'excited', phrase: 'Merci énormément {user} pour ton don de {amount} !' },
  superchat: { min: 5, action: 'sentence', gesture: 'joy', phrase: 'Merci {user} pour le Super Chat !' },
  member: { min: 1, action: 'free', gesture: 'joy', phrase: 'Bienvenue parmi les membres, {user} !' },
  tiktokgift: { min: 100, action: 'free', gesture: 'shy', phrase: 'Merci {user} pour le cadeau !' },
  raid: { min: 10, action: 'interrupt', gesture: 'excited', phrase: 'Un raid de {user} avec {count} personnes ! Bienvenue à tous !' },
  follow: { min: 0, action: 'ignore', gesture: 'joy', phrase: 'Merci pour le follow, {user} !' },
};

// Message Twitch (twitch.mjs) → clé d'événement, ou null.
export function eventKey(item) {
  if (item.kind === 'event') return { sub: 'sub', resub: 'resub', subgift: 'giftsub', submysterygift: 'giftsub', raid: 'raid', superchat: 'superchat', member: 'member', tiktokgift: 'tiktokgift', donation: 'donation' }[item.event] ?? null;
  if (item.kind === 'msg' && item.bits > 0) return 'bits';
  return null;
}
const countOf = (key, item) => key === 'bits' ? item.bits : item.count ?? 1;

export function ruleFor(key, rules = {}) {
  const d = EVENT_DEFAULTS[key] ?? EVENT_DEFAULTS.sub;
  return { on: d.action !== 'ignore', min: d.min, action: d.action, gesture: d.gesture, phrase: '', ...rules[key] };
}

// Renvoie { key, count, rule } si l'événement mérite un remerciement, sinon null.
export function judge(item, rules) {
  const key = eventKey(item);
  if (!key) return null;
  const rule = ruleFor(key, rules);
  const count = countOf(key, item);
  if (!rule.on || rule.action === 'ignore') return null;
  if (key !== 'sub' && key !== 'member' && count < (rule.min ?? 0)) return null;
  return { key, count, rule };
}

export function fillPhrase(template, { user = '', count = '', amount = '' } = {}) {
  return String(template).replaceAll('{user}', user).replaceAll('{count}', String(count)).replaceAll('{amount}', String(amount));
}

// Regroupe les événements d'une même personne et d'un même type pendant `windowMs`.
export class Grouper {
  constructor(windowMs, onFlush) { this.windowMs = windowMs; this.onFlush = onFlush; this.groups = new Map(); }
  add(ev) {
    const k = `${ev.key}|${ev.login ?? ev.user}`;
    const g = this.groups.get(k);
    if (g && ev.key !== 'raid') { g.count += ev.count; g.messages.push(...(ev.said ? [ev.said] : [])); return; }
    const group = { ...ev, messages: ev.said ? [ev.said] : [] };
    this.groups.set(k, group);
    group.timer = setTimeout(() => { this.groups.delete(k); this.onFlush(group); }, this.windowMs);
  }
  clear() { for (const g of this.groups.values()) clearTimeout(g.timer); this.groups.clear(); }
}

// Au plus une interruption toutes les `everyMs` (0 = sans limite) ; au-delà, l'action
// « interrompre » devient « au prochain moment libre ».
export class InterruptLimiter {
  constructor() { this.last = 0; }
  action(wanted, everyMs, now = Date.now()) {
    if (wanted !== 'interrupt') return wanted;
    if (everyMs && now - this.last < everyMs) return 'free';
    this.last = now;
    return 'interrupt';
  }
}
