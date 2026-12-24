'use strict';
// Everything behind the "Sync now?" screen, on a computer (host.js) or a phone (phone.js).
// link: link.js or phone-link.js. folders: folder.js, or nothing where only records sync.

const { compare } = require('./compare.js');
const { planRecords, applyRecords } = require('./records.js');
const { serve, remote } = require('./talk.js');

const PAIRING_TIME = 2 * 60 * 1000;

const sessions = ({ link, folders }) => function createSync({ me, app, store, finder, folder, types, records, ignore = [], label = (key) => key,
  beforeSync = async () => {}, onChange = () => {}, onSynced = () => {}, address,
  device: self = 'computer', allow = async () => true }) {
  const saved = { on: false, peers: {}, base: {}, ...store.load() };
  if (folder && !types?.length) throw new Error('name the file types to sync, for example types: [".md"]');
  if (folder && !folders) throw new Error('folders do not sync on this device yet');
  const side = folder ? folders.localSide(folder, { types }) : undefined;
  const view = { pairing: false, code: null, offer: null, plan: null, busy: null, message: null, kept: null };
  const offered = new Set();
  let nearby = [];
  let server = null;
  let stopAnnounce = null;
  let stopWatch = null;
  let answer = null;          // waiting for the person to say the codes match
  let current = null;         // the sync being looked at
  let pairingTimer = null;
  let pairingNow = false;     // one attempt at a time, so the code on screen is never swapped
  let turn = 0;               // goes up when sync is turned off: work begun before then is dropped
  const live = new Map();     // connection -> paired device id, so "off" and "Forget" can end it
  const drop = (id) => {
    for (const [socket, who] of live) if (id === undefined || who === id) { live.delete(socket); socket.destroy(); }
  };

  const keepSaved = () => store.save(saved);
  const peer = (id) => (Object.hasOwn(saved.peers, id) ? saved.peers[id] : null);
  // A record only the other device has is known here by the name it gives: text, and not to be trusted.
  const titled = (row) => String(row.name ?? '').replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, 80) || String(label(row.key));
  const nameOf = (id) => peer(id)?.name || 'the other device';

  function state() {
    const devices = Object.values(saved.peers).map((p) => ({ id: p.id, name: p.name, paired: true, nearby: nearby.some((d) => d.id === p.id) }));
    for (const d of nearby) if (view.pairing && d.pairing && !peer(d.id)) devices.push({ id: d.id, name: d.name, paired: false, nearby: true });
    return { on: saved.on, device: self, devices, ...view };
  }
  const changed = () => onChange(state());
  const say = (message) => { view.message = message; view.busy = null; changed(); };

  // Replaced and removed files pile up on this device until the person clears them.
  async function recount() {
    if (!side) return;
    view.kept = await side.kept().catch(() => null);
    changed();
  }

  async function clearKept() {
    if (!side || view.busy || current) return;
    view.busy = 'Deleting the kept copies';
    changed();
    try {
      await side.clearKept();
      say('The kept copies are deleted.');
    } catch (error) {
      say(`Could not delete them all: ${error.message}`);
    }
    await recount();
  }

  function confirm(code, name) {
    view.code = { code, name };
    view.busy = null;
    // Waiting before the app hears of the code, so an answer given at once is taken.
    const said = new Promise((resolve) => { answer = resolve; });
    changed();
    return said;
  }

  async function announce() {
    await stopAnnounce?.();
    stopAnnounce = finder.announce({ port: server.port, id: me.id, app, pairing: view.pairing, name: me.name });
  }

  function seen(devices) {
    const others = devices.filter((d) => d.id !== me.id);
    nearby = [...others.filter((d) => peer(d.id)), ...others.filter((d) => !peer(d.id)).slice(0, 32)];
    for (const id of offered) if (!nearby.some((d) => d.id === id)) offered.delete(id);
    if (view.offer && !nearby.some((d) => d.id === view.offer.id)) view.offer = null;
    const ready = nearby.find((d) => peer(d.id) && !offered.has(d.id));
    if (ready && !view.offer && !view.plan && !view.busy) {
      offered.add(ready.id);
      view.offer = { id: ready.id, name: nameOf(ready.id) };
    }
    changed();
  }

  async function incomingPairing(socket) {
    if (pairingNow) return socket.destroy();
    pairingNow = true;
    try {
      await finishPairing(await link.acceptPair(socket, me, confirm));
      socket.end();
    } catch (error) {
      socket.destroy();
      await stopPairing();
      say(error.message);
    } finally {
      pairingNow = false;
      view.code = null;
    }
  }

  async function connection(socket) {
    if (view.pairing) return incomingPairing(socket);
    let from = null;
    let wrote = false;
    let synced = false;
    try {
      const opened = await link.accept(socket, me, peer);
      from = opened.peer;
      live.set(socket, from.id);
      view.busy = `${from.name} is syncing with this ${self}`;
      view.offer = null;
      changed();
      await beforeSync();
      await serve(opened.channel, {
        side, records, base: saved.base[from.id] ?? {},
        onWrite: () => { wrote = true; },
        remember: (base) => {
          if (!peer(from.id)) return;
          saved.base[from.id] = base;
          keepSaved();
          synced = true;
        },
      });
      socket.end();
      // Looking and then cancelling is not a sync.
      if (synced) say(`Synced with ${from.name}.`); else { view.busy = null; changed(); }
    } catch (error) {
      socket.destroy();
      // Strangers put nothing on the screen; neither does a connection we ended ourselves.
      if (live.has(socket)) say(error.message);
      else if (from) { view.busy = null; changed(); }
    } finally {
      live.delete(socket);
      if (wrote) recount();
      if (wrote || synced) onSynced();
    }
  }

  async function finishPairing(found) {
    saved.peers[found.id] = found;
    offered.add(found.id);
    keepSaved();
    await stopPairing();
    say(`Paired with ${found.name}.`);
  }

  async function turnOn() {
    if (server) return true;
    if (!(await allow())) { say(`Sync needs permission to reach devices on your network. Allow it in this ${self}’s settings.`); return false; }
    server = await link.listen(connection, address);
    saved.on = true;
    keepSaved();
    await announce();
    stopWatch = finder.watch(app, seen);
    changed();
    recount();
    return true;
  }

  async function turnOff({ forGood = true } = {}) {
    turn++;
    drop();
    clearTimeout(pairingTimer);
    answer?.(false);
    answer = null;
    await cancel();
    stopWatch?.();
    await stopAnnounce?.();
    await server?.close();
    server = stopAnnounce = stopWatch = null;
    nearby = [];
    Object.assign(view, { pairing: false, code: null, offer: null, busy: null });
    if (forGood) { saved.on = false; keepSaved(); }
    changed();
  }

  async function startPairing() {
    if (!(await turnOn())) return;
    view.pairing = true;
    view.message = view.offer = null;
    clearTimeout(pairingTimer);
    pairingTimer = setTimeout(() => stopPairing(), PAIRING_TIME);
    pairingTimer.unref?.();
    await announce();
    changed();
  }

  async function stopPairing() {
    if (!view.pairing) return;
    clearTimeout(pairingTimer);
    view.pairing = false;
    // A code still waiting for an answer is answered "no".
    if (answer) { const no = answer; answer = null; view.code = null; no(false); }
    if (server) await announce();
    changed();
  }

  async function pairWith(id) {
    const device = nearby.find((d) => d.id === id && d.pairing);
    if (!view.pairing || !device) return say('That device is no longer waiting to pair.');
    if (pairingNow) return;
    pairingNow = true;
    view.busy = 'Pairing';
    changed();
    let socket;
    try {
      socket = await link.connect(device.host, device.port);
      await finishPairing(await link.pair(socket, me, confirm));
    } catch (error) {
      await stopPairing();
      say(error.message);
    } finally {
      pairingNow = false;
      view.code = null;
      socket?.end();
    }
  }

  function answerCode(yes) {
    if (!answer) return;
    const resolve = answer;
    answer = null;
    view.code = null;
    view.busy = yes ? 'Waiting for the other device' : null;
    changed();
    resolve(Boolean(yes));
  }

  async function forget(id) {
    delete saved.peers[id];
    delete saved.base[id];
    offered.delete(id);
    if (view.offer?.id === id) view.offer = null;
    keepSaved();
    drop(id);                               // first, so a silent device cannot hold this up
    if (current?.id === id) await cancel();
    changed();
  }

  // Connect and work out what would change. Nothing is changed yet.
  async function look(id) {
    const device = nearby.find((d) => d.id === id);
    if (!peer(id) || !device) return say(`${nameOf(id)} is not in sight.`);
    if (current || view.busy) return;
    Object.assign(view, { offer: null, message: null, busy: `Looking at ${nameOf(id)}` });
    changed();
    let socket;
    const began = turn;
    const dropped = () => began !== turn || !peer(id) || (socket && !live.has(socket));
    const stop = () => { live.delete(socket); socket?.destroy(); view.busy = null; changed(); };
    try {
      await beforeSync();
      if (dropped()) return stop();
      socket = await link.connect(device.host, device.port);
      live.set(socket, id);
      if (began !== turn || !peer(id)) return stop();
      const channel = await link.open(socket, me, peer(id)).catch((error) => {
        throw new Error(`${nameOf(id)} did not accept the connection (${error.message}). If it has forgotten this ${self}, add it again`);
      });
      const there = remote(channel);
      const base = saved.base[id] ?? (await there.base()) ?? {};
      const items = [];
      let files = [];
      let rows = [];
      let skipped = [];
      if (side) {
        const [mine, theirs] = [await side.scan(), await there.scan()];
        files = compare(mine.files, theirs.files, base.files);
        skipped = [...mine.skipped, ...theirs.skipped];
        for (const i of files) if (i.action !== 'same') items.push({ kind: 'file', key: i.path, label: i.path, action: i.action });
      }
      if (records) {
        rows = planRecords(await records.list(), await there.list(), base.records);
        for (const i of rows) if (i.action !== 'same') items.push({ kind: 'record', key: i.key, label: titled(i), action: i.action });
      }
      if (dropped()) return stop();
      current = { id, socket, there, base, files, rows };
      view.plan = { id, name: nameOf(id), items, skipped };
      view.busy = null;
      changed();
    } catch (error) {
      if (dropped()) return stop();
      stop();
      say(error.message);
    }
  }

  // choices: { "file:notes/a.md": "here" | "there" | "both" | "delete" | "restore", "record:…": … }
  async function syncNow(choices = {}) {
    const job = current;
    if (!job) return;
    current = null;
    view.plan = null;
    view.busy = 'Syncing';
    changed();
    const pick = (kind) => Object.fromEntries(Object.entries(choices)
      .filter(([k]) => k.startsWith(`${kind}:`)).map(([k, v]) => [k.slice(kind.length + 1), v]));
    try {
      const base = { ...job.base };
      let done = 0;
      const left = [];
      if (side) {
        const r = await folders.apply(job.files, side, job.there, { base: job.base.files, choices: pick('file') });
        base.files = r.base;
        done += r.done.length;
        left.push(...r.left.map((l) => ({ label: l.path, why: l.why })));
      }
      if (records) {
        const r = await applyRecords(job.rows, records, job.there, { base: job.base.records, choices: pick('record'), ignore });
        base.records = r.base;
        done += r.done.length;
        left.push(...r.left.map((l) => ({ label: titled(job.rows.find((row) => row.key === l.key)), why: l.why })));
      }
      if (!live.has(job.socket)) throw new Error(`it was ended on this ${self}`);
      saved.base[job.id] = base;
      keepSaved();
      await job.there.remember(base);
      await job.there.bye();
      job.socket.end();
      say(`Synced with ${nameOf(job.id)}: ${done} done${left.length ? `, ${left.length} left as they were` : ''}.`);
    } catch (error) {
      job.socket.destroy();
      say(`Sync stopped: ${error.message}. Nothing is half-written; run it again.`);
    } finally {
      live.delete(job.socket);
      await recount();
      onSynced();   // even a stopped sync may have changed files, so the app reloads
    }
  }

  async function cancel() {
    const job = current;
    current = null;
    view.plan = null;
    if (job) {
      if (live.delete(job.socket)) {
        try { await job.there.bye(); } catch { /* the other side has gone */ }
      }
      job.socket.end();
    }
    changed();
  }

  const actions = {
    state, turnOn, turnOff, startPairing, stopPairing, pairWith, answerCode, forget, look, syncNow, cancel, clearKept,
    dismiss: () => { view.offer = view.message = null; changed(); },
  };
  return {
    ...actions,
    // For the screen: only these names, never anything else on the object.
    act: async (name, ...args) => {
      if (!Object.hasOwn(actions, name)) throw new Error('unknown sync action');
      await actions[name](...args);
      return state();
    },
    // At app start: listen again only if the person had left it on. At quit: close(), which remembers that.
    start: async () => { if (saved.on) await turnOn(); else await recount(); },
    close: async () => { await turnOff({ forGood: false }); finder.close?.(); },
  };
};

module.exports = sessions;
