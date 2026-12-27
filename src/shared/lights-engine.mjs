// Light projects of the Pod (/light-projects API, format version 2): validation of
// the limits, approximate frame-by-frame rendering for the editor preview (and for
// the MCP server), and ready-to-use templates.
// The real rendering is done by the Pod ("Preview on the Pod"): the procedural
// effects are imitated here as closely as possible, not reproduced identically.

export const LED_COUNT = 17;
export const LIMITS = { segments: 6, layersPerSegment: 16, segmentMin: 300, segmentMax: 60000, totalMax: 60000, fpsMax: 30, framesMax: 10800 };
export const TYPES = ['STATIC', 'BREATHE', 'CHASE', 'PULSE', 'BLINK'];
export const PRIORITIES = ['IDLE', 'MUSIC', 'INTERACTION', 'ALERT'];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rgb = (r = 0, g = 0, b = 0) => ({ r: clamp(Math.round(r), 0, 255), g: clamp(Math.round(g), 0, 255), b: clamp(Math.round(b), 0, 255) });
const scale = (c, k) => rgb(c.r * k, c.g * k, c.b * k);
const mix = (a, b, k) => rgb(a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k);
const BLACK = rgb();

export function hex(c) { return `#${[c.r, c.g, c.b].map(v => v.toString(16).padStart(2, '0')).join('')}`; }
export function fromHex(h) { const n = parseInt(String(h).replace('#', ''), 16); return rgb((n >> 16) & 255, (n >> 8) & 255, n & 255); }

// Period of an effect according to speed (1 slow … 100 fast), in ms.
export const periodMs = speed => 6000 / (1 + (clamp(speed ?? 50, 1, 100) - 1) * 0.12);

// ---- Validation ---------------------------------------------------------------------
// Returns the list of problems (empty if the project respects the Pod limits).
export function validate(p, t = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k])) {
  const out = [];
  const segs = p.segments ?? [];
  if (segs.length > LIMITS.segments) out.push(t('{n} segments (6 au plus)', { n: segs.length }));
  let total = 0, frames = 0;
  for (const [i, s] of segs.entries()) {
    total += s.durationMs ?? 0;
    if (s.durationMs < LIMITS.segmentMin || s.durationMs > LIMITS.segmentMax) out.push(t('segment {i} : durée {ms} ms (300 à 60000)', { i: i + 1, ms: s.durationMs }));
    if ((s.layers?.length ?? 0) > LIMITS.layersPerSegment) out.push(t('segment {i} : {n} calques (16 au plus)', { i: i + 1, n: s.layers.length }));
    for (const l of s.layers ?? []) {
      const r = l.ledRange ?? { start: 0, endInclusive: LED_COUNT - 1 };
      if (r.start < 0 || r.endInclusive > LED_COUNT - 1 || r.start > r.endInclusive) out.push(t('calque {id} : plage de LED {a}–{b}', { id: l.layerId, a: r.start, b: r.endInclusive }));
      if (l.kind === 'frame_patch') {
        if (!(l.fps >= 1 && l.fps <= LIMITS.fpsMax)) out.push(t('calque {id} : {fps} images/s (1 à 30)', { id: l.layerId, fps: l.fps }));
        frames += l.frames?.length ?? 0;
      } else if (!TYPES.includes(l.type)) out.push(t('calque {id} : effet {type} inconnu', { id: l.layerId, type: l.type }));
    }
  }
  if (total > LIMITS.totalMax) out.push(t('durée totale {ms} ms (60000 au plus)', { ms: total }));
  if (frames > LIMITS.framesMax) out.push(t('{n} images peintes (10800 au plus)', { n: frames }));
  return out;
}

export function budget(p) {
  const segs = p.segments ?? [];
  return {
    segments: segs.length, durationMs: segs.reduce((n, s) => n + (s.durationMs ?? 0), 0),
    layers: Math.max(0, ...segs.map(s => s.layers?.length ?? 0)),
    frames: segs.reduce((n, s) => n + (s.layers ?? []).reduce((m, l) => m + (l.kind === 'frame_patch' ? l.frames?.length ?? 0 : 0), 0), 0),
  };
}

// Recomputes startMs: the segments follow each other without gaps.
export function layout(p) {
  let t = 0;
  for (const s of p.segments ?? []) { s.startMs = t; t += s.durationMs; }
  p.durationMs = t;
  return p;
}

// ---- Rendering -----------------------------------------------------------------------------
function proceduralColor(l, i, t, range) {
  const a = l.primaryColor ?? rgb(255, 255, 255), b = l.secondaryColor ?? BLACK;
  const P = periodMs(l.speed);
  const ph = (t % P) / P;
  const n = range.endInclusive - range.start + 1, k = i - range.start;
  switch (l.type) {
    case 'BREATHE': return mix(b, a, 0.5 - 0.5 * Math.cos(ph * Math.PI * 2));
    case 'PULSE': return mix(b, a, ph < 0.15 ? ph / 0.15 : Math.exp(-(ph - 0.15) * 5));
    case 'BLINK': return ph < 0.5 ? a : b;
    case 'CHASE': {
      // A group of lit LEDs moving forward, with a trail.
      const head = ph * n;
      const d = (head - k + n) % n;
      return d < 1 ? a : d < 3 ? mix(b, a, 1 - (d - 1) / 2) : b;
    }
    default: return a;
  }
}

