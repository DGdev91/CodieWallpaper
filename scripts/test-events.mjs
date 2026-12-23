// Test des remerciements du stream, hors ligne : de faux événements Twitch sont
// injectés ; un faux service de conversation note ce qui serait envoyé au Pod.
//   npx electron scripts/test-events.mjs
import { app } from 'electron';
import { ScreenShare } from '../src/main/screen-share.mjs';

app.whenReady().then(async () => {
  const sent = [], cancelled = [];
  const chat = { active: new Map([['tour-en-cours', {}]]), busy: false, lastState: 'Idle',
    send: async r => { sent.push(r); return { turnId: `t${sent.length}` }; }, cancel: async id => { cancelled.push(id); } };
  const hooks = { speaking: () => false, stopVoice: () => cancelled.push('voix'), onEvent: g => console.log('crochet', g.key, g.user, g.count) };
  const cfg = { watchScreen: false, twitch: { enabled: true, channel: 'test', onlyMentions: false }, events: { group: true, groupWindow: 1, maxInterrupt: 0, rules: {} } };
  const share = new ScreenShare({ chat, config: () => cfg, context: () => ({ slot: 1, speech: 'none', names: ['Lilya'] }), emit: () => {}, hooks });
  share.twitch.state = 'connected'; share.twitch.channel = 'test';
  const roles = { sub: false, vip: false, mod: false, broadcaster: false };
  const ev = (event, count, user, extra = {}) => share.twitch.onMessage({ kind: 'event', event, count, said: '', id: `${event}${count}${user}`, at: Date.now(), login: user.toLowerCase(), user, raw: '', text: `${user} ${event}`, roles, bits: 0, ...extra });
  ev('subgift', 1, 'Alice');                     // 1 offert : sous le seuil (5)
  ev('submysterygift', 5, 'Bob');                // 5 offerts : interruption
  share.twitch.onMessage({ kind: 'msg', id: 'b1', at: Date.now(), login: 'chloe', user: 'Chloé', raw: 'cheer100 coucou', text: 'coucou', roles, bits: 100, mention: false }); // 100 bits : simple message
  ev('raid', 42, 'Dan');                          // raid 42 : interruption
  await new Promise(r => setTimeout(r, 1800));
  console.log('envoyés :', sent.map(s => `${s.source}${s.interrupt ? ' (interrompt)' : ''} : ${s.text.slice(0, 90)}`));
  console.log('annulés :', cancelled.join(', '));
  console.log('file du chat :', share.queue.items.map(i => `${i.kind}:${i.user}`).join(', '));
  const ok = sent.length === 2 && sent.every(s => s.source === 'event' && s.interrupt) && /Bob/.test(sent[0].text) && /5/.test(sent[0].text) && /Dan/.test(sent[1].text) && share.queue.items.some(i => i.user === 'Chloé');
  console.log(ok ? 'RÉSULTAT : OK' : 'RÉSULTAT : ÉCHEC');
  app.exit(ok ? 0 : 1);
});
