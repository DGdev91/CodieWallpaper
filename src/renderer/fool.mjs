// Fenêtre du Jeu du Fou (prototype) : la partie se déroule ici, contre l'IA locale
// (shared/fool-ai.mjs). Les règles sont dans shared/fool-game.mjs. Si l'option est
// activée, le personnage du Pod réagit aux moments forts (sans outils, voir fool:react).
import { t, tn, lang } from './i18n.mjs';
import { RULES, HANDS, PERKS, PERK_IDS, createMatch, makeRng, score, draw, place, takeBack, validate, next, sabotage, choosePerk, viewFor, cardEffect, standing, isJoker, resolveJokers, useAid } from '../shared/fool-game.mjs';
import { chooseCards, chooseSabotage, chooseFaculty } from '../shared/fool-ai.mjs';

const $ = id => document.getElementById(id);
const api = window.codie;
const q = new URLSearchParams(location.search);
const ME = 0, AI = 1;
const SUIT = { S: '♠\uFE0E', H: '♥\uFE0E', D: '♦\uFE0E', C: '♣\uFE0E', W: '✦' };
// Aides sur la carte choisie en main (voir useAid).
const AIDS = {
  copy: { name: 'Copier', tip: 'Ajoute à ta main une copie de la carte choisie.' },
  suit: { name: 'Universelle', tip: 'La carte choisie compte dans tous les types, pour un flush.' },
  step: { name: '±1', tip: 'Ajoute à ta main les cartes de valeur juste au-dessus et juste en dessous.' },
};
const FACE = lang === 'fr' ? { 11: 'V', 12: 'D', 13: 'R', 14: 'A' } : { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };

let cfg = { level: 'normal', react: false };
let opponent = { name: t('Le Fou'), portrait: null };
let game = null, rng = makeRng(1);
let selected = null, sortBy = 'value', news = '';
let shown = new Set();   // cartes déjà montrées de face sur la table (animation de retournement)
let aiTimer = null;
let leads = [];          // avantage par groupe au début du round, pour annoncer les renversements
let picks = new Set();   // cartes choisies avec « Main leste »
let rulesOpen = false;
let overShown = false;   // fin de partie : on laisse d'abord voir les dernières cartes

// ---- Partie ----------------------------------------------------------------------------
function newGame(seed) {
  clearTimeout(aiTimer);
  game = createMatch(seed === undefined ? {} : { seed });
  rng = makeRng(seed ?? Math.floor(Math.random() * 2 ** 32));
  selected = null; shown = new Set(); picks = new Set(); overShown = false; aided = { used: 0, manche: 0 };
  news = t('Pioche, puis pose jusqu’à {n} cartes dans les groupes.', { n: RULES.places[0] });
  scheduleAi();
  render();
}
function aiPlays() {
  if (game.phase === 'sabotage' && game.players[AI].sabotage) sabotage(game, AI, chooseSabotage(viewFor(game, AI)));
  else if (game.phase === 'play' && !game.players[AI].ready) {
    while (game.players[AI].drawsLeft && game.players[AI].deck.length) draw(game, AI);
    for (const c of chooseCards(viewFor(game, AI), { level: cfg.level, rng })) place(game, AI, c.id, c.group);
    validate(game, AI);
    if (game.phase !== 'play') afterReveal();
  }
}
// L'adversaire prend un instant avant de poser ses cartes, de dos.
function scheduleAi() {
  clearTimeout(aiTimer);
  if (game.phase === 'play' && !game.players[ME].pending.length) leads = standing(viewFor(game, ME)).groups.map(g => g.lead);
  const mustAct = (game.phase === 'sabotage' && game.players[AI].sabotage) || (game.phase === 'play' && !game.players[AI].ready);
  if (mustAct) aiTimer = setTimeout(() => { const before = game.phase; aiPlays(); if (before === 'sabotage') { news = t('{name} a défaussé des cartes de ta main.', { name: opponent.name }); scheduleAi(); } render(); }, 900);
}

