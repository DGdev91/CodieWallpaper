// The Fool's game (prototype): poker rethought, as a duel. Rules and state of the
// game, without interface nor network (tested by test/fool-game.test.mjs).
//
// A match = 4 rounds. In the centre, 3 groups of two cards, one from each player,
// hidden at first and common to both, as in poker. Each one places up to 4 cards on
// their side; their combination is made with those of the centre.
// The group goes to whoever has the most points (cards + combination).
// Winning the match = winning more groups than the other; the loser loses HP according
// to the winning combinations. Between two matches, each chooses an ability, and
// abilities accumulate.
//
// All the numbers to tune are in RULES.

export const RULES = {
  hp: 100,
  jokers: 2,           // jokers in each deck (never in the centre, never trapped)
  hand: 6,             // cards drawn at the start of the match
  groups: 3,
  maxAdded: 4,         // cards added at most per group and per player
  draws: [6, 2, 2, 2], // possible draws per round; the unused ones are added to the next round
  places: [2, 2, 2, 3], // cards to place at most per round
  // Damage points of a won group, according to its combination (see HANDS).
  damage: [2, 4, 6, 8, 11, 12, 14, 18, 25, 30],
  // Points of each combination, added to those of the cards. Taken from the original
  // game, except the straight and straight flush, whose value was not found.
  points: [0, 15, 30, 30, 50, 60, 80, 80, 110, 180],
  aids: { copy: 1, suit: 2, step: 1 }, // player aids, per match (see useAid)
  rare: 0.12,          // chance that a rare ability replaces one of the three offered
  spade: 5,            // HP lost per card of the cursed type (spade, heart, diamond or club)
  color: 2,            // … per red or black card (twice as frequent)
  faces: 5,            // … per jack, queen or king
  strike: 3,           // HP lost by the opponent for each of your cards of the right type
  sevens: 7,           // HP lost by the opponent for each of your 7s
  balm: 3,             // HP restored per heart placed
  aces: 8,             // HP restored per ace placed
  rest: 6,             // HP restored at the start of each match
  potion: 25,          // HP restored once, right away
  pairs: 6,            // extra damage: pair, two pair
  runs: 8,             // extra damage: straight, flush, straight flush
  grudge: 8,           // HP lost by the winner of the match
  quick: 2,            // extra draws in the first round
  double: 2,           // multiplier, one match only
  shield: 0.6,         // share of damage avoided, one match only
  drain: 0.15,         // share of damage dealt given back as HP (rounded up)
  bonus: 8,            // points added in each group
  mill: 5,             // cards of the opposing deck sent to the discard pile each round
  sabotage: 2,         // cards of the opposing hand discarded at the start of the match
  minDeck: 21,         // below this number of cards at the start of a match, the discard pile is reshuffled
  offers: 3,           // abilities offered between two matches
};

