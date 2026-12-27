import test from 'node:test';
import assert from 'node:assert/strict';
import { decideMemory, retentionFor } from '../src/shared/memory-mode.mjs';

test('mémoire : toujours hors mémoire en stream, en jeu sauf « se souvenir »', () => {
  assert.deepEqual(decideMemory({}), { mode: 'on', reason: null });
  assert.equal(decideMemory({ streaming: true, remember: true }).mode, 'off'); // the stream takes precedence over the option
  assert.deepEqual(decideMemory({ game: 'Zenless Zone Zero' }), { mode: 'off', reason: 'game', game: 'Zenless Zone Zero' });
  assert.equal(decideMemory({ game: 'Zenless Zone Zero', remember: true }).mode, 'on');
  assert.equal(retentionFor({ mode: 'off' }), 'none');
  assert.equal(retentionFor({ mode: 'on' }, 'chat'), 'chat');
});
