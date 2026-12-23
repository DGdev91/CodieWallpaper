// Appel signé ponctuel : node scripts/device-cli.mjs GET /character/list
import { Device, API } from '../src/shared/device.mjs';

const [method = 'GET', sub = '/system', body] = process.argv.slice(2);
const dev = Device.fromSaved();
if (!dev) { console.error('Pas appairé : lance d’abord npm run pair -- request'); process.exit(1); }
const p = sub.startsWith('/v1/') ? sub : API + sub;
const out = await dev.request(method, p, body ? JSON.parse(body) : undefined);
console.log(JSON.stringify(out, null, 2));