export const HANDS = ['Carte haute', 'Paire', 'Double paire', 'Brelan', 'Suite', 'Flush', 'Full', 'Carré', 'Quinte flush', 'Cinq identiques'];
// Abilities. kind: family (the three offered come from different families);
// once: only for the next match, then disappears; now: immediate effect.
//   curse(card): opponent cards that cost them HP
//   strike(card): your cards that cost them HP; heal(card): your cards that heal you
//   power(rank)  : winning combinations that deal more damage
const times = n => k => n * k;
export const PERKS = {
  // Types, colours, numbers
  spade: { kind: 'curse', name: 'Pique maudit', text: 'Chaque pique posé par l’adversaire lui coûte {n} PV.', value: times(RULES.spade), curse: c => c.s === 'S' },
  heart: { kind: 'curse', name: 'Cœur brisé', text: 'Chaque cœur posé par l’adversaire lui coûte {n} PV.', value: times(RULES.spade), curse: c => c.s === 'H' },
  diamond: { kind: 'curse', name: 'Carreau fêlé', text: 'Chaque carreau posé par l’adversaire lui coûte {n} PV.', value: times(RULES.spade), curse: c => c.s === 'D' },
  club: { kind: 'curse', name: 'Trèfle fané', text: 'Chaque trèfle posé par l’adversaire lui coûte {n} PV.', value: times(RULES.spade), curse: c => c.s === 'C' },
  red: { kind: 'curse', name: 'Rouge sang', text: 'Chaque carte rouge posée par l’adversaire lui coûte {n} PV.', value: times(RULES.color), curse: c => 'HD'.includes(c.s) },
  black: { kind: 'curse', name: 'Encre noire', text: 'Chaque carte noire posée par l’adversaire lui coûte {n} PV.', value: times(RULES.color), curse: c => 'SC'.includes(c.s) },
  faces: { kind: 'curse', name: 'Régicide', text: 'Chaque valet, dame ou roi posé par l’adversaire lui coûte {n} PV.', value: times(RULES.faces), curse: c => c.v >= 11 && c.v <= 13 },
  // Attacks: your cards hurt the opponent as soon as they are revealed
  spadeHit: { kind: 'strike', name: 'Lame de pique', text: 'Chaque pique que tu poses coûte {n} PV à l’adversaire.', value: times(RULES.strike), strike: c => c.s === 'S' },
  heartHit: { kind: 'strike', name: 'Crève-cœur', text: 'Chaque cœur que tu poses coûte {n} PV à l’adversaire.', value: times(RULES.strike), strike: c => c.s === 'H' },
  diamondHit: { kind: 'strike', name: 'Éclat de carreau', text: 'Chaque carreau que tu poses coûte {n} PV à l’adversaire.', value: times(RULES.strike), strike: c => c.s === 'D' },
  clubHit: { kind: 'strike', name: 'Coup de trèfle', text: 'Chaque trèfle que tu poses coûte {n} PV à l’adversaire.', value: times(RULES.strike), strike: c => c.s === 'C' },
  sevens: { kind: 'strike', name: 'Sept de malheur', text: 'Chaque 7 que tu poses coûte {n} PV à l’adversaire.', value: times(RULES.sevens), strike: c => c.v === 7 },
  // Heals
  drain: { kind: 'heal', name: 'Sangsue', text: 'Tu récupères {n} % des dégâts que tu infliges.', value: k => Math.round(RULES.drain * 100 * k) },
  balm: { kind: 'heal', name: 'Baume au cœur', text: 'Chaque cœur que tu poses te rend {n} PV.', value: times(RULES.balm), heal: c => c.s === 'H' },
  aces: { kind: 'heal', name: 'As dans la manche', text: 'Chaque as que tu poses te rend {n} PV.', value: times(RULES.aces), heal: c => c.v === 14 },
  rest: { kind: 'heal', name: 'Convalescence', text: 'Tu récupères {n} PV au début de chaque manche.', value: times(RULES.rest) },
  potion: { kind: 'heal', now: true, name: 'Potion', text: 'Tu récupères {n} PV tout de suite.', value: times(RULES.potion) },
  // Strength
  bonus: { kind: 'power', name: 'Dés pipés', text: '+{n} points dans chaque groupe.', value: times(RULES.bonus) },
  pairs: { kind: 'power', name: 'Coup de paire', text: 'Tes groupes gagnés avec une paire ou une double paire font {n} dégâts de plus.', value: times(RULES.pairs), power: r => r === 1 || r === 2 },
  runs: { kind: 'power', name: 'Grand style', text: 'Tes groupes gagnés avec une suite ou un flush font {n} dégâts de plus.', value: times(RULES.runs), power: r => r === 4 || r === 5 || r === 8 },
  grudge: { kind: 'power', name: 'Rancune', text: 'Quand tu perds une manche, l’adversaire perd aussi {n} PV.', value: times(RULES.grudge) },
  // Tricks
  mill: { kind: 'trick', name: 'Vent mauvais', text: 'À chaque round, {n} cartes du deck adverse partent à la défausse.', value: times(RULES.mill) },
  sabotage: { kind: 'trick', name: 'Main leste', text: 'Au début de la manche, tu défausses {n} cartes de la main adverse.', value: times(RULES.sabotage) },
  quick: { kind: 'trick', name: 'Doigts agiles', text: 'Tu peux piocher {n} cartes de plus au premier round.', value: times(RULES.quick) },
  // Rare: outside the families, see offer()
  joker: { kind: 'rare', rare: true, name: 'Carte du Fou', text: 'Jokers ajoutés à ton deck : {n}.', value: times(1) },
  // One match only
  double: { kind: 'once', once: true, name: 'Quitte ou double', text: 'Si tu gagnes la prochaine manche, tes dégâts sont multipliés par {n}.', value: () => RULES.double },
  shield: { kind: 'once', once: true, name: 'Bouclier', text: 'Si tu perds la prochaine manche, tu subis {n} % de dégâts en moins.', value: () => Math.round(RULES.shield * 100) },
};
export const PERK_IDS = Object.keys(PERKS);
export const SUITS = ['S', 'H', 'D', 'C'];

