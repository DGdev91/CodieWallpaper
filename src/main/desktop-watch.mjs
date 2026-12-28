// Watches that the wallpaper is still on the desktop. When the PC wakes up, Windows may recreate
// the WorkerW window: ours, which is its child, is then destroyed with it.

// Pure decision. s: { explorer, alive, parent, host, visible }; null = all is well.
//   'wait': Explorer is missing, nothing to do for now.
export function desktopFault(s) {
  if (!s.explorer) return 'wait';
  if (!s.alive) return 'fenêtre détruite avec le bureau';
  if (!s.parent) return 'fenêtre détachée du bureau';
  if (s.host && s.parent !== s.host) return 'bureau recréé par Windows';
  if (!s.visible) return 'fenêtre cachée';
  return null;
}

export class DesktopWatch {
  // probe(): state above, or null when there is nothing to check yet; repair(reason).
  constructor({ probe, repair, log = () => {}, every = 5000, maxDelay = 60000, now = Date.now }) {
    Object.assign(this, { probe, repair, log, every, maxDelay, now });
    this.timer = null;
    this.soon = [];
    this.tries = 0;
    this.nextTry = 0;
  }

  start() { this.stop(); this.timer = setInterval(() => this.check(), this.every); }
  stop() { clearInterval(this.timer); this.timer = null; this.soon.forEach(clearTimeout); this.soon = []; }

  // Wake-up, unlock, screens changed: Windows may recreate the desktop shortly afterwards.
  checkSoon() {
    if (!this.timer) return;
    this.soon.forEach(clearTimeout);
    this.tries = 0; this.nextTry = 0;
    this.soon = [500, 2000].map(ms => setTimeout(() => this.check(), ms));
  }

  check() {
    let s;
    try { s = this.probe(); } catch (e) { this.log(`bureau : vérification impossible (${e.message})`); return; }
    if (!s) return;
    const fault = desktopFault(s);
    if (fault === 'wait') return;
    if (!fault) { this.tries = 0; this.nextTry = 0; return; }
    if (this.now() < this.nextTry) return;
    // Attempts get further and further apart if the repair does not hold.
    this.nextTry = this.now() + Math.min(this.maxDelay, this.every * 2 ** this.tries++);
    this.log(`bureau : ${fault}, fond d’écran remis en place`);
    try { this.repair(fault); } catch (e) { this.log(`bureau : réparation impossible (${e.message})`); }
  }
}
