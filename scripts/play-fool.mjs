// Jeu du Fou seul, sans le fond d'écran ni le Pod : npm run fool
// (l'app installée peut continuer de tourner ; le personnage ne réagit pas ici).
import { app, BrowserWindow, ipcMain, screen } from 'electron';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDictionary, getLanguage, resolveLanguage, setLanguage, t } from '../src/shared/i18n.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
app.setPath('userData', path.join(os.tmpdir(), 'codie-fool'));
const reply = (ch, fn) => ipcMain.handle(ch, () => ({ ok: true, data: fn() }));

app.whenReady().then(() => {
  setLanguage(resolveLanguage('auto', app.getLocale()));
  reply('i18n', () => ({ lang: getLanguage(), dict: getDictionary() }));
  const level = ['easy', 'hard'].find(l => process.argv.includes(`--${l}`)) ?? 'normal';
  reply('state', () => ({ settings: { fool: { level, react: false } } }));
  reply('settings:set', () => null); // le niveau choisi vaut pour cette fenêtre
  reply('window:env', () => ({ mica: false }));
  reply('chat:info', () => null);
  reply('fool:react', () => false);
  // Sur le deuxième écran s'il existe, sans prendre le focus.
  const main = screen.getPrimaryDisplay();
  const { workArea: a } = screen.getAllDisplays().find(d => d.id !== main.id) ?? main;
  const width = Math.min(1180, a.width), height = Math.min(820, a.height);
  const win = new BrowserWindow({
    width, height, x: Math.round(a.x + (a.width - width) / 2), y: Math.round(a.y + (a.height - height) / 2),
    minWidth: 960, minHeight: 720, show: false, title: t('Le Jeu du Fou'), backgroundColor: '#1d3b38',
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#888888', height: 39 },
    icon: path.join(root, 'build', 'icon.ico'), webPreferences: { preload: path.join(root, 'src', 'preload', 'preload.cjs') },
  });
  win.setMenu(null);
  win.webContents.on('console-message', (_e, level, m) => { if (level >= 2) console.log(m); });
  win.webContents.on('did-finish-load', async () => {
    await new Promise(r => setTimeout(r, 1200));
    console.log('prêt :', await win.webContents.executeJavaScript(`document.getElementById('where').textContent + ', ' + document.querySelectorAll('#hand .card').length + ' cartes en main'`), 'visible :', win.isVisible(), JSON.stringify(win.getBounds()), 'pid', process.pid);
  });
  win.once('ready-to-show', () => win.showInactive());
  win.loadFile(path.join(root, 'src', 'renderer', 'fool.html'));
});
app.on('window-all-closed', () => app.quit());