// ---- Reproducible randomness ---------------------------------------------------------------
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const jokers = (extra = 0) => Array.from({ length: RULES.jokers + extra }, (_, i) => ({ id: `J${i + 1}`, s: 'J', v: 0 }));
export const fullDeck = () => SUITS.flatMap(s => Array.from({ length: 13 }, (_, i) => ({ id: `${s}${i + 2}`, s, v: i + 2 })));

// ---- Combinations -------------------------------------------------------------------------
// Poker combination among the given cards (2 in the centre, 4 of one's own at most).
// An incomplete hand already counts its pair, three of a kind… Jack 11, queen 12,
// king 13, ace 14 (or 1 in the A-2-3-4-5 straight). A joker replaces any card; a
// universal card (s = 'W', see useAid) keeps its value and counts in all four types.
export const isJoker = c => c.s === 'J';
const RUNS = Array.from({ length: 10 }, (_, i) => 31 << (i + 1)); // ace-5 … 10-ace, one bit per value
const bit = v => (v === 14 ? (1 << 14) | 2 : 1 << v);
const bits = x => { let n = 0; for (; x; x &= x - 1) n++; return n; };
const nearRun = mask => { let best = 0; for (const r of RUNS) { const n = bits(mask & r); if (n > best) best = n; } return best; };
export function evaluate(cards) {
  const count = new Uint8Array(15), inSuit = [0, 0, 0, 0], maskOf = [0, 0, 0, 0];
  let jokers = 0, mask = 0, a = 0, b = 0;
  for (const c of cards) {
    if (isJoker(c)) { jokers++; continue; }
    count[c.v]++; mask |= bit(c.v);
    for (let k = 0; k < 4; k++) if (c.s === 'W' || c.s === SUITS[k]) { inSuit[k]++; maskOf[k] |= bit(c.v); }
  }
  for (const n of count) { if (n > a) { b = a; a = n; } else if (n > b) b = n; }
  if (a + jokers >= 5) return 9;
  const five = cards.length >= 5; // straight and flush require five cards
  if (five && maskOf.some(m => nearRun(m) + jokers >= 5)) return 8;
  if (a + jokers >= 4) return 7;
  if (Math.max(0, 3 - a) + Math.max(0, 2 - b) <= jokers) return 6;
  if (five && inSuit.some(n => n + jokers >= 5)) return 5;
  if (five && nearRun(mask) + jokers >= 5) return 4;
  if (a + jokers >= 3) return 3;
  if (a + jokers < 2) return 0;
  return a === 2 && b === 2 ? 2 : 1;
}
// Points of a card: its value, 10 for a face card, 11 for an ace.
export const cardPoints = c => (c.v === 14 ? 11 : Math.min(c.v, 10));
// Card that each joker becomes: the one that brings the most points.
export function resolveJokers(center, own) {
  const all = [...center, ...own], as = new Map();
  const suits = all.length >= 5 ? SUITS : SUITS.slice(0, 1); // the type only matters from five cards
  all.forEach((c, i) => {
    if (!isJoker(c)) return;
    let best = -1;
    for (let v = 14; v >= 2; v--) for (const s of suits) {
      const x = all[i] = { id: c.id, s, v }, rank = evaluate(all);
      const n = RULES.points[rank] + cardPoints(x) + rank / 100; // with equal points, the strongest combination
      if (n > best) { best = n; as.set(c.id, x); }
    }
    all[i] = as.get(c.id);
  });
  return as;
}
// Points of a player on a group: all their cards and those of the centre, plus the
// combination bonus.
export function score(center, own, bonus = 0) {
  let all = [...center, ...own];
  if (all.some(isJoker)) { const as = resolveJokers(center, own); all = all.map(c => (isJoker(c) ? as.get(c.id) : c)); }
  const rank = evaluate(all);
  return { rank, total: all.reduce((n, c) => n + cardPoints(c), RULES.points[rank] + bonus) };
}
// The most points wins. 1, -1 or 0.
export function compare(a, b) { return Math.sign(a.total - b.total); }