function afterReveal() {
  const r = game.report, lines = [];
  if (!r.final) standing(viewFor(game, ME)).groups.forEach((g, i) => {
    if (!g.open || g.lead === leads[i]) return;
    if (g.lead === AI) lines.push(t('{name} prend l’avantage sur le groupe {n}.', { name: opponent.name, n: i + 1 }));
    else if (g.lead === ME) lines.push(t('Tu prends l’avantage sur le groupe {n}.', { n: i + 1 }));
    else lines.push(t('Égalité sur le groupe {n}.', { n: i + 1 }));
  });
  if (r.lost[ME]) lines.push(t('Les cartes posées te coûtent {n} PV.', { n: r.lost[ME] }));
  if (r.lost[AI]) lines.push(t('{name} perd {n} PV à cause des cartes posées.', { n: r.lost[AI], name: opponent.name }));
  if (r.final) {
    const f = r.final;
    if (f.winner === ME) lines.push(t('Tu remportes la manche {a} à {b} : {n} dégâts.', { a: f.won[ME], b: f.won[AI], n: f.damage }));
    else if (f.winner === AI) lines.push(t('Tu perds la manche {a} à {b} : {n} dégâts.', { a: f.won[ME], b: f.won[AI], n: f.damage }));
    else lines.push(t('Manche nulle : personne ne perd de PV.'));
    if (f.doubled) lines.push(t('Dégâts doublés par « Quitte ou double ».'));
    if (f.shielded) lines.push(t('Dégâts réduits par « Bouclier ».'));
    if (f.grudge) lines.push(f.winner === ME ? t('Rancune : tu perds {n} PV.', { n: f.grudge }) : t('Rancune : {name} perd {n} PV.', { n: f.grudge, name: opponent.name }));
    if (f.winner !== null && f.won[ME] === f.won[AI]) lines.push(t('Départagée au total des points : {a} contre {b}.', { a: f.total[ME], b: f.total[AI] }));
  }
  if (r.healed[ME]) lines.push(t('Tu récupères {n} PV.', { n: r.healed[ME] }));
  if (!lines.length) lines.push(t('Les cartes posées sont révélées.'));
  news = lines.join(' ');
  if (game.phase === 'over') aiTimer = setTimeout(() => { overShown = true; render(); }, 2200);
  if (game.phase === 'over') react(game.winner === null ? 'matchTie' : game.winner === AI ? 'matchWon' : 'matchLost');
  else if (r.final) react(r.final.winner === null ? 'tie' : r.final.winner === AI ? 'won' : 'lost', r.final);
}

// Réaction du personnage, de son point de vue ; que des identifiants et des nombres.
function react(event, final = null, more = {}) {
  if (!cfg.react) return;
  const ranks = final && final.winner !== null ? final.groups.filter(g => g.winner === final.winner).map(g => g.scores[final.winner].rank) : [];
  api.foolReact({ event, best: ranks.length ? Math.max(...ranks) : null, damage: final?.damage ?? 0, herHp: game.players[AI].hp, myHp: game.players[ME].hp, ...more }).catch(() => {});
}

// Une action refusée par les règles s'explique dans le bandeau.
const act = fn => (...a) => { try { fn(...a); } catch (e) { news = t(e.message); } render(); };
const doDraw = act(() => { const c = draw(game, ME); selected = c.id; });
const doPlace = act((id, g) => { place(game, ME, id, g); selected = null; });
let aided = { used: 0, manche: 0 }; // aides de la partie, et dernière manche où le personnage en a parlé
const doAid = act(kind => {
  const c = game.players[ME].hand.find(x => x.id === selected), made = useAid(game, ME, kind, selected);
  news = kind === 'suit' ? t('{card} compte maintenant dans tous les types.', { card: cardName({ ...c }) }) : t('Ajouté à ta main : {cards}.', { cards: made.map(cardName).join(', ') });
  aided.used++;
  // Une seule pique par manche, à la première aide.
  if (aided.manche !== game.manche) { aided.manche = game.manche; react('aid', null, { aid: kind, used: aided.used }); }
});
const doTake = act(id => { takeBack(game, ME, id); selected = id; });
const doGo = act(() => {
  if (game.phase === 'play') {
    validate(game, ME); selected = null;
    if (game.phase === 'play') { news = t('{name} réfléchit…', { name: opponent.name }); return; }
    afterReveal();
  } else if (game.phase === 'reveal') {
    next(game);
    news = game.round < 4 ? t('Groupe {n} révélé.', { n: game.round }) : t('Dernier round : jusqu’à {n} cartes.', { n: RULES.places[3] });
    scheduleAi();
  } else if (game.phase === 'score') next(game);
});
const doPerk = act(id => {
  const his = chooseFaculty(viewFor(game, AI), { rng });
  choosePerk(game, ME, id); choosePerk(game, AI, his);
  shown = new Set(); picks = new Set();
  news = t('{name} a choisi « {perk} ».', { name: opponent.name, perk: t(PERKS[his].name) });
  scheduleAi();
});
const doSabotage = act(() => { sabotage(game, ME, [...picks]); picks = new Set(); scheduleAi(); });

