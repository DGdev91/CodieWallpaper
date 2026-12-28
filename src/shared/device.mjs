// Signed client of the CODE27 local API (codie-openapi-en.json).
// Signature: HMAC-SHA256(local_secret, METHOD|PATH|TIMESTAMP|NONCE|PAYLOAD_MODE|BODY_HASH|USER_ID).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const sha256Hex = data => crypto.createHash('sha256').update(data).digest('hex');
const EMPTY_HASH = sha256Hex('');

export const appHome = () => process.env.CODIE_WALLPAPER_HOME
  || path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'codie-wallpaper');

const CRED_FILE = () => path.join(appHome(), 'device.json');

export class DeviceError extends Error {
  constructor(status, code, message) { super(message || code || `HTTP ${status}`); this.status = status; this.code = code; }
}

// The secret is encrypted with a key protected by the system when running under
// Electron (vault.mjs); on the command line it is stored in plain text in the user
// profile.
let protector = null;
export function setProtector(p) { protector = p; }

export function loadDevice() {
  try {
    const raw = JSON.parse(fs.readFileSync(CRED_FILE(), 'utf8'));
    if (raw.secretEnc && protector) raw.secret = protector.decrypt(raw.secretEnc);
    return raw.secret ? raw : null;
  } catch { return null; }
}

function sealed(d) {
  const out = { ...d };
  if (protector) { out.secretEnc = protector.encrypt(d.secret); delete out.secret; }
  return out;
}

// Active Pod: device.json. All paired Pods: pods.json (credentials encrypted the
// same way), to switch from one to another without pairing again.
export function saveDevice(d) {
  fs.mkdirSync(appHome(), { recursive: true });
  // Read the list before writing device.json: otherwise the old Pod (versions from
  // before pods.json) would be replaced instead of kept.
  const others = readPods().filter(p => p.deviceId !== d.deviceId);
  const out = sealed(d);
  fs.writeFileSync(CRED_FILE(), JSON.stringify(out, null, 2));
  writePods([...others, out]);
}

const PODS_FILE = () => path.join(appHome(), 'pods.json');
function readPods() {
  let list = [];
  try { list = JSON.parse(fs.readFileSync(PODS_FILE(), 'utf8')); } catch { /* first Pod */ }
  if (!Array.isArray(list)) list = [];
  // Previous versions: only device.json exists.
  if (!list.length) {
    try { const raw = JSON.parse(fs.readFileSync(CRED_FILE(), 'utf8')); if (raw.secret || raw.secretEnc) list = [raw]; } catch { /* none */ }
  }
  return list;
}
function writePods(list) {
  fs.mkdirSync(appHome(), { recursive: true });
  fs.writeFileSync(PODS_FILE(), JSON.stringify(list, null, 2));
}

// Paired Pods, without their secrets; active = the one the application uses.
export function listDevices() {
  const active = loadDevice()?.deviceId ?? null;
  return readPods().map(p => ({ deviceId: p.deviceId, host: p.host, port: p.port, name: p.name ?? null, label: p.label ?? null, active: p.deviceId === active }));
}
export function activateDevice(deviceId) {
  const p = readPods().find(x => x.deviceId === deviceId);
  if (!p) throw new Error('Pod inconnu');
  fs.writeFileSync(CRED_FILE(), JSON.stringify(p, null, 2));
}
// Forgets a Pod; if it was the active one, another paired Pod takes its place (or none).
export function forgetDevice(deviceId) {
  const rest = readPods().filter(x => x.deviceId !== deviceId);
  writePods(rest);
  if (loadDevice()?.deviceId === deviceId || !loadDevice()) {
    if (rest[0]) fs.writeFileSync(CRED_FILE(), JSON.stringify(rest[0], null, 2));
    else fs.rmSync(CRED_FILE(), { force: true });
  }
}
export function renameDevice(deviceId, label) {
  writePods(readPods().map(p => p.deviceId === deviceId ? { ...p, label: String(label ?? '').trim().slice(0, 40) || null } : p));
}

function headersFor(method, p, payloadMode, bodyHash, cred) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomBytes(16).toString('hex');
  const canonical = [method, p, timestamp, nonce, payloadMode, bodyHash, cred.userId].join('|');
  const h = {
    'X-Local-Sig': crypto.createHmac('sha256', cred.secret).update(canonical).digest('hex'),
    'X-Local-Nonce': nonce,
    'X-Local-Timestamp': timestamp,
    'X-Local-Payload-Mode': payloadMode,
    'X-Local-Body-Hash': bodyHash,
    'X-Local-User-Id': cred.userId,
  };
  if (cred.sessionId) h['X-Local-Session-Id'] = cred.sessionId;
  return h;
}

