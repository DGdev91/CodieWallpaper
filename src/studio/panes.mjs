// Splitters of the studio: left and right panels, and diagram of the Alive mode.
// Drag to adjust, double-click to hide or restore, keyboard arrows when the splitter
// has focus. Sizes are kept on the PC.
import { t } from '../renderer/i18n.mjs';

const KEY = 'studio.panes', STAGE_W = 320, STAGE_H = 160;
const PANES = {
  left: { size: 250, min: 180, max: 560, axis: 'x', dir: 1 },
  right: { size: 300, min: 220, max: 640, axis: 'x', dir: -1 },
  graph: { size: 320, min: 120, max: 2000, axis: 'y', dir: -1 },
};

export function setupPanes() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* original values */ }
  const S = Object.fromEntries(Object.entries(PANES).map(([k, p]) => [k, { size: Number.isFinite(saved[k]?.size) ? saved[k].size : p.size, hidden: !!saved[k]?.hidden }]));
  const root = document.documentElement;
  // The 3D view always keeps a minimum room, even in a small window.
  const room = k => {
    if (k === 'graph') { const bar = document.querySelector('.alive-foot .transport')?.offsetHeight || 34; return innerHeight - 40 - STAGE_H - bar - 26; }
    const other = k === 'left' ? 'right' : 'left';
    return innerWidth - STAGE_W - 20 - (S[other].hidden ? 0 : Math.max(PANES[other].min, Math.min(S[other].size, PANES[other].max)));
  };
  const clamp = (k, v) => Math.round(Math.max(PANES[k].min, Math.min(v, PANES[k].max, room(k))));
  function apply() {
    for (const k of Object.keys(PANES)) {
      root.style.setProperty(`--pane-${k}`, `${S[k].hidden ? 0 : clamp(k, S[k].size)}px`);
      document.body.classList.toggle(`hide-${k}`, S[k].hidden);
      const bar = document.querySelector(`.split[data-pane=${k}]`);
      bar.title = S[k].hidden ? t('Clic : afficher ce panneau') : t('Glisser pour redimensionner, double-clic pour masquer');
      bar.setAttribute('aria-valuenow', S[k].hidden ? 0 : clamp(k, S[k].size));
    }
  }
  const save = () => { apply(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* without memory */ } };
  for (const bar of document.querySelectorAll('.split')) {
    const k = bar.dataset.pane, { axis, dir, min } = PANES[k];
    bar.onpointerdown = e => {
      if (e.button) return;
      e.preventDefault(); bar.focus({ preventScroll: true });
      const at = v => (axis === 'x' ? v.clientX : v.clientY), p0 = at(e), wasHidden = S[k].hidden, from = wasHidden ? 0 : clamp(k, S[k].size), before = S[k].size;
      let moved = false;
      document.body.classList.add('resizing', axis);
      const move = m => {
        const d = (at(m) - p0) * dir;
        if (!moved && Math.abs(d) < 4) return;
        moved = true;
        const v = from + d;
        S[k].hidden = v < min * 0.6; // pulled to the edge: hidden
        S[k].size = S[k].hidden ? before : clamp(k, v);
        apply();
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        document.body.classList.remove('resizing', 'x', 'y');
        if (!moved && wasHidden) { S[k].hidden = false; bar.reopened = performance.now(); }
        save();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    };
    // The first click of a double-click may have just reopened the panel.
    bar.ondblclick = () => { if (performance.now() - (bar.reopened ?? -1e9) < 600) return; S[k].hidden = !S[k].hidden; save(); };
    bar.onkeydown = e => {
      const step = { x: { ArrowLeft: -1, ArrowRight: 1 }, y: { ArrowUp: -1, ArrowDown: 1 } }[axis][e.key];
      if (step) { S[k].size = clamp(k, clamp(k, S[k].size) + step * dir * 20); S[k].hidden = false; } else if (e.key === 'Enter' || e.key === ' ') S[k].hidden = !S[k].hidden; else return;
      e.preventDefault(); e.stopPropagation(); save();
    };
  }
  addEventListener('resize', apply);
  apply();
}
