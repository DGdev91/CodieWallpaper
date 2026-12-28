// Conversation memory: does the Pod retain the exchanges? (pure decision, tested)
// Off-memory during a stream, always; during a game, unless "remember" is checked.
export function decideMemory({ streaming = false, game = null, remember = false } = {}) {
  if (streaming) return { mode: 'off', reason: 'stream' };
  if (game && remember !== true) return { mode: 'off', reason: 'game', game };
  return { mode: 'on', reason: null };
}
// Retention level of a turn according to the mode: 'none' off-memory, otherwise `normal`.
export const retentionFor = (memory, normal = 'full') => (memory?.mode === 'off' ? 'none' : normal);
