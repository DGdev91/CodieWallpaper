import test from 'node:test';
import assert from 'node:assert/strict';
import { ChatService } from '../src/main/chat.mjs';

// Format réel du Pod : une photo envoyée avec du texte = deux messages (image + image_text).
const items = [
  { chat_id: 'p1', role: 'user', content_type: 'image', content: 'uuid-photo-1', turn_id: 't1', created_at: '2026-12-23T00:10:00.1Z', metadata: '{"aspect_ratio":1.7}' },
  { chat_id: 'q1', role: 'user', content_type: 'image_text', content: '[image][Capture de mon jeu] Jeu : Cristal Quest.\nDécris ce qui se passe.', turn_id: 't1', created_at: '2026-12-23T00:10:00.2Z', metadata: '{"image_chat_id":"p1"}' },
  { chat_id: 'r1', role: 'assistant', content_type: 'text', content: 'Un boss de cristal !', turn_id: 't1', created_at: '2026-12-23T00:10:05Z' },
  { chat_id: 'p2', role: 'user', content_type: 'image', content: '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b', turn_id: 't2', created_at: '2026-12-23T00:12:00.1Z' },
  { chat_id: 'q2', role: 'user', content_type: 'image_text', content: '[image]Regarde mon café', turn_id: 't2', created_at: '2026-12-23T00:12:00.2Z', metadata: '{"image_chat_id":"p2"}' },
  { chat_id: 'r2', role: 'assistant', content_type: 'text', content: 'Joli latte !', turn_id: 't2', created_at: '2026-12-23T00:12:04Z' },
];

test('historique : commentaire du jeu = sa réponse seule, photo + texte = un seul message', async () => {
  const chat = new ChatService({ dev: () => ({ get: async () => ({ items, has_more: false }) }), emit() {} });
  const { items: out } = await chat.history(4, null);
  assert.deepEqual(out.map(i => [i.role, i.text, i.tag ?? null, i.imageId ?? null]), [
    ['bot', 'Un boss de cristal !', ['🎮 À propos de {game}', { game: 'Cristal Quest' }], null],
    ['user', 'Regarde mon café', null, '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b'], // la photo s'affiche avec le texte
    ['bot', 'Joli latte !', null, null],
  ]);
});
