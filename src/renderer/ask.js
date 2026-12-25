// "Keep editing or throw away?", asked before anything typed is dropped. Resolves true to throw it away.
const node = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; if (tag === 'button') n.type = 'button'; return n; };

export function askDiscard() {
  return new Promise((resolve) => {
    const dialog = node('dialog', '', 'ask shortcuts'); dialog.setAttribute('aria-label', 'Unsaved typing');
    const row = node('div', '', 'row');
    const keep = node('button', 'Keep editing', 'big-btn'), drop = node('button', 'Throw away');
    keep.addEventListener('click', () => dialog.close()); drop.addEventListener('click', () => dialog.close('throw'));
    row.append(keep, drop);
    dialog.append(node('h2', 'Throw away what you typed?'), row);
    dialog.addEventListener('close', () => { dialog.remove(); resolve(dialog.returnValue === 'throw'); });
    document.body.append(dialog); dialog.showModal(); keep.focus();
  });
}
