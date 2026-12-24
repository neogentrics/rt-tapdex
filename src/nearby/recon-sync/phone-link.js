'use strict';
// link.js for a phone app's web view: the same bytes on the wire, made with WebCrypto.
// carrier: listen(onSocket) -> { port, close() } and connect(host, port, wait) -> socket,
// where a socket is read() (the next bytes, or null at the end), write(bytes), end() and destroy().
// The exact bytes are written down in docs/protocol.md; test/phone.test.mjs holds this against link.js.

const { isLocal } = require('./addresses.js');

const FRAME = 512 * 1024;
const CHUNK = 256 * 1024;
const VALUE = 64 * 1024 * 1024;
const HUMAN = 5 * 60 * 1000;

const webcrypto = () => globalThis.crypto;
const unexpected = () => new Error('the other device sent something unexpected');
const utf8 = (text) => new TextEncoder().encode(text);
const text = (bytes) => new TextDecoder().decode(bytes);
const join = (...parts) => {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
};
const uint32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };
const b64 = (bytes) => {
  let s = '';
  for (let at = 0; at < bytes.length; at += 0x8000) s += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(s);
};
const fromB64 = (value) => Uint8Array.from(atob(String(value)), (c) => c.charCodeAt(0));
const unb64 = (value, length) => {
  let bytes = null;
  try { bytes = fromB64(value); } catch { /* not base64 */ }
  if (bytes?.length !== length) throw unexpected();
  return bytes;
};
const clean = (value, max) => String(value).replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, max);
const deviceId = (value) => {
  if (!/^[A-Za-z0-9][\w-]{0,63}$/.test(value)) throw unexpected();
  return value;
};

const hash = async (...parts) => {
  const bytes = parts.map((p) => (typeof p === 'string' ? utf8(p) : p));
  return new Uint8Array(await webcrypto().subtle.digest('SHA-256', join(...bytes.flatMap((p) => [uint32(p.length), p]))));
};
const expand = async (secret, salt, label, length) => {
  const key = await webcrypto().subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await webcrypto().subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: utf8(label) }, key, length * 8));
};
const random = (length) => webcrypto().getRandomValues(new Uint8Array(length));
const equal = (a, b) => a.length === b.length && a.reduce((diff, v, i) => diff | (v ^ b[i]), 0) === 0;

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
async function fresh() {
  const { subtle } = webcrypto();
  const pair = await subtle.generateKey(CURVE, false, ['deriveBits']);
  return {
    pk: new Uint8Array(await subtle.exportKey('raw', pair.publicKey)),
    nonce: random(32),
    async secret(theirs) {
      const other = await subtle.importKey('raw', theirs, CURVE, false, []).catch(() => { throw unexpected(); });
      return new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: other }, pair.privateKey, 256));
    },
  };
}

function framed(socket) {
  let buffer = new Uint8Array(0);
  let ended = null;
  let reading = null;            // one read is out at a time, and its bytes are never dropped

  function more(wait) {
    reading ||= socket.read().then((data) => {
      reading = null;
      if (data) buffer = join(buffer, data);
      else ended = new Error('the connection closed');
    }, () => { reading = null; ended = new Error('the connection closed'); });
    let timer;
    const late = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('the other device stopped answering')), Math.max(0, wait)); });
    return Promise.race([reading, late]).finally(() => clearTimeout(timer));
  }

  return {
    async receive(max = FRAME, wait = 60000) {
      const deadline = Date.now() + wait;   // for the whole frame: a trickle does not restart it
      for (;;) {
        if (buffer.length >= 4) {
          const length = new DataView(buffer.buffer, buffer.byteOffset).getUint32(0);
          if (length > max) throw new Error('the other device sent too much');
          if (buffer.length >= 4 + length) {
            const frame = buffer.slice(4, 4 + length);
            buffer = buffer.slice(4 + length);
            return frame;
          }
        }
        if (ended) throw ended;
        if (Date.now() > deadline) throw new Error('the other device stopped answering');
        await more(deadline - Date.now());
      }
    },
    send: (payload) => socket.write(join(uint32(payload.length), payload)),
    close() { socket.end(); },
  };
}

