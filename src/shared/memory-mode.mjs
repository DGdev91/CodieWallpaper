// Mémoire de la conversation : le Pod retient-il les échanges ? (décision pure, testée)
// Hors mémoire pendant un stream, toujours ; pendant un jeu, sauf si « se souvenir » est coché.
export function decideMemory({ streaming = false, game = null, remember = false } = {}) {
  if (streaming) return { mode: 'off', reason: 'stream' };
  if (game && remember !== true) return { mode: 'off', reason: 'game', game };
  return { mode: 'on', reason: null };
}
// Niveau de mémorisation d'un tour selon le mode : 'none' hors mémoire, sinon `normal`.
export const retentionFor = (memory, normal = 'full') => (memory?.mode === 'off' ? 'none' : normal);