// ---- Game ----------------------------------------------------------------------------------
const newPlayer = () => ({ hp: RULES.hp, perks: Object.fromEntries(PERK_IDS.map(k => [k, 0])), deck: [], hand: [], discard: [], pending: [], drawsLeft: 0, ready: false, sabotage: 0, offers: [], pick: null });

// phase: sabotage → play → reveal (×3) → play → score → perk → … → over
export function createMatch({ seed = Math.floor(Math.random() * 2 ** 32) } = {}) {
  const s = { rng: makeRng(seed), manche: 0, round: 0, phase: 'start', groups: [], players: [newPlayer(), newPlayer()], report: null, winner: null };
  startManche(s);
  return s;
}

const heal = (p, n) => { const h = p.hp > 0 ? Math.min(RULES.hp - p.hp, n) : 0; p.hp += h; return h; };

function startManche(s) {
  s.manche++;
  s.round = 0;
  s.report = null;
  s.groups = Array.from({ length: RULES.groups }, () => ({ open: false, sides: [null, null] }));
  s.players.forEach((p, i) => {
    // Each one reshuffles their deck. What "Ill wind" discarded stays out, until the
    // deck is too small for a match.
    let out = new Set(p.discard.map(c => c.id));
    const pack = jokers(PERKS.joker.value(p.perks.joker));
    if (52 + pack.length - out.size < RULES.minDeck) { out = new Set(); p.discard = []; }
    const inDeck = list => list.filter(c => !out.has(c.id));
    p.deck = shuffle(inDeck(fullDeck()), s.rng);
    for (const g of s.groups) g.sides[i] = { base: p.deck.pop(), cards: [] };
    p.deck = shuffle([...p.deck, ...inDeck(pack)], s.rng); // after the centre: a common joker would be of no use to anyone
    p.hand = p.deck.splice(-RULES.hand);
    p.aids = { ...RULES.aids };
    heal(p, PERKS.rest.value(p.perks.rest));
    Object.assign(p, { pending: [], drawsLeft: PERKS.quick.value(p.perks.quick), ready: false, pick: null, offers: [] });
  });
  s.players.forEach((p, i) => { p.sabotage = Math.min(PERKS.sabotage.value(p.perks.sabotage), s.players[1 - i].hand.length); });
  if (s.players.some(p => p.sabotage)) s.phase = 'sabotage'; else openRound(s);
}

function openRound(s) {
  const r = s.round++;
  if (s.groups[r]) s.groups[r].open = true;
  s.players.forEach((p, i) => {
    const n = PERKS.mill.value(s.players[1 - i].perks.mill);
    if (n) p.discard.push(...p.deck.splice(-n));
    p.drawsLeft += RULES.draws[r];
    p.ready = false;
  });
  s.phase = 'play';
}

