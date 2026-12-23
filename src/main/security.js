'use strict';
// How the window is kept in its box. The window asks and the main process decides, so nothing here trusts the window.
// Only the camera, only for the app's own page, for photographing a card. Never the microphone, location or notifications.
const cameraOnly = (permission, details) => permission === 'media' && String(details?.requestingUrl ?? '').startsWith('file://') && (details?.mediaTypes ?? []).length > 0 && details.mediaTypes.every((t) => t === 'video');

function hardenWindow(window, { openExternal }) {
  const contents = window.webContents;
  contents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) openExternal(url); return { action: 'deny' }; });
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.session.setPermissionRequestHandler((_c, permission, callback, details) => callback(cameraOnly(permission, details)));
}

module.exports = { hardenWindow };
