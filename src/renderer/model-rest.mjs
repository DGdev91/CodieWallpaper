// Long pause (game, locked session…): the model leaves the video memory, which stays
// free for the game, and comes back when the screen does. The last image stays displayed.
// Pure logic, tested separately; the model itself is handled in wallpaper.mjs.
export const REST_AFTER = 2 * 60 * 1000; // a quick look at the desktop does not reload anything

// Pauses during which the screen cannot be seen: speech is only heard, nothing is drawn.
const HIDDEN = new Set(['fullscreen', 'covered', 'locked']);
// Does she come to life to speak on this paused screen? Only if she can be seen there
// and her model is still loaded. The voice is played in any case.
export const speaksUp = ({ talking, reason, here, out }) => talking && !HIDDEN.has(reason) && here && !out;

export class ModelRest {
  constructor(after = REST_AFTER) {
    this.after = after;
    this.since = null; // start of the pause
    this.out = false;  // model unloaded
  }
  // paused: automatic pause of the screen; held: nothing is drawn (she may still come to
  // life to speak during a pause); ready: a model is loaded. Returns 'unload', 'load' or
  // null. Only the end of the pause reloads: speech alone never does, otherwise each
  // comment during a game would load the model again.
  update({ paused, held, ready, now }) {
    if (this.out) {
      if (paused) return null;
      this.out = false;
      this.since = null;
      return 'load';
    }
    if (!held) { this.since = null; return null; }
    this.since ??= now;
    if (!ready || now - this.since < this.after) return null;
    this.out = true;
    return 'unload';
  }
}
