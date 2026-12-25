// A card or contact that arrived from outside (a tap, a link, a file opened with TapDex): show whose it is and ask before keeping it.
const node = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; if (tag === 'button') n.type = 'button'; return n; };

export function createOffer({ toast, fail, keep }) {
  const dialog = node('dialog', '', 'tap shortcuts');
  document.body.append(dialog);
  return function offer(found) {
    const person = found.card?.person ?? found.person;
    const who = [person.name, person.company].filter(Boolean).join(', ') || 'Someone';
    for (const d of document.querySelectorAll('dialog.tap[open], dialog.help[open], #prefs[open], #themes[open]')) d.close();
    const row = node('div', '', 'row');
    const yes = node('button', 'Add to wallet', 'big-btn'), no = node('button', 'No thanks');
    yes.addEventListener('click', () => { dialog.close(); keep(found).then(() => toast('Added to your wallet.')).catch(fail); });
    no.addEventListener('click', () => dialog.close());
    row.append(yes, no);
    dialog.replaceChildren(node('h2', 'A card for you'), node('p', `${who} shared a card. Keep it in your wallet?`), row);
    dialog.showModal();
  };
}
