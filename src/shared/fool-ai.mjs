// Adversaire du Jeu du Fou. Il ne reçoit que viewFor() : il ne voit ni ta main, ni tes
// cartes posées de dos, ni les cartes du centre encore cachées.
import { RULES, PERKS, score, cardEffect, isJoker, shuffle } from './fool-game.mjs';

const logistic = x => 1 / (1 + Math.exp(-x));

// En points, par carte que l'adversaire peut encore poser : gain moyen et incertitude
// (réglés sur des parties entre IA).
export const TUNE = { uplift: 18, scale: 5, spread: 6 };

// Cartes que chacun peut encore poser, ce round compris.
const placesLeft = round => RULES.places.slice(round - 1).reduce((a, b) => a + b, 0);

const worth = c => (isJoker(c) ? 99 : c.v);

function subsets(cards, max) {
  const out = [{ mask: 0, cards: [] }];
  cards.forEach((c, i) => { for (let k = out.length - 1; k >= 0; k--) if (out[k].cards.length < max) out.push({ mask: out[k].mask | (1 << i), cards: [...out[k].cards, c] }); });
  return out;
}

// Meilleure répartition des cartes en main sur les trois groupes, pour gagner deux groupes.
export function planCards(view, { hand = view.me.hand } = {}) {
  // Très grande main (Doigts agiles cumulés) : la recherche se limite aux 22 plus fortes.
  if (hand.length > 22) hand = [...hand].sort((a, b) => worth(b) - worth(a)).slice(0, 22);
  const left = placesLeft(view.round);
  const budget = left - view.me.pending.length;
  // Ce que coûte (ou rapporte) chaque carte posée, en PV.
  const hurtMe = view.me.hp < RULES.hp ? 1 : 0; // se soigner ne sert à rien à 100 PV
  const costs = new Map(hand.map(c => [c.id, (cardEffect(view.opp.perks, 'curse', c) - cardEffect(view.me.perks, 'strike', c) - hurtMe * cardEffect(view.me.perks, 'heal', c)) * 0.012]));
  const mineBonus = PERKS.bonus.value(view.me.perks.bonus), oppBonus = PERKS.bonus.value(view.opp.perks.bonus);
  const options = view.groups.map((g, gi) => {
    const mine = [...g.mine, ...view.me.pending.filter(x => x.group === gi).map(x => x.card)];
    const slots = RULES.maxAdded - mine.length;
    // L'adversaire renforcera encore ce groupe : en moyenne un tiers de ses cartes à venir.
    const more = Math.min(RULES.maxAdded - g.theirs.length, left / 3);
    const target = score(g.center, g.theirs, oppBonus).total + more * TUNE.uplift;
    const scale = TUNE.scale + more * TUNE.spread;
    const bySize = [];
    for (const sub of subsets(hand, Math.min(slots, budget))) {
      const e = score(g.center, [...mine, ...sub.cards], mineBonus);
      const p = logistic((e.total - target) / scale);
      const cost = sub.cards.reduce((n, c) => n + costs.get(c.id), 0);
      (bySize[sub.cards.length] ??= []).push({ ...sub, p, cost, rank: e.rank, value: p - cost });
    }
    return bySize.flatMap(l => l.sort((a, b) => b.value - a.value).slice(0, 14));
  });
  let best = null;
  for (const a of options[0]) for (const b of options[1]) {
    if (a.mask & b.mask || a.cards.length + b.cards.length > budget) continue;
    for (const c of options[2]) {
      if ((a.mask | b.mask) & c.mask || a.cards.length + b.cards.length + c.cards.length > budget) continue;
      const win = a.p * b.p + a.p * c.p + b.p * c.p - 2 * a.p * b.p * c.p;
      const dmg = (a.p * RULES.damage[a.rank] + b.p * RULES.damage[b.rank] + c.p * RULES.damage[c.rank]) * 0.004;
      const value = win + dmg - a.cost - b.cost - c.cost;
      if (!best || value > best.value) best = { value, groups: [a, b, c] };
    }
  }
  return best;
}

// Niveaux. see : nombre de cartes de sa main prises en compte à chaque round (au hasard).
// 'hard' calcule la meilleure répartition de toute sa main ; les deux autres sont réglés
// sur des parties simulées contre un joueur ordinaire (HANDOFF.md).
export const LEVELS = { easy: { see: 5 }, normal: { see: 8 }, hard: { see: Infinity } };

// Cartes à poser ce round : [{ id, group }].
export function chooseCards(view, { level = 'normal', rng = Math.random } = {}) {
  const { see } = LEVELS[level] ?? LEVELS.normal;
  const hand = see < view.me.hand.length ? shuffle(view.me.hand, rng).slice(0, see) : view.me.hand;
  const plan = planCards(view, { hand });
  const n = view.placeMax - view.me.pending.length;
  // Cartes sûres d'abord : paires et brelans du groupe le plus solide, groupes déjà révélés en priorité.
  const order = plan.groups.flatMap((g, group) => g.cards.map(card => ({
    id: card.id, group,
    w: (view.groups[group].open ? 1 : 0) + g.p + (g.cards.some(c => c !== card && c.v === card.v) || view.groups[group].center.some(c => c.v === card.v) ? 0.5 : 0),
  }))).sort((a, b) => b.w - a.w);
  return order.slice(0, n).map(({ id, group }) => ({ id, group }));
}

// « Main leste » : retire ce qui aide le plus l'adversaire (paires, puis grosses cartes).
export function chooseSabotage(view) {
  const cards = view.opp.shown ?? [];
  const w = c => isJoker(c) ? 999 : cards.filter(x => x.v === c.v).length * 20 + cards.filter(x => x.s === c.s).length * 2 + c.v;
  return [...cards].sort((a, b) => w(b) - w(a)).slice(0, view.me.sabotage).map(c => c.id);
}

// Intérêt de chaque faculté (d'après des parties simulées), avec un peu de hasard.
const PERK_WEIGHT = { joker: 1.6, spade: 1.2, heart: 1.2, diamond: 1.2, club: 1.2, red: 1.15, black: 1.15, faces: 1.2, sevens: 1.15, balm: 1.1, sabotage: 1.2, spadeHit: 1.15, heartHit: 1.15, diamondHit: 1.15, clubHit: 1.15 };
export function chooseFaculty(view, { rng = Math.random } = {}) {
  const { hp } = view.me;
  const w = id => {
    if (id === 'potion') return hp > RULES.hp - RULES.potion ? 0 : hp < 40 ? 1.7 : 0.9; // jamais gaspillée
    if (id === 'shield') return hp < 40 ? 1.5 : 0.8;
    if (id === 'double') return view.opp.hp < 50 ? 1.4 : 0.9;
    return PERK_WEIGHT[id] ?? 0.9;
  };
  return view.me.offers.map(id => [id, w(id) + rng() * 0.6]).sort((a, b) => b[1] - a[1])[0][0];
}
