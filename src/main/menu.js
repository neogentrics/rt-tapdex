'use strict';
// The same File, Edit, View and Help menus as every app in the suite, with Preferences. Choosing something tells the window.
const { Menu } = require('electron');

function buildMenu({ send, updateReady, version, isMac = process.platform === 'darwin', checkForUpdates, restartToUpdate, about }) {
  const act = (name) => () => send(name);
  const file = [
    { label: 'New Card…', accelerator: 'CmdOrCtrl+N', click: act('new-card') },
    { label: 'Open Card File…', accelerator: 'CmdOrCtrl+O', click: act('import-card') },
    { label: 'Export Card File…', accelerator: 'CmdOrCtrl+E', click: act('export-card') },
    { label: 'Save Contact File…', click: act('save-contact') },
    { type: 'separator' },
    { label: 'Preferences…', accelerator: 'CmdOrCtrl+,', click: act('preferences') },
    { type: 'separator' },
    isMac ? { role: 'close' } : { role: 'quit' },
  ];
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: file },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ label: 'Details', accelerator: 'CmdOrCtrl+1', click: act('tab-details') }, { label: 'Design', accelerator: 'CmdOrCtrl+2', click: act('tab-design') }, { label: 'Show', accelerator: 'CmdOrCtrl+3', click: act('tab-show') }, { label: 'Share', accelerator: 'CmdOrCtrl+4', click: act('tab-share') }, { label: 'Wallet', accelerator: 'CmdOrCtrl+5', click: act('wallet') }, { type: 'separator' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Help', submenu: [
      { label: 'How to Use RT TapDex', accelerator: 'F1', click: act('help') },
      { label: 'Keyboard Shortcuts', click: act('help-keys') },
      { label: 'Privacy', click: act('help-privacy') },
      { label: 'Licences', click: act('help-licences') },
      { type: 'separator' },
      { label: 'What’s New', click: act('whats-new') },
      { label: 'About RT TapDex', click: about },
      { label: 'Check for Updates…', click: checkForUpdates },
      ...(updateReady ? [{ label: `Restart to Update (${updateReady})`, click: restartToUpdate }] : []),
      { type: 'separator' },
      { label: `Version ${version}`, enabled: false },
    ] },
  ];
  return Menu.buildFromTemplate(template);
}

module.exports = { buildMenu };
