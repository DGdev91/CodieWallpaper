import test from 'node:test';
import assert from 'node:assert/strict';
import { riskOf, defaultPerm, slugOf, McpManager } from '../src/main/mcp-host.mjs';

test('risque et permission par défaut d’un outil MCP', () => {
  assert.equal(riskOf({ annotations: { readOnlyHint: true } }), 'read');
  assert.equal(riskOf({ annotations: { destructiveHint: true } }), 'consequential');
  assert.equal(riskOf({}), 'reversible');
  assert.equal(defaultPerm({ annotations: { readOnlyHint: true } }), 'ask');
  assert.equal(defaultPerm({}), 'hidden'); // jamais autorisé sans action de l'utilisateur
});

test('noms d’outils valides pour le Pod', () => {
  const used = new Set();
  const a = slugOf('ComfyUI', used), b = slugOf('Mails & Agenda !', used), c = slugOf('ComfyUI', used), d = slugOf('123 serveur', used);
  for (const s of [a, b, c, d]) assert.match(`mcp_${s}_ask`, /^[a-z][a-z0-9_]{0,23}$/);
  assert.notEqual(a, c);
});

test('déclarations : outils masqués exclus, « demander d’abord » à part', () => {
  const m = new McpManager({ servers: () => [{ id: 's1', name: 'Mails', enabled: true, tools: [{ name: 'send_mail', perm: 'hidden' }, { name: 'search_mail', perm: 'ask' }, { name: 'count', perm: 'allow' }] }], secret: () => null });
  m.live.set('s1', { state: 'online', tools: [
    { name: 'send_mail', description: 'Envoyer', inputSchema: { properties: { to: {} } }, annotations: { destructiveHint: true } },
    { name: 'search_mail', description: 'Chercher', inputSchema: { properties: { q: {} } }, annotations: { readOnlyHint: true } },
    { name: 'count', description: 'Compter', inputSchema: { properties: {} }, annotations: { readOnlyHint: true } },
  ] });
  const specs = m.podSpecs();
  assert.deepEqual(specs.map(s => [s.spec.name, s.spec.confirmation_required, s.spec.parameters.properties.tool.enum]), [['mcp_mails', false, ['count']], ['mcp_mails_ask', false, ['search_mail']]]); // confirmation faite sur le PC par Codie Wallpaper
  assert.match(specs[1].spec.description, /approves each call on their PC/);
  assert.ok(specs.every(s => !JSON.stringify(s.spec).includes('send_mail')));
});

test('déclarations : description sous la limite du Pod (512), même avec beaucoup d’outils', async () => {
  const { podReady, POD_DESCRIPTION_MAX } = await import('../src/main/tool-host.mjs');
  const tools = Array.from({ length: 25 }, (_, i) => ({ name: `browser_tool_${i}`, description: 'Une description assez longue pour remplir la place. '.repeat(5), inputSchema: { properties: { target: {}, filename: {} } }, annotations: { readOnlyHint: true } }));
  const m = new McpManager({ servers: () => [{ id: 'b', name: 'Navigateur', note: 'Navigateur web : ouvrir des pages, chercher, lire', enabled: true, tools: [] }], secret: () => null });
  m.live.set('b', { state: 'online', tools });
  const [{ spec }] = m.podSpecs();
  assert.ok(spec.description.length <= POD_DESCRIPTION_MAX, `description de ${spec.description.length} caractères`);
  assert.equal(spec.parameters.properties.tool.enum.length, 25);
  assert.match(spec.parameters.properties.tool.description, /browser_tool_24\(target, filename\)/);
  assert.ok(JSON.stringify(spec.parameters).length < 8192); // limite du schéma
  // Version liée au contenu : une définition modifiée change de version (sinon 409 TOOL_VERSION_CONFLICT).
  const a = podReady(spec), b = podReady(spec), c = podReady({ ...spec, risk: 'consequential' });
  assert.equal(a.version, b.version);
  assert.notEqual(a.version, c.version);
  assert.match(a.version, /^[A-Za-z0-9_.-]{1,32}$/);
  assert.equal(podReady({ ...spec, description: 'é'.repeat(900) }).description.length, POD_DESCRIPTION_MAX);
});

test('résultat d’outil ramené sous la limite du Pod (16 Ko, accents et JSON compris)', async () => {
  const { fitData, POD_RESULT_MAX } = await import('../src/main/tool-host.mjs');
  const mails = Array.from({ length: 400 }, (_, i) => `{"de":"équipe ${i}","objet":"Réunion « été » n°${i}","lu":false}`).join('\n');
  assert.ok(mails.length < 30000);
  const out = fitData({ result: mails });
  assert.ok(Buffer.byteLength(JSON.stringify(out)) <= POD_RESULT_MAX - 1024);
  assert.match(out.result, /résultat tronqué/);
  const small = { result: 'trois courriels non lus' };
  assert.equal(fitData(small), small);
});

test('changer les permissions ne rouvre pas la connexion MCP', async () => {
  const { connKey } = await import('../src/main/mcp-host.mjs');
  const sv = { id: 'm', name: 'mailhub', kind: 'stdio', command: 'MailHub.exe', args: [], tools: [{ name: 'list_messages', perm: 'ask' }] };
  assert.equal(connKey(sv), connKey({ ...sv, name: 'Courriels', note: 'x', tools: [{ name: 'list_messages', perm: 'allow' }] }));
  assert.notEqual(connKey(sv), connKey({ ...sv, args: ['--port', '1'] }));
});

test('arguments ajustés au schéma de l’outil (types devinés par le modèle)', async () => {
  const { coerceArgs } = await import('../src/main/mcp-host.mjs');
  const schema = { type: 'object', required: ['text'], properties: { text: { type: 'string' }, regex: { type: 'string' }, maxResults: { type: 'number' }, depth: { type: 'integer' }, exact: { type: 'boolean' }, tags: { type: 'array' } } };
  assert.deepEqual(coerceArgs({ text: 'Codie Wallpaper', regex: false, maxResults: '10', depth: '12.4', exact: 'true', tags: 'a' }, schema),
    { text: 'Codie Wallpaper', maxResults: 10, depth: 12, exact: true, tags: ['a'] });
  assert.deepEqual(coerceArgs({ text: 5, autre: 'inchangé' }, schema), { text: '5', autre: 'inchangé' });
  assert.deepEqual(coerceArgs({ url: 'https://example.com' }, undefined), { url: 'https://example.com' });
});
