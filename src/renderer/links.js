// The list of social links, the same for your own cards and the wallet's: pick the site, type a handle or paste an address, see what it
// will open, change it or take it out. A row keeps what was typed (`typed`); only a whole address goes into `url`, which is what is saved.
import { SOCIAL_KINDS, kindOfUrl, socialUrl } from '../shared/social.js';
import { MAX } from '../shared/card.js';

const make = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v);
  n.append(...kids.filter(Boolean)); return n;
};

const HINT = { WhatsApp: 'Number with country code, or paste an address', Discord: 'Paste an invite or profile address', Other: 'Paste an address' };

/** host: an empty element. links: () => the card's own array of { kind, url }. open: opens an address (left out: no Open button). */
export function linkEditor(host, { links, onChange, toast, open, addId }) {
  const rows = make('div', { class: 'social-rows' });
  const add = make('button', { type: 'button', class: 'social-add', text: 'Add a link' });
  if (addId) add.id = addId;
  function draw(focusLast = false) {
    rows.replaceChildren(...links().map((s, i) => {
      const kind = make('select', { 'aria-label': 'Which site' });
      for (const k of SOCIAL_KINDS) kind.append(make('option', { value: k, text: k }));
      kind.value = s.kind;
      const input = make('input', { type: 'text', 'aria-label': 'Name on the site, or address', maxlength: '500', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
      input.value = s.typed ?? s.url;
      const shown = make('p', { class: 'social-shown', 'aria-live': 'polite' });
      const go = open && make('button', { type: 'button', text: 'Open', 'aria-label': `Open link ${i + 1}` });
      const rm = make('button', { type: 'button', text: 'Remove', 'aria-label': `Remove link ${i + 1}` });
      const tell = () => {
        input.placeholder = HINT[s.kind] ?? 'Name on the site, or paste an address';
        shown.textContent = s.url ? (s.url === input.value.trim() ? '' : `Saved as ${s.url}`) : input.value.trim() ? 'Not saved yet: this is not an address. Paste the whole address.' : '';
        shown.classList.toggle('bad', !s.url && !!input.value.trim());
        if (go) go.hidden = !s.url;
      };
      const read = () => { s.typed = input.value; s.url = socialUrl(s.kind, input.value); tell(); onChange(); };
      input.addEventListener('input', () => {
        const of = kindOfUrl(input.value);                       // a pasted address says which site it is
        if (of !== 'Other') { s.kind = of; kind.value = of; }
        read();
      });
      kind.addEventListener('change', () => { s.kind = kind.value; read(); });
      go?.addEventListener('click', () => open(s.url));
      rm.addEventListener('click', () => { links().splice(i, 1); draw(); onChange(); });
      tell();
      return make('div', { class: 'social-row' }, kind, input, go, rm, shown);
    }));
    if (focusLast) rows.lastElementChild?.querySelector('input')?.focus();
  }
  add.addEventListener('click', () => { if (links().length >= MAX.social) return toast(`A card holds ${MAX.social} links at most.`); links().push({ kind: 'LinkedIn', url: '' }); draw(true); });
  host.replaceChildren(rows, add);
  draw();
}
