// Secrets on disk. Since Electron 46, safeStorage is asynchronous only: it protects
// a key, read at startup, and the rest is encrypted with it (AES-256-GCM).
// Secrets written by previous versions are read at startup, without being rewritten.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PREFIX = 'k1:';
let key = null, locked = false;
const legacy = new Map(); // old ciphertext (base64) -> plain text

export const ready = () => !!key;
// The key exists but the system does not give it back: nothing must be saved in plain text instead.
export const isLocked = () => locked;
export const LOCKED_MESSAGE = 'Les secrets de l’application sont illisibles : déverrouille le trousseau du système, puis relance Codie Wallpaper. Si le problème persiste, supprime le fichier vault.key du dossier des données ; il faudra réappairer le Pod et ressaisir tes clés.';
export function encrypt(text) {
  if (!key) throw new Error(locked ? LOCKED_MESSAGE : 'chiffrement indisponible');
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return PREFIX + Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
export function decrypt(sealed) {
  if (legacy.has(sealed)) return legacy.get(sealed);
  if (!key || !sealed.startsWith(PREFIX)) throw new Error('secret illisible');
  const b = Buffer.from(sealed.slice(PREFIX.length), 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 });
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

// Ciphertexts saved by the application in its folder.
function stored(dir) {
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } };
  const s = read('settings.json') ?? {}, pods = read('pods.json');
  const list = [read('device.json'), ...(Array.isArray(pods) ? pods : [])].map(d => d?.secretEnc);
  for (const k of ['mcpSecrets', 'mcpOAuth', 'platformSecrets']) list.push(...Object.values(s[k] ?? {}));
  try { // the off-memory history is a binary file
    const f = fs.readFileSync(path.join(dir, 'offline-chat.bin'));
    list.push(f.toString('utf8', 0, 3) === PREFIX ? null : f.toString('base64'));
  } catch { /* none */ }
  return list.filter(v => typeof v === 'string' && !v.startsWith(PREFIX));
}

// store: safeStorage; dir: application folder. To be awaited before reading a secret.
export async function init(store, dir) {
  key = null;
  locked = false;
  legacy.clear();
  const file = path.join(dir, 'vault.key');
  if (!await store.isAsyncEncryptionAvailable()) { locked = fs.existsSync(file); return false; }
  for (const v of stored(dir)) {
    try { legacy.set(v, (await store.decryptStringAsync(Buffer.from(v, 'base64'))).result); } catch { /* unreadable: left as is */ }
  }
  let saved = null;
  try { saved = fs.readFileSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (saved) {
    // Locked keyring or unreadable key: never replace it, the secrets would be lost.
    try { key = Buffer.from((await store.decryptStringAsync(saved)).result, 'base64'); } catch { locked = true; return false; }
  } else {
    const fresh = crypto.randomBytes(32);
    const sealed = await store.encryptStringAsync(fresh.toString('base64'));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, sealed, { mode: 0o600 });
    key = fresh;
  }
  return true;
}
