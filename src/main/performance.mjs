// Gestion automatique des performances : met le fond d'écran en pause (ou le
// ralentit) quand un jeu est en plein écran sur son écran, qu'une fenêtre le
// cache, qu'une application choisie tourne ou que le GPU est très sollicité.
import { powerMonitor } from 'electron';
import { coverage, foregroundExe, runningProcesses, GpuCounters } from './perf-native.mjs';
import { evaluate, needs, newPerfState, perfConfig, resumeThreshold } from './perf-rules.mjs';

const TICK_MS = 1000;

export class PerformanceMonitor {
  // config() : réglages bruts ; target() : { monitor, work } en pixels physiques, ou null ;
  // ownPids() : Set des PID de l'application ; onChange({ paused, action, reason, detail }).
  constructor({ config, target, ownPids, onChange, log = () => {} }) {
    Object.assign(this, { config, target, ownPids, onChange, log });
    this.state = newPerfState();
    this.gpu = new GpuCounters();
    this.power = { locked: false, suspended: false };
    this.decision = { paused: false, reason: null, detail: null };
    this.last = null; // dernière mesure, pour l'affichage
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

  // Réglages changés : nouvelle décision tout de suite.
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
    try {
      if (need.power) sample.onBattery = powerMonitor.isOnBatteryPower?.() ?? powerMonitor.onBatteryPower ?? false;
      if (need.windows || need.gpu) own = this.ownPids();
      const tgt = need.windows ? this.target() : null;
      if (tgt) sample.coverage = coverage(tgt.monitor, tgt.work, own);
      if (need.foreground) sample.foreground = foregroundExe();
      if (need.processes || need.gpu) sample.processes = runningProcesses();
      if (need.gpu) sample.gpu = this.gpu.sample(own);
    } catch (e) { this.log(`performances : ${e.message}`); }
    const d = evaluate(cfg, sample, this.state);
    this.last = { sample, cfg };
    const changed = d.paused !== this.decision.paused || d.reason !== this.decision.reason || d.detail !== this.decision.detail;
    this.decision = d;
    if (changed) this.onChange({ ...d, action: cfg.action });
  }

  // Pour la fenêtre de réglages.
  status() {
    const s = this.last?.sample, cfg = this.last?.cfg ?? perfConfig(this.config());
    let top = [];
    if (s?.gpu && s.processes) {
      const byExe = new Map();
      for (const [pid, v] of s.gpu.byPid) {
        const exe = s.processes.get(pid);
        if (!exe) continue; // processus système protégés (dwm…)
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
