import test from 'node:test';
import assert from 'node:assert/strict';
import { Vad, rms, toAccelerator, mainKeyVk, FRAME_MS } from '../src/shared/vad.mjs';

const frame = amp => { const f = new Int16Array(320); for (let i = 0; i < f.length; i++) f[i] = Math.round(Math.sin(i / 3) * amp * 32767); return f; };

test('parole : début après quelques blocs forts, pré-enregistrement, fin après le silence', () => {
  const v = new Vad({ silenceMs: 200, startFrames: 3, preRollMs: 100 });
  for (let i = 0; i < 50; i++) assert.equal(v.feed(frame(0.002)), null); // bruit de fond
  assert.equal(v.feed(frame(0.3)), null);
  assert.equal(v.feed(frame(0.3)), null);
  const s = v.feed(frame(0.3));
  assert.equal(s.type, 'start');
  assert.ok(s.frames.length >= 3 && s.frames.length <= 3 + 100 / FRAME_MS);
  assert.equal(v.feed(frame(0.3)).type, 'frame');
  let end = null;
  for (let i = 0; i < 20 && !end; i++) { const r = v.feed(frame(0.001)); if (r?.type === 'end') end = r; }
  assert.ok(end, 'fin détectée');
  assert.equal(v.speaking, false);
});

test('un claquement bref ne démarre pas une phrase', () => {
  const v = new Vad({ startFrames: 3 });
  for (let i = 0; i < 30; i++) v.feed(frame(0.002));
  assert.equal(v.feed(frame(0.5)), null);
  assert.equal(v.feed(frame(0.002)), null);
  assert.equal(v.speaking, false);
});

test('niveau et raccourcis', () => {
  assert.ok(rms(frame(0.5)) > 0.3);
  assert.equal(toAccelerator('Ctrl+Alt+Espace'), 'Ctrl+Alt+Space');
  assert.equal(toAccelerator('Maj+f9'), 'Shift+F9');
  assert.equal(mainKeyVk('Ctrl+Alt+Space'), 0x20);
  assert.equal(mainKeyVk('Ctrl+K'), 0x4b);
  assert.equal(mainKeyVk('Shift+F9'), 0x78);
});

test('nom d’appel : tolérant aux variantes de transcription', async () => {
  const { startsWithName } = await import('../src/shared/vad.mjs');
  assert.equal(startsWithName('Bonjour Lilia, quelle heure est-il ?', 'Lilya'), true);
  assert.equal(startsWithName('Lilya, tu vois le boss ?', 'Lilya'), true);
  assert.equal(startsWithName('Hé Lilyah regarde', 'Lilya'), true);
  assert.equal(startsWithName('Je pense que Lilya est là', 'Lilya'), false);
  assert.equal(startsWithName('Passe-moi le sel', 'Lilya'), false);
});

test('interruption : un remerciement n’est coupé que si l’option est éteinte', async () => {
  const { interruptPolicy } = await import('../src/shared/vad.mjs');
  assert.equal(interruptPolicy({ interrupt: 'cancel' }, 'event'), 'cancel');
  assert.equal(interruptPolicy({ interrupt: 'cancel', eventsWait: true }, 'event'), 'wait');
  assert.equal(interruptPolicy({ interrupt: 'cancel', eventsWait: true }, 'twitch'), 'cancel');
  assert.equal(interruptPolicy({ interrupt: 'sentence', eventsWait: true }, 'chat'), 'sentence');
});

test('reprise de phrase : seulement pendant sa réflexion', async () => {
  const { canMerge, MERGE_WINDOW_MS } = await import('../src/shared/vad.mjs');
  const now = 100000;
  const prev = { at: now - 2000, ms: 3000, responded: false, done: false };
  assert.equal(canMerge(prev, now), true);
  assert.equal(canMerge({ ...prev, responded: true }, now), false); // elle a commencé à répondre
  assert.equal(canMerge({ ...prev, done: true }, now), false);
  assert.equal(canMerge(prev, now, { enabled: false }), false);
  assert.equal(canMerge({ ...prev, at: now - MERGE_WINDOW_MS - 1 }, now), false);
  assert.equal(canMerge({ ...prev, ms: 27000 }, now), false); // plus de place dans le tour
  assert.equal(canMerge(null, now), false);
});