async function sealed(wire, sendKey, receiveKey) {
  const { subtle } = webcrypto();
  const encrypting = await subtle.importKey('raw', sendKey, 'AES-GCM', false, ['encrypt']);
  const decrypting = await subtle.importKey('raw', receiveKey, 'AES-GCM', false, ['decrypt']);
  let sent = 0n;
  let received = 0n;
  let line = Promise.resolve();       // frames leave in the order their counters were taken
  const nonce = (n) => { const b = new Uint8Array(12); new DataView(b.buffer).setBigUint64(4, n); return b; };
  function sendFrame(type, body) {
    const iv = nonce(sent++);
    const next = line.then(async () => wire.send(new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, encrypting, join(Uint8Array.of(type), body)))));
    line = next.catch(() => {});
    return next;
  }
  async function receiveFrame(wait) {
    const frame = await wire.receive(FRAME, wait);
    if (frame.length < 17) throw unexpected();
    let plain;
    try {
      plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce(received++) }, decrypting, frame));
    } catch {
      throw new Error('the message was damaged or came from another device');
    }
    return { type: plain[0], body: plain.subarray(1) };
  }
  return {
    async send(value) {
      const file = value instanceof Uint8Array;
      const bytes = file ? value : utf8(JSON.stringify(value));
      let at = 0;
      do {
        const part = bytes.subarray(at, at + CHUNK);
        at += part.length;
        await sendFrame(file ? 2 : at >= bytes.length ? 1 : 0, part);
      } while (at < bytes.length);
    },
    async receive(wait, max = VALUE) {
      const parts = [];
      let total = 0;
      for (;;) {
        const { type, body } = await receiveFrame(wait);
        if (type === 2 && !parts.length) return body;
        if (type !== 0 && type !== 1) throw unexpected();
        if ((total += body.length) > max) throw new Error('the other device sent too much');
        if (type === 0 && (!body.length || max < CHUNK)) throw unexpected();
        parts.push(body);
        if (type === 1) return JSON.parse(text(join(...parts)));
      }
    },
    close() { wire.close(); },
  };
}

const sendPlain = (wire, value) => wire.send(utf8(JSON.stringify(value)));
const receivePlain = async (wire) => JSON.parse(text(await wire.receive(2048, 30000)));

async function pairKeys(shared, idI, nameI, idR, nameR, pkI, nonceI, pkR, nonceR) {
  const transcript = await hash('pair', idI, nameI, idR, nameR, pkI, nonceI, pkR, nonceR);
  const keys = await expand(shared, transcript, 'recon-sync pair', 96);
  const number = new DataView((await expand(shared, transcript, 'recon-sync code', 4)).buffer).getUint32(0);
  const code = String(number % 1000000).padStart(6, '0');
  return { code, toResponder: keys.slice(0, 32), toInitiator: keys.slice(32, 64), psk: keys.slice(64, 96) };
}

async function sessionKeys(shared, psk, id, pkI, nonceI, pkR, nonceR) {
  const salt = await hash('session', id, pkI, nonceI, pkR, nonceR);
  const keys = await expand(join(shared, psk), salt, 'recon-sync session', 64);
  return { toResponder: keys.slice(0, 32), toInitiator: keys.slice(32, 64) };
}

async function agree(channel, code, peer, confirm) {
  const mine = Boolean(await confirm(code, peer.name));
  await channel.send({ ok: mine });
  const theirs = await channel.receive(HUMAN, 64);
  if (!mine || theirs?.ok !== true) throw new Error('pairing was not confirmed on both devices');
}

