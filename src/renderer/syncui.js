// The sync part of Preferences, and the quiet rounds in between. The same on a computer and a phone.
const node = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; if (tag === 'button') n.type = 'button'; return n; };
const value = async (promise) => { const r = await promise; if (!r.ok) throw new Error(r.error); return r.value; };

export function setUpSync({ toast, fail, flush, reload, forms }) {
  const sync = window.tapdex.sync;
  const box = document.getElementById('sync-box');
  if (!sync) { box.hidden = true; return; }
  const phone = ['android', 'ios'].includes(window.tapdex.platform);
  const line = node('p', '', 'hint'); line.setAttribute('role', 'status');
  const row = node('div', '', 'row');
  box.append(line, row);
  const dialog = node('dialog', '', 'sync shortcuts'); document.body.append(dialog);
  forms?.add(dialog, { dismiss: '.cancel' });     // closing with a passphrase typed asks first
  const button = (label, run, cls) => { const b = node('button', label, cls); b.addEventListener('click', () => Promise.resolve(run()).catch(fail)); return b; };

  async function draw() {
    const s = await value(sync.status());
    if (!s.on) {
      line.textContent = 'Off. Your cards stay on this device only.';
      row.replaceChildren(button('Set up sync…', setup));
      return s;
    }
    const when = s.last ? `Last synced ${new Date(s.last).toLocaleString()}.` : 'Not synced yet.';
    const clashes = s.clashes.length ? ` Changed in two places: ${s.clashes.map((c) => c.name).join(', ')}. Both copies are kept.` : '';
    line.textContent = `On, using ${s.name}. ${s.error ? `The last try failed: ${s.error} ` : ''}${when}${clashes}`;
    row.replaceChildren(
      s.needsPassphrase ? button('Type the passphrase…', unlock) : button('Sync now', () => run(true)),
      button('Turn off', async () => { if (!confirm('Stop syncing on this device? Your cards stay here, and the sync file stays where it is.')) return; await value(sync.off()); await draw(); }));
    return s;
  }

  let working = false;
  async function run(asked) {
    if (working) return;
    working = true;
    try {
      await flush();
      if (asked) line.textContent = 'Syncing…';
      const done = await value(sync.now());
      if (done.incoming) await reload();
      if (done.clashes.length) toast('Something was changed in two places. Both copies are kept; see Preferences.');
      else if (asked) toast(done.incoming ? 'Synced. New changes came in.' : 'Synced.');
    } catch (e) { if (asked) fail(e); } finally { working = false; await draw().catch(() => {}); }
  }

  const passField = (label) => { const l = node('label', '', 'field'); const i = node('input'); i.type = 'password'; i.maxLength = 200; i.autocomplete = 'off'; l.append(node('span', label), i); return [l, i]; };

  function setup() {
    const [l1, p1] = passField('A passphrase for sync (at least 8 characters)');
    const [l2, p2] = passField('Type it again');
    const where = phone
      ? 'Sync keeps one locked file in your own Google Drive or Dropbox. On the next screen, pick the place. TapDex has no server and cannot see the file.'
      : 'Sync keeps one locked file wherever you choose. Put it in your Google Drive or Dropbox folder so your other devices can reach it. TapDex has no server.';
    const go = async (mode) => {
      if (p1.value.length < 8) throw new Error('Use a passphrase of at least 8 characters.');
      if (mode === 'new' && p1.value !== p2.value) throw new Error('The two passphrases are not the same.');
      const word = p1.value; dialog.close(); await flush();
      const done = await value(sync.setup({ mode, passphrase: word }));
      if (done) { if (done.incoming) await reload(); toast('Sync is on.'); }
      await draw();
    };
    const buttons = node('div', '', 'row');
    buttons.append(button('This is my first device: make the file', () => go('new'), 'big-btn'), button('Use the file from my other device', () => go('existing')), button('Cancel', () => dialog.close(), 'cancel'));
    dialog.replaceChildren(node('h2', 'Set up sync'), node('p', where), l1, l2, node('p', 'Keep the passphrase somewhere safe. Without it the file cannot be opened, and nobody can reset it.', 'hint'), buttons);
    dialog.showModal();
  }

  function unlock() {
    const [l, p] = passField('Sync passphrase');
    const buttons = node('div', '', 'row');
    buttons.append(button('Carry on', async () => { const word = p.value; dialog.close(); await value(sync.unlockWith(word)); await reload(); await draw(); }, 'big-btn'), button('Cancel', () => dialog.close(), 'cancel'));
    dialog.replaceChildren(node('h2', 'Sync passphrase'), l, buttons);
    dialog.showModal();
  }

  // Quiet rounds: at start, on coming back to the app, and every two minutes; never while something is being typed or picked.
  const quiet = () => !document.querySelector('dialog[open]') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
  const tick = async () => { const s = await draw(); if (s.on && !s.needsPassphrase && quiet()) await run(false); };
  setInterval(() => { if (!document.hidden) tick().catch(() => {}); }, 120_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick().catch(() => {}); });
  document.getElementById('btn-prefs').addEventListener('click', () => draw().catch(() => {}));
  tick().catch(() => {});
}
