// Several screens (Windows): which scene goes on which one, and where the character is.
// Pure logic, tested separately; the windows are in main.mjs.

// mode: single (one screen) | same (same scene everywhere) | different (one scene per screen).
// character: alternate (goes from one screen to the other) | both (one on each screen).
// every: seconds on a screen without a scene. scenes: { [displayId]: { label, scene } }
// for the screens other than the main one, which keeps the general `scene` setting.
export const SCREENS_DEFAULTS = { mode: 'single', character: 'alternate', every: 60, scenes: {} };

export function screensConfig(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const every = Number(s.every);
  return {
    mode: ['single', 'same', 'different'].includes(s.mode) ? s.mode : SCREENS_DEFAULTS.mode,
    character: ['alternate', 'both'].includes(s.character) ? s.character : SCREENS_DEFAULTS.character,
    every: Number.isFinite(every) ? Math.min(3600, Math.max(10, every)) : SCREENS_DEFAULTS.every,
    scenes: s.scenes && typeof s.scenes === 'object' ? s.scenes : {},
  };
}

// Entry of a screen: by its id, otherwise by its name if only one entry has it (the id
// may change with a driver or a cable).
function entryKey(scenes, display) {
  if (scenes[display.id]) return String(display.id);
  const same = display.label ? Object.keys(scenes).filter(k => scenes[k]?.label === display.label) : [];
  return same.length === 1 ? same[0] : null;
}
// Id of the scene of a screen, or null (simple background).
export function sceneOf(cfg, display, main, mainScene) {
  if (display.id === main.id || cfg.mode !== 'different') return mainScene ?? null;
  const k = entryKey(cfg.scenes, display);
  return k ? cfg.scenes[k].scene ?? null : null;
}
export function withScene(cfg, display, scene) {
  const scenes = { ...cfg.scenes }, k = entryKey(scenes, display);
  if (k) delete scenes[k];
  scenes[display.id] = { label: display.label || null, scene: scene || null };
  return { ...cfg, scenes };
}
// Scene deleted: no screen refers to it any more.
export function withoutScene(cfg, id) {
  return { ...cfg, scenes: Object.fromEntries(Object.entries(cfg.scenes).map(([k, e]) => [k, e?.scene === id ? { ...e, scene: null } : e])) };
}

// Character going from one screen to the other: only one screen has her at a time.
export class ScreenRelay {
  constructor({ onMove = () => {} } = {}) {
    this.onMove = onMove;
    this.ids = [];
    this.paused = new Set();
    this.active = null;
    this.on = false;
  }
  // ids: screens where she may go, in order. on: alternate mode.
  sync(ids, on) {
    this.ids = ids;
    this.on = on && ids.length > 1;
    if (!ids.includes(this.active)) this.active = ids[0] ?? null;
    this.#leavePaused();
  }
  #next() {
    const i = this.ids.indexOf(this.active);
    for (let k = 1; k < this.ids.length; k++) {
      const id = this.ids[(i + k) % this.ids.length];
      if (!this.paused.has(id)) return id;
    }
    return null;
  }
  #move(id) { this.active = id; this.onMove(id); }
  // Her screen is hidden (game, maximized window): she goes to one that is visible.
  #leavePaused() {
    if (!this.on || !this.paused.has(this.active)) return;
    const id = this.#next();
    if (id !== null) this.#move(id);
  }
  setPaused(id, paused) {
    if (paused) this.paused.add(id); else this.paused.delete(id);
    this.#leavePaused();
  }
  // All the positions of a screen have been played. True if she leaves it.
  done(id) {
    if (!this.on || id !== this.active) return false;
    const next = this.#next();
    if (next === null) return false;
    this.#move(next);
    return true;
  }
  here(id) { return !this.on || id === this.active; }
}
