// Lecture d'une configuration de serveur MCP collée par l'utilisateur, telle que
// la donnent les outils (ComfyUI, documentation d'un service…) :
//   JSON : { "mcpServers": { nom: {...} } } (Claude, Cursor), { "servers": {...} } (VS Code),
//          { nom: {...} }, ou un seul serveur { "command": ..., "args": [...] } / { "url": ... } ;
//   TOML : [mcp_servers.nom] de Codex (command, args, env, url) ;
//   ligne : « claude mcp add nom -- npx -y paquet », « npx -y paquet », ou une adresse https.
// Résultat : [{ name, kind: 'stdio'|'http', command, args, env, url, headers }].

const isServer = o => o && typeof o === 'object' && (typeof o.command === 'string' || typeof o.url === 'string' || typeof o.serverUrl === 'string');
const strMap = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([, v]) => v != null).map(([k, v]) => [String(k), String(v)]));

export function normalizeServer(name, o) {
  const url = o.url ?? o.serverUrl;
  if (typeof url === 'string' && url.trim()) {
    return { name: String(name || hostName(url)), kind: 'http', command: '', args: [], env: {}, url: url.trim(), headers: strMap(o.headers) };
  }
  let command = String(o.command ?? '').trim();
  let args = Array.isArray(o.args) ? o.args.map(String) : [];
  // « command »: "npx -y paquet" en une seule chaîne : on la découpe.
  if (!args.length && /\s/.test(command)) [command, ...args] = splitArgs(command);
  return { name: String(name || command || 'mcp'), kind: 'stdio', command, args, env: strMap(o.env), url: '', headers: {} };
}

function hostName(url) {
  try { return new URL(url).hostname.replace(/^(www|mcp)\./, '').split('.')[0] || 'mcp'; } catch { return 'mcp'; }
}