// ---- Affichage --------------------------------------------------------------------------
const cardName = c => isJoker(c) ? t('Joker') : `${FACE[c.v] ?? c.v}${SUIT[c.s]}`;
// as : la carte que remplace un joker posé (voir resolveJokers).
function cardEl(c, { tag = 'div', cls = '', as = null } = {}) {
  const n = el(tag, `card ${c && 'HD'.includes(c.s) ? 'red' : ''} ${c ? '' : 'back'} ${cls}`);
  if (c && isJoker(c)) {
    n.classList.add('joker');
    n.append(el('span', 'v', '★'), el('span', 's', t('Joker')));
    if (as) n.append(el('span', `as ${'HD'.includes(as.s) ? 'red' : ''}`, `= ${cardName(as)}`));
    n.title = as ? t('Joker : il compte ici comme {card}.', { card: cardName(as) }) : t('Joker : il remplace la carte qui te rapporte le plus de points.');
    n.dataset.key = c.id; n.setAttribute('translate', 'no');
  } else if (c) { if (c.s === 'W') { n.classList.add('wild'); n.title = t('Carte universelle : elle compte dans tous les types.'); } n.append(el('span', 'v', FACE[c.v] ?? String(c.v)), el('span', 's', SUIT[c.s])); n.dataset.key = c.id; n.setAttribute('translate', 'no'); }
  return n;
}
// Ce que coûte, inflige ou rend une de tes cartes si tu la poses, selon les facultés en jeu.
const effectsOf = (v, c) => ({ curse: cardEffect(v.opp.perks, 'curse', c), strike: cardEffect(v.me.perks, 'strike', c), heal: cardEffect(v.me.perks, 'heal', c) });
function markEffects(node, v, c) {
  const e = effectsOf(v, c), box = el('span', 'fx'), tips = [];
  if (e.curse) { box.append(el('i', 'curse', `−${e.curse}`)); tips.push(t('Piégée : la poser te coûte {n} PV.', { n: e.curse })); }
  if (e.strike) { box.append(el('i', 'strike', `⚔\uFE0E${e.strike}`)); tips.push(t('Attaque : la poser coûte {n} PV à l’adversaire.', { n: e.strike })); }
  if (e.heal) { box.append(el('i', 'heal', `+${e.heal}`)); tips.push(t('Soin : la poser te rend {n} PV.', { n: e.heal })); }
  if (!tips.length) return;
  node.append(box);
  node.classList.toggle('cursed', !!e.curse);
  node.title = [node.title, ...tips].filter(Boolean).join('\n');
  node.setAttribute('aria-label', [cardName(c), ...tips].join('. '));
}
function tableCard(c, who, as) {
  const key = `${who}:${c.id}`, isNew = !shown.has(key);
  shown.add(key);
  return cardEl(c, { cls: isNew ? 'flip' : '', as: as?.get(c.id) });
}
const perkText = (id, k) => t(PERKS[id].text, { n: PERKS[id].value(k) });
function perkList(box, perks) {
  box.replaceChildren(...PERK_IDS.filter(id => perks[id]).map(id => { const n = el('span', 'perk', t(PERKS[id].name) + (perks[id] > 1 ? ` ×${perks[id]}` : '')); n.title = perkText(id, perks[id]); return n; }));
}
function hpBar(id, hp) { $(id).style.width = `${(hp / RULES.hp) * 100}%`; setText(`${id}Text`, `${hp} / ${RULES.hp}`); }

