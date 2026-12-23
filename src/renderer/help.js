// How to use, keyboard shortcuts, privacy and licences: one dialog, opened from the Help menu or from Preferences.
import { HELP, KEYS, PRIVACY } from '../shared/pages.js';
import notices from '../../assets/THIRD-PARTY-NOTICES.txt';

const node = (tag, text) => { const n = document.createElement(tag); if (text) n.textContent = text; if (tag === 'button') n.type = 'button'; return n; };

export function setUpHelp({ phone }) {
  const dialog = node('dialog'); dialog.className = 'help'; dialog.setAttribute('aria-labelledby', 'help-title'); document.body.append(dialog);
  const pages = {
    help: ['How to use RT TapDex', () => HELP.flatMap(([h, t]) => [node('h3', h), node('p', t)])],
    keys: ['Keyboard shortcuts', () => {
      const table = node('table');
      for (const [what, key] of KEYS) { const tr = node('tr'); const th = node('th', what); th.scope = 'row'; tr.append(th, node('td', key)); table.append(tr); }
      return [node('p', 'On a Mac, use Command where it says Ctrl.'), table];
    }],
    privacy: ['Privacy', () => PRIVACY.flatMap(([h, t]) => [node('h3', h), node('p', t)])],
    licences: ['Licences', () => { const pre = node('pre', notices); pre.tabIndex = 0; return [pre]; }],
  };
  function show(name) {
    const [title, body] = pages[name] ?? pages.help;
    const h = node('h2', title); h.id = 'help-title';
    const close = node('button', 'Close'); close.className = 'big-btn'; close.addEventListener('click', () => dialog.close());
    const scroll = node('div'); scroll.className = 'help-body'; scroll.append(...body());
    const row = node('div'); row.className = 'row'; row.append(close);
    dialog.replaceChildren(h, scroll, row);
    if (!dialog.open) dialog.showModal();
    scroll.scrollTop = 0;
  }
  const links = document.getElementById('help-links');
  for (const [name, label] of [['help', 'How to use'], ['keys', 'Keyboard shortcuts'], ['privacy', 'Privacy'], ['licences', 'Licences']]) {
    if (phone && name === 'keys') continue;
    const b = node('button', label); b.addEventListener('click', () => show(name)); links.append(b);
  }
  return show;
}
