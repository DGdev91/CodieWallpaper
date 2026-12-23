// Sous-titres pour OBS : petite page servie sur 127.0.0.1 seulement, à ajouter
// comme « Source navigateur ». Elle affiche ce que dit le personnage en direct.
import http from 'node:http';

const PAGE = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Sous-titres</title>
<style>
  html, body { margin: 0; background: transparent; overflow: hidden; font-family: "Segoe UI", system-ui, sans-serif; }
  #box { position: fixed; left: 50%; bottom: 6vh; transform: translateX(-50%); max-width: 86vw; opacity: 0; transition: opacity .35s;
         background: rgb(12 12 20 / .78); color: #fff; border-radius: 14px; padding: .5em .9em; font-size: var(--size, 34px); line-height: 1.3;
         text-shadow: 0 2px 4px #000; box-shadow: 0 6px 28px rgb(0 0 0 / .4); }
  #box.on { opacity: 1; }
  #who { font-size: .55em; font-weight: 600; opacity: .8; letter-spacing: .02em; }
  #reply { font-size: .5em; opacity: .75; margin-bottom: .2em; }
  body.plain #box { background: none; box-shadow: none; text-shadow: 0 0 6px #000, 0 2px 3px #000, 0 0 2px #000; }
</style></head>
<body><div id="box"><div id="who"></div><div id="reply"></div><div id="text"></div></div>
<script>
  const q = new URLSearchParams(location.search);
  if (q.get('size')) document.documentElement.style.setProperty('--size', q.get('size') + 'px');
  if (q.get('style') === 'plain') document.body.classList.add('plain');
  const box = document.getElementById('box');
  let hide = null;
  const es = new EventSource('/events');
  es.onmessage = e => {
    const m = JSON.parse(e.data);
    clearTimeout(hide);
    document.getElementById('who').textContent = q.get('name') === '0' ? '' : (m.name || '');
    document.getElementById('reply').textContent = m.replyText || '';
    document.getElementById('text').textContent = m.text || '';
    box.classList.toggle('on', !!m.text);
    if (m.done) hide = setTimeout(() => box.classList.remove('on'), Math.max(4000, (m.text || '').length * 70));
  };
</script></body></html>`;

export class Overlay {
  constructor({ log = () => {} } = {}) {
    this.log = log;
    this.server = null;
    this.clients = new Set();
    this.port = null;
    this.last = null;
  }

  get url() { return this.port ? `http://127.0.0.1:${this.port}/` : null; }

  async start(port = 7827) {
    if (this.server && this.port === port) return this.url;
    await this.stop();
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://x');
      // Autres pages servies par le même serveur (personnage pour OBS).
      if (this.route?.(req, res, url)) return;
      const p = url.pathname;
      if (p === '/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        res.write('retry: 2000\n\n');
        if (this.last) res.write(`data: ${JSON.stringify(this.last)}\n\n`);
        this.clients.add(res);
        req.on('close', () => this.clients.delete(res));
        return;
      }
      if (p === '/' || p === '/overlay') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(PAGE);
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
    this.server = server;
    this.port = port;
    return this.url;
  }

  async stop() {
    for (const c of this.clients) c.end();
    this.clients.clear();
    const s = this.server;
    this.server = null;
    this.port = null;
    if (s) await new Promise(r => s.close(() => r()));
  }

  // { name, text, replyTo, done }
  show(m) {
    this.last = m.done ? null : m;
    const line = `data: ${JSON.stringify(m)}\n\n`;
    for (const c of this.clients) c.write(line);
  }
}