function label(center, own, bonus, win) {
  const n = el('div', `label ${win ? 'win' : ''}`);
  if (!center.length && !own.length) return n;
  const e = score(center, own, bonus);
  n.append(el('b', '', t(HANDS[e.rank])), el('span', '', t('{n} points', { n: e.total })));
  return n;
}

// Avantage sur un groupe : qui mène et pourquoi, puis ce que l'adversaire peut encore y faire.
function leadEl(g, final) {
  const lead = final ? final.winner : g.lead;
  const who = el('div', `lead ${lead === ME ? 'me' : lead === AI ? 'foe' : ''}`);
  if (!g.open) who.append(el('b', '', t('Centre caché')));
  else {
    who.append(el('b', '', final ? (lead === ME ? t('Tu gagnes') : lead === AI ? t('{name} gagne', { name: opponent.name }) : t('Égalité'))
      : lead === ME ? `▼ ${t('Tu mènes')}` : lead === AI ? `▲ ${t('{name} mène', { name: opponent.name })}` : t('Égalité')));
    if (lead !== null) who.append(el('span', '', tn(final ? Math.abs(final.scores[0].total - final.scores[1].total) : g.margin, 'de {n} point', 'de {n} points')));
  }
  const risk = el('div', 'risk');
  if (!final) {
    if (g.safe) risk.append(el('b', 'safe', t('Groupe assuré')));
    else if (g.hidden) risk.append(el('b', '', tn(g.hidden, '{n} carte cachée', '{n} cartes cachées')));
    if (!g.safe) risk.append(el('span', '', g.more > g.hidden ? t('{name} peut encore en poser {n}', { name: opponent.name, n: g.more - g.hidden }) : t('{name} ne peut plus rien poser', { name: opponent.name })));
    if (g.hidden) risk.title = t('Cartes cachées : révélées quand vous aurez validé tous les deux.');
  }
  return [who, risk];
}

function groupEl(g, i, v, now) {
  const final = game.report?.final && ['score', 'over'].includes(game.phase) ? game.report.final.groups[i] : null;
  const mineCount = g.mine.length + v.me.pending.filter(x => x.group === i).length;
  const can = selected && v.phase === 'play' && !v.me.ready && v.me.pending.length < v.placeMax && mineCount < RULES.maxAdded;
  const box = el('div', `group ${can ? 'can' : ''} ${final?.winner === ME ? 'won' : final?.winner === AI ? 'lost' : ''}`);
  const pad = (row, n) => { while (row.children.length < n) row.append(el('div', 'slot')); };

  const theirs = el('div', 'side theirs'), theirJokers = resolveJokers(g.center, g.theirs);
  theirs.append(...g.theirs.map(c => tableCard(c, 'a', theirJokers)), ...v.opp.pending.filter(x => x === i).map(() => cardEl(null)));
  pad(theirs, RULES.maxAdded);

  const mine = el('div', 'side mine');
  const pending = v.me.pending.filter(x => x.group === i).map(x => x.card);
  const myJokers = resolveJokers(g.center, [...g.mine, ...pending]);
  mine.append(...g.mine.map(c => tableCard(c, 'm', myJokers)));
  for (const c of pending) {
    shown.add(`m:${c.id}`);
    const b = cardEl(c, { tag: 'button', cls: 'pending', as: myJokers.get(c.id) });
    b.title = [b.title, t('Reprendre cette carte')].filter(Boolean).join('\n');
    markEffects(b, v, c);
    b.disabled = v.me.ready;
    b.onclick = e => { e.stopPropagation(); doTake(c.id); };
    mine.append(b);
  }
  pad(mine, RULES.maxAdded);
  if (can) {
    mine.tabIndex = 0; mine.setAttribute('role', 'button'); mine.dataset.key = `g${i}`;
    mine.setAttribute('aria-label', t('Poser dans le groupe {n}', { n: i + 1 }));
    mine.onclick = () => doPlace(selected, i);
    mine.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); doPlace(selected, i); } };
  }
  box.ondragover = e => { if (v.phase === 'play' && !v.me.ready) { e.preventDefault(); box.classList.add('over'); } };
  box.ondragleave = () => box.classList.remove('over');
  box.ondrop = e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (v.me.hand.some(c => c.id === id)) doPlace(id, i); };

  // Au centre : les deux cartes communes, entre ses cartes (au-dessus) et les tiennes (en dessous).
  const center = el('div', 'center');
  center.title = t('Cartes communes : elles comptent pour les deux joueurs.');
  const [who, risk] = leadEl(now, final);
  const lead = final ? final.winner : now.lead;
  if (lead !== null) center.classList.add(lead === ME ? 'me' : 'foe');
  const pair = el('div', 'pair');
  pair.append(...(g.open ? g.center.map((c, k) => tableCard(c, `c${i}${k}`)) : [cardEl(null), cardEl(null)]));
  center.append(who, pair, risk);
  box.append(
    theirs, label(g.center, g.theirs, PERKS.bonus.value(v.opp.perks.bonus), final?.winner === AI),
    center, label(g.center, [...g.mine, ...pending], PERKS.bonus.value(v.me.perks.bonus), final?.winner === ME), mine,
  );
  return box;
}