const fail = msg => { throw new Error(msg); };
const playing = (s, p) => { if (s.phase !== 'play' || s.players[p].ready) fail('Ce n’est pas le moment de jouer.'); return s.players[p]; };
export const placeMax = s => RULES.places[s.round - 1] ?? 0;

export function draw(s, p) {
  const me = playing(s, p);
  if (!me.drawsLeft) fail('Plus de pioche possible à ce round.');
  if (!me.deck.length) fail('Ton deck est vide.');
  me.drawsLeft--;
  const c = me.deck.pop();
  me.hand.push(c);
  return c;
}
export function place(s, p, cardId, group) {
  const me = playing(s, p);
  const i = me.hand.findIndex(c => c.id === cardId);
  if (i < 0 || !s.groups[group]) fail('Carte ou groupe inconnu.');
  if (me.pending.length >= placeMax(s)) fail('Tu as déjà posé toutes tes cartes pour ce round.');
  if (s.groups[group].sides[p].cards.length + me.pending.filter(x => x.group === group).length >= RULES.maxAdded) fail('Ce groupe est plein.');
  me.pending.push({ card: me.hand.splice(i, 1)[0], group });
}
export function takeBack(s, p, cardId) {
  const me = playing(s, p);
  const i = me.pending.findIndex(x => x.card.id === cardId);
  if (i < 0) fail('Carte ou groupe inconnu.');
  me.hand.push(me.pending.splice(i, 1)[0].card);
}
// Aids, on a card of one's hand. Created cards only last the match.
//   copy: a copy of the card; suit: the card counts in all types;
//   step: the cards of value just above and just below (after the ace, the 2).
export function useAid(s, p, kind, cardId) {
  const me = playing(s, p), i = me.hand.findIndex(c => c.id === cardId), c = me.hand[i];
  if (!c || !Object.hasOwn(me.aids, kind)) fail('Carte ou groupe inconnu.');
  if (!me.aids[kind]) fail('Cette aide est épuisée pour cette manche.');
  if (isJoker(c) || (kind === 'suit' && c.s === 'W')) fail('Cette aide ne sert à rien sur cette carte.');
  me.aids[kind]--;
  if (kind === 'suit') { me.hand[i] = { ...c, s: 'W' }; return [me.hand[i]]; }
  const made = kind === 'copy' ? [{ ...c, id: `${c.id}x` }]
    : [c.v === 14 ? 2 : c.v + 1, c.v === 2 ? 14 : c.v - 1].map((v, k) => ({ id: `${c.id}${k ? 'd' : 'u'}`, s: c.s, v }));
  me.hand.push(...made);
  return made;
}
export function sabotage(s, p, ids) {
  const me = s.players[p], opp = s.players[1 - p];
  if (s.phase !== 'sabotage' || !me.sabotage) fail('Ce n’est pas le moment de jouer.');
  const set = new Set(ids);
  if (set.size !== me.sabotage || ![...set].every(id => opp.hand.some(c => c.id === id))) fail('Choisis le bon nombre de cartes.');
  // Discarded for this match only: they come back at the next shuffle.
  opp.hand = opp.hand.filter(c => !set.has(c.id));
  me.sabotage = 0;
  if (!s.players.some(x => x.sabotage)) openRound(s);
}
export function validate(s, p) {
  playing(s, p).ready = true;
  if (s.players.every(x => x.ready)) resolveRound(s);
}

const centerOf = g => g.sides.map(x => x.base);

function hurt(s, i, n) {
  const p = s.players[i], o = s.players[1 - i];
  p.hp = Math.max(0, p.hp - n);
  // Leech: a share of what the opponent just lost.
  return n ? heal(o, Math.ceil(n * RULES.drain * o.perks.drain)) : 0;
}

