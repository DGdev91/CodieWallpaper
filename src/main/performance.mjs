// Automatic performance management: pauses the wallpaper (or slows it down) when a
// game is fullscreen on its screen, a window hides it, a chosen application runs or
// the GPU is heavily used.
import { powerMonitor } from 'electron';
import { coverage, foregroundExe, runningProcesses, GpuCounters } from './perf-native.mjs';
import { evaluate, needs, newPerfState, perfConfig, resumeThreshold } from './perf-rules.mjs';

const TICK_MS = 1000;

export class PerformanceMonitor {
  // config(): raw settings; target(): { monitor, work } in physical pixels, or null;
  // others(): the other wallpaper screens [{ id, monitor, work }], decided separately
  // and reported by onScreen(id, { paused, action, reason, detail });
  // ownPids(): Set of the application PIDs; onChange({ paused, action, reason, detail }).
  constructor({ config, target, others = () => [], ownPids, onChange, onScreen = () => {}, log = () => {} }) {
    Object.assign(this, { config, target, others, ownPids, onChange, onScreen, log });
    this.screens = new Map(); // id of another screen -> last decision
    this.state = newPerfState();
    this.gpu = new GpuCounters();
    this.power = { locked: false, suspended: false };
    this.decision = { paused: false, reason: null, detail: null };
    this.last = null; // last measurement, for display
    this.timer = null;
    this.listeners = new Set();
  }

  start() {
    if (this.timer) return;
    const on = (ev, fn) => { powerMonitor.on(ev, fn); this.listeners.add([ev, fn]); };
    on('lock-screen', () => { this.power.locked = true; this.tick(); });
    on('unlock-screen', () => { this.power.locked = false; this.tick(); });
    on('suspend', () => { this.power.suspended = true; this.tick(); });
    on('resume', () => { this.power.suspended = false; this.tick(); });
    on('on-battery', () => this.tick());
    on('on-ac', () => this.tick());
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    for (const [ev, fn] of this.listeners) powerMonitor.removeListener(ev, fn);
    this.listeners.clear();
    this.gpu.close();
  }

  // Settings changed: new decision right away.
  reconfigure() {
    const cfg = perfConfig(this.config());
    if (!needs(cfg).gpu) this.gpu.close();
    this.tick();
  }

  tick() {
    const cfg = perfConfig(this.config());
    const need = needs(cfg);
    const sample = { now: Date.now(), ...this.power, onBattery: false, coverage: null, foreground: '', processes: null, gpu: null };
    let own = null;
    const others = this.others().map(o => ({ ...o, coverage: null }));
    try {
      if (need.power) sample.onBattery = powerMonitor.isOnBatteryPower?.() ?? powerMonitor.onBatteryPower ?? false;
      if (need.windows || need.gpu) own = this.ownPids();
      const tgt = need.windows ? this.target() : null;
      if (tgt) sample.coverage = coverage(tgt.monitor, tgt.work, own);
      if (need.windows) for (const o of others) o.coverage = coverage(o.monitor, o.work, own);
      if (need.foreground) sample.foreground = foregroundExe();
      if (need.processes || need.gpu) sample.processes = runningProcesses();
      if (need.gpu) sample.gpu = this.gpu.sample(own);
    } catch (e) { this.log(`performances : ${e.message}`); }
    const d = evaluate(cfg, sample, this.state);
    this.last = { sample, cfg };
    const changed = d.paused !== this.decision.paused || d.reason !== this.decision.reason || d.detail !== this.decision.detail;
    this.decision = d;
    if (changed) this.onChange({ ...d, action: cfg.action });
    // Same load rules, but its own covering window: a game on one screen leaves the other alive.
    for (const id of this.screens.keys()) if (!others.some(o => o.id === id)) this.screens.delete(id);
    for (const o of others) {
      const x = evaluate(cfg, { ...sample, coverage: o.coverage }, this.state), key = JSON.stringify([x, cfg.action]);
      if (this.screens.get(o.id) === key) continue;
      this.screens.set(o.id, key);
      this.onScreen(o.id, { ...x, action: cfg.action });
    }
  }

  // For the settings window.
  status() {
    const s = this.last?.sample, cfg = this.last?.cfg ?? perfConfig(this.config());
    let top = [];
    if (s?.gpu && s.processes) {
      const byExe = new Map();
      for (const [pid, v] of s.gpu.byPid) {
        const exe = s.processes.get(pid);
        if (!exe) continue; // protected system processes (dwm…)
        byExe.set(exe, (byExe.get(exe) ?? 0) + v);
      }
      top = [...byExe].filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([exe, v]) => ({ exe, value: Math.round(Math.min(100, v)) }));
    }
    return {
      ...this.decision, action: cfg.action,
      gpu: needs(cfg).gpu ? { available: !!s?.gpu, error: this.gpu.error, load: s?.gpu ? Math.round(s.gpu.load) : null, top, resume: resumeThreshold(cfg.gpuThreshold) } : null,
    };
  }
}