function handSorted(hand) {
  const s = c => 'SHCDWJ'.indexOf(c.s), val = c => (isJoker(c) ? 99 : c.v);
  return [...hand].sort((a, b) => (sortBy === 'value' ? val(a) - val(b) || s(a) - s(b) : s(a) - s(b) || val(a) - val(b)));
}

function render() {
  const v = viewFor(game, ME);
  const focus = document.activeElement?.dataset?.key;
  setText('where', t('Manche {m}, round {r} sur {n}', { m: v.manche, r: Math.max(1, v.round), n: RULES.places.length }));
  setText('oppName', opponent.name);
  $('oppFace').textContent = opponent.portrait ? '' : opponent.name.replace(/^Le /, '').slice(0, 1);
  $('oppFace').style.backgroundImage = opponent.portrait ? `url("${opponent.portrait}")` : '';
  hpBar('oppHp', v.opp.hp); hpBar('myHp', v.me.hp);
  perkList($('oppPerks'), v.opp.perks); perkList($('myPerks'), v.me.perks);
  $('oppHand').replaceChildren(...Array.from({ length: v.opp.hand }, () => cardEl(null)));
  setText('oppDeck', t('deck : {n}', { n: v.opp.deck }));
  const now = standing(v), live = v.round > 0 && ['play', 'reveal'].includes(v.phase);
  $('groups').replaceChildren(...v.groups.map((g, i) => groupEl(g, i, v, now.groups[i])));
  // Avantage sur la manche, si elle s'arrêtait maintenant.
  $('standing').className = `standing ${now.winner === ME ? 'me' : now.winner === AI ? 'foe' : ''}`;
  setText('standing', !live ? '' : now.winner === ME ? t('Tu mènes la manche {a} à {b} ({n} dégâts en vue)', { a: now.won[ME], b: now.won[AI], n: now.damage })
    : now.winner === AI ? t('{name} mène la manche {a} à {b} ({n} dégâts en vue)', { name: opponent.name, a: now.won[AI], b: now.won[ME], n: now.damage }) : t('Manche à égalité'));
  setText('news', news);

  const canPlay = v.phase === 'play' && !v.me.ready;
  $('deck').disabled = !canPlay || !v.me.drawsLeft || !v.me.deck;
  setText('drawLabel', v.me.deck ? t('Piocher ({n})', { n: v.me.drawsLeft }) : t('Deck vide'));
  setText('deckCount', t('deck : {n}', { n: v.me.deck }));
  $('hand').classList.toggle('many', v.me.hand.length > 10);
  $('hand').replaceChildren(...handSorted(v.me.hand).map(c => {
    const b = cardEl(c, { tag: 'button', cls: c.id === selected ? 'sel' : '' });
    b.setAttribute('aria-pressed', String(c.id === selected));
    b.setAttribute('aria-label', cardName(c));
    if (v.phase === 'play') markEffects(b, v, c);
    b.draggable = canPlay;
    b.ondragstart = e => { e.dataTransfer.setData('text/plain', c.id); e.dataTransfer.effectAllowed = 'move'; };
    b.onclick = () => { selected = selected === c.id ? null : c.id; render(); };
    return b;
  }));
  const chosen = v.me.hand.find(c => c.id === selected);
  $('aids').replaceChildren(el('span', '', t('Aides')), ...Object.entries(AIDS).map(([kind, a]) => {
    const b = button(`${t(a.name)} (${v.me.aids[kind]})`, 'aid', () => doAid(kind));
    b.dataset.key = `aid-${kind}`;
    b.title = t(a.tip);
    b.disabled = !canPlay || !chosen || !v.me.aids[kind] || isJoker(chosen) || (kind === 'suit' && chosen.s === 'W');
    return b;
  }), el('small', '', !canPlay || chosen ? '' : t('Choisis d’abord une carte de ta main.')));
  const left = v.placeMax - v.me.pending.length;
  setText('placeInfo', !canPlay ? '' : left ? tn(left, 'Encore {n} carte à poser', 'Encore {n} cartes à poser') : t('Toutes tes cartes sont posées'));
  // Bilan des cartes posées, avant de valider.
  const sum = { curse: 0, strike: 0, heal: 0 };
  for (const { card } of v.phase === 'play' ? v.me.pending : []) { const e = effectsOf(v, card); for (const k in sum) sum[k] += e[k]; }
  $('forecast').replaceChildren(...[
    sum.curse && el('span', 'curse', t('Toi : −{n} PV', { n: sum.curse })),
    sum.heal && el('span', 'heal', t('Toi : +{n} PV', { n: sum.heal })),
    sum.strike && el('span', 'strike', t('{name} : −{n} PV', { name: opponent.name, n: sum.strike })),
  ].filter(Boolean));
  setText('go', v.phase === 'reveal' ? t('Round suivant') : v.phase === 'score' ? t('Choisir une faculté') : v.me.ready ? t('En attente…') : t('Valider ma main'));
  $('go').disabled = !(canPlay || v.phase === 'reveal' || v.phase === 'score');
  setText('sortBtn', sortBy === 'value' ? t('Trier par couleur') : t('Trier par valeur'));
  renderSheet(v);
  if (focus) document.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}

