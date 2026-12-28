// Follows the character and outfit chosen on the Pod (screen, mobile app…).
// Events are only a signal: the state applied is always read again from the Pod.
// Their "version" cannot be used to discard duplicates: the Pod reuses it for
// different contents (checked on 2026-12-27).
const keyOf = s => (s ? `${s.device}:${s.slot}:${s.cloth}` : null);

export class PodFollow {
  // read(): { device, slot, cloth } or null; saved()/save(state): last state followed (settings);
  // idle(): waits for the end of a change started by the app; onChange(state): the chat;
  // wantsModel(): should the wallpaper follow?; displayed(): { slot, cloth } of the model
  // on screen, or null; showModel(state).
  constructor({ read, saved, save, idle = async () => {}, onChange, wantsModel, displayed, showModel, log = () => {}, settle = 600, retryIn = 30000 }) {
    Object.assign(this, { read, saved, save, idle, onChange, wantsModel, displayed, showModel, log, settle, retryIn });
    this.shown = null;   // last state announced to the chat
    this.failures = 0;
    this.timer = null;
    this.running = null;
  }

  // "character_model" event: act at the end of the loading, once the changes have settled.
  onEvent(d) {
    if (d.loading) clearTimeout(this.timer);
    else this.schedule();
  }

  schedule(ms = this.settle) { clearTimeout(this.timer); this.timer = setTimeout(() => this.check(), ms); }

  stop() { clearTimeout(this.timer); }

  // Change made from the app: already displayed, nothing to redo.
  note(state) { this.shown = keyOf(state); this.save(state); }

  // Reads the Pod again and catches up on the difference. One pass at a time.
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
    // What counts is the model really on screen, not only the last state recorded.
    const d = this.displayed();
    const matches = d?.slot === now.slot && d?.cloth === now.cloth;
    this.shown = key;
    // Same slot but another Pod: the model must be checked anyway.
    if (this.wantsModel() && (!matches || (last && !known))) {
      try { await this.showModel(now); }
      catch (e) {
        this.log(`suivi du Pod : modèle indisponible (${e.message})`);
        if (++this.failures <= 3) this.schedule(this.retryIn);
        return; // not recorded: the next pass tries again
      }
    }
    this.failures = 0;
    if (!known) this.save(now);
  }
}
