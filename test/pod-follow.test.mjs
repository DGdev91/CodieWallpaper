import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WebSocketServer } from 'ws';
import { PodFollow } from '../src/main/pod-follow.mjs';
import { PodEvents } from '../src/main/pod-events.mjs';
import { keepAlive } from '../src/main/ws-alive.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));
function setup({ pod, saved = { device: 'p', slot: 4, cloth: 3 }, wants = true, show, wall = { slot: 4, cloth: 3 } } = {}) {
  const log = [];
  const s = { pod: pod ?? { device: 'p', slot: 4, cloth: 3 }, saved, log, wall };
  s.f = new PodFollow({
    read: async () => s.pod, saved: () => s.saved, save: x => { s.saved = x; },
    onChange: x => log.push(`discussion ${x.slot}:${x.cloth}`), wantsModel: () => wants, displayed: () => s.wall,
    showModel: show ?? (async x => { log.push(`modèle ${x.slot}:${x.cloth}`); s.wall = x; }), settle: 20, retryIn: 20,
  });
  return s;
}

test('changement de personnage pendant la veille : discussion puis fond d’écran, une seule fois', async () => {
  const s = setup({ pod: { device: 'p', slot: 2, cloth: 1 } });
  await s.f.check(); await s.f.check();
  assert.deepEqual(s.log, ['discussion 2:1', 'modèle 2:1']);
  assert.deepEqual(s.saved, { device: 'p', slot: 2, cloth: 1 });
});

test('séquence réelle du Pod (versions réutilisées) : un seul changement, à la fin du chargement', async () => {
  const s = setup();
  s.pod = { device: 'p', slot: 4, cloth: 1 };
  for (const [version, loading] of [[4, true], [5, true], [7, true]]) s.f.onEvent({ slot_number: 4, cloth_number: 1, loading, version });
  await wait(50);
  assert.deepEqual(s.log, []);
  s.f.onEvent({ slot_number: 4, cloth_number: 1, loading: false, version: 7 });
  await wait(300);
  assert.deepEqual(s.log, ['discussion 4:1', 'modèle 4:1']);
});

test('premier lancement, changement fait par l’app, état identique : rien ne bouge', async () => {
  const first = setup({ saved: null });
  await first.f.check();
  assert.deepEqual(first.log, []);
  assert.deepEqual(first.saved, first.pod);
  const own = setup({ pod: { device: 'p', slot: 1, cloth: 1 }, wall: { slot: 1, cloth: 1 } });
  own.f.note(own.pod);
  await own.f.check();
  assert.deepEqual(own.log, []);
});

test('ouverture : le fond d’écran montre une autre tenue que le Pod, il est corrigé', async () => {
  for (const saved of [null, { device: 'p', slot: 4, cloth: 1 }]) {
    const s = setup({ saved, pod: { device: 'p', slot: 4, cloth: 1 } });
    await s.f.check(); await s.f.check();
    assert.deepEqual(s.log, ['modèle 4:1']);
  }
  const off = setup({ saved: null, pod: { device: 'p', slot: 4, cloth: 1 }, wants: false });
  await off.f.check();
  assert.deepEqual(off.log, []);
});

test('suivi du fond d’écran coupé : la discussion suit quand même', async () => {
  const s = setup({ pod: { device: 'p', slot: 2, cloth: 1 }, wants: false });
  await s.f.check();
  assert.deepEqual(s.log, ['discussion 2:1']);
});

test('modèle indisponible : réessayé, sans recharger la discussion deux fois', async () => {
  let n = 0;
  const s = setup({ pod: { device: 'p', slot: 2, cloth: 1 }, show: async () => { if (++n === 1) throw new Error('réseau'); } });
  await s.f.check();
  assert.equal(s.saved.slot, 4);
  await wait(300);
  assert.equal(n, 2);
  assert.equal(s.saved.slot, 2);
  assert.deepEqual(s.log, ['discussion 2:1']);
});

test('événements : abonnement, réabonnement après coupure, sujets inconnus ignorés', async () => {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise(r => wss.once('listening', r));
  const subs = [], got = [];
  let ready = 0;
  wss.on('connection', ws => {
    ws.send(JSON.stringify({ type: 'ready' }));
    ws.on('message', d => {
      subs.push(JSON.parse(d).data.events);
      ws.send(JSON.stringify({ type: 'result', success: true }));
      ws.send(JSON.stringify({ type: 'invoke', data: { name: 'outil' } }));
      ws.send(JSON.stringify({ type: 'character_model', data: { slot_number: subs.length } }));
      if (subs.length === 1) setTimeout(() => ws.terminate(), 50);
    });
  });
  const ev = new PodEvents({ dev: () => ({ host: '127.0.0.1', port: wss.address().port, signedWsQuery: () => 's=1' }), topics: ['character_model'], onEvent: (t, d) => got.push([t, d.slot_number]), onReady: () => ready++ });
  ev.start();
  for (let i = 0; i < 100 && ready < 2; i++) await wait(100); // up to 10 s on a slow machine
  await wait(100);
  ev.stop(); wss.close();
  assert.deepEqual(subs, [['character_model'], ['character_model']]);
  assert.deepEqual(got, [['character_model', 1], ['character_model', 2]]);
  assert.equal(ready, 2);
});

test('liaison morte (aucune réponse aux pings) : coupée', async () => {
  const calls = [], on = {};
  const ws = { OPEN: 1, readyState: 1, on: (e, f) => { (on[e] ??= []).push(f); }, ping: () => calls.push('ping'), terminate: () => { calls.push('terminate'); on.close.forEach(f => f()); } };
  keepAlive(ws, { every: 15 });
  await wait(300);
  assert.deepEqual(calls, ['ping', 'terminate']);
});

test('sécurité : les événements du Pod ne peuvent lancer ni outil ni tour', () => {
  for (const f of ['pod-events', 'pod-follow']) {
    const src = fs.readFileSync(new URL(`../src/main/${f}.mjs`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /tool-host|chat\.mjs|mcp-|\.send\(\{|agents/);
  }
});
