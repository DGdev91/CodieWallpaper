// Game companion: game profiles (recognised when their executable comes to the
// foreground), apps launched with the game, looking at the game window (on request
// or on her own) and break reminder.
// Captures go into turns without tools (source 'game', security rule).
import { captureGame } from './game-capture.mjs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { foregroundWindow, runningProcesses, windowRect } from './perf-native.mjs';
import { dhash, distance, toJpeg } from './screen-share.mjs';
import { t } from '../shared/i18n.mjs';

const GOALS = {
  describe: 'Décris en une ou deux phrases ce qui se passe dans mon jeu, comme une amie qui regarde par-dessus mon épaule.',
  advice: 'Donne-moi un conseil concret pour mon prochain coup, en une ou deux phrases.',
  objectives: 'Repère les objectifs, indices ou éléments importants visibles, en deux phrases au plus.',
  hud: 'Lis l’interface (vie, ressources, inventaire, carte) et dis-moi ce qui compte vraiment, en deux phrases.',
};
const AUTO = 'Réagis brièvement à ce qui vient de changer dans mon jeu, en une phrase, naturellement. Si ce n’est pas intéressant, dis juste un petit mot.';
const exeName = p => path.basename(String(p ?? '')).toLowerCase();

export class GameCompanion {
  // config(): settings.companion; chat: ChatService; context(): { slot, speech };
  // idle(): the Pod is free; ownPids(); onProfile(profile|null); log
  // retention(): 'chat' (exchanges kept in the history) or 'none' (off-memory, chosen by main.mjs).
  // recap(): recap of the latest off-memory exchanges, to put before the request (or '').
  constructor({ config, chat, context, idle, ownPids, onProfile, activity = () => {}, log = () => {}, retention = () => 'none', recap = () => '' }) {
    this.retention = retention;
    this.recap = recap;
    Object.assign(this, { config, chat, context, idle, ownPids, onProfile, activity, log });
    this.timer = null;
    this.active = null;        // { profile, pid, title, since, launched: [] }
    this.lastHash = null;
    this.lastAutoAt = 0;
    this.lastBreakAt = 0;
    this.last = null;          // { text, at }: last description (follow-up "and now?")
    this.busy = false;
  }

  cfg() {
    const c = this.config() ?? {};
    return { ...c, awareness: { enabled: false, foregroundOnly: true, podTool: false, followUp: true, goal: 'describe', auto: false, quiet: 60, ...c.awareness }, profiles: c.profiles ?? [] };
  }
  start() { if (!this.timer) this.timer = setInterval(() => this.tick().catch(e => this.log(`jeu : ${e.message}`)), 2000); }
  stop() { clearInterval(this.timer); this.timer = null; }

  async tick() {
    const c = this.cfg();
    const fg = foregroundWindow();
    const procs = runningProcesses();
    // End of game: the profile executable is no longer running.
    if (this.active && ![...procs.values()].includes(this.active.profile.exe.toLowerCase())) await this.deactivate();
    const prof = fg && c.profiles.find(p => p.enabled !== false && p.exe?.toLowerCase() === fg.exe);
    if (prof && this.active?.profile.exe.toLowerCase() !== prof.exe.toLowerCase()) await this.activate(prof, fg, procs);
    if (this.active && fg?.exe === this.active.profile.exe.toLowerCase()) this.active.title = fg.title;
    // Spontaneous comments.
    // Comments paused (Ctrl+Alt+P): neither spontaneous comment nor break reminder.
    if (this.active && c.awareness.enabled && c.awareness.auto && !c.paused && !this.busy) {
      const inFront = fg?.exe === this.active.profile.exe.toLowerCase();
      if ((inFront || !c.awareness.foregroundOnly) && Date.now() - this.lastAutoAt >= (c.awareness.quiet ?? 60) * 1000 && this.idle()) await this.autoComment();
    }
    // Break reminder.
    if (this.active && c.gameBreak && !c.paused) {
      const every = (c.gameBreakEvery ?? 90) * 60000;
      if (Date.now() - Math.max(this.active.since, this.lastBreakAt) >= every && this.idle()) {
        this.lastBreakAt = Date.now();
        this.say(`[${t('Rappel de pause')}] ${t('L’utilisateur joue à {game} depuis longtemps. Propose-lui gentiment une petite pause (s’étirer, boire de l’eau), en une phrase, avec ta personnalité.', { game: this.active.profile.name || this.active.profile.exe })}`);
      }
    }
  }

