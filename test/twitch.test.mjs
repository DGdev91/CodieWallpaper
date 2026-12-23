import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIrc, sanitize, ChatQueue } from '../src/main/twitch.mjs';

test('parseIrc lit tags, pseudo et message', () => {
  const m = parseIrc('@badges=subscriber/12,vip/1;color=#FF0000;display-name=Alice\\sB;id=abc;bits=100 :alice!alice@alice.tmi.twitch.tv PRIVMSG #chaine :salut Lilya !');
  assert.equal(m.command, 'PRIVMSG');
  assert.equal(m.nick, 'alice');
  assert.deepEqual(m.params, ['#chaine']);
  assert.equal(m.trailing, 'salut Lilya !');
  assert.equal(m.tags['display-name'], 'Alice B');
  assert.equal(m.tags.bits, '100');
  assert.equal(parseIrc('PING :tmi.twitch.tv').command, 'PING');
  assert.equal(parseIrc(':tmi.twitch.tv CLEARCHAT #chaine :troll').trailing, 'troll');
});

test('sanitize retire liens, contrôles et répétitions', () => {
  assert.equal(sanitize('va sur https://exemple.com/x stp'), 'va sur [lien] stp');
  assert.equal(sanitize('regarde bit.ly/abc'), 'regarde [lien]');
  assert.equal(sanitize('AAAAAAAAAAAH'), 'AAAH');
  assert.equal(sanitize('a\u200b\u0007b'), 'ab');
  assert.equal(sanitize('x'.repeat(300)).length <= 200, true);
  assert.equal(sanitize('\u0001ACTION danse\u0001'), 'danse');
});

const msg = (login, text, extra = {}) => ({
  kind: 'msg', id: `${login}-${text}`, at: Date.now(), login, user: login, raw: text, text,
  roles: { sub: false, vip: false, mod: false, broadcaster: false }, bits: 0, first: false, mention: false, ...extra,
});

test('ChatQueue filtre commandes, bots, mots bloqués et rôles', () => {
  let cfg = { blockWords: 'gros mot', ignoreUsers: 'nightbot' };
  const q = new ChatQueue(() => cfg);
  assert.equal(q.push(msg('a', '!discord')), false);
  assert.equal(q.push(msg('nightbot', 'pub')), false);
  assert.equal(q.push(msg('b', 'quel GROS MOT')), false);
  assert.equal(q.push(msg('c', 'bonjour')), true);
  cfg = { minRole: 'subs' };
  assert.equal(q.push(msg('d', 'coucou')), false);
  assert.equal(q.push(msg('e', 'coucou', { roles: { sub: true } })), true);
  cfg = { onlyMentions: true };
  assert.equal(q.push(msg('f', 'hello')), false);
  assert.equal(q.push(msg('g', 'hello', { mention: true })), true);
});

test('ChatQueue choisit les meilleurs, une fois par personne, et respecte la modération', () => {
  const q = new ChatQueue(() => ({ userCooldown: 60 }));
  q.push(msg('a', 'lol'));
  q.push(msg('a', 'tu joues à quoi ?'));
  q.push(msg('b', 'salut', { mention: true }));
  q.push(msg('c', 'merci', { bits: 500 }));
  q.push(msg('d', 'à supprimer'));
  q.push({ ...msg('e', 'e vient de s’abonner'), kind: 'event' });
  q.removeMessage('d-à supprimer');
  const picked = q.take(3);
  assert.equal(picked.length, 3);
  assert.deepEqual(new Set(picked.map(p => p.login)), new Set(['e', 'c', 'b']));
  assert.ok(!q.items.some(i => i.login === 'd'));
  // Déjà répondu : en attente pendant une minute.
  q.push(msg('b', 'encore moi'));
  assert.ok(!q.take(3).some(p => p.login === 'b'));
  q.push(msg('x', 'troll'));
  q.removeUser('x');
  assert.equal(q.items.some(i => i.login === 'x'), false);
});

test('règles de réponse : commandes seulement, streamer seulement, interventions', async () => {
  const { ChatQueue } = await import('../src/main/twitch.mjs');
  const roles = { sub: false, vip: false, mod: false, broadcaster: false };
  const msg = (raw, extra = {}) => ({ kind: 'msg', id: raw, at: Date.now(), login: 'bob', user: 'Bob', raw, text: raw, roles, bits: 0, mention: false, ...extra });
  const q1 = new ChatQueue(() => ({ commandsOnly: true, trigger: 'Lilya', ignoreUsers: '' }));
  assert.equal(q1.push(msg('salut tout le monde')), false);
  assert.equal(q1.push(msg('!lilya tu préfères quel boss ?')), true);
  assert.equal(q1.items[0].text, 'tu préfères quel boss ?');
  const q2 = new ChatQueue(() => ({ onlyBroadcaster: true, ignoreUsers: '' }));
  assert.equal(q2.push(msg('coucou')), false);
  assert.equal(q2.push(msg('coucou', { roles: { ...roles, broadcaster: true } })), true);
  const q3 = new ChatQueue(() => ({ onlyMentions: true, interjectPct: 100, ignoreUsers: '' }));
  assert.equal(q3.push(msg('message sans la nommer')), true); // 100 % : toujours
  const q4 = new ChatQueue(() => ({ onlyMentions: true, interjectPct: 0, ignoreUsers: '' }));
  assert.equal(q4.push(msg('message sans la nommer')), false);
});
