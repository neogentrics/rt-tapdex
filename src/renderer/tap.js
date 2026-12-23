// "Tap to share" and receiving a card. Only on a phone: a computer has no window.tapdex.tap, and none of this appears.
import { readLink } from '../shared/link.js';

const node = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; if (tag === 'button') n.type = 'button'; return n; };
const value = async (promise) => { const r = await promise; if (!r.ok) throw new Error(r.error); return r.value; };

export function setUpTap({ toast, fail, shareLink, offer, pageLive = () => true }) {
  const tap = window.tapdex.tap;
  if (!tap) return;
  const button = document.getElementById('s-tap');
  const dialog = node('dialog', '', 'tap');
  document.body.append(dialog);
  let timer = 0;
  const stop = () => { clearInterval(timer); timer = 0; tap.stop(); };
  dialog.addEventListener('close', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden && dialog.open && timer) dialog.close(); });

  // The button shows only on a phone that can do it.
  value(tap.status()).then((s) => { button.hidden = !s.able; }).catch(() => {});

  const show = (title, text, ...buttons) => {
    const row = node('div', '', 'row');
    for (const [label, run, cls] of buttons) { const b = node('button', label, cls); b.addEventListener('click', run); row.append(b); }
    dialog.replaceChildren(node('h2', title), node('p', text), row);
    if (!dialog.open) dialog.showModal();
    return dialog;
  };
  const close = () => dialog.close();

  async function open() {
    stop();
    const state = await value(tap.status());
    if (!state.on) {
      show('NFC is off', 'Tapping needs NFC, which is switched off on this phone. Turn it on in the phone\'s settings, then come back. Or close this and let them scan your QR code instead.',
        ['Open NFC settings', () => value(tap.openSettings()).catch(fail), 'big-btn'], ['Try again', () => open().catch(fail)], ['Close', close]);
      return;
    }
    await value(tap.start(await shareLink()));
    show('Hold the two phones back to back', 'While this is open, a phone that touches yours gets a link to this card. ' + (pageLive() ? '' : 'It opens in TapDex on their phone; if they do not have TapDex, let them scan the QR code instead. ') + 'Nothing is sent once you close it. The other phone needs NFC on and its screen unlocked.', ['Done', close, 'big-btn']);
    const status = node('p', 'Waiting for a tap…', 'hint'); status.setAttribute('role', 'status');
    dialog.querySelector('.row').before(status);
    const qr = document.querySelector('#qr svg');
    if (qr) status.after(qr.cloneNode(true));
    timer = setInterval(async () => {
      try { if ((await value(tap.status())).delivered) status.textContent = 'Card read by the other phone.'; } catch { /* closing */ }
    }, 700);
  }
  button.addEventListener('click', () => open().catch(fail));

  // A card arriving by tap or link: show whose it is and ask before keeping it.
  async function arrived() {
    const url = await value(tap.takeLink());
    if (!url) return;
    let card;
    try { card = readLink(url).card; } catch (e) { toast(e.message); return; }
    stop(); dialog.close();
    offer({ card });
  }
  tap.onLink(() => arrived().catch(fail));
  arrived().catch(fail);
}
