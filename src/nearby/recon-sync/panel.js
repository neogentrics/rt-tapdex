'use strict';
// The "Sync now?" screen. Plain DOM; names from other devices are only ever set as text.
//   renderPanel(element, state, send)   where send(action, ...args) reaches sync.act in the main process.

(function (root) {
  const memory = new WeakMap();

  const WORDS = {
    send: 'Copy to the other device', receive: 'Copy to this computer', merge: 'Combine both changes',
    'both-changed': 'Changed on both', 'deleted-here': 'Deleted on this computer',
    'deleted-there': 'Deleted on the other device', clash: 'Two names differ only in capitals: left alone',
  };
  const CHOICES = {
    'both-changed': [['', 'Leave for now'], ['here', 'Keep this computer’s'], ['there', 'Keep the other’s'], ['both', 'Keep both']],
    'deleted-here': [['', 'Leave for now'], ['delete', 'Delete there too'], ['restore', 'Bring it back']],
    'deleted-there': [['', 'Leave for now'], ['delete', 'Delete here too'], ['restore', 'Put it back there']],
  };

  function renderPanel(element, state, send) {
    const doc = element.ownerDocument;
    const self = state.device === 'phone' ? 'phone' : 'computer';
    const here = (text) => text.replace(/this computer/g, `this ${self}`).replace(/this computer’s/g, `this ${self}’s`);
    let kept = memory.get(element);
    if (!kept) {
      kept = { choices: {}, asking: false, clearing: false, plan: '' };
      memory.set(element, kept);
      element.addEventListener('keydown', (e) => { if (e.key === 'Escape' && kept.state.plan) { e.preventDefault(); kept.leave(); } });
    }
    // A different plan starts with no choices.
    const stamp = state.plan ? `${state.plan.id} ${state.plan.items.map((i) => i.key).join('\n')}` : '';
    if (stamp !== kept.plan) Object.assign(kept, { plan: stamp, choices: {}, asking: false });
    kept.state = state;
    kept.leave = () => {
      if (Object.keys(kept.choices).length) { kept.asking = true; renderPanel(element, state, send); }
      else send('cancel');
    };

    const make = (tag, text, attributes = {}) => {
      const node = doc.createElement(tag);
      if (text !== undefined) node.textContent = text;
      for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
      return node;
    };
    const button = (text, onClick, primary) => {
      const b = make('button', text, { type: 'button', class: primary ? 'rs-primary' : '' });
      b.addEventListener('click', onClick);
      return b;
    };
    const row = (...children) => { const r = make('div', undefined, { class: 'rs-row' }); r.append(...children); return r; };

    const panel = make('section', undefined, { class: 'recon-sync', 'aria-label': 'Sync' });
    const status = make('p', state.busy || state.message || '', { class: 'rs-status', role: 'status' });

    if (state.code) {
      panel.append(
        make('h2', 'Do the codes match?'),
        make('p', `${state.code.name} should show this code:`),
        make('p', `${state.code.code.slice(0, 3)} ${state.code.code.slice(3)}`, { class: 'rs-code' }),
        row(button('They match', () => send('answerCode', true), true), button('They differ', () => send('answerCode', false))),
      );
    } else if (state.plan) {
      const { plan } = state;
      panel.append(make('h2', plan.items.length ? `Changes with ${plan.name}` : `${plan.name} and this computer are the same`));
      const list = make('ul', undefined, { class: 'rs-list' });
      plan.items.forEach((item, n) => {
        const key = `${item.kind}:${item.key}`;
        const li = make('li');
        li.append(make('strong', item.label), make('span', here(WORDS[item.action] || item.action), { class: 'rs-what' }));
        if (CHOICES[item.action]) {
          const select = make('select', undefined, { id: `rs-${n}`, 'aria-label': `What to do with ${item.label}` });
          // Two versions of a file can sit side by side; an app's records cannot be doubled from here.
          for (const [value, text] of CHOICES[item.action]) {
            if (value !== 'both' || item.kind === 'file') select.append(make('option', here(text), { value }));
          }
          select.value = kept.choices[key] || '';
          select.addEventListener('change', () => { if (select.value) kept.choices[key] = select.value; else delete kept.choices[key]; });
          li.append(select);
        }
        list.append(li);
      });
      panel.append(list);
      if (plan.skipped.length) panel.append(make('p', `${plan.skipped.length} file(s) can’t be synced because of their names or because they are links.`));
      if (kept.asking) {
        panel.append(
          make('p', 'Throw away your choices?', { role: 'alert' }),
          row(button('Keep choosing', () => { kept.asking = false; renderPanel(element, state, send); }, true), button('Throw away', () => send('cancel'))),
        );
      } else {
        panel.append(row(
          button(plan.items.length ? 'Sync' : 'Done', () => send('syncNow', { ...kept.choices }), true),
          button('Cancel', () => kept.leave()),
        ));
      }
    } else {
      if (state.offer) {
        panel.append(
          make('h2', `${state.offer.name} is here. Sync now?`),
          row(button('Sync now', () => send('look', state.offer.id), true), button('Not now', () => send('dismiss'))),
        );
      }
      const toggle = make('input', undefined, { type: 'checkbox', id: 'rs-on' });
      toggle.checked = state.on;
      toggle.addEventListener('change', () => send(toggle.checked ? 'turnOn' : 'turnOff'));
      const label = make('label', ' Sync over the home network', { for: 'rs-on' });
      label.prepend(toggle);
      panel.append(label);
      const list = make('ul', undefined, { class: 'rs-list' });
      for (const d of state.devices) {
        const li = make('li');
        li.append(make('strong', d.name), make('span', d.paired ? (d.nearby ? 'Nearby' : 'Not in sight') : 'Waiting to pair', { class: 'rs-what' }));
        if (!d.paired) li.append(button('Pair', () => send('pairWith', d.id), true));
        else {
          if (d.nearby) li.append(button('Sync now', () => send('look', d.id)));
          li.append(button('Forget', () => send('forget', d.id)));
        }
        list.append(li);
      }
      panel.append(list);
      if (state.pairing) {
        panel.append(
          make('p', here('On the other device, choose Add a device. It will appear here, or this computer will appear there.')),
          row(button('Stop looking', () => send('stopPairing'))),
        );
      } else panel.append(row(button('Add a device', () => send('startPairing'))));
      if (!state.kept?.files) kept.clearing = false;
      else {
        const { files, bytes } = state.kept;
        const size = bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
        const again = () => renderPanel(element, state, send);
        panel.append(make('p', here(`Copies of replaced and removed files kept on this computer: ${files} (${size}).`), { class: 'rs-what' }));
        if (kept.clearing) {
          panel.append(
            make('p', 'Delete them for good? This cannot be undone.', { role: 'alert' }),
            row(button('Keep them', () => { kept.clearing = false; again(); }, true), button('Delete', () => { kept.clearing = false; send('clearKept'); })),
          );
        } else panel.append(row(button('Delete the copies', () => { kept.clearing = true; again(); })));
      }
    }
    panel.append(status);
    element.replaceChildren(panel);
  }

  if (typeof module === 'object' && module.exports) module.exports = { renderPanel };
  else root.ReconSync = { renderPanel };
})(typeof window === 'undefined' ? globalThis : window);
