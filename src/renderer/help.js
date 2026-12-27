// How to use, keyboard shortcuts, privacy and licences: one dialog, opened from the Help menu or from Preferences.
import { KEYS, PRIVACY } from '../shared/pages.js';
import home from '../../help/00-home.md';
import yourCard from '../../help/01-your-card.md';
import sharing from '../../help/02-show-and-share.md';
import walletTopic from '../../help/03-wallet.md';
import syncTopic from '../../help/04-sync.md';
import lookTopic from '../../help/05-look.md';
import updates from '../../help/06-updates.md';
import problems from '../../help/07-problems.md';
import notices from '../../assets/THIRD-PARTY-NOTICES.txt';

const node = (tag, text) => { const n = document.createElement(tag); if (text) n.textContent = text; if (tag === 'button') n.type = 'button'; return n; };

// The Help Center: one topic per file in help/. Only what those files use is understood: headings, paragraphs and lists.
const TOPICS = [['Start', home], ['Your card', yourCard], ['Share', sharing], ['Wallet', walletTopic], ['Sync', syncTopic], ['Look', lookTopic], ['Updates', updates], ['Problems', problems]];
function topic(text) {
  return text.trim().split(/\n\s*\n/).flatMap((block) => {
    if (block.startsWith('# ')) return [];
    if (block.startsWith('## ')) return [node('h3', block.slice(3))];
    if (block.startsWith('- ')) { const list = node('ul'); for (const line of block.split('\n')) list.append(node('li', line.slice(2))); return [list]; }
    return [node('p', block)];
  });
}

export function setUpHelp({ phone }) {
  const dialog = node('dialog'); dialog.className = 'help shortcuts rt-window'; dialog.setAttribute('aria-labelledby', 'help-title'); document.body.append(dialog);
  const pages = {
    help: ['How to use RT TapDex', () => {
      const nav = node('div'); nav.className = 'row help-topics'; const body = node('div');
      const open = (i) => { [...nav.children].forEach((b, j) => b.setAttribute('aria-pressed', String(i === j))); body.replaceChildren(node('h3', TOPICS[i][0]), ...topic(TOPICS[i][1])); };
      TOPICS.forEach(([name], i) => { const b = node('button', name); b.addEventListener('click', () => open(i)); nav.append(b); });
      open(0);
      return [nav, body];
    }],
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
    dialog.onclick = (e) => { const r = dialog.getBoundingClientRect(); if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dialog.close(); };
    scroll.scrollTop = 0;
  }
  const links = document.getElementById('help-links');
  for (const [name, label] of [['help', 'How to use'], ['keys', 'Keyboard shortcuts'], ['privacy', 'Privacy'], ['licences', 'Licences']]) {
    if (phone && name === 'keys') continue;
    const b = node('button', label); b.addEventListener('click', () => show(name)); links.append(b);
  }
  return show;
}
