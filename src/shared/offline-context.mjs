// Context of the off-memory conversation: the Pod retains nothing, so it is reminded
// of the latest exchanges (kept on the PC). Pure computation, tested
// (test/offline-context.test.mjs).
//
// SECURITY (CLAUDE.md): an "external" exchange (comment on a capture of the game or
// the screen, stream chat, or answer made with such a context) is marked ext. A turn
// receiving it as context must go without tools; the Pod's global instruction (which
// also applies to turns made on the Pod, which the app does not control) only
// receives the safe exchanges.

const TRUSTED = new Set(['chat', 'mic']);
export const isExternal = item => !!item.ext || !TRUSTED.has(item.source);
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// items: [{ source, user, bot, slot, ext }] from oldest to newest.
// trustedOnly: only your words and her answers to you (for the global instruction).
// labels: { me, her } (translated by the caller). Returns { lines, external }.
export function recap(items, { slot = null, trustedOnly = false, max = 6, chars = 220, labels = { me: 'Moi', her: 'Toi' } } = {}) {
  const pick = (items ?? []).filter(x => (slot == null || x.slot == null || x.slot === slot) && (!trustedOnly || !isExternal(x))).slice(-max);
  const lines = [];
  for (const x of pick) {
    if (x.user) lines.push(`${labels.me} : ${clip(x.user, chars)}`);
    if (x.bot) lines.push(`${labels.her} : ${clip(x.bot, chars)}`);
  }
  return { lines, external: pick.some(isExternal) };
}
