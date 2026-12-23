// Détection de la parole (mains libres) sur des blocs de 20 ms de PCM 16 bits.
// Seuil adaptatif : le bruit de fond est suivi lentement ; la parole commence
// après quelques blocs au-dessus du seuil, et finit après `silenceMs` de calme.
// Les blocs d'avant le début (pré-enregistrement) sont rendus avec 'start'.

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

  // Renvoie null, { type: 'start', frames: [...pré-enregistrement + bloc] },
  // { type: 'frame', frame } pendant la parole, ou { type: 'end' }.
  feed(frame, level = rms(frame)) {
    const loud = level > this.threshold();
    if (!this.speaking) {
      if (!loud) this.noise += (level - this.noise) * 0.05; // bruit de fond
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

// Raccourci affiché (« Ctrl+Alt+Espace », « Maj+F9 ») → accélérateur Electron.
const KEY_NAMES = { espace: 'Space', space: 'Space', maj: 'Shift', shift: 'Shift', ctrl: 'Ctrl', control: 'Ctrl', alt: 'Alt', entrée: 'Enter', enter: 'Enter', échap: 'Escape', escape: 'Escape' };
export function toAccelerator(label) {
  return String(label ?? '').split('+').map(p => p.trim()).filter(Boolean).map(p => KEY_NAMES[p.toLowerCase()] ?? (p.length === 1 || /^f\d{1,2}$/i.test(p) ? p.toUpperCase() : p)).join('+');
}
// Code de touche virtuelle Windows de la touche principale (pour savoir quand elle est relâchée).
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
// La phrase commence-t-elle par le nom d'appel ? La transcription peut l'écrire
// autrement (« Lilia » pour « Lilya ») : tolérance d'une faute par tranche de 4 lettres,
// en sautant un petit mot d'adresse (« hé », « dis »).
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


// Que faire si l'utilisateur parle pendant un tour en cours ? Par défaut, le réglage
// général ; avec « ne pas couper les remerciements », un remerciement ou une rafale
// (source 'event') va jusqu'au bout et la phrase de l'utilisateur attend.
export function interruptPolicy(cfg, busySource) {
  if (cfg?.eventsWait && busySource === 'event') return 'wait';
  return cfg?.interrupt ?? 'cancel';
}

// Reprise de phrase : si l'utilisateur recommence à parler pendant qu'elle réfléchit
// encore à sa phrase précédente (pas encore de texte ni de voix), les deux segments
// sont fusionnés en un seul tour, comme le fait le Pod avec son propre micro.
// prev : { at, ms, responded, done } (dernière phrase envoyée) ; now : instant.
export const MERGE_WINDOW_MS = 15000;
export function canMerge(prev, now, { enabled = true, maxMs = 29000 } = {}) {
  if (!enabled || !prev || prev.responded || prev.done) return false;
  if (now - prev.at > MERGE_WINDOW_MS) return false;
  return prev.ms < maxMs - 4000; // il faut garder de la place pour la suite
}