function button(text, cls, fn) { const b = el('button', cls, text); b.onclick = fn; return b; }
let sheetKey = '';
function renderSheet(v) {
  const key = rulesOpen ? 'rules' : v.phase === 'sabotage' && v.me.sabotage ? `sab${[...picks]}` : v.phase === 'perk' ? 'perk' : v.phase === 'over' && overShown ? 'over' : '';
  if (key === sheetKey) return;
  const opened = !sheetKey && key;
  sheetKey = key;
  $('veil').hidden = !key;
  const box = $('sheet');
  box.replaceChildren();
  if (key === 'rules') rules(box);
  else if (key === 'perk') {
    box.append(el('h1', '', t('Choisis une faculté')), el('p', '', news));
    const row = el('div', 'choices');
    for (const id of v.me.offers) {
      const b = button('', PERKS[id].rare ? 'choice rare' : 'choice', () => doPerk(id));
      b.append(el('b', '', t(PERKS[id].name)), el('span', '', perkText(id, v.me.perks[id] + 1)));
      if (PERKS[id].rare) b.prepend(el('small', '', t('Faculté rare')));
      if (PERKS[id].once) b.append(el('small', '', t('Sert une seule manche, puis disparaît.')));
      else if (v.me.perks[id]) b.append(el('small', '', t('Cumulée avec celle que tu as déjà.')));
      row.append(b);
    }
    box.append(row);
  } else if (key.startsWith('sab')) {
    box.append(el('h1', '', t('Main leste')), el('p', '', t('Choisis {n} cartes de la main adverse à défausser pour cette manche.', { n: v.me.sabotage })));
    const row = el('div', 'pickrow');
    for (const c of handSorted(v.opp.shown)) {
      const b = cardEl(c, { tag: 'button', cls: picks.has(c.id) ? 'sel' : '' });
      b.setAttribute('aria-pressed', String(picks.has(c.id)));
      b.onclick = () => { if (picks.has(c.id)) picks.delete(c.id); else if (picks.size < v.me.sabotage) picks.add(c.id); render(); };
      row.append(b);
    }
    const ok = button(t('Défausser'), 'go', doSabotage);
    ok.disabled = picks.size !== v.me.sabotage;
    box.append(row, ok);
  } else if (key === 'over') {
    box.append(el('h1', '', game.winner === ME ? t('Tu gagnes la partie !') : game.winner === AI ? t('{name} gagne la partie', { name: opponent.name }) : t('Égalité : vous tombez ensemble')), el('p', '', news));
    box.append(button(t('Rejouer'), 'go', () => newGame()));
  }
  if (opened) box.querySelector('button')?.focus();
}