// Colours of the 17 LEDs at time t (ms since the start of the project).
export function renderAt(p, t) {
  const leds = Array.from({ length: LED_COUNT }, () => BLACK);
  const seg = (p.segments ?? []).find(s => t >= s.startMs && t < s.startMs + s.durationMs) ?? null;
  if (!seg) return leds;
  const local = t - seg.startMs;
  for (const l of seg.layers ?? []) {
    if (l.enabled === false) continue;
    const r = l.ledRange ?? { start: 0, endInclusive: LED_COUNT - 1 };
    const k = clamp(l.brightness ?? 255, 0, 255) / 255;
    if (l.kind === 'frame_patch') {
      const frames = l.frames ?? [];
      if (!frames.length) continue;
      const idx = Math.floor(local * (l.fps || 30) / 1000) % frames.length;
      const colors = frames[idx].colors ?? [];
      for (let i = r.start; i <= r.endInclusive; i++) {
        const c = colors[i - r.start];
        // A black LED of a painted frame lets the layer below show through.
        if (c && (c.r || c.g || c.b)) leds[i] = scale(c, k);
      }
    } else {
      for (let i = r.start; i <= r.endInclusive; i++) leds[i] = scale(proceduralColor(l, i, local, r), k);
    }
  }
  return leds;
}

// Image of the whole project: a row of 17 colours every stepMs (timeline, MCP).
export function filmstrip(p, stepMs = 100) {
  const rows = [];
  for (let t = 0; t < (p.durationMs ?? 0); t += stepMs) rows.push(renderAt(p, t));
  return rows;
}

// ---- Templates ---------------------------------------------------------------------------
let n = 0;
const id = pfx => `${pfx}${Date.now().toString(36)}${(n++).toString(36)}`;
const all = { start: 0, endInclusive: LED_COUNT - 1 };
export const C = { red: rgb(255, 20, 20), green: rgb(20, 200, 60), white: rgb(255, 240, 220), gold: rgb(255, 170, 40), blue: rgb(40, 90, 255), purple: rgb(160, 60, 255), off: BLACK };

export function procedural(type, primary, secondary = BLACK, extra = {}) {
  return { layerId: id('l'), kind: 'procedural', type, primaryColor: primary, secondaryColor: secondary, brightness: 255, speed: 50, ledRange: { ...all }, priority: 'IDLE', enabled: true, ...extra };
}
// Deterministic sparkles (same result at each generation).
export function sparkles(color, { fps = 12, seconds = 4, density = 0.18, seed = 7 } = {}) {
  let s = seed; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const count = Math.round(fps * seconds);
  const frames = Array.from({ length: count }, () => ({ colors: Array.from({ length: LED_COUNT }, () => (rnd() < density ? color : BLACK)) }));
  return { layerId: id('l'), kind: 'frame_patch', fps, frames, contentDurationMs: seconds * 1000, keyframes: [], ledRange: { ...all }, priority: 'IDLE', enabled: true, brightness: 255 };
}
const segment = (durationMs, layers) => ({ segmentId: id('s'), startMs: 0, durationMs, layers });

export const PRESETS = {
  christmas: ['Noël', () => layout({ projectId: id('p'), name: 'Noël', version: 2, ledCount: 17, mode: 'normal', durationMs: 0, segments: [
    segment(10000, [procedural('CHASE', C.red, C.green, { speed: 35 }), sparkles(C.white, { seconds: 5 })]),
    segment(6000, [procedural('BLINK', C.green, C.red, { speed: 25 })]),
    segment(8000, [procedural('BREATHE', C.gold, rgb(60, 20, 0), { speed: 30 }), sparkles(C.white, { seconds: 4, density: 0.1, seed: 3 })]),
  ] })],
  rainbow: ['Arc-en-ciel', () => {
    const fps = 15, frames = 60;
    const hue = (h) => { const f = (k) => { const x = (k + h * 6) % 6; return 255 * Math.max(0, Math.min(1, Math.abs(x - 3) - 1)); }; return rgb(f(5), f(3), f(1)); };
    const patch = { layerId: id('l'), kind: 'frame_patch', fps, contentDurationMs: frames / fps * 1000, keyframes: [], ledRange: { ...all }, priority: 'IDLE', enabled: true, brightness: 255,
      frames: Array.from({ length: frames }, (_, f) => ({ colors: Array.from({ length: LED_COUNT }, (_, i) => hue((i / LED_COUNT + f / frames) % 1)) })) };
    return layout({ projectId: id('p'), name: 'Arc-en-ciel', version: 2, ledCount: 17, mode: 'normal', durationMs: 0, segments: [segment(8000, [patch])] });
  }],
  candle: ['Bougie', () => layout({ projectId: id('p'), name: 'Bougie', version: 2, ledCount: 17, mode: 'normal', durationMs: 0, segments: [
    segment(12000, [procedural('BREATHE', rgb(255, 120, 20), rgb(120, 40, 0), { speed: 70 }), sparkles(rgb(255, 200, 80), { fps: 20, seconds: 3, density: 0.08 })]),
  ] })],
  raid: ['Alerte raid', () => layout({ projectId: id('p'), name: 'Alerte raid', version: 2, ledCount: 17, mode: 'normal', durationMs: 0, segments: [
    segment(3000, [procedural('BLINK', C.purple, C.white, { speed: 85, priority: 'ALERT' })]),
    segment(4000, [procedural('CHASE', C.purple, rgb(20, 0, 40), { speed: 80, priority: 'ALERT' })]),
  ] })],
  calm: ['Respiration douce', () => layout({ projectId: id('p'), name: 'Respiration douce', version: 2, ledCount: 17, mode: 'normal', durationMs: 0, segments: [
    segment(10000, [procedural('BREATHE', rgb(90, 140, 255), rgb(10, 15, 40), { speed: 15 })]),
  ] })],
};
