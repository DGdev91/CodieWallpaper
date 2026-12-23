// Connexion par compte (OAuth) aux serveurs MCP en ligne : Atlassian, etc.
// L'utilisateur se connecte dans son navigateur ; le code revient sur une adresse
// locale (127.0.0.1, RFC 8252). Jetons et inscription du client sont gardés par
// l'appelant (chiffrés), jamais envoyés au Pod.
import http from 'node:http';

export const CALLBACK_PORTS = [47823, 47824, 47825, 47826];
const PAGE = ok => `<!doctype html><meta charset="utf-8"><title>Codie Wallpaper</title><body style="font:16px system-ui;background:#16161c;color:#eee;display:grid;place-items:center;height:90vh"><div>${ok ? '✓ Connexion réussie. Tu peux fermer cet onglet et revenir à Codie Wallpaper.' : '✗ La connexion a été refusée ou a échoué. Tu peux fermer cet onglet.'}</div></body>`;

// Fournisseur OAuth du SDK MCP. store : { get() → {client, tokens, verifier, port}, set(patch) }.
export class OAuthProvider {
  constructor({ store, port, open }) { Object.assign(this, { store, port, open }); this.authUrl = null; }
  get redirectUrl() { return `http://127.0.0.1:${this.port}/callback`; }
  get clientMetadata() {
    return { client_name: 'Codie Wallpaper', redirect_uris: [this.redirectUrl], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' };
  }
  clientInformation() {
    const d = this.store.get();
    // Inscription faite pour un autre port : on se réinscrit.
    return d.client && d.port === this.port ? d.client : undefined;
  }
  saveClientInformation(client) { this.store.set({ client, port: this.port }); }
  tokens() { return this.store.get().tokens; }
  saveTokens(tokens) { this.store.set({ tokens }); }
  saveCodeVerifier(verifier) { this.store.set({ verifier }); }
  codeVerifier() { return this.store.get().verifier; }
  redirectToAuthorization(url) { this.authUrl = url; }
  invalidateCredentials(scope) {
    if (scope === 'all') this.store.set({ client: undefined, tokens: undefined, verifier: undefined });
    else if (scope === 'tokens') this.store.set({ tokens: undefined });
    else if (scope === 'client') this.store.set({ client: undefined });
  }
}

// Ouvre la page de connexion et attend le retour du code sur l'adresse locale.
export function waitForCode(port, { timeoutMs = 5 * 60000 } = {}) {
  let server;
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { server?.close(); reject(new Error('connexion abandonnée (5 min)')); }, timeoutMs);
    server = http.createServer((req, res) => {
      const u = new URL(req.url, `http://127.0.0.1:${port}`);
      if (u.pathname !== '/callback') { res.writeHead(404).end(); return; }
      const code = u.searchParams.get('code');
      const err = u.searchParams.get('error_description') || u.searchParams.get('error');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGE(!!code));
      clearTimeout(timer);
      server.close();
      if (code) resolve(code); else reject(new Error(err || 'connexion refusée'));
    });
    server.on('error', e => { clearTimeout(timer); reject(e); });
  });
  const listening = new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); server.listen(port, '127.0.0.1'); });
  return { listening, done, close: () => server?.close() };
}

// Premier port local libre parmi CALLBACK_PORTS (sans le garder ouvert).
export async function freePort(preferred) {
  const list = preferred ? [preferred, ...CALLBACK_PORTS.filter(p => p !== preferred)] : CALLBACK_PORTS;
  for (const p of list) {
    const ok = await new Promise(r => { const s = http.createServer(); s.once('error', () => r(false)); s.listen(p, '127.0.0.1', () => s.close(() => r(true))); });
    if (ok) return p;
  }
  throw new Error('aucun port local libre pour la connexion');
}
