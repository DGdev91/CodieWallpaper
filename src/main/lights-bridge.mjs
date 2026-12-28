// Local bridge of the light editor for the MCP server (lights-mcp.mjs): HTTP on
// 127.0.0.1, free port, random token, described in <appHome>/lights/bridge.json.
// Commands run in the editor window (window.lightsEditor.call). Nothing is exposed
// to the network.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { t } from '../shared/i18n.mjs';

export const lightsBridgeFile = home => path.join(home, 'lights', 'bridge.json');

// getWin(): editor window or null; openWin({ hidden }): opens it and waits until it is ready.
export function startLightsBridge({ home, getWin, openWin, log = () => {} }) {
  const token = crypto.randomBytes(24).toString('hex');
  const file = lightsBridgeFile(home);
  const server = http.createServer(async (req, res) => {
    const send = (code, v) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
    if (req.headers['x-token'] !== token) return send(403, { error: 'jeton invalide' });
    if (req.method !== 'POST' || req.url !== '/call') return send(404, { error: 'inconnu' });
    let body = '';
    for await (const chunk of req) { body += chunk; if (body.length > 4 * 1024 * 1024) return send(413, { error: 'trop gros' }); }
    try {
      const { tool, args } = JSON.parse(body || '{}');
      if (tool === 'open_editor') { await openWin({ hidden: !!args?.hidden }); return send(200, { result: { opened: true, hidden: !!args?.hidden } }); }
      const win = getWin();
      if (!win || win.isDestroyed()) return send(200, { error: 'L’éditeur de lumières n’est pas ouvert : appelle open_editor (hidden=true pour ne pas prendre le focus).' });
      if (tool === 'ui_screenshot') {
        // Hidden window: it does not redraw by itself.
        win.webContents.invalidate();
        await new Promise(r => setTimeout(r, 250));
        const img = await win.webContents.capturePage();
        const w = Math.min(1400, Number(args?.width) || 1180);
        return send(200, { result: { image: img.resize({ width: w }).toPNG().toString('base64') } });
      }
      const result = await win.webContents.executeJavaScript(`window.lightsEditor ? window.lightsEditor.call(${JSON.stringify(String(tool))}, ${JSON.stringify(args ?? {})}) : Promise.reject(new Error(${JSON.stringify(t('éditeur pas encore prêt'))}))`, true);
      send(200, { result });
    } catch (e) { send(200, { error: e.message }); }
  });
  server.listen(0, '127.0.0.1', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ port: server.address().port, token, pid: process.pid, startedAt: Date.now() }, null, 2));
    log(`pont MCP des lumières sur 127.0.0.1:${server.address().port}`);
  });
  return {
    stop() {
      try { server.close(); } catch { /* already closed */ }
      try { if (JSON.parse(fs.readFileSync(file, 'utf8')).token === token) fs.rmSync(file); } catch { /* already gone */ }
    },
  };
}
