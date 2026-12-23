// Serveur MCP de test protégé par OAuth (composants du SDK), pour tester la connexion par compte.
import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { mcpAuthMetadataRouter, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { setupAuthServer } from '@modelcontextprotocol/sdk/examples/server/demoInMemoryOAuthProvider.js';
import { z } from 'zod';

export async function startOAuthServer({ mcpPort, authPort }) {
  const mcpUrl = new URL(`http://127.0.0.1:${mcpPort}/mcp`);
  const meta = setupAuthServer({ authServerUrl: new URL(`http://127.0.0.1:${authPort}`), mcpServerUrl: mcpUrl, strictResource: false });
  const verifier = { verifyAccessToken: async token => {
    const r = await fetch(meta.introspection_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) });
    if (!r.ok) throw new Error('jeton invalide');
    const d = await r.json();
    return { token, clientId: d.client_id, scopes: d.scope ? d.scope.split(' ') : [], expiresAt: d.exp };
  } };
  const app = express();
  app.use(express.json());
  app.use(mcpAuthMetadataRouter({ oauthMetadata: meta, resourceServerUrl: mcpUrl, scopesSupported: ['mcp:tools'], resourceName: 'Test' }));
  const auth = requireBearerAuth({ verifier, requiredScopes: [], resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl) });
  app.post('/mcp', auth, async (req, res) => {
    const server = new McpServer({ name: 'oauth-test', version: '1.0.0' });
    server.registerTool('whoami', { description: 'Qui suis-je', inputSchema: { x: z.string().optional() }, annotations: { readOnlyHint: true } }, async () => ({ content: [{ type: 'text', text: 'connecté' }] }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  const srv = await new Promise(r => { const s = app.listen(mcpPort, '127.0.0.1', () => r(s)); });
  return { url: mcpUrl.href, close: () => srv.close() };
}