function rules(box) {
  box.append(el('h1', '', t('Règles')), el('p', '', t('Fais tomber les PV de l’adversaire à 0. Une manche se joue en 4 rounds, sur 3 groupes de cartes.')));
  const list = el('ul');
  for (const x of [
    t('Au centre, chaque groupe a deux cartes, une de chaque joueur. Elles servent aux deux. Un groupe est révélé à chacun des trois premiers rounds.'),
    t('À chaque round, tu peux piocher (6 cartes au premier, puis 2) : ce que tu n’utilises pas reste disponible au round suivant.'),
    t('Un repère sur tes cartes annonce leur effet : −5 te coûte des PV, ⚔ blesse l’adversaire, + te soigne. L’effet s’applique à la révélation.'),
    t('Pose jusqu’à 2 cartes par round, 3 au dernier, sous n’importe quel groupe, même caché. Tu peux en mettre 4 au plus par groupe.'),
    t('Tes points sur un groupe : la valeur de tes cartes et de celles du centre (figures 10, as 11), plus le bonus de leur combinaison. Le plus de points remporte le groupe.'),
    t('Chaque deck contient {n} jokers. Un joker posé remplace la carte qui te rapporte le plus de points, et n’est jamais piégé.', { n: RULES.jokers }),
    t('Tu as des aides à chaque manche : copier une carte (1 fois), la rendre universelle (2 fois), ou obtenir les deux valeurs voisines (1 fois). L’adversaire n’en a pas.'),
    t('Celui qui a le plus de groupes gagne la manche et inflige les dégâts de ses groupes gagnés.'),
    t('Au centre de chaque groupe, tu vois qui mène pour l’instant et combien de cartes l’adversaire peut encore y ajouter.'),
    t('Entre deux manches, chacun choisit une faculté. Elles se cumulent, sauf celles qui ne servent qu’une manche.'),
  ]) list.append(el('li', '', x));
  const table = el('table'), head = el('tr');
  head.append(...['Combinaison', 'Points', 'Dégâts'].map(x => el('th', '', t(x))));
  table.append(head);
  HANDS.map((h, i) => [h, i]).reverse().forEach(([h, i]) => { const tr = el('tr'); tr.append(el('td', '', t(h)), el('td', '', `+${RULES.points[i]}`), el('td', '', String(RULES.damage[i]))); table.append(tr); });
  box.append(list, table, button(t('Fermer'), 'go', () => { rulesOpen = false; render(); }));
}

