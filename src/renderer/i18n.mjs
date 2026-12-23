// Traduction des fenêtres : le texte français des pages (et celui ajouté plus
// tard par les scripts) est remplacé à la volée par sa traduction. Les zones
// de contenu de l'utilisateur (messages, souvenirs, journal…) portent
// translate="no" et ne sont jamais touchées.
const { lang, dict } = await window.codie.i18n().catch(() => ({ lang: 'fr', dict: {} }));
export { lang };
document.documentElement.lang = lang;

export function format(s, vars) {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m)) : s;
}
export function t(s, vars) { return format(dict[s] || s, vars); }
// Raccourci enregistré en français (« Ctrl+Alt+Espace ») : noms de touches traduits à l'affichage.
export function keyLabel(k) { return String(k ?? '').split('+').map(p => (p === 'Espace' || p === 'Maj' ? t(p) : p)).join('+'); }
export function tn(n, one, many, vars = {}) { return t(Math.abs(n) > 1 ? many : one, { n, ...vars }); }

const ATTRS = ['title', 'placeholder', 'aria-label'];
const skip = el => el?.closest?.('[translate="no"], script, style, code');

function textNode(n) {
  if (skip(n.parentElement)) return;
  const raw = n.nodeValue;
  const key = raw.trim();
  if (!key || !dict[key]) return;
  const out = raw.replace(key, dict[key]);
  if (out !== raw) n.nodeValue = out;
}
function element(el) {
  if (skip(el)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute?.(a);
    const out = v && dict[v.trim()];
    // Réécrire une valeur identique relancerait l'observateur sans fin.
    if (out && out !== v) el.setAttribute(a, out);
  }
}
function walk(root) {
  if (root.nodeType === 3) { textNode(root); return; }
  if (root.nodeType !== 1) return;
  element(root);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) (n.nodeType === 3 ? textNode : element)(n);
}

if (lang !== 'fr' && Object.keys(dict).length) {
  const apply = () => {
    walk(document.documentElement);
    if (dict[document.title]) document.title = dict[document.title];
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply); else apply();
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'characterData') textNode(m.target);
      else if (m.type === 'attributes') element(m.target);
      else for (const n of m.addedNodes) walk(n);
    }
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
