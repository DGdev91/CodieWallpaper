import test from 'node:test';
import assert from 'node:assert/strict';
import { recap, isExternal } from '../src/shared/offline-context.mjs';
import { toolsFor } from '../src/main/chat.mjs';

const items = [
  { source: 'game', user: '📷 Capture du jeu', bot: 'Un boss ! Tu veux que je t’aide à trouver son point faible ?', slot: 1 },
  { source: 'mic', user: 'Oui, aide-moi', bot: 'Vise le cristal sur son dos.', slot: 1 },
  { source: 'chat', user: 'Merci !', bot: 'Avec plaisir.', slot: 1, ext: true }, // réponse faite avec un rappel extérieur
  { source: 'chat', user: 'Autre personnage', bot: 'Salut', slot: 2 },
];

test('rappel hors mémoire : derniers échanges du personnage, marqué extérieur si besoin', () => {
  const r = recap(items, { slot: 1 });
  assert.equal(r.external, true);
  assert.equal(r.lines.length, 6);
  assert.match(r.lines[0], /^Moi : 📷 Capture du jeu/);
  assert.ok(!r.lines.some(l => l.includes('Autre personnage'))); // autre personnage exclu
  assert.equal(recap(items, { slot: 1, max: 1 }).lines.length, 2);
  assert.ok(recap([{ source: 'chat', user: 'x'.repeat(500), bot: '' }]).lines[0].length < 240); // raccourci
});

test('sécurité : la consigne globale (micro) ne reçoit jamais un échange extérieur', () => {
  const r = recap(items, { slot: 1, trustedOnly: true });
  assert.equal(r.external, false);
  assert.deepEqual(r.lines, ['Moi : Oui, aide-moi', 'Toi : Vise le cristal sur son dos.']);
  assert.ok(isExternal({ source: 'twitch' }) && isExternal({ source: 'screen' }) && isExternal({ source: 'chat', ext: true }));
});

test('sécurité : un message qui porte un rappel extérieur part sans outils', () => {
  assert.equal(toolsFor({ source: 'chat', image: null }), 'all');
  assert.equal(toolsFor({ source: 'chat', image: null, externalContext: true }), 'none');
  assert.equal(toolsFor({ source: 'mic', image: null, externalContext: true }), 'none');
  assert.equal(toolsFor({ source: 'game', image: null, externalContext: false }), 'none');
});