// ---- Commandes ---------------------------------------------------------------------------
$('deck').onclick = doDraw;
$('go').onclick = doGo;
$('sortBtn').onclick = () => { sortBy = sortBy === 'value' ? 'suit' : 'value'; render(); };
$('rulesBtn').onclick = () => { rulesOpen = !rulesOpen; render(); };
// Deux clics pour abandonner une partie en cours, sans fenêtre de confirmation.
let sure = null;
$('newBtn').onclick = () => {
  const started = game.phase !== 'over' && (game.manche > 1 || game.round > 1);
  const reset = () => { clearTimeout(sure); sure = null; $('newBtn').textContent = t('Nouvelle partie'); };
  if (started && !sure) { $('newBtn').textContent = t('Abandonner la partie ?'); sure = setTimeout(reset, 3000); return; }
  reset(); newGame();
};
window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === 'Escape') { if (rulesOpen) rulesOpen = false; else selected = null; render(); return; }
  if (!$('veil').hidden) return;
  if (e.key.toLowerCase() === 'p' && !$('deck').disabled) doDraw();
  else if (/^[1-3]$/.test(e.key) && selected && game.phase === 'play') doPlace(selected, Number(e.key) - 1);
});

let sayTimer = null;
api.on('fool:say', s => {
  if (!s?.text) return;
  $('say').textContent = s.text; $('say').hidden = false;
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { $('say').hidden = true; }, 15000);
});
const applySettings = s => { cfg = { ...cfg, ...(s?.settings?.fool ?? {}) }; $('level').value = cfg.level; };
// Le niveau change dès le prochain tour de l'adversaire, sans recommencer la partie.
$('level').onchange = () => { cfg.level = $('level').value; api.setSettings({ fool: { ...cfg } }).catch(() => {}); };
api.on('state', applySettings);
api.windowEnv().then(env => { if (!env?.mica) document.body.classList.add('solid'); }).catch(() => {});
api.state().then(applySettings).catch(() => {});
api.chatInfo().then(i => { if (i?.name) { opponent = { name: i.name, portrait: i.portrait }; render(); } }).catch(() => {}); // Pod absent : « Le Fou »

newGame(q.has('seed') ? Number(q.get('seed')) : undefined);

// Storybook : ?seed=…&until=reveal|score|perk|sabotage|over joue toute seule jusqu'à cette étape.
if (q.has('until')) {
  clearTimeout(aiTimer);
  const until = q.get('until');
  if (until === 'rules') rulesOpen = true;
  if (until === 'over') overShown = true;
  for (const [key, p] of [['perks', ME], ['foe', AI]]) for (const id of (q.get(key) ?? '').split(',')) if (PERKS[id]) game.players[p].perks[id]++;
  if (until === 'sabotage') { game.players[ME].perks.sabotage = 1; game.phase = 'perk'; for (const p of [ME, AI]) game.players[p].offers = ['drain']; choosePerk(game, ME, 'drain'); choosePerk(game, AI, 'drain'); }
  for (let i = 0; i < 400 && until !== 'rules' && game.phase !== until; i++) {
    if (game.phase === 'reveal' || game.phase === 'score') { next(game); continue; }
    if (game.phase === 'perk') { for (const p of [ME, AI]) choosePerk(game, p, chooseFaculty(viewFor(game, p), { rng })); continue; }
    if (game.phase === 'sabotage') { for (const p of [ME, AI]) if (game.phase === 'sabotage' && game.players[p].sabotage) sabotage(game, p, chooseSabotage(viewFor(game, p))); continue; }
    if (until === 'placing' && game.round === 3) { while (game.players[ME].drawsLeft) draw(game, ME); const [c] = chooseCards(viewFor(game, ME)); place(game, ME, c.id, c.group); selected = game.players[ME].hand[2].id; aiPlays(); break; }
    while (game.players[ME].drawsLeft && game.players[ME].deck.length) draw(game, ME);
    for (const c of chooseCards(viewFor(game, ME))) place(game, ME, c.id, c.group);
    validate(game, ME); aiPlays();
  }
  if (q.has('joker')) { const h = game.players[ME].hand; h.push({ id: 'J1', s: 'J', v: 0 }, { id: 'J2', s: 'J', v: 0 }); }
  if (q.has('offers')) game.players[ME].offers = q.get('offers').split(',').filter(id => PERKS[id]);
  render();
}
