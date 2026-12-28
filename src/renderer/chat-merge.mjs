// Messages arrivés sur le Pod par un autre chemin (téléphone, voix du Pod) : quoi ajouter ou
// retirer dans la discussion ouverte. Calcul pur, sans doublon avec les tours lancés d'ici.
//   shown : [{ id, at }] messages affichés venus de l'historique ; items : page la plus récente ;
//   live : identifiants des tours déjà affichés en direct par cette fenêtre.
export function mergeHistory({ shown, items, live }) {
  const ids = new Set(shown.map(x => x.id));
  const page = new Set(items.map(i => i.id));
  // Trop de messages manqués (plus aucun point commun) : tout recharger.
  if (shown.length && items.length && !items.some(i => ids.has(i.id))) return { reload: true, add: [], remove: [] };
  const oldest = items.length ? Math.min(...items.map(i => Date.parse(i.at))) : -Infinity;
  return {
    reload: false,
    add: items.filter(i => !ids.has(i.id) && !live.has(i.turnId)),
    // Absent de la page alors qu'il est plus récent que son plus ancien message : supprimé sur le Pod.
    remove: shown.filter(x => !page.has(x.id) && x.at > oldest).map(x => x.id),
  };
}
