'use strict';
// Sync as the app sees it, the same on a computer and a phone. What differs comes in:
//   local    the cards and wallet on this device (see syncOnce)
//   chooser  (create: boolean) -> a reference to the chosen file, or null if cancelled
//   open     (ref) -> { read, write, name }
//   config   { read() -> object|null, write(object|null) }
//   secret   { keep(passphrase) -> stored text or '', recall(stored) -> passphrase or '' }
const { syncOnce } = require('./sync');

function createSync({ local, chooser, open, config, secret }) {
  let passphrase = '';
  let running = null;
  const status = async () => {
    const c = await config.read();
    if (!c) return { on: false };
    return { on: true, name: c.name, last: c.last || 0, clashes: c.clashes || [], error: c.error || '', needsPassphrase: !(passphrase || secret.recall(c.secret)) };
  };
  async function round() {
    const c = await config.read();
    if (!c) throw new Error('Sync is off.');
    const word = passphrase || secret.recall(c.secret);
    if (!word) throw new Error('Type the sync passphrase again to carry on.');
    try {
      const done = await syncOnce({ local, file: open(c.ref), passphrase: word, state: c.state });
      if (!(await config.read())) return { incoming: done.incoming, clashes: done.clashes };      // turned off meanwhile
      await config.write({ ...c, state: done.state, last: Date.now(), clashes: done.clashes, error: '' });
      return { incoming: done.incoming, clashes: done.clashes };
    } catch (e) {
      if (await config.read()) await config.write({ ...c, error: String(e?.message || e) });
      throw e;
    }
  }
  const now = () => { running = running ?? round().finally(() => { running = null; }); return running; };
  return {
    status, now,
    /** mode 'new' makes the file (first device); 'existing' joins the one another device made. */
    async setup({ mode, passphrase: word } = {}) {
      if (typeof word !== 'string' || word.length < 8 || word.length > 200) throw new Error('Use a passphrase of at least 8 characters.');
      const ref = await chooser(mode === 'new');
      if (!ref) return null;
      passphrase = word;
      const before = await config.read();
      await config.write({ ref, name: open(ref).name, secret: secret.keep(word), state: null, last: 0, clashes: [], error: '' });
      try { return await now(); } catch (e) { await config.write(before); passphrase = ''; throw e; }
    },
    async unlockWith(word) { passphrase = String(word ?? ''); const c = await config.read(); if (!c) return null; const done = await now().catch((e) => { passphrase = ''; throw e; }); await config.write({ ...(await config.read()), secret: secret.keep(word) }); return done; },
    async off() { passphrase = ''; await config.write(null); },
  };
}

module.exports = { createSync };
