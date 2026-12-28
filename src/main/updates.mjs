// Updates from GitHub releases (electron-updater): NSIS on Windows, AppImage on
// Linux. Only published releases are seen, never drafts.
// Release notes are neither displayed nor passed on: only the number is used.
import fs from 'node:fs';

export const MODES = ['auto', 'notify', 'off'];
export const DAY = 24 * 3600e3, WAKE_GAP = 3600e3, STARTUP_WINDOW = 3 * 60e3;
export const updateMode = v => (MODES.includes(v) ? v : 'auto');

// Should we query GitHub? reason: startup | wake | daily | manual.
export function shouldCheck({ reason, mode, lastCheck = 0, now }) {
  if (reason === 'manual') return true;
  if (mode === 'off') return false;
  if (reason === 'startup') return true;
  const since = now - lastCheck;
  return since < 0 || since >= (reason === 'wake' ? WAKE_GAP : DAY); // < 0: clock set back
}

// Restart right away on the new version? Only just after startup, if nothing is in
// progress, and only once per version: a failing installation must not relaunch the
// application in a loop.
export const shouldInstallNow = ({ mode, uptime, busy, version, attempted }) =>
  mode === 'auto' && uptime < STARTUP_WINDOW && !busy && version !== attempted;

export class UpdateService {
  // load(): electron-updater, loaded on first need; busy(): game, stream, open window…
  constructor({ file, supported, mode, busy, load, onChange = () => {}, onAvailable = () => {}, log = () => {}, now = Date.now }) {
    Object.assign(this, { file, supported, mode, busy, load, onChange, onAvailable, log, now });
    this.startedAt = now();
    this.updater = null;
    this.running = null;
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')) ?? {}; } catch { /* first check */ }
    this.saved = saved;
    // state: idle | checking | none | available | downloading | ready | error
    this.status = { supported, state: 'idle', version: null, error: null, lastCheck: saved.lastCheck ?? 0 };
  }

  #set(patch) { this.status = { ...this.status, ...patch }; this.onChange(this.status); }
  #save(patch) {
    this.saved = { ...this.saved, ...patch };
    try { fs.writeFileSync(this.file, JSON.stringify(this.saved)); } catch (e) { this.log(`mise à jour : ${e.message}`); }
  }
  get #mode() { return updateMode(this.mode()); }

  async #ready() {
    if (!this.updater) {
      const u = await this.load();
      u.autoDownload = false;            // decided here, according to the setting
      u.allowDowngrade = false;
      u.disableWebInstaller = true;
      u.logger = null;
      u.on('error', () => {});           // errors also arrive through the promises
      this.updater = u;
    }
    this.updater.autoInstallOnAppQuit = this.#mode === 'auto';
    return this.updater;
  }

  // Setting changed: no longer install on quit if the user does not want it any more.
  reconfigure() { if (this.updater) this.updater.autoInstallOnAppQuit = this.#mode === 'auto'; }

  // Only one operation at a time; returns the state.
  #run(fn) {
    this.running ??= fn()
      .catch(e => { this.log(`mise à jour : ${e.message}`); this.#set({ state: 'error', error: String(e.message).split('\n')[0].slice(0, 200) }); })
      .then(() => this.status)
      .finally(() => { this.running = null; });
    return this.running;
  }

  async check(reason) {
    if (!this.supported || this.status.state === 'ready') return this.status;
    if (!shouldCheck({ reason, mode: this.#mode, lastCheck: this.saved.lastCheck, now: this.now() })) return this.status;
    return this.#run(async () => {
      this.#set({ state: 'checking', error: null });
      const r = await (await this.#ready()).checkForUpdates();
      const at = this.now();
      if (!r?.isUpdateAvailable) { this.#save({ lastCheck: at }); this.#set({ state: 'none', version: null, lastCheck: at }); return; }
      this.#set({ state: 'available', version: r.updateInfo.version, lastCheck: at });
      if (this.#mode !== 'auto') { this.#save({ lastCheck: at }); this.onAvailable(this.status); return; }
      await this.#download();
      this.#save({ lastCheck: at }); // after the download: if it failed, it is retried within the hour
      if (shouldInstallNow({ mode: this.#mode, uptime: this.now() - this.startedAt, busy: this.busy(), version: this.status.version, attempted: this.saved.attempted })) this.#quitAndInstall();
      else this.onAvailable(this.status);
    });
  }

  async #download() {
    this.#set({ state: 'downloading' });
    await (await this.#ready()).downloadUpdate(); // checks the SHA-512 announced by the release
    this.#set({ state: 'ready' });
  }
  #quitAndInstall() {
    this.#save({ attempted: this.status.version });
    this.log(`mise à jour : installation de la version ${this.status.version}`);
    this.updater.quitAndInstall(true, true); // without window, then relaunches the application
  }

  // At the user's request (icon menu or settings).
  async install() {
    if (this.running) await this.running;
    if (!['available', 'ready'].includes(this.status.state)) return this.status;
    return this.#run(async () => {
      if (this.status.state === 'available') await this.#download();
      this.#quitAndInstall();
    });
  }
}
