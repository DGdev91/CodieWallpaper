// Appairage en ligne de commande.
//   node scripts/pair.mjs request [ip]      -> affiche un code sur le Codie
//   node scripts/pair.mjs confirm <code>    -> termine l'appairage
import fs from 'node:fs';
import path from 'node:path';
import { Device, appHome } from '../src/shared/device.mjs';

const PENDING = path.join(appHome(), 'pair-pending.json');
const [cmd, arg] = process.argv.slice(2);

if (cmd === 'request') {
  const host = arg;
  if (!host) { console.error('Usage : node scripts/pair.mjs <adresse IP du Pod>'); process.exit(1); }
  const dev = new Device({ host });
  await dev.ping();
  const r = await dev.pairRequest();
  fs.mkdirSync(appHome(), { recursive: true });
  fs.writeFileSync(PENDING, JSON.stringify({ host, challengeId: r.challenge_id, expiresAt: r.expires_at_ms }));
  console.log(`Code affiché sur le Codie (${host}). Valide jusqu'à ${new Date(r.expires_at_ms).toLocaleTimeString()}.`);
} else if (cmd === 'confirm' && arg) {
  const p = JSON.parse(fs.readFileSync(PENDING, 'utf8'));
  const dev = new Device({ host: p.host });
  const saved = await dev.pairConfirm(p.challengeId, arg);
  fs.rmSync(PENDING, { force: true });
  console.log(`Appairé : ${saved.name ?? saved.deviceId} (session ${saved.sessionId ? 'oui' : 'non'})`);
} else {
  console.log('usage: pair.mjs request [ip] | confirm <code>');
  process.exitCode = 1;
}
