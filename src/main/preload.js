'use strict';
// The only door between the window and the computer. Each call is one thing the window may ask for; the main process checks every argument.
const { contextBridge, ipcRenderer } = require('electron');
const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
const listen = (channel) => (fn) => { const h = (_e, ...a) => fn(...a); ipcRenderer.on(channel, h); return () => ipcRenderer.removeListener(channel, h); };

contextBridge.exposeInMainWorld('tapdex', {
  version: call('app:version'),
  cards: { list: call('cards:list'), get: call('cards:get'), save: call('cards:save'), remove: call('cards:remove'), setMain: call('cards:setMain') },
  settings: { get: call('settings:get'), set: call('settings:set') },
  share: { saveContact: call('share:saveContact'), exportCard: call('share:exportCard'), importCard: call('share:importCard'), email: call('share:email'), copy: call('share:copy') },
  wallet: { list: call('wallet:list'), get: call('wallet:get'), save: call('wallet:save'), remove: call('wallet:remove'), contactFile: call('wallet:contactFile'), toContacts: call('wallet:toContacts'), openCardFile: call('wallet:openCardFile') },
  read: { lines: call('read:lines') },
  cutout: { mask: call('cutout:mask') },
  sync: { status: call('sync:status'), now: call('sync:now'), setup: call('sync:setup'), unlockWith: call('sync:unlock'), off: call('sync:off') },
  openExternal: call('app:openExternal'),
  update: { status: call('update:status'), install: call('update:install'), openPage: call('update:openPage'), check: call('update:check'), later: call('update:later'), onStatus: listen('update:status') },
  onMenu: listen('menu'),
  textSize: call('app:textSize'),
});
