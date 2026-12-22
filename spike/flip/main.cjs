'use strict';
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 900, height: 600, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: false } });
  ipcMain.on('result', (_e, r) => { console.log('RESULT ' + JSON.stringify(r)); if (r.shot) require('fs').writeFileSync(path.join(__dirname, 'flip-shot.png'), Buffer.from(r.shot, 'base64')); app.exit(0); });
  win.loadFile(path.join(__dirname, 'index.html'));
  setTimeout(() => { console.log('TIMEOUT'); app.exit(2); }, 60000);
});
