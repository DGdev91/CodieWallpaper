// Petit serveur MCP de test (stdio) : un outil de lecture, un outil qui agit.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({ name: 'echo-test', version: '1.0.0' });
server.registerTool('echo', { description: 'Renvoie le texte', inputSchema: { text: z.string() }, annotations: { readOnlyHint: true } }, async ({ text }) => ({ content: [{ type: 'text', text: `écho : ${text}` }] }));
server.registerTool('write_note', { description: 'Écrit une note', inputSchema: { note: z.string() }, annotations: { destructiveHint: true } }, async ({ note }) => ({ content: [{ type: 'text', text: `note écrite (${note.length} caractères)` }] }));
await server.connect(new StdioServerTransport());
