// Pastilles des couleurs du thème (variables CSS de theme.css).
const box = document.getElementById('swatches');
for (const v of ['--accent', '--bg', '--surface', '--surface-2', '--line', '--text', '--muted', '--danger', '--bubble-user']) {
  const el = document.createElement('div');
  el.className = 'swatch';
  el.innerHTML = '<div></div><span><code class="tok"></code></span>';
  el.firstChild.style.background = `var(${v})`;
  el.querySelector('code').textContent = v;
  box.append(el);
}
