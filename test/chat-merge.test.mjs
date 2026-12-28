import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeHistory } from '../src/renderer/chat-merge.mjs';

const at = n => new Date(Date.UTC(2026, 0, 1, 12, n)).toISOString();
const it = (id, n, turnId = `t${id}`) => ({ id, at: at(n), turnId });
const sh = (id, n) => ({ id, at: Date.parse(at(n)) });

test('message du téléphone ajouté ; relu une deuxième fois, pas de doublon', () => {
  const items = [it('a', 1), it('b', 2)];
  assert.deepEqual(mergeHistory({ shown: [sh('a', 1)], items, live: new Set() }).add.map(x => x.id), ['b']);
  assert.deepEqual(mergeHistory({ shown: [sh('a', 1), sh('b', 2)], items, live: new Set() }), { reload: false, add: [], remove: [] });
});
test('tour écrit depuis cette fenêtre : déjà affiché, ignoré', () => {
  assert.deepEqual(mergeHistory({ shown: [sh('a', 1)], items: [it('a', 1), it('b', 2, 'moi')], live: new Set(['moi']) }).add, []);
});
test('message supprimé sur le Pod retiré ; les pages plus anciennes restent', () => {
  const r = mergeHistory({ shown: [sh('vieux', 0), sh('a', 1), sh('b', 2)], items: [it('a', 1), it('c', 3)], live: new Set() });
  assert.deepEqual(r.remove, ['b']);
  assert.deepEqual(r.add.map(x => x.id), ['c']);
});
test('discussion vide, et trop de messages manqués', () => {
  assert.equal(mergeHistory({ shown: [], items: [it('a', 1)], live: new Set() }).add.length, 1);
  assert.equal(mergeHistory({ shown: [sh('a', 1)], items: [it('y', 8), it('z', 9)], live: new Set() }).reload, true);
});
