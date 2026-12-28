// Speech detection (hands-free) on 20 ms blocks of 16-bit PCM.
// Adaptive threshold: the background noise is followed slowly; speech starts after a
// few blocks above the threshold, and ends after `silenceMs` of calm.
// The blocks before the start (pre-recording) are returned with 'start'.

export const FRAME_MS = 20;

export function rms(int16) {
  let s = 0;
  for (let i = 0; i < int16.length; i++) { const v = int16[i] / 32768; s += v * v; }
  return Math.sqrt(s / Math.max(1, int16.length));
}

export class Vad {
  constructor({ silenceMs = 800, startFrames = 3, preRollMs = 300, minLevel = 0.012, ratio = 3 } = {}) {
    Object.assign(this, { silenceMs, startFrames, minLevel, ratio });
    this.preRoll = Math.round(preRollMs / FRAME_MS);
    this.noise = minLevel / 2;
    this.speaking = false;
    this.above = 0;
    this.quiet = 0;
    this.buffer = [];
  }

  threshold() { return Math.max(this.minLevel, this.noise * this.ratio); }

  // Returns null, { type: 'start', frames: [...pre-recording + block] },
  // { type: 'frame', frame } during speech, or { type: 'end' }.
  feed(frame, level = rms(frame)) {
    const loud = level > this.threshold();
    if (!this.speaking) {
      if (!loud) this.noise += (level - this.noise) * 0.05; // background noise
      this.buffer.push(frame);
      if (this.buffer.length > this.preRoll + this.startFrames) this.buffer.shift();
      this.above = loud ? this.above + 1 : 0;
      if (this.above >= this.startFrames) {
        this.speaking = true; this.quiet = 0;
        const frames = this.buffer.splice(0);
        return { type: 'start', frames };
      }
      return null;
    }
    this.quiet = loud ? 0 : this.quiet + FRAME_MS;
    if (this.quiet >= this.silenceMs) { this.speaking = false; this.above = 0; return { type: 'end', frame }; }
    return { type: 'frame', frame };
  }

  reset() { this.speaking = false; this.above = 0; this.quiet = 0; this.buffer = []; }
}

// Displayed shortcut ("Ctrl+Alt+Espace", "Maj+F9") → Electron accelerator.
const KEY_NAMES = { espace: 'Space', space: 'Space', maj: 'Shift', shift: 'Shift', ctrl: 'Ctrl', control: 'Ctrl', alt: 'Alt', entrée: 'Enter', enter: 'Enter', échap: 'Escape', escape: 'Escape' };
export function toAccelerator(label) {
  return String(label ?? '').split('+').map(p => p.trim()).filter(Boolean).map(p => KEY_NAMES[p.toLowerCase()] ?? (p.length === 1 || /^f\d{1,2}$/i.test(p) ? p.toUpperCase() : p)).join('+');
}
// Windows virtual key code of the main key (to know when it is released).
export function mainKeyVk(accel) {
  const k = accel.split('+').pop();
  if (/^[A-Z0-9]$/.test(k)) return k.charCodeAt(0);
  if (k === 'Space') return 0x20;
  if (k === 'Enter') return 0x0d;
  const f = /^F(\d{1,2})$/.exec(k);
  if (f) return 0x6f + Number(f[1]);
  return null;
}

const norm = s => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// Does the sentence start with the call name? The transcription may write it
// differently ("Lilia" for "Lilya"): tolerance of one mistake per 4 letters,
// skipping a small word of address ("hé", "dis").
export function startsWithName(transcript, name) {
  const n = norm(name);
  if (!n) return true;
  const words = norm(transcript).split(' ');
  const len = n.split(' ').length;
  const tol = Math.max(1, Math.floor(n.length / 4));
  for (const skip of [0, 1]) {
    const head = words.slice(skip, skip + len).join(' ');
    if (head && distance(head, n) <= tol) return true;
    if (skip === 0 && !['he', 'hey', 'dis', 'eh', 'oh', 'salut', 'bonjour', 'coucou'].includes(words[0])) break;
  }
  return false;
}


// What to do if the user speaks during a turn in progress? By default, the general
// setting; with "do not cut the thank-yous", a thank-you or a burst (source 'event')
// goes to the end and the user's sentence waits.
export function interruptPolicy(cfg, busySource) {
  if (cfg?.eventsWait && busySource === 'event') return 'wait';
  return cfg?.interrupt ?? 'cancel';
}

// Sentence resumption: if the user starts speaking again while she is still thinking
// about their previous sentence (no text nor voice yet), both segments are merged
// into a single turn, as the Pod does with its own microphone.
// prev: { at, ms, responded, done } (last sentence sent); now: instant.
export const MERGE_WINDOW_MS = 15000;
export function canMerge(prev, now, { enabled = true, maxMs = 29000 } = {}) {
  if (!enabled || !prev || prev.responded || prev.done) return false;
  if (now - prev.at > MERGE_WINDOW_MS) return false;
  return prev.ms < maxMs - 4000; // room must be kept for what follows
}
