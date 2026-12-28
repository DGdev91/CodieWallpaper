// Messages that reached the Pod another way (phone, Pod voice): what to add to or remove
// from the open chat. Pure computation, without duplicating the turns started from here.
//   shown: [{ id, at }] displayed messages that come from the history; items: most recent page;
//   live: ids of the turns this window has already displayed live.
export function mergeHistory({ shown, items, live }) {
  const ids = new Set(shown.map(x => x.id));
  const page = new Set(items.map(i => i.id));
  // Too many missed messages (nothing in common any more): reload everything.
  if (shown.length && items.length && !items.some(i => ids.has(i.id))) return { reload: true, add: [], remove: [] };
  const oldest = items.length ? Math.min(...items.map(i => Date.parse(i.at))) : -Infinity;
  return {
    reload: false,
    add: items.filter(i => !ids.has(i.id) && !live.has(i.turnId)),
    // Missing from the page although more recent than its oldest message: deleted on the Pod.
    remove: shown.filter(x => !page.has(x.id) && x.at > oldest).map(x => x.id),
  };
}
