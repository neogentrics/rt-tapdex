'use strict';
// Home-network addresses only. Plain text rules, so the computer and the phone apply the same ones.

const PART = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4 = new RegExp(`^${PART}(\\.${PART}){3}$`);

function isLocal(address) {
  const a = String(address).toLowerCase().replace(/^::ffff:/, '');
  if (IPV4.test(a)) return /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a);
  if (!/^[0-9a-f:.]*:[0-9a-f:.]*(%[\w.-]+)?$/.test(a)) return false;     // not an IPv6 address: a name, say
  return a === '::1' || /^(fe[89ab][0-9a-f]|f[cd][0-9a-f]{2}):/.test(a);
}

module.exports = { isLocal };
