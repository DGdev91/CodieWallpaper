import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocketServer } from 'ws';
import { ToolHost } from '../src/main/tool-host.mjs';

// Faux Pod : enveloppe { type, data } comme le vrai (appel dans data, réponse dans data).
test('exécutrice : appel lu dans data, réponse enveloppée, conversation contaminée bloquée', async () => {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise(r => wss.once('listening', r));
  const port = wss.address().port;
  const replies = [];
  const got = new Promise(resolve => {
    wss.on('connection', ws => {
      ws.send(JSON.stringify({ type: 'ready', data: { revision: 1 } }));
      ws.send(JSON.stringify({ type: 'invoke', data: { invocation_id: 'i1', name: 'echo', session_id: 's-ok', turn_id: 't1', arguments: { texte: 'salut' } } }));
      ws.send(JSON.stringify({ type: 'invoke', data: { invocation_id: 'i2', name: 'echo', session_id: 's-chat', turn_id: 't2', arguments: { texte: 'piège' } } }));
      ws.on('message', d => { replies.push(JSON.parse(d)); if (replies.length === 2) resolve(); });
    });
  });
  const calls = [];
  const host = new ToolHost({
    dev: () => ({ host: '127.0.0.1', port, signedWsQuery: () => 'sig=test' }),
    id: () => '00000000-0000-4000-8000-000000000000',
    tools: () => [{ spec: { name: 'echo' }, handler: async (args, ctx) => { calls.push([args, ctx.sessionId]); return { status: 'succeeded', data: { result: args.texte } }; } }],
  });
  host.taint('s-chat', 'chat Twitch');
  host.wanted = true;
  host.connect();
  await got;
  host.wanted = false; host.ws?.close(); wss.close();
  const byId = Object.fromEntries(replies.map(r => [r.data.invocation_id, r]));
  assert.equal(byId.i1.type, 'result');
  assert.deepEqual(byId.i1.data, { invocation_id: 'i1', status: 'succeeded', data: { result: 'salut' } });
  assert.equal(byId.i2.data.status, 'failed');
  assert.equal(byId.i2.data.code, 'BLOCKED_UNTRUSTED_CONTEXT');
  assert.deepEqual(calls, [[{ texte: 'salut' }, 's-ok']]); // l'outil n'a jamais tourné pour la conversation contaminée
});

test('exécutrice : une liaison remplacée ne relance pas de reconnexion (pas de boucle)', async () => {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise(r => wss.once('listening', r));
  let connections = 0;
  // Comme le Pod : la dernière connexion remplace la précédente.
  let current = null;
  wss.on('connection', ws => { connections++; current?.close(); current = ws; ws.send(JSON.stringify({ type: 'ready', data: {} })); });
  const host = new ToolHost({ dev: () => ({ host: '127.0.0.1', port: wss.address().port, signedWsQuery: () => 'sig=test' }), id: () => 'x', tools: () => [] });
  host.wanted = true;
  host.connect();
  await new Promise(r => setTimeout(r, 300));
  // Redéclaration : la liaison est remplacée.
  const old = host.ws; host.ws = null; old.close(); host.connect();
  await new Promise(r => setTimeout(r, 2500));
  host.wanted = false; host.ws?.close(); wss.close();
  assert.equal(connections, 2);
});
