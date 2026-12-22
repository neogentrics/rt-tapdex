// A bare window that opens the card page from disk, for the page's own test.
const { app, BrowserWindow } = require('electron');
if (process.env.TAPDEX_SOFTWARE_GL) { app.commandLine.appendSwitch('use-angle', 'swiftshader'); app.commandLine.appendSwitch('enable-unsafe-swiftshader'); }
app.whenReady().then(() => { const w = new BrowserWindow({ width: 900, height: 900, webPreferences: { sandbox: true, contextIsolation: true } }); w.loadURL(process.env.TAPDEX_PAGE_URL); });