  async activate(profile, fg, procs) {
    await this.deactivate();
    const launched = [];
    const running = new Set(procs.values());
    for (const app of profile.launch ?? []) {
      const file = typeof app === 'string' ? app : app.path;
      if (!file || running.has(exeName(file))) continue;
      try { const ch = spawn(file, [], { detached: true, stdio: 'ignore', windowsHide: false }); ch.unref(); launched.push(ch.pid); }
      catch (e) { this.log(`jeu : impossible de lancer ${file} (${e.message})`); }
    }
    this.active = { profile, pid: fg.pid, title: fg.title, hwnd: fg.hwnd, since: Date.now(), launched };
    this.lastHash = null;
    this.lastBreakAt = 0;
    this.activity('Jeu', t('{game} détecté', { game: profile.name || profile.exe }) + (launched.length ? ` · ${t('{n} application(s) lancée(s)', { n: launched.length })}` : ''));
    this.onProfile(profile);
  }

  async deactivate() {
    const a = this.active;
    if (!a) return;
    this.active = null;
    if (a.profile.closeWithGame) for (const pid of a.launched) { try { process.kill(pid); } catch { /* already closed */ } }
    this.activity('Jeu', t('{game} fermé', { game: a.profile.name || a.profile.exe }));
    this.onProfile(null);
  }

  // Game capture: the screen cropped to its window if it is in the foreground (see game-capture.mjs).
  async capture() {
    const fg = foregroundWindow();
    const isGame = fg && (this.active ? fg.pid === this.active.pid || fg.exe === this.active.profile.exe : true);
    // Game in the foreground, or shown behind the chat (other screen): cropped screen capture.
    const rect = !isGame && this.active?.hwnd ? windowRect(this.active.hwnd) : null;
    const win = isGame ? { ...fg, foreground: true } : { hwnd: this.active?.hwnd, title: this.active?.title, rect, foreground: !!rect };
    win.key = `game:${this.active?.profile.exe.toLowerCase() ?? ''}`;
    try {
      const { img, how } = await captureGame(win);
      if (how !== this.lastHow) { this.lastHow = how; this.log(`jeu : capture par ${how}`); }
      return { img, name: win.title ?? '' };
    } catch (e) {
      // Logged once a minute at most (automatic comments often retry).
      if (Date.now() - (this.lastCaptureErrAt ?? 0) > 60000) { this.lastCaptureErrAt = Date.now(); this.log(`jeu : capture impossible (${e.message})`); }
      this.lastHow = null;
      throw e;
    }
  }

  prompt(goalText) {
    const p = this.active?.profile;
    const ctx = [p?.name && t('Jeu : {name}.', { name: p.name }), p?.genre && p.genre !== 'auto' && t('Genre : {g}.', { g: t(p.genre) }), p?.persona && t('Ton rôle pendant ce jeu : {r}', { r: p.persona })].filter(Boolean).join(' ');
    return `[${t('Capture de mon jeu')}] ${ctx ? `${ctx}\n` : ''}${goalText}`;
  }

  // On request (shortcut, or the Pod's "watch the game" tool).
  async lookNow(question = '') {
    const c = this.cfg();
    const shot = await this.capture();
    const goal = t(GOALS[c.awareness.goal] ?? GOALS.describe);
    const text = this.prompt(question ? `${t('Je te demande :')} « ${question} »\n${goal}` : goal);
    return this.send(text, shot, true);
  }

  async autoComment() {
    const shot = await this.capture().catch(() => null);
    if (!shot) return;
    const hash = dhash(shot.img);
    const changed = this.lastHash === null ? false : distance(hash, this.lastHash) >= 12;
    this.lastHash = hash;
    if (!changed) return;
    this.lastAutoAt = Date.now();
    await this.send(this.prompt(t(AUTO)), shot, false);
  }

  async send(text, shot, interrupt) {
    this.busy = true;
    try {
      const { slot, speech } = this.context();
      text = `${this.recap(slot)}${text}`; // off-memory: she remembers the current session
      const r = await this.chat.send({ slot, speech, text, image: { data: toJpeg(shot.img), mime: 'image/jpeg' }, retention: this.retention(), interrupt, source: 'game', meta: { game: this.active?.profile.name ?? shot.name } });
      return r.turnId;
    } finally { this.busy = false; }
  }
  say(text) {
    const { slot, speech } = this.context();
    return this.chat.send({ slot, speech, text, retention: this.retention(), interrupt: false, source: 'event', meta: { kind: 'break' } }).catch(e => this.log(`jeu : ${e.message}`));
  }
  // Answer to a capture: kept 5 minutes for follow-up questions.
  onTurn(turn) { if (turn.source === 'game' && turn.state === 'completed' && turn.text) this.last = { text: turn.text, at: Date.now() }; }
}
