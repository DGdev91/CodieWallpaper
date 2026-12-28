// Surveille la présence du fond d'écran sur le bureau. Au réveil du PC, Windows peut recréer
// la fenêtre WorkerW : la nôtre, qui en est l'enfant, est alors détruite avec elle.

// Décision pure. s : { explorer, alive, parent, host, visible } ; null = tout va bien.
//   'wait' : Explorer absent, rien à faire pour l'instant.
export function desktopFault(s) {
  if (!s.explorer) return 'wait';
  if (!s.alive) return 'fenêtre détruite avec le bureau';
  if (!s.parent) return 'fenêtre détachée du bureau';
  if (s.host && s.parent !== s.host) return 'bureau recréé par Windows';
  if (!s.visible) return 'fenêtre cachée';
  return null;
}

export class DesktopWatch {
  // probe() : état ci-dessus, ou null si le fond n'est pas encore en place ; repair(raison).
  constructor({ probe, repair, log = () => {}, every = 5000, maxDelay = 60000, now = Date.now }) {
    Object.assign(this, { probe, repair, log, every, maxDelay, now });
    this.timer = null;
    this.soon = [];
    this.tries = 0;
    this.nextTry = 0;
  }

  start() { this.stop(); this.timer = setInterval(() => this.check(), this.every); }
  stop() { clearInterval(this.timer); this.timer = null; this.soon.forEach(clearTimeout); this.soon = []; }

  // Réveil, déverrouillage, écrans changés : Windows peut recréer le bureau un peu après.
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
    // Essais de plus en plus espacés si la réparation ne tient pas.
    this.nextTry = this.now() + Math.min(this.maxDelay, this.every * 2 ** this.tries++);
    this.log(`bureau : ${fault}, fond d’écran remis en place`);
    try { this.repair(fault); } catch (e) { this.log(`bureau : réparation impossible (${e.message})`); }
  }
}
