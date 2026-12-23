// Consigne envoyée au Pod pour que le personnage réagisse au Jeu du Fou. Elle est écrite
// ici, à partir d'un identifiant connu et de nombres : la fenêtre ne peut pas y glisser de texte.
import { HANDS } from './fool-game.mjs';

const EVENTS = {
  won: 'Tu viens de gagner cette manche contre moi.',
  lost: 'Tu viens de perdre cette manche contre moi.',
  tie: 'Cette manche est nulle.',
  matchWon: 'Tu viens de gagner toute la partie contre moi !',
  matchLost: 'Tu viens de perdre toute la partie contre moi.',
  matchTie: 'La partie finit sur une égalité.',
  aid: 'Je viens d’utiliser une aide. Toi, tu joues sans aucune aide.',
};
const AIDS = {
  copy: 'J’ai copié une de mes cartes.',
  suit: 'J’ai rendu une de mes cartes universelle, elle compte dans tous les types.',
  step: 'J’ai fait apparaître deux cartes dans ma main.',
};
const int = (x, max) => (Number.isInteger(x) && x >= 0 && x <= max ? x : null);

export function foolPrompt(ev, t = s => s) {
  if (!ev || !Object.hasOwn(EVENTS, ev.event)) return null;
  const parts = [`[${t('Jeu du Fou')}]`, t('On joue ensemble à un jeu de cartes, un poker en duel.'), t(EVENTS[ev.event])];
  if (ev.event === 'aid' && Object.hasOwn(AIDS, ev.aid)) parts.push(t(AIDS[ev.aid]));
  const used = ev.event === 'aid' ? int(ev.used, 99) : null;
  if (used > 1) parts.push(t('J’en ai déjà utilisé {n} dans cette partie.', { n: used }));
  const best = int(ev.best, HANDS.length - 1), dmg = int(ev.damage, 999), hers = int(ev.herHp, 100), mine = int(ev.myHp, 100);
  if (best !== null) parts.push(t('Meilleure combinaison gagnante : {hand}.', { hand: t(HANDS[best]) }));
  if (dmg) parts.push(t('Dégâts : {n}.', { n: dmg }));
  if (hers !== null && mine !== null) parts.push(t('Il te reste {a} PV, et à moi {b}.', { a: hers, b: mine }));
  if (ev.event === 'aid') parts.push(t('Taquine-moi là-dessus à ta façon, comme si c’était de la triche.'));
  parts.push(t('Réagis en une seule phrase courte, en restant toi-même.'));
  return parts.join(' ');
}