export class Device {
  constructor({ host, port = 8081, cred = null }) {
    this.host = host; this.port = port; this.cred = cred;
  }
  get base() { return `http://${this.host}:${this.port}`; }

  static fromSaved() {
    const d = loadDevice();
    return d ? new Device({ host: d.host, port: d.port, cred: { secret: d.secret, userId: d.userId, sessionId: d.sessionId } }) : null;
  }

  async #fetch(method, p, { body, headers = {}, raw = false, timeout = 15000 } = {}) {
    const res = await fetch(this.base + p, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(timeout) });
    if (raw && res.ok && !(res.headers.get('content-type') || '').includes('json')) {
      return Buffer.from(await res.arrayBuffer());
    }
    const text = await res.text();
    let parsed = null; try { parsed = text ? JSON.parse(text) : null; } catch { /* raw text */ }
    if (!res.ok || parsed?.success === false) throw new DeviceError(res.status, parsed?.code, parsed?.message || parsed?.error || text.slice(0, 200));
    return parsed?.data ?? parsed;
  }

  // Signed JSON request. path includes /v1/api; the query is not signed.
  request(method, p, body, opts = {}) {
    method = method.toUpperCase();
    const text = body === undefined ? '' : JSON.stringify(body);
    const headers = this.cred ? headersFor(method, p.split('?')[0], text ? 'json' : 'empty', text ? sha256Hex(text) : EMPTY_HASH, this.cred) : {};
    if (text) headers['content-type'] = 'application/json';
    return this.#fetch(method, p, { body: text || undefined, headers, ...opts });
  }

  get(p, opts) { return this.request('GET', p, undefined, opts); }
  // Binary (ZIP, images): returns a Buffer.
  getBinary(p) { return this.request('GET', p, undefined, { raw: true, timeout: 120000 }); }

  postForm(p, form, timeout = 60000) {
    const headers = headersFor('POST', p.split('?')[0], 'multipart', 'UNSIGNED-PAYLOAD', this.cred);
    return this.#fetch('POST', p, { body: form, headers, timeout });
  }

  // Signature parameters of a WebSocket connection: GET on the real path, empty body,
  // passed in the query rather than in headers.
  signedWsQuery(p) {
    const h = headersFor('GET', p, 'empty', EMPTY_HASH, this.cred);
    const q = new URLSearchParams({
      sig: h['X-Local-Sig'], timestamp: h['X-Local-Timestamp'], nonce: h['X-Local-Nonce'],
      payload_mode: 'empty', body_hash: EMPTY_HASH, user_id: this.cred.userId,
    });
    if (this.cred.sessionId) q.set('session_id', this.cred.sessionId);
    return q.toString();
  }

  // --- Pairing --------------------------------------------------------
  ping() { return this.#fetch('GET', '/v1/api/auth/ping', { timeout: 4000 }); }
  bootstrap() { return this.#fetch('GET', '/v1/api/auth/bootstrap', { timeout: 4000 }); }
  pairRequest() {
    return this.#fetch('POST', '/v1/api/auth/pair/request', { body: '{}', headers: { 'content-type': 'application/json' } });
  }
  async pairConfirm(challengeId, code) {
    const boot = await this.bootstrap();
    const d = await this.#fetch('POST', '/v1/api/auth/pair/confirm', {
      body: JSON.stringify({ challenge_id: challengeId, pairing_code: String(code).trim(), auth_scope: 'permanent' }),
      headers: { 'content-type': 'application/json' },
    });
    if (typeof d?.local_secret !== 'string') throw new Error('Réponse d’appairage inattendue');
    const saved = {
      host: this.host, port: this.port, deviceId: d.device_id, name: d.name ?? null,
      userId: boot.user_id, secret: d.local_secret, sessionId: d.local_session_id || '',
      sessionExpiresAt: d.local_session_expires_at_ms || 0, pairedAt: Date.now(),
    };
    saveDevice(saved);
    this.cred = { secret: saved.secret, userId: saved.userId, sessionId: saved.sessionId };
    return saved;
  }
  pairCancel(challengeId) {
    return this.#fetch('POST', '/v1/api/auth/pair/cancel', { body: JSON.stringify({ challenge_id: challengeId }), headers: { 'content-type': 'application/json' } });
  }
}

export const API = '/v1/api/data/user';
