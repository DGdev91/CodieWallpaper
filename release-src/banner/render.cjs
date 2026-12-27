// Generates the banners (hidden windows): banniere-<language>.png and .jpg
//   npx electron render.cjs <folder of banner.html> [output folder]
// LANG_BANNER=fr limits the rendering to one language.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'); const path = require('path'); const { pathToFileURL } = require('url');
const args = process.argv.slice(process.argv.findIndex(a => a.endsWith('render.cjs')) + 1);
const dir = path.resolve(args[0] || __dirname);
const out = path.resolve(args[1] || dir);
const langs = process.env.LANG_BANNER ? [process.env.LANG_BANNER] : ['fr', 'en', 'es', 'ja', 'zh-CN'];
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.on('window-all-closed', () => {}); // each window is closed before the next one
app.whenReady().then(async () => {
  fs.mkdirSync(out, { recursive: true });
  for (const lang of langs) {
    const w = new BrowserWindow({ show: false, width: 1920, height: 1080, useContentSize: true, enableLargerThanScreen: true, webPreferences: { offscreen: true } });
    w.setContentSize(1920, 1080);
    await w.loadURL(`${pathToFileURL(path.join(dir, 'banner.html')).href}?lang=${encodeURIComponent(lang)}`);
    await new Promise(r => setTimeout(r, 1500));
    const img = await w.webContents.capturePage({ x: 0, y: 0, width: 1920, height: 1080 });
    fs.writeFileSync(path.join(out, `banniere-${lang}.png`), img.toPNG());
    fs.writeFileSync(path.join(out, `banniere-${lang}.jpg`), img.toJPEG(92));
    console.log(lang, img.getSize());
    w.destroy();
  }
  app.quit();
}).catch(e => { console.error(e); app.exit(1); });
