import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpManager } from '../src/main/mcp-host.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

test('client MCP : connexion stdio, outils, appel, permissions', async () => {
  const servers = [{ id: 's1', name: 'Echo', kind: 'stdio', command: process.execPath, args: [path.join(here, 'fixtures', 'mcp-echo-server.mjs')], enabled: true, tools: [{ name: 'echo', perm: 'allow' }] }];
  const m = new McpManager({ servers: () => servers, secret: () => null });
  try {
    await m.refresh();
    const st = m.status()[0];
    assert.equal(st.state, 'online', st.error ?? '');
    assert.deepEqual(st.tools.map(x => [x.name, x.risk]).sort(), [['echo', 'read'], ['write_note', 'consequential']]);
    assert.equal(await m.call('s1', 'echo', { text: 'bonjour' }), 'écho : bonjour');
    // write_note : masqué par défaut (aucune permission donnée) : jamais déclaré au Pod.
    const specs = m.podSpecs();
    assert.deepEqual(specs.map(s => s.spec.parameters.properties.tool.enum).flat(), ['echo']);
  } finally { await m.closeAll(); }
});
