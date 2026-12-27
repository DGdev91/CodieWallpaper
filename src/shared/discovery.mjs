// Search for CODE27 Pods on the local network (mDNS, service _codie-config._tcp).
// The address comes from the TXT field "ipv4" (comma-separated list): .local
// resolution is unreliable on Windows.
import os from 'node:os';
import { Bonjour } from 'bonjour-service';

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

function fromService(svc) {
  const txt = svc.txt ?? {};
  const get = k => (txt[k] == null ? '' : String(txt[k]));
  const deviceId = get('device_id');
  if (!deviceId || deviceId === 'unknown0') return null;
  const host = get('ipv4').split(',').map(s => s.trim()).find(s => IPV4.test(s))
    ?? (svc.addresses ?? []).find(a => IPV4.test(a));
  if (!host) return null;
  return { deviceId, name: get('name') || svc.name || 'Codie', host, port: svc.port || 8081 };
}

// Real IPv4 interfaces: on Windows, multicast may leave on a virtual adapter, so
// each interface is queried.
function interfaces() {
  return [...new Set(Object.values(os.networkInterfaces()).flat()
    .filter(a => a && !a.internal && (a.family === 'IPv4' || a.family === 4) && !a.address.startsWith('169.254.'))
    .map(a => a.address))];
}

function scanOn(address, ms) {
  return new Promise(resolve => {
    const found = new Map();
    let bonjour, browser;
    const done = () => {
      try { browser?.stop(); bonjour?.destroy(); } catch { /* already closed */ }
      resolve([...found.values()]);
    };
    try {
      bonjour = new Bonjour(address ? { interface: address } : {}, () => {});
      browser = bonjour.find({ type: 'codie-config' }, svc => {
        const d = fromService(svc);
        if (d) found.set(d.deviceId, d);
      });
    } catch { return done(); }
    setTimeout(done, ms);
  });
}

export async function discoverPods(ms = 3000) {
  const addrs = interfaces();
  const groups = await Promise.all(addrs.length ? addrs.map(a => scanOn(a, ms)) : [scanOn(null, ms)]);
  return [...new Map(groups.flat().map(d => [d.deviceId, d])).values()];
}
