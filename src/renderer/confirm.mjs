// Confirmation on the PC of an action requested from the Pod (MCP tool, coding agent).
import { t } from './i18n.mjs';
const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search);
$('title').textContent = q.get('title') ?? '';
$('body').textContent = q.get('body') ?? '';
$('detail').textContent = q.get('detail') ?? '';
$('detail').hidden = !q.get('detail');
let left = Number(q.get('seconds') ?? 15);
const tick = () => { $('left').textContent = t('Refus automatique dans {n} s', { n: left }); if (left-- <= 0) window.codie.confirmAnswer(false); };
tick(); setInterval(tick, 1000);
$('yes').onclick = () => window.codie.confirmAnswer(true);
$('no').onclick = () => window.codie.confirmAnswer(false);
