const { app, BrowserWindow } = require('electron');
const fs = require('fs'); const path = require('path'); const { pathToFileURL } = require('url');
const dir = process.argv[process.argv.length - 1];
app.whenReady().then(async () => {
  for (const lang of [process.env.LANG_BANNER]) {
    const w = new BrowserWindow({ show: false, width: 1920, height: 1080, useContentSize: true, enableLargerThanScreen: true, webPreferences: { offscreen: true } });
    w.setContentSize(1920, 1080);
    await w.loadURL(`${pathToFileURL(path.join(dir, 'banner.html')).href}?lang=${encodeURIComponent(lang)}`);
    await new Promise(r => setTimeout(r, 1500));
    const img = await w.webContents.capturePage({ x: 0, y: 0, width: 1920, height: 1080 });
    fs.writeFileSync(path.join(dir, `banner-${lang}.png`), img.toPNG());
    console.log(lang, img.getSize());
    w.destroy();
  }
  app.quit();
});