// Total effect of a placed card, according to abilities (effect: curse, strike or heal).
export const cardEffect = (perks, effect, c) => PERK_IDS.reduce((n, id) => n + (perks[id] && PERKS[id][effect]?.(c) ? PERKS[id].value(perks[id]) : 0), 0);

function resolveRound(s) {
  const lost = [0, 0], cure = [0, 0], healed = [0, 0];
  s.players.forEach((p, i) => {
    for (const { card, group } of p.pending) {
      s.groups[group].sides[i].cards.push(card);
      lost[i] += cardEffect(s.players[1 - i].perks, 'curse', card);
      lost[1 - i] += cardEffect(p.perks, 'strike', card);
      cure[i] += cardEffect(p.perks, 'heal', card);
    }
    p.pending = [];
  });
  // Both losses count at the same time: they are applied before checking HP.
  lost.forEach((n, i) => { if (n) healed[1 - i] += hurt(s, i, n); });
  cure.forEach((n, i) => { healed[i] += heal(s.players[i], n); });
  s.report = { round: s.round, lost, healed, final: null };
  if (s.players.some(p => p.hp <= 0)) return finish(s);
  if (s.round < RULES.places.length) { s.phase = 'reveal'; return; }
  const final = settle(s);
  s.report.final = final;
  if (final.winner !== null) {
    healed[final.winner] += hurt(s, 1 - final.winner, final.damage);
    // Grudge: only if the loser is still standing.
    if (final.grudge && s.players[1 - final.winner].hp > 0) healed[1 - final.winner] += hurt(s, final.winner, final.grudge);
  }
  if (s.players.some(p => p.hp <= 0)) return finish(s);
  s.phase = 'score';
}

// Result of the match: groups won, winner, damage.
export const settle = s => outcome(s.groups.map(g => ({ center: centerOf(g), own: g.sides.map(x => x.cards) })), s.players.map(p => p.perks));
// tables: [{ center, own: [cards of player 0, of player 1] }]; perks: abilities of each.
function outcome(tables, perks) {
  const groups = tables.map(({ center, own }) => {
    const scores = own.map((cards, i) => score(center, cards, PERKS.bonus.value(perks[i].bonus)));
    const c = compare(scores[0], scores[1]);
    return { scores, winner: c > 0 ? 0 : c < 0 ? 1 : null };
  });
  const won = [0, 1].map(i => groups.filter(g => g.winner === i).length);
  // As many groups each: the total points decides.
  const total = [0, 1].map(i => groups.reduce((n, g) => n + g.scores[i].total, 0));
  const d = Math.sign(won[0] - won[1]) || Math.sign(total[0] - total[1]);
  const winner = d > 0 ? 0 : d < 0 ? 1 : null;
  let damage = 0, doubled = false, shielded = false, grudge = 0;
  if (winner !== null) {
    const win = perks[winner], lose = perks[1 - winner];
    for (const g of groups) if (g.winner === winner) {
      const r = g.scores[winner].rank;
      damage += RULES.damage[r] + PERK_IDS.reduce((n, id) => n + (win[id] && PERKS[id].power?.(r) ? PERKS[id].value(win[id]) : 0), 0);
    }
    if (win.double) { doubled = true; damage *= RULES.double; }
    if (lose.shield) { shielded = true; damage = Math.ceil(damage * (1 - RULES.shield)); }
    grudge = PERKS.grudge.value(lose.grudge);
  }
  return { groups, won, total, winner, damage, doubled, shielded, grudge };
}

function finish(s) {
  const [a, b] = s.players;
  s.winner = a.hp === b.hp ? null : a.hp > b.hp ? 0 : 1;
  s.phase = 'over';
}

