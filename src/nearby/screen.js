// The nearby-sync part of Preferences: the shared module's screen, fed by this device. Developer builds only.
const { renderPanel } = require('./recon-sync/panel.js');

export function setUpNearby({ fail, flush, reload }) {
  const nearby = window.tapdex.nearby;
  if (!nearby) return;
  const group = document.createElement('fieldset');
  group.className = 'group';
  group.id = 'nearby';
  group.style.setProperty('--accent-fill', 'var(--accent)');   // the module's main button, in this app's colours
  const legend = document.createElement('legend');
  legend.textContent = 'Nearby sync (test build)';
  const box = document.createElement('div');
  group.append(legend, box);
  document.getElementById('sync-box').closest('fieldset').after(group);

  const draw = (state) => renderPanel(box, state, send);
  async function send(action, ...args) {
    try {
      const r = await nearby.act(action, ...args);
      if (!r.ok) throw new Error(r.error);
      draw(r.value);
    } catch (error) { fail(error); }
  }
  nearby.onState(draw);
  nearby.onSynced(() => reload().catch(fail));
  nearby.onFlush(flush);
  send('state');
}
