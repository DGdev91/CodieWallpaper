#!/usr/bin/env node
// Serveur MCP (stdio) de l'éditeur de lumières du Pod : Claude peut lire et
// composer un projet lumineux (segments, calques, images peintes), le voir
// sous forme d'image, puis le jouer, l'enregistrer ou l'appliquer sur le Pod.
// Il relaie chaque appel au pont de Codie Wallpaper (<appHome>/lights/bridge.json) :
// l'application doit tourner.   claude mcp add codie-lights -- node <chemin>/lights-mcp.mjs
// Aucune dépendance : JSON-RPC 2.0, un message par ligne.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const appHome = () => process.env.CODIE_WALLPAPER_HOME || path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'codie-wallpaper');
const BRIDGE = () => path.join(appHome(), 'lights', 'bridge.json');

const color = { type: 'string', description: 'Couleur « #rrggbb »' };
const layerSpec = {
  type: 'object',
  description: 'Calque. kind=procedural : type STATIC|BREATHE|CHASE|PULSE|BLINK, primaryColor, secondaryColor (fond du chenillard, 2e couleur), speed 1-100, brightness 0-255, ledRange {start, endInclusive} (0-16), priority IDLE|MUSIC|INTERACTION|ALERT, enabled. kind=frame_patch : fps 1-30, frames (liste d’images, chacune une liste de couleurs, une par LED de la plage ; « #000000 » = transparent), ledRange, brightness. Les couleurs s’écrivent « #rrggbb ».',
  properties: { kind: { enum: ['procedural', 'frame_patch'] }, type: { enum: ['STATIC', 'BREATHE', 'CHASE', 'PULSE', 'BLINK'] }, primaryColor: color, secondaryColor: color, speed: { type: 'integer' }, brightness: { type: 'integer' }, ledRange: { type: 'object', properties: { start: { type: 'integer' }, endInclusive: { type: 'integer' } } }, priority: { enum: ['IDLE', 'MUSIC', 'INTERACTION', 'ALERT'] }, enabled: { type: 'boolean' }, fps: { type: 'integer' }, frames: { type: 'array', items: { type: 'array', items: color } } },
};
const TOOLS = [
  { name: 'open_editor', description: 'Ouvre l’éditeur de lumières dans Codie Wallpaper (qui doit tourner). hidden=true : sans fenêtre visible, ne prend pas le focus. À utiliser sans hidden seulement si l’utilisateur veut voir l’éditeur.', inputSchema: { type: 'object', properties: { hidden: { type: 'boolean' } } } },
  { name: 'get_project', description: 'Projet ouvert (format du Pod, couleurs en #rrggbb), budget (segments, durée, calques, images), problèmes de validation, sélection et instant courant. Le Pod a 17 LED (0 à 16) ; 6 segments au plus, 300 ms à 60 s chacun, 60 s au total, 16 calques par segment, 30 images/s, 10800 images peintes au total. Les calques plus bas dans la liste recouvrent les précédents.', inputSchema: { type: 'object', properties: {} } },
  { name: 'list_presets', description: 'Modèles disponibles (Noël, arc-en-ciel, bougie, alerte raid, respiration douce).', inputSchema: { type: 'object', properties: {} } },
  { name: 'apply_preset', description: 'Remplace le projet par un modèle (point de départ).', inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
  { name: 'set_project', description: 'Remplace tout le projet : { name, segments: [{ durationMs, layers: [calque…] }] }. Les startMs et la durée totale sont recalculés.', inputSchema: { type: 'object', properties: { project: { type: 'object', properties: { name: { type: 'string' }, segments: { type: 'array', items: { type: 'object', properties: { durationMs: { type: 'integer' }, layers: { type: 'array', items: layerSpec } } } } } } }, required: ['project'] } },
  { name: 'segment', description: 'Segments (sections successives de la frise) : add (durationMs, at), update (index, durationMs), remove (index), duplicate (index), move (index, to).', inputSchema: { type: 'object', properties: { action: { enum: ['add', 'update', 'remove', 'duplicate', 'move'] }, index: { type: 'integer' }, at: { type: 'integer' }, to: { type: 'integer' }, durationMs: { type: 'integer' } }, required: ['action'] } },
  { name: 'layer', description: 'Calques d’un segment : add (layer, at), update (index, layer = champs à changer), remove (index), move (index, to).', inputSchema: { type: 'object', properties: { action: { enum: ['add', 'update', 'remove', 'move'] }, segment: { type: 'integer' }, index: { type: 'integer' }, to: { type: 'integer' }, at: { type: 'integer' }, layer: layerSpec }, required: ['action', 'segment'] } },
  { name: 'render', description: 'Image du projet entier (PNG) : une ligne par LED, le temps de gauche à droite, plus les couleurs des 17 LED à l’instant time (ms) si demandé. À regarder après chaque modification.', inputSchema: { type: 'object', properties: { width: { type: 'integer' }, time: { type: 'integer' } } } },
  { name: 'ui_screenshot', description: 'Capture de la fenêtre de l’éditeur (frise, calques, aperçu des LED).', inputSchema: { type: 'object', properties: { width: { type: 'integer' } } } },
  { name: 'select', description: 'Sélectionne un segment et un calque dans l’interface (inspecteur), et/ou se place à time (ms).', inputSchema: { type: 'object', properties: { segment: { type: 'integer' }, layer: { type: 'integer' }, time: { type: 'integer' } } } },
  { name: 'pod', description: 'Agit sur le Pod : preview (joue le brouillon sans l’enregistrer), stop_preview, save (enregistre le projet), apply (l’active). save et apply modifient le Pod : seulement si l’utilisateur l’a demandé.', inputSchema: { type: 'object', properties: { action: { enum: ['preview', 'stop_preview', 'save', 'apply'] } }, required: ['action'] } },
];

function readBridge() {
  try {
    const b = JSON.parse(fs.readFileSync(BRIDGE(), 'utf8'));
    try { process.kill(b.pid, 0); } catch { return null; }
    return b;
  } catch { return null; }
}
async function callBridge(tool, args) {
  const b = readBridge();
  if (!b) throw new Error('Codie Wallpaper ne tourne pas (ou version sans éditeur de lumières). Lance l’application, puis réessaie.');
  const r = await fetch(`http://127.0.0.1:${b.port}/call`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': b.token }, body: JSON.stringify({ tool, args }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
const text = v => ({ content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v, null, 1) }] });
async function runTool(name, args) {
  const res = await callBridge(name, args ?? {});
  if (res?.image) {
    const { image, ...rest } = res;
    const content = [{ type: 'image', data: image, mimeType: 'image/png' }];
    if (Object.keys(rest).length) content.push({ type: 'text', text: JSON.stringify(rest) });
    return { content };
  }
  return text(res);
}

const send = msg => process.stdout.write(JSON.stringify(msg) + '\n');
async function handle(msg) {
  const { id, method, params } = msg;
  const reply = result => id !== undefined && send({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: params?.protocolVersion ?? '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'codie-lights', version: '0.1.0' },
        instructions: 'Éditeur de lumières du Pod CODE27 (17 LED). Commence par get_project, compose avec segment / layer (ou set_project pour tout écrire d’un coup), puis regarde le résultat avec render. pod preview joue le brouillon sur l’appareil ; save et apply seulement si l’utilisateur le demande. open_editor avec hidden=true sauf si l’utilisateur veut voir la fenêtre.',
      });
    case 'notifications/initialized': return;
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS });
    case 'tools/call':
      try { return reply(await runTool(params.name, params.arguments)); }
      catch (e) { return reply({ content: [{ type: 'text', text: e.message }], isError: true }); }
    default: return fail(-32601, `méthode inconnue : ${method}`);
  }
}
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    try { handle(JSON.parse(line)); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON invalide' } }); }
  }
});
