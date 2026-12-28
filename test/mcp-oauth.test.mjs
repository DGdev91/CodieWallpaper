import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { McpManager } from '../src/main/mcp-host.mjs';
import { startOAuthServer } from './fixtures/mcp-oauth-server.mjs';

test('connexion par compte : NEEDS_LOGIN sans navigateur, puis connexion, puis jetons réutilisés', async () => {
  // Below 32768: Linux may hand out any higher port to the connections of the other tests.
  const srv = await startOAuthServer({ mcpPort: 19811, authPort: 19812 });
  const saved = {};
  const store = { get: () => saved, set: patch => Object.assign(saved, patch) };
  let opened = 0;
  const sv = { id: 'o1', name: 'Test', kind: 'http', url: srv.url, enabled: true };
  const m = new McpManager({ servers: () => [sv], secret: () => null, oauth: () => store,
    // "Browser": the test authorization page accepts right away and redirects to 127.0.0.1.
    openUrl: async url => {
      opened++;
      const r = await fetch(url, { redirect: 'manual' });
      const back = r.headers.get('location');
      assert.match(back, /^http:\/\/127\.0\.0\.1:\d+\/callback\?code=/);
      await fetch(back);
    } });
  try {
    await assert.rejects(m.probe(sv), e => e.code === 'NEEDS_LOGIN');
    const tools = await m.probe(sv, { interactive: true });
    assert.deepEqual(tools.map(t => t.name), ['whoami']);
    assert.equal(opened, 1);
    assert.ok(saved.tokens?.access_token);
    // Tokens kept: no more need for the browser.
    await m.refresh();
    assert.equal(m.status()[0].state, 'online');
    assert.equal(m.status()[0].auth, 'oauth');
    assert.equal(await m.call('o1', 'whoami', {}), 'connecté');
    assert.equal(opened, 1);
  } finally { await m.closeAll(); srv.close(); }
});

// The demo authorization server of the SDK does not close: we end the file.
after(() => setTimeout(() => process.exit(process.exitCode ?? 0), 50).unref());