// What follows a reveal or a count.
export function next(s) {
  if (s.phase === 'reveal') return openRound(s);
  if (s.phase !== 'score') fail('Ce n’est pas le moment de jouer.');
  for (const p of s.players) {
    // Single-match abilities are destroyed, whether they were used or not.
    for (const id of PERK_IDS) if (PERKS[id].once) p.perks[id] = 0;
    p.offers = offer(s.rng);
  }
  s.phase = 'perk';
}
// Three different families, then a random ability in each.
export function offer(rng) {
  const common = PERK_IDS.filter(id => !PERKS[id].rare);
  const kinds = shuffle([...new Set(common.map(id => PERKS[id].kind))], rng).slice(0, RULES.offers);
  const out = kinds.map(k => shuffle(common.filter(id => PERKS[id].kind === k), rng)[0]);
  if (rng() < RULES.rare) out[Math.floor(rng() * out.length)] = shuffle(PERK_IDS.filter(id => PERKS[id].rare), rng)[0];
  return out;
}
export function choosePerk(s, p, id) {
  const me = s.players[p];
  if (s.phase !== 'perk' || me.pick || !me.offers.includes(id)) fail('Ce n’est pas le moment de jouer.');
  me.pick = id;
  if (s.players.every(x => x.pick)) {
    for (const x of s.players) { if (PERKS[x.pick].now) heal(x, PERKS[x.pick].value(1)); else x.perks[x.pick]++; }
    startManche(s);
  }
}

// What a player is allowed to see: never the hand, the deck, the other's face-down
// cards, nor the still hidden centre cards (not even their own).
export function viewFor(s, p) {
  const me = s.players[p], opp = s.players[1 - p];
  return {
    manche: s.manche, round: s.round, phase: s.phase, placeMax: placeMax(s),
    me: { hp: me.hp, perks: { ...me.perks }, hand: [...me.hand], pending: me.pending.map(x => ({ ...x })), drawsLeft: me.drawsLeft, deck: me.deck.length, discard: me.discard.length, ready: me.ready, sabotage: me.sabotage, aids: { ...me.aids }, offers: [...me.offers] },
    // pending: groups where they placed face-down cards (never which ones).
    opp: { hp: opp.hp, perks: { ...opp.perks }, hand: opp.hand.length, pending: opp.pending.map(x => x.group), deck: opp.deck.length, discard: opp.discard.length, ready: opp.ready,
      // "Sleight of hand" shows the opposing hand while choosing.
      shown: s.phase === 'sabotage' && me.sabotage ? [...opp.hand] : null },
    groups: s.groups.map(g => ({ open: g.open, center: g.open ? [g.sides[1 - p].base, g.sides[p].base] : [], mine: [...g.sides[p].cards], theirs: [...g.sides[1 - p].cards] })),
  };
}

// Who has the advantage now, according to what the player sees (0 = them,
// 1 = the opponent, null = tie). Their cards placed this round count; the opponent's
// still face-down ones are only counted. A group with a hidden centre is not judged.
export function standing(v) {
  const own = i => [...v.groups[i].mine, ...v.me.pending.filter(x => x.group === i).map(x => x.card)];
  const open = v.groups.map((g, i) => i).filter(i => v.groups[i].open);
  const r = outcome(open.map(i => ({ center: v.groups[i].center, own: [own(i), v.groups[i].theirs] })), [v.me.perks, v.opp.perks]);
  // Cards the opponent can still add: the face-down ones, then those of the next rounds.
  const waiting = v.phase === 'play' && !v.opp.ready;
  const later = RULES.places.slice(waiting ? v.round - 1 : v.round).reduce((a, b) => a + b, 0);
  const groups = v.groups.map((g, i) => {
    const hidden = v.opp.pending.filter(x => x === i).length;
    const more = hidden + Math.min(RULES.maxAdded - g.theirs.length - hidden, later);
    const x = r.groups[open.indexOf(i)];
    return { open: g.open, hidden, more, lead: x ? x.winner : null, margin: x ? Math.abs(x.scores[0].total - x.scores[1].total) : 0, safe: x?.winner === 0 && more === 0 };
  });
  return { groups, won: r.won, winner: r.winner, damage: r.damage };
}
