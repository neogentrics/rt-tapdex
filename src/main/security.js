'use strict';
// How the window is kept in its box. The window asks and the main process decides, so nothing here trusts the window.
const PERMISSION_ALLOWED = new Set();   // no camera, microphone, location or notifications in this version

function hardenWindow(window, { openExternal }) {
  const contents = window.webContents;
  contents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) openExternal(url); return { action: 'deny' }; });
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.session.setPermissionRequestHandler((_c, permission, callback) => callback(PERMISSION_ALLOWED.has(permission)));
}

module.exports = { hardenWindow };