async function pair(socket, me, confirm) {
  const wire = framed(socket);
  const own = await fresh();
  const name = clean(me.name, 60);
  await sendPlain(wire, { v: 1, type: 'pair', id: me.id, name, commit: b64(await hash('commit', own.pk, own.nonce)) });
  const reply = await receivePlain(wire);
  const peer = { id: deviceId(reply.id), name: clean(reply.name, 60) };
  const pk = unb64(reply.pk, 65);
  const nonce = unb64(reply.nonce, 32);
  await sendPlain(wire, { pk: b64(own.pk), nonce: b64(own.nonce) });
  const keys = await pairKeys(await own.secret(pk), me.id, name, peer.id, peer.name, own.pk, own.nonce, pk, nonce);
  await agree(await sealed(wire, keys.toResponder, keys.toInitiator), keys.code, peer, confirm);
  return { ...peer, key: b64(keys.psk) };
}

async function acceptPair(socket, me, confirm) {
  const wire = framed(socket);
  const first = await receivePlain(wire);
  if (first.v !== 1 || first.type !== 'pair') throw new Error('that device was not asking to pair');
  const peer = { id: deviceId(first.id), name: clean(first.name, 60) };
  const commit = unb64(first.commit, 32);
  const own = await fresh();
  const name = clean(me.name, 60);
  await sendPlain(wire, { id: me.id, name, pk: b64(own.pk), nonce: b64(own.nonce) });
  const reveal = await receivePlain(wire);
  const pk = unb64(reveal.pk, 65);
  const nonce = unb64(reveal.nonce, 32);
  if (!equal(await hash('commit', pk, nonce), commit)) throw new Error('pairing was tampered with');
  const keys = await pairKeys(await own.secret(pk), peer.id, peer.name, me.id, name, pk, nonce, own.pk, own.nonce);
  await agree(await sealed(wire, keys.toInitiator, keys.toResponder), keys.code, peer, confirm);
  return { ...peer, key: b64(keys.psk) };
}

async function open(socket, me, peer) {
  const wire = framed(socket);
  const own = await fresh();
  await sendPlain(wire, { v: 1, type: 'session', id: me.id, pk: b64(own.pk), nonce: b64(own.nonce) });
  const reply = await receivePlain(wire);
  const pk = unb64(reply.pk, 65);
  const keys = await sessionKeys(await own.secret(pk), unb64(peer.key, 32), me.id, own.pk, own.nonce, pk, unb64(reply.nonce, 32));
  const channel = await sealed(wire, keys.toResponder, keys.toInitiator);
  await channel.receive();
  await channel.send({ hello: true });
  return channel;
}

async function accept(socket, me, findPeer) {
  const wire = framed(socket);
  const first = await receivePlain(wire);
  if (first.v !== 1 || first.type !== 'session') throw new Error('that device was not asking to sync');
  const peer = await findPeer(clean(first.id, 64));
  if (!peer) throw new Error('that device is not paired');
  const pk = unb64(first.pk, 65);
  const nonce = unb64(first.nonce, 32);
  const own = await fresh();
  await sendPlain(wire, { pk: b64(own.pk), nonce: b64(own.nonce) });
  const keys = await sessionKeys(await own.secret(pk), unb64(peer.key, 32), peer.id, pk, nonce, own.pk, own.nonce);
  const channel = await sealed(wire, keys.toInitiator, keys.toResponder);
  await channel.send({ hello: true });
  await channel.receive();
  return { channel, peer };
}

function phoneLink(carrier) {
  return {
    pair, acceptPair, open, accept, isLocal,
    listen: (onConnection) => carrier.listen((socket) => {
      Promise.resolve(onConnection(socket)).catch(() => socket.destroy());
    }),
    connect: (host, port, wait = 10000) => (isLocal(host) ? carrier.connect(host, port, wait)
      : Promise.reject(new Error('that is not a home-network address'))),
  };
}

module.exports = { phoneLink, pairKeys, sessionKeys, b64, fromB64 };