export function splitArgs(line) {
  return (String(line).match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) ?? []).map(x => x.replace(/^(["'])(.*)\1$/, '$2'));
}

// JSON tolérant : commentaires et virgules finales acceptés (fichiers de configuration recopiés).
function looseJson(text) {
  const clean = text
    .replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s ?? '')
    .replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(clean);
}

function fromJson(j) {
  const map = j.mcpServers ?? j.servers ?? j.mcp?.servers ?? j['mcp.servers'] ?? j.context_servers ?? null;
  if (map && typeof map === 'object') return Object.entries(map).filter(([, v]) => isServer(v)).map(([k, v]) => normalizeServer(k, v));
  if (isServer(j)) return [normalizeServer(j.name, j)];
  return Object.entries(j).filter(([, v]) => isServer(v)).map(([k, v]) => normalizeServer(k, v));
}

// TOML minimal (sections, chaînes, tableaux de chaînes, tables en ligne de chaînes).
function tomlValue(v) {
  v = v.trim();
  if (v.startsWith('"') || v.startsWith("'")) return v.slice(1, v.lastIndexOf(v[0])).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  if (v.startsWith('[')) return splitList(v.slice(1, v.lastIndexOf(']'))).map(tomlValue);
  if (v.startsWith('{')) return Object.fromEntries(splitList(v.slice(1, v.lastIndexOf('}'))).map(p => { const i = p.indexOf('='); return [p.slice(0, i).trim().replace(/^["']|["']$/g, ''), tomlValue(p.slice(i + 1))]; }));
  return v;
}
function splitList(s) {
  const out = []; let cur = '', q = null, depth = 0;
  for (const ch of s) {
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '[' || ch === '{') depth++;
    if (ch === ']' || ch === '}') depth--;
    if (ch === ',' && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function fromToml(text) {
  const servers = {};
  let target = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '').trim();
    if (!line || line.startsWith('#')) continue;
    const sec = /^\[\s*mcp_servers\.("?)([^"\].]+)\1(?:\.(env|headers|http_headers))?\s*\]$/.exec(line);
    if (sec) { const s = (servers[sec[2]] ??= {}); target = sec[3] ? (s[sec[3] === 'http_headers' ? 'headers' : sec[3]] ??= {}) : s; continue; }
    if (line.startsWith('[')) { target = null; continue; }
    const i = line.indexOf('=');
    if (target && i > 0) {
      const k = line.slice(0, i).trim().replace(/^["']|["']$/g, '');
      target[k === 'http_headers' ? 'headers' : k] = tomlValue(line.slice(i + 1));
    }
  }
  return Object.entries(servers).filter(([, v]) => isServer(v)).map(([k, v]) => normalizeServer(k, v));
}

function fromLine(text) {
  const line = text.trim().replace(/\s+/g, ' ');
  if (/^https?:\/\/\S+$/.test(line)) return [normalizeServer('', { url: line })];
  // claude mcp add [--transport http] [-e K=V] nom -- commande … | claude mcp add --transport http nom https://…
  const cl = /^claude mcp add (.+)$/.exec(line);
  if (cl) {
    const [opts, cmd] = cl[1].split(/ -- /);
    const parts = splitArgs(opts);
    const env = {};
    const rest = [];
    for (let i = 0; i < parts.length; i++) {
      if (parts[i] === '-e' || parts[i] === '--env') { const [k, ...v] = String(parts[++i]).split('='); env[k] = v.join('='); continue; }
      if (/^(-t|--transport|-s|--scope|-H|--header)$/.test(parts[i])) { i++; continue; }
      rest.push(parts[i]);
    }
    const [name, url] = rest;
    if (url && /^https?:/.test(url)) return [normalizeServer(name, { url })];
    if (cmd) { const [command, ...args] = splitArgs(cmd); return [normalizeServer(name, { command, args, env })]; }
    return [];
  }
  if (/^(npx|uvx|node|python|py|docker|deno|bunx)(\.exe|\.cmd)?\b/i.test(line)) {
    const [command, ...args] = splitArgs(line);
    const pkg = args.find(a => !a.startsWith('-')) ?? command;
    return [normalizeServer(packageName(pkg), { command, args })];
  }
  return [];
}

// « @playwright/mcp@latest » → playwright ; « comfyui-mcp » → comfyui.
export function packageName(pkg) {
  const m = /^(?:@([^/]+)\/)?([^@]+)/.exec(String(pkg)) ?? [];
  const base = String(m[2] ?? pkg).replace(/(^|[-_.])(mcp|server)(?=$|[-_.])/gi, '').replace(/^[-_.]+|[-_.]+$/g, '');
  return base || m[1] || String(pkg);
}

export function parseMcpConfig(text) {
  const s = String(text ?? '').trim();
  if (!s) throw new Error('vide');
  if (s.startsWith('{')) {
    let j;
    try { j = looseJson(s); } catch (e) { throw new Error(`JSON invalide (${e.message})`); }
    const list = fromJson(j);
    if (!list.length) throw new Error('aucun serveur trouvé dans ce JSON');
    return list;
  }
  if (/^\s*\[\s*mcp_servers\./m.test(s)) { const list = fromToml(s); if (list.length) return list; }
  const list = fromLine(s);
  if (!list.length) throw new Error('format non reconnu');
  return list;
}

// Programme nécessaire au lancement, pour prévenir l'utilisateur s'il manque.
export function prerequisiteOf(sv) {
  if (sv.kind !== 'stdio') return null;
  const c = String(sv.command).toLowerCase().replace(/\.(exe|cmd|bat)$/, '').split(/[\\/]/).pop();
  if (c === 'npx' || c === 'node' || c === 'npm') return 'node';
  if (c === 'uvx' || c === 'uv') return 'uv';
  if (c === 'docker') return 'docker';
  if (c === 'python' || c === 'py' || c === 'python3') return 'python';
  if (c === 'bunx' || c === 'bun') return 'bun';
  if (c === 'deno') return 'deno';
  return null;
}
