// Navigation du storybook : la page de l'histoire choisie s'affiche dans la
// zone « scène » (une vue Electron placée par-dessus, à la même position).
const sb = window.sb;
const $ = id => document.getElementById(id);
const { stories, languages, lang, theme } = await sb.stories();
let current = null, storySize = null;

$('lang').replaceChildren(...languages.map(l => new Option(l.name, l.code)));
$('lang').value = lang;
$('theme').value = theme;

function renderList() {
  const f = $('filter').value.trim().toLowerCase();
  const groups = new Map();
  for (const s of stories) {
    if (f && !`${s.group} ${s.title}`.toLowerCase().includes(f)) continue;
    if (!groups.has(s.group)) groups.set(s.group, []);
    groups.get(s.group).push(s);
  }
  $('list').replaceChildren(...[...groups].flatMap(([g, list]) => [
    Object.assign(document.createElement('h3'), { textContent: g }),
    ...list.map(s => {
      const b = document.createElement('button');
      b.textContent = s.title;
      b.className = s.id === current ? 'on' : '';
      b.onclick = () => open(s.id);
      return b;
    }),
  ]));
}

function place() {
  const stage = $('stage');
  const mode = $('size').value;
  stage.classList.toggle('fill', mode === 'fill');
  if (mode === 'story' && storySize) { stage.style.width = `${storySize.width}px`; stage.style.height = `${storySize.height}px`; }
  else if (mode !== 'fill') { const [w, h] = mode.split('x').map(Number); stage.style.width = `${w}px`; stage.style.height = `${h}px`; }
  else { stage.style.width = ''; stage.style.height = ''; }
  const r = stage.getBoundingClientRect();
  const wrap = $('wrap').getBoundingClientRect();
  // La vue ne peut pas déborder de la zone visible.
  const x = Math.max(r.left, wrap.left), y = Math.max(r.top, wrap.top);
  sb.bounds({ x, y, width: Math.min(r.right, wrap.right) - x, height: Math.min(r.bottom, wrap.bottom) - y });
}

async function open(id) {
  current = id;
  const s = stories.find(x => x.id === id);
  $('title').textContent = `${s.group} › ${s.title}`;
  location.hash = id;
  renderList();
  storySize = await sb.open(id, { lang: $('lang').value, theme: $('theme').value });
  place();
}

sb.onLog(({ kind, text, at }) => {
  const d = document.createElement('div');
  const tm = document.createElement('time');
  tm.textContent = new Date(at).toLocaleTimeString();
  d.append(tm, `${kind === 'action' ? '→ ' : ''}${text}`);
  $('log').append(d);
  $('log').scrollTop = $('log').scrollHeight;
});
$('clear').onclick = () => $('log').replaceChildren();
$('filter').oninput = renderList;
$('lang').onchange = () => open(current);
$('theme').onchange = () => open(current);
$('size').onchange = place;
$('reload').onclick = () => sb.reload();
$('devtools').onclick = () => sb.devtools();
window.addEventListener('resize', place);
$('wrap').addEventListener('scroll', place);
window.addEventListener('keydown', e => {
  if (e.key === 'F5') { e.preventDefault(); sb.reload(); }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const ids = [...$('list').querySelectorAll('button')].map(b => stories.find(s => s.title === b.textContent && b.parentElement)?.id).filter(Boolean);
    const i = ids.indexOf(current);
    const next = ids[Math.min(ids.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (next && next !== current && document.activeElement?.id !== 'filter') { e.preventDefault(); open(next); }
  }
});
open(stories.find(s => s.id === location.hash.slice(1))?.id ?? stories[0].id);
