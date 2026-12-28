// Suit le personnage et la tenue choisis sur le Pod (écran, app mobile…).
// Les événements ne servent que de signal : l'état appliqué est toujours relu sur le Pod.
// Leur « version » ne permet pas d'écarter les doublons : le Pod la réutilise pour des
// contenus différents (vérifié le 2026-12-27).
const keyOf = s => (s ? `${s.device}:${s.slot}:${s.cloth}` : null);

export class PodFollow {
  // read() : { device, slot, cloth } ou null ; saved()/save(état) : dernier état suivi (réglages) ;
  // idle() : attend la fin d'un changement lancé par l'app ; onChange(état) : la discussion ;
  // wantsModel() : le fond d'écran doit-il suivre ? ; displayed() : { slot, cloth } du modèle
  // affiché, ou null ; showModel(état).
  constructor({ read, saved, save, idle = async () => {}, onChange, wantsModel, displayed, showModel, log = () => {}, settle = 600, retryIn = 30000 }) {
    Object.assign(this, { read, saved, save, idle, onChange, wantsModel, displayed, showModel, log, settle, retryIn });
    this.shown = null;   // dernier état annoncé à la discussion
    this.failures = 0;
    this.timer = null;
    this.running = null;
  }

  // Événement « character_model » : agir à la fin du chargement, une fois les changements calmés.
  onEvent(d) {
    if (d.loading) clearTimeout(this.timer);
    else this.schedule();
  }

  schedule(ms = this.settle) { clearTimeout(this.timer); this.timer = setTimeout(() => this.check(), ms); }

  stop() { clearTimeout(this.timer); }

  // Changement fait depuis l'app : déjà affiché, rien à refaire.
  note(state) { this.shown = keyOf(state); this.save(state); }

  // Relit le Pod et rattrape la différence. Un seul passage à la fois.
  check() {
    const run = (this.running ?? Promise.resolve()).then(() => this.#check()).catch(e => this.log(`suivi du Pod : ${e.message}`));
    this.running = run;
    return run;
  }

  async #check() {
    await this.idle();
    const now = await this.read();
    if (!now) return;
    const key = keyOf(now), last = this.saved();
    const known = keyOf(last) === key;
    if (this.shown ? this.shown !== key : last && !known) this.onChange(now);
    // C'est le modèle réellement affiché qui compte, pas seulement le dernier état retenu.
    const d = this.displayed();
    const matches = d?.slot === now.slot && d?.cloth === now.cloth;
    this.shown = key;
    // Même emplacement mais autre Pod : le modèle est à revoir quand même.
    if (this.wantsModel() && (!matches || (last && !known))) {
      try { await this.showModel(now); }
      catch (e) {
        this.log(`suivi du Pod : modèle indisponible (${e.message})`);
        if (++this.failures <= 3) this.schedule(this.retryIn);
        return; // non retenu : le prochain passage réessaie
      }
    }
    this.failures = 0;
    if (!known) this.save(now);
  }
}
