// Decision to pause the wallpaper (pure logic, tested separately).
// Instant rules (fullscreen, application, locked session…) act right away; GPU load
// rules have an entry delay and a delayed resume below a lower threshold
// (hysteresis): the dips between two steps of an image generation do not restart
// the animation.

export const PERF_DEFAULTS = {
  enabled: true,
  fullscreen: true,       // fullscreen on the wallpaper screen
  covered: true,          // maximized window hiding it entirely
  gpu: true,              // GPU load of the other programs
  gpuThreshold: 75,       // %
  apps: [],               // [{ exe: 'blender.exe', when: 'running' | 'foreground' | 'gpu' }]
  locked: true,           // session locked or going to sleep
  battery: false,         // PC on battery
  action: 'pause',        // pause | slow (5 frames/s)
};

export const GPU_ENTER_MS = 3000;     // sustained load before pausing
export const GPU_RESUME_MS = 15000;   // sustained calm before resuming
export const APP_GPU_MIN = 10;        // GPU % for an application to count as active
export const resumeThreshold = t => Math.max(5, t - 25);

export function normalizeExe(s) {
  let e = String(s ?? '').trim().replace(/^"|"$/g, '').split(/[\\/]/).pop().toLowerCase();
  if (e && !e.includes('.') && globalThis.process?.platform === 'win32') e += '.exe';
  return e;
}

export function perfConfig(p = {}) {
  const c = { ...PERF_DEFAULTS, ...p };
  c.gpuThreshold = Math.min(95, Math.max(20, Number(c.gpuThreshold) || PERF_DEFAULTS.gpuThreshold));
  c.apps = (Array.isArray(c.apps) ? c.apps : [])
    .map(a => ({ exe: normalizeExe(a?.exe), when: ['running', 'foreground', 'gpu'].includes(a?.when) ? a.when : 'running' }))
    .filter(a => a.exe);
  return c;
}

// What must be measured for this configuration.
export function needs(cfg) {
  if (!cfg.enabled) return { windows: false, processes: false, foreground: false, gpu: false, power: false };
  return {
    windows: cfg.fullscreen || cfg.covered,
    processes: cfg.apps.some(a => a.when === 'running' || a.when === 'gpu'),
    foreground: cfg.apps.some(a => a.when === 'foreground'),
    gpu: cfg.gpu || cfg.apps.some(a => a.when === 'gpu'),
    power: cfg.locked || cfg.battery,
  };
}

// Sustained load: active after enterMs above `high`, inactive after resumeMs below
// `low`.
function sustained(tr, value, high, low, now, enterMs = GPU_ENTER_MS, resumeMs = GPU_RESUME_MS) {
  if (value == null) { tr.active = false; tr.since = null; return false; }
  if (!tr.active) {
    if (value >= high) { tr.since ??= now; if (now - tr.since >= enterMs) { tr.active = true; tr.since = null; } } else tr.since = null;
  } else if (value < low) { tr.since ??= now; if (now - tr.since >= resumeMs) { tr.active = false; tr.since = null; } } else tr.since = null;
  return tr.active;
}

export function newPerfState() { return { gpu: { active: false, since: null }, appGpu: { active: false, since: null } }; }

// sample: {
//   now, locked, suspended, onBattery,
//   coverage: { fullscreen, covered, window: { exe } } | null,
//   foreground: 'code.exe', processes: Map(pid -> exe) | null,
//   gpu: { load, byPid: Map(pid -> %) } | null,
// }
// Returns { paused, reason, detail }; reason: locked | fullscreen | covered | app | battery | gpu | appGpu.
export function evaluate(cfg, sample, state) {
  const now = sample.now;
  if (!cfg.enabled) { Object.assign(state, newPerfState()); return { paused: false, reason: null, detail: null }; }
  const reasons = [];
  if (cfg.locked && (sample.locked || sample.suspended)) reasons.push({ reason: 'locked' });
  const cov = sample.coverage;
  if (cfg.fullscreen && cov?.fullscreen) reasons.push({ reason: 'fullscreen', detail: cov.window?.exe ?? null });
  else if (cfg.covered && cov?.covered) reasons.push({ reason: 'covered', detail: cov.window?.exe ?? null });

  const byExe = new Map();
  if (sample.processes) for (const exe of sample.processes.values()) byExe.set(exe, 0);
  if (sample.gpu && sample.processes) {
    for (const [pid, v] of sample.gpu.byPid) {
      const exe = sample.processes.get(pid);
      if (exe) byExe.set(exe, Math.max(byExe.get(exe) ?? 0, v));
    }
  }
  const fg = sample.foreground ? normalizeExe(sample.foreground) : '';
  for (const a of cfg.apps) {
    if (a.when === 'running' && byExe.has(a.exe)) { reasons.push({ reason: 'app', detail: a.exe }); break; }
    if (a.when === 'foreground' && fg === a.exe) { reasons.push({ reason: 'app', detail: a.exe }); break; }
  }
  if (cfg.battery && sample.onBattery) reasons.push({ reason: 'battery' });

  // Applications "when they use the GPU": the busiest one of the list.
  const gpuApps = cfg.apps.filter(a => a.when === 'gpu');
  let top = null;
  if (gpuApps.length && sample.gpu && sample.processes) {
    for (const a of gpuApps) { const v = byExe.get(a.exe); if (v != null && (!top || v > top.v)) top = { exe: a.exe, v }; }
  }
  if (sustained(state.appGpu, gpuApps.length && sample.gpu ? top?.v ?? 0 : null, APP_GPU_MIN, APP_GPU_MIN / 2, now)) {
    reasons.push({ reason: 'appGpu', detail: top?.exe ?? state.appGpu.exe ?? null });
    if (top && top.v >= APP_GPU_MIN) state.appGpu.exe = top.exe;
  }
  if (sustained(state.gpu, cfg.gpu && sample.gpu ? sample.gpu.load : null, cfg.gpuThreshold, resumeThreshold(cfg.gpuThreshold), now)) {
    reasons.push({ reason: 'gpu', detail: null });
  }

  const first = reasons[0];
  return first ? { paused: true, reason: first.reason, detail: first.detail ?? null } : { paused: false, reason: null, detail: null };
}
