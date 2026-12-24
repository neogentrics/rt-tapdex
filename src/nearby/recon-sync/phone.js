'use strict';
// Sync in a phone app built with Capacitor: the same screen state and actions as host.js on a computer.
//   const Native = registerPlugin('ReconSync');          // android/ReconSyncPlugin.java
//   const sync = await createPhoneSync({ plugin: Native, me, app, records, onChange, onSynced });
//   renderPanel(element, state, (action, ...args) => sync.act(action, ...args));
// Call sync.pause() when the app goes to the background and sync.resume() when it comes back.
// Document apps also give folder (a folder in the app's own files, such as 'documents') and types (['.md']).

const { phoneLink, b64, fromB64 } = require('./phone-link.js');
const { finderOn } = require('./find-core.js');
const sessions = require('./session.js');
const { phoneSide } = require('./phone-folder.js');
const { applyPlan } = require('./apply.js');

// The plugin's sockets, in the shape phone-link.js uses.
function carrier(plugin, listeners) {
  const socket = (id) => ({
    read: () => plugin.read({ socket: id }).then((r) => (r.eof ? null : fromB64(r.data))),
    write: (bytes) => plugin.write({ socket: id, data: b64(bytes) }),
    end: () => { plugin.finish({ socket: id }).catch(() => {}); },
    destroy: () => { plugin.drop({ socket: id }).catch(() => {}); },
  });
  return {
    async listen(onSocket) {
      listeners.connection = (event) => onSocket(socket(event.socket));
      const { port } = await plugin.listen();
      return { port, close: async () => { listeners.connection = null; await plugin.stopListening(); } };
    },
    connect: (host, port, wait) => plugin.connect({ host, port, wait }).then((r) => socket(r.socket)),
  };
}

// The plugin's service discovery, in the shape find-core.js uses.
function discovery(plugin, listeners) {
  return {
    publish({ name, port, txt }) {
      const announced = plugin.announce({ name, port, txt }).catch(() => ({}));
      return {
        // A phone that never answers must not hold up turning sync off.
        stop: (done) => {
          const gone = announced.then(({ id }) => id && plugin.unannounce({ id })).catch(() => {});
          let timer;
          Promise.race([gone, new Promise((late) => { timer = setTimeout(late, 3000); })]).then(() => { clearTimeout(timer); done(); });
        },
      };
    },
    find() {
      const handlers = {};
      let stopped = false;
      listeners.up = (service) => handlers.up?.(service);
      listeners.down = (service) => handlers.down?.(service);
      plugin.browse().catch(() => {});
      return {
        on: (event, handler) => { handlers[event] = handler; },
        stop: () => {
          if (stopped) return;
          stopped = true;
          listeners.up = listeners.down = null;
          plugin.stopBrowse().catch(() => {});
        },
      };
    },
  };
}

// The pairing keys are kept by the plugin, locked with a key in the Android Keystore.
async function createPhoneSync({ plugin, ...options }) {
  const listeners = {};
  for (const event of ['connection', 'up', 'down']) await plugin.addListener(event, (data) => listeners[event]?.(data));

  const loaded = (await plugin.readSaved()).data;
  let kept = loaded ? JSON.parse(loaded) : {};
  let writing = Promise.resolve();
  const store = {
    load: () => kept,
    save: (data) => {
      kept = data;
      const text = JSON.stringify(data);
      writing = writing.then(() => plugin.writeSaved({ data: text })).catch(() => {});
    },
  };

  const createSync = sessions({
    link: phoneLink(carrier(plugin, listeners)),
    folders: { localSide: (folder, choices) => phoneSide(plugin, folder, choices), apply: applyPlan },
  });
  const sync = createSync({
    ...options,
    store,
    finder: finderOn(() => discovery(plugin, listeners)),
    device: 'phone',
    allow: async () => (await plugin.allowNetwork()).granted,
  });

  // Going away and coming back can happen faster than listening starts or stops: one at a time.
  let queue = Promise.resolve();
  const inTurn = (work) => () => (queue = queue.then(work).catch(() => {}));
  return {
    ...sync,
    start: inTurn(sync.start),
    pause: inTurn(sync.close),
    resume: inTurn(sync.start),
    saved: () => writing,
  };
}

module.exports = { createPhoneSync, carrier, discovery };
