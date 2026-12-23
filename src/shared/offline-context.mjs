// Contexte de la conversation hors mémoire : le Pod ne retient rien, donc on lui rappelle
// les derniers échanges (gardés sur le PC). Calcul pur, testé (test/offline-context.test.mjs).
//
// SÉCURITÉ (CLAUDE.md) : un échange « extérieur » (commentaire d'une capture du jeu ou de
// l'écran, chat du stream, ou réponse faite avec un tel contexte) est marqué ext. Un tour qui
// le reçoit en contexte doit partir sans outils ; la consigne globale du Pod (qui vaut aussi
// pour les tours faits sur le Pod, que l'app ne contrôle pas) ne reçoit que les échanges sûrs.

const TRUSTED = new Set(['chat', 'mic']);
export const isExternal = item => !!item.ext || !TRUSTED.has(item.source);
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// items : [{ source, user, bot, slot, ext }] du plus ancien au plus récent.
// trustedOnly : seulement tes paroles et ses réponses à toi (pour la consigne globale).
// labels : { me, her } (traduits par l'appelant). Renvoie { lines, external }.
export function recap(items, { slot = null, trustedOnly = false, max = 6, chars = 220, labels = { me: 'Moi', her: 'Toi' } } = {}) {
  const pick = (items ?? []).filter(x => (slot == null || x.slot == null || x.slot === slot) && (!trustedOnly || !isExternal(x))).slice(-max);
  const lines = [];
  for (const x of pick) {
    if (x.user) lines.push(`${labels.me} : ${clip(x.user, chars)}`);
    if (x.bot) lines.push(`${labels.her} : ${clip(x.bot, chars)}`);
  }
  return { lines, external: pick.some(isExternal) };
}
