import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, eventKey, fillPhrase, Grouper, InterruptLimiter, ruleFor } from '../src/shared/stream-events.mjs';

const gift = n => ({ kind: 'event', event: n > 1 ? 'submysterygift' : 'subgift', count: n, user: 'Alice', login: 'alice' });

test('seuil : 1 abonnement offert ignoré, 5 remerciés en interrompant', () => {
  assert.equal(judge(gift(1), {}), null);
  const r = judge(gift(5), {});
  assert.equal(r.key, 'giftsub');
  assert.equal(r.count, 5);
  assert.equal(r.rule.action, 'interrupt');
  // Réglage de l'utilisateur : seuil abaissé, action changée.
  assert.equal(judge(gift(2), { giftsub: { min: 2, action: 'sentence' } }).rule.action, 'sentence');
  assert.equal(judge(gift(10), { giftsub: { on: false } }), null);
});

test('types d’événements', () => {
  assert.equal(eventKey({ kind: 'event', event: 'raid' }), 'raid');
  assert.equal(eventKey({ kind: 'msg', bits: 100 }), 'bits');
  assert.equal(eventKey({ kind: 'msg', bits: 0 }), null);
  assert.equal(judge({ kind: 'msg', bits: 100, user: 'Bob' }, {}), null); // sous 500 bits
  assert.equal(judge({ kind: 'event', event: 'raid', count: 42, user: 'Chloé' }, {}).count, 42);
  assert.equal(judge({ kind: 'event', event: 'sub', count: 1, user: 'Dan' }, {}).rule.action, 'free');
  assert.equal(ruleFor('follow').on, false);
});

test('phrase et regroupement des rafales', async () => {
  assert.equal(fillPhrase('Merci {user} pour les {count} abonnements !', { user: 'Alice', count: 10 }), 'Merci Alice pour les 10 abonnements !');
  const out = [];
  const g = new Grouper(30, ev => out.push(ev));
  g.add({ key: 'giftsub', login: 'alice', user: 'Alice', count: 5 });
  g.add({ key: 'giftsub', login: 'alice', user: 'Alice', count: 5 });
  g.add({ key: 'giftsub', login: 'bob', user: 'Bob', count: 1 });
  await new Promise(r => setTimeout(r, 60));
  assert.deepEqual(out.map(e => [e.user, e.count]).sort(), [['Alice', 10], ['Bob', 1]]);
});

test('limite des interruptions', () => {
  const l = new InterruptLimiter();
  assert.equal(l.action('interrupt', 60000, 0 + 1e9), 'interrupt');
  assert.equal(l.action('interrupt', 60000, 30000 + 1e9), 'free');
  assert.equal(l.action('interrupt', 60000, 61000 + 1e9), 'interrupt');
  assert.equal(l.action('sentence', 60000, 0), 'sentence');
  assert.equal(new InterruptLimiter().action('interrupt', 0), 'interrupt');
});
