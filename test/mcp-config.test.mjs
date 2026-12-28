import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMcpConfig, prerequisiteOf } from '../src/shared/mcp-config.mjs';

test('JSON de Claude / Cursor, avec commentaire et virgule finale', () => {
  const list = parseMcpConfig(`{
    // copied from a documentation
    "mcpServers": {
      "comfyui": { "command": "uvx", "args": ["comfyui-mcp"], "env": { "COMFY_URL": "http://127.0.0.1:8188", }, },
      "jira": { "type": "http", "url": "https://mcp.example.com/mcp", "headers": { "Authorization": "Bearer abc" } }
    }
  }`);
  assert.deepEqual(list.map(s => [s.name, s.kind]), [['comfyui', 'stdio'], ['jira', 'http']]);
  assert.deepEqual(list[0].args, ['comfyui-mcp']);
  assert.equal(list[0].env.COMFY_URL, 'http://127.0.0.1:8188');
  assert.equal(list[1].headers.Authorization, 'Bearer abc');
});

test('VS Code, serveur seul, commande en une chaîne', () => {
  assert.equal(parseMcpConfig('{"servers":{"pw":{"command":"npx","args":["@playwright/mcp@latest"]}}}')[0].name, 'pw');
  const one = parseMcpConfig('{"command":"npx -y @modelcontextprotocol/server-filesystem \\"C:\\\\Mes docs\\""}')[0];
  assert.equal(one.command, 'npx');
  assert.deepEqual(one.args, ['-y', '@modelcontextprotocol/server-filesystem', 'C:\\Mes docs']);
});

test('TOML de Codex', () => {
  const [s] = parseMcpConfig(`[mcp_servers.comfy]
command = "npx"
args = ["-y", "comfy-mcp"]
env = { "COMFY_HOST" = "127.0.0.1" }

[mcp_servers.comfy.env]
TOKEN = "x"`);
  assert.equal(s.name, 'comfy');
  assert.deepEqual(s.args, ['-y', 'comfy-mcp']);
  assert.deepEqual(s.env, { COMFY_HOST: '127.0.0.1', TOKEN: 'x' });
});

test('lignes de commande et adresse', () => {
  const [a] = parseMcpConfig('claude mcp add -e KEY=val docs -- npx -y docs-mcp');
  assert.deepEqual([a.name, a.command, a.args, a.env], ['docs', 'npx', ['-y', 'docs-mcp'], { KEY: 'val' }]);
  const [b] = parseMcpConfig('claude mcp add --transport http atlassian https://mcp.atlassian.com/v2/mcp');
  assert.deepEqual([b.name, b.kind, b.url], ['atlassian', 'http', 'https://mcp.atlassian.com/v2/mcp']);
  assert.equal(parseMcpConfig('https://mcp.atlassian.com/v2/mcp')[0].name, 'atlassian');
  assert.equal(parseMcpConfig('npx @playwright/mcp@latest --browser chrome')[0].name, 'playwright');
  assert.throws(() => parseMcpConfig('bonjour'), /non reconnu/);
  assert.throws(() => parseMcpConfig('{"a": 1}'), /aucun serveur/);
});

test('programme nécessaire', () => {
  assert.equal(prerequisiteOf({ kind: 'stdio', command: 'npx' }), 'node');
  assert.equal(prerequisiteOf({ kind: 'stdio', command: 'C:\\x\\uvx.exe' }), 'uv');
  assert.equal(prerequisiteOf({ kind: 'http', url: 'https://x' }), null);
});
