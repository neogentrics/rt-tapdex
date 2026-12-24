'use strict';
// Finding the other device on the home network with mDNS / DNS-SD (_recon-sync._tcp), which Android
// and iPhone also speak. A device is announced only while sync is turned on. The announcement holds a
// random id and the app's name; the computer's name is added only while pairing.

const { isLocal } = require('./addresses.js');

const TYPE = 'recon-sync';
const clean = (text, max) => String(text ?? '').replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, max);

// create() gives something shaped like bonjour-service: publish() and find().
function finderOn(create) {
  let instance = null;
  const get = () => (instance ||= create());
  return {
    announce({ port, id, app, pairing = false, name = '' }) {
      const service = get().publish({
        name: `${app}-${id.slice(0, 8)}${pairing ? '-pair' : ''}`,
        type: TYPE,
        port,
        txt: { v: '1', id, app, pairing: pairing ? '1' : '0', name: pairing ? clean(name, 60) : '' },
      });
      return () => new Promise((done) => (service.stop ? service.stop(done) : done()));
    },
    // onChange gets every device of this app now in sight. What it says is not trusted: the link proves who it is.
    watch(app, onChange) {
      const seen = new Map();
      const tell = () => onChange([...new Map([...seen.values()].map((d) => [d.id, d])).values()]);
      const browser = get().find({ type: TYPE });
      browser.on('up', (service) => {
        const txt = service.txt || {};
        const host = [...(service.addresses || []), service.referer?.address].find((a) => a && isLocal(a) && !/^fe80/i.test(a));
        if (txt.v !== '1' || txt.app !== app || !/^[A-Za-z0-9][\w-]{0,63}$/.test(txt.id) || !host) return;
        seen.set(service.name, { id: txt.id, name: clean(txt.name, 60), pairing: txt.pairing === '1', host, port: service.port });
        tell();
      });
      browser.on('down', (service) => { if (seen.delete(service.name)) tell(); });
      return () => browser.stop();
    },
    close() { instance?.destroy?.(); instance = null; },
  };
}

module.exports = { finderOn };
