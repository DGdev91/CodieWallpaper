import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'codie-pods-'));
process.env.CODIE_WALLPAPER_HOME = home;
const { saveDevice, loadDevice, listDevices, activateDevice, forgetDevice, renameDevice } = await import('../src/shared/device.mjs');

const pod = (id, host) => ({ host, port: 8081, deviceId: id, name: null, userId: 'u', secret: `s-${id}` });

test('migration : le Pod d’une version précédente (device.json seul) est gardé', () => {
  fs.writeFileSync(path.join(home, 'device.json'), JSON.stringify(pod('old', '10.0.0.1')));
  saveDevice(pod('new', '10.0.0.2'));
  const list = listDevices();
  assert.deepEqual(list.map(d => [d.deviceId, d.active]), [['old', false], ['new', true]]);
  assert.equal(loadDevice().deviceId, 'new');
});

test('passer d’un Pod à l’autre, renommer, oublier', () => {
  activateDevice('old');
  assert.equal(loadDevice().secret, 's-old');
  renameDevice('old', '  Pod du salon  ');
  assert.equal(listDevices().find(d => d.deviceId === 'old').label, 'Pod du salon');
  // Pairing a known Pod again replaces it without duplicate.
  saveDevice({ ...pod('new', '10.0.0.9') });
  assert.equal(listDevices().length, 2);
  assert.equal(listDevices().find(d => d.deviceId === 'new').host, '10.0.0.9');
  // Forgetting the active Pod: the other takes its place.
  forgetDevice('new');
  assert.equal(loadDevice().deviceId, 'old');
  forgetDevice('old');
  assert.equal(loadDevice(), null);
  assert.deepEqual(listDevices(), []);
  assert.throws(() => activateDevice('nope'));
});
