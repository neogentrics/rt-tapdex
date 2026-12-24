'use strict';
// Pairing and an encrypted channel over ANY two-way byte stream: a TCP socket today, Bluetooth later.
// Only standard pieces that phones, Node, Electron and .NET all have: ECDH P-256, HKDF-SHA256, AES-256-GCM.
// The exact bytes are written down in docs/protocol.md.

const crypto = require('node:crypto');
const net = require('node:net');
const { isLocal } = require('./addresses.js');

const FRAME = 512 * 1024;          // largest frame on the wire
const CHUNK = 256 * 1024;
const VALUE = 64 * 1024 * 1024;    // largest message once put together
const HUMAN = 5 * 60 * 1000;       // time to read a code and press yes

const hash = (...parts) => {
  const h = crypto.createHash('sha256');
  for (const part of parts) {
    const bytes = Buffer.from(part);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);
    h.update(length).update(bytes);
  }
  return h.digest();
};
const expand = (secret, salt, label, length) => Buffer.from(crypto.hkdfSync('sha256', secret, salt, label, length));
const b64 = (bytes) => bytes.toString('base64');
const unb64 = (text, length) => {
  const bytes = Buffer.from(String(text), 'base64');
  if (bytes.length !== length) throw new Error('the other device sent something unexpected');
  return bytes;
};
const clean = (text, max) => String(text).replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, max);
// Ids become keys in the app's saved data, so only a plain shape is taken.
const deviceId = (text) => {
  if (!/^[A-Za-z0-9][\w-]{0,63}$/.test(text)) throw new Error('the other device sent something unexpected');
  return text;
};

function framed(stream) {
  let buffer = Buffer.alloc(0);
  let ended = null;
  let wake = null;
  const stop = (error) => { ended = ended || error || new Error('the connection closed'); wake?.(); };
  stream.on('data', (data) => {
    buffer = Buffer.concat([buffer, data]);
    if (buffer.length > 2 * FRAME) stream.pause();
    wake?.();
  });
  stream.on('error', stop);
  stream.on('end', () => stop());
  stream.on('close', () => stop());

  return {
    async receive(max = FRAME, wait = 60000) {
      const deadline = Date.now() + wait;   // for the whole frame: a trickle does not restart it
      for (;;) {
        if (buffer.length >= 4) {
          const length = buffer.readUInt32BE(0);
          if (length > max) throw new Error('the other device sent too much');
          if (buffer.length >= 4 + length) {
            const frame = buffer.subarray(4, 4 + length);
            buffer = buffer.subarray(4 + length);
            return frame;
          }
        }
        if (ended) throw ended;
        stream.resume();
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => { wake = null; reject(new Error('the other device stopped answering')); }, Math.max(0, deadline - Date.now()));
          wake = () => { clearTimeout(timer); wake = null; resolve(); };
        });
      }
    },
    send(payload) {
      const head = Buffer.alloc(4);
      head.writeUInt32BE(payload.length);
      return new Promise((resolve, reject) => stream.write(Buffer.concat([head, payload]), (e) => (e ? reject(e) : resolve())));
    },
    close() { stream.end(); },
  };
}

// send(value) takes JSON values of any size, or a Buffer of file bytes; receive() gives back the same.
function sealed(wire, sendKey, receiveKey) {
  let sent = 0n;
  let received = 0n;
  const nonce = (n) => { const b = Buffer.alloc(12); b.writeBigUInt64BE(n, 4); return b; };
  async function sendFrame(type, body) {
    const cipher = crypto.createCipheriv('aes-256-gcm', sendKey, nonce(sent++));
    await wire.send(Buffer.concat([cipher.update(Buffer.from([type])), cipher.update(body), cipher.final(), cipher.getAuthTag()]));
  }
  async function receiveFrame(wait) {
    const frame = await wire.receive(FRAME, wait);
    if (frame.length < 17) throw new Error('the other device sent something unexpected');
    const cipher = crypto.createDecipheriv('aes-256-gcm', receiveKey, nonce(received++));
    cipher.setAuthTag(frame.subarray(frame.length - 16));
    let plain;
    try {
      plain = Buffer.concat([cipher.update(frame.subarray(0, frame.length - 16)), cipher.final()]);
    } catch {
      throw new Error('the message was damaged or came from another device');
    }
    return { type: plain[0], body: plain.subarray(1) };
  }
  return {
    async send(value) {
      const file = Buffer.isBuffer(value);
      const bytes = file ? value : Buffer.from(JSON.stringify(value));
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
        if (type !== 0 && type !== 1) throw new Error('the other device sent something unexpected');
        if ((total += body.length) > max) throw new Error('the other device sent too much');
        // A small answer is one frame; no sender ever cuts off an empty part.
        if (type === 0 && (!body.length || max < CHUNK)) throw new Error('the other device sent something unexpected');
        parts.push(body);
        if (type === 1) return JSON.parse(Buffer.concat(parts).toString('utf8'));
      }
    },
    close() { wire.close(); },
  };
}

const sendPlain = (wire, value) => wire.send(Buffer.from(JSON.stringify(value)));
const receivePlain = async (wire) => JSON.parse((await wire.receive(2048, 30000)).toString('utf8'));

// Both screens show the same six digits; a device in the middle would make them differ.
function pairKeys(shared, idI, nameI, idR, nameR, pkI, nonceI, pkR, nonceR) {
  const transcript = hash('pair', idI, nameI, idR, nameR, pkI, nonceI, pkR, nonceR);
  const keys = expand(shared, transcript, 'recon-sync pair', 96);
  const code = String(expand(shared, transcript, 'recon-sync code', 4).readUInt32BE(0) % 1000000).padStart(6, '0');
  return { code, toResponder: keys.subarray(0, 32), toInitiator: keys.subarray(32, 64), psk: keys.subarray(64, 96) };
}

function sessionKeys(shared, psk, id, pkI, nonceI, pkR, nonceR) {
  const keys = expand(Buffer.concat([shared, psk]), hash('session', id, pkI, nonceI, pkR, nonceR), 'recon-sync session', 64);
  return { toResponder: keys.subarray(0, 32), toInitiator: keys.subarray(32, 64) };
}

function fresh() {
  const ecdh = crypto.createECDH('prime256v1');
  return { ecdh, pk: ecdh.generateKeys(), nonce: crypto.randomBytes(32) };
}

async function agree(channel, code, peer, confirm) {
  const mine = Boolean(await confirm(code, peer.name));
  await channel.send({ ok: mine });
  const theirs = await channel.receive(HUMAN, 64);
  if (!mine || theirs?.ok !== true) throw new Error('pairing was not confirmed on both devices');
}

// me: { id, name }. confirm(code, otherName) resolves true when the person says the codes match.
// Both return { id, name, key } for the app to store safely (the key in the system keychain).
async function pair(stream, me, confirm) {
  const wire = framed(stream);
  const own = fresh();
  const name = clean(me.name, 60);
  await sendPlain(wire, { v: 1, type: 'pair', id: me.id, name, commit: b64(hash('commit', own.pk, own.nonce)) });
  const reply = await receivePlain(wire);
  const peer = { id: deviceId(reply.id), name: clean(reply.name, 60) };
  const pk = unb64(reply.pk, 65);
  const nonce = unb64(reply.nonce, 32);
  await sendPlain(wire, { pk: b64(own.pk), nonce: b64(own.nonce) });
  const keys = pairKeys(own.ecdh.computeSecret(pk), me.id, name, peer.id, peer.name, own.pk, own.nonce, pk, nonce);
  await agree(sealed(wire, keys.toResponder, keys.toInitiator), keys.code, peer, confirm);
  return { ...peer, key: b64(keys.psk) };
}

async function acceptPair(stream, me, confirm) {
  const wire = framed(stream);
  const first = await receivePlain(wire);
  if (first.v !== 1 || first.type !== 'pair') throw new Error('that device was not asking to pair');
  const peer = { id: deviceId(first.id), name: clean(first.name, 60) };
  const commit = unb64(first.commit, 32);
  const own = fresh();
  const name = clean(me.name, 60);
  await sendPlain(wire, { id: me.id, name, pk: b64(own.pk), nonce: b64(own.nonce) });
  const reveal = await receivePlain(wire);
  const pk = unb64(reveal.pk, 65);
  const nonce = unb64(reveal.nonce, 32);
  if (!crypto.timingSafeEqual(hash('commit', pk, nonce), commit)) throw new Error('pairing was tampered with');
  const keys = pairKeys(own.ecdh.computeSecret(pk), peer.id, peer.name, me.id, name, pk, nonce, own.pk, own.nonce);
  await agree(sealed(wire, keys.toInitiator, keys.toResponder), keys.code, peer, confirm);
  return { ...peer, key: b64(keys.psk) };
}

// peer: what pair() returned. Returns the encrypted channel.
async function open(stream, me, peer) {
  const wire = framed(stream);
  const own = fresh();
  await sendPlain(wire, { v: 1, type: 'session', id: me.id, pk: b64(own.pk), nonce: b64(own.nonce) });
  const reply = await receivePlain(wire);
  const pk = unb64(reply.pk, 65);
  const keys = sessionKeys(own.ecdh.computeSecret(pk), unb64(peer.key, 32), me.id, own.pk, own.nonce, pk, unb64(reply.nonce, 32));
  const channel = sealed(wire, keys.toResponder, keys.toInitiator);
  await channel.receive();                  // proves the other side holds the key
  await channel.send({ hello: true });      // and that we do
  return channel;
}

// findPeer(id) gives the stored pairing, or nothing for a device never paired (or since removed).
async function accept(stream, me, findPeer) {
  const wire = framed(stream);
  const first = await receivePlain(wire);
  if (first.v !== 1 || first.type !== 'session') throw new Error('that device was not asking to sync');
  const peer = await findPeer(clean(first.id, 64));
  if (!peer) throw new Error('that device is not paired');
  const pk = unb64(first.pk, 65);
  const nonce = unb64(first.nonce, 32);
  const own = fresh();
  await sendPlain(wire, { pk: b64(own.pk), nonce: b64(own.nonce) });
  const keys = sessionKeys(own.ecdh.computeSecret(pk), unb64(peer.key, 32), peer.id, pk, nonce, own.pk, own.nonce);
  const channel = sealed(wire, keys.toInitiator, keys.toResponder);
  await channel.send({ hello: true });
  await channel.receive();
  return { channel, peer };
}

// ---- Wi-Fi ----

// Call only when the person turns it on, and close() when they turn it off. One connection at a time.
function listen(onConnection, { port = 0, host } = {}) {
  const sockets = new Set();
  // A connection we have finished with may take a moment to close; it no longer counts.
  const inUse = () => [...sockets].some((s) => !s.destroyed && !s.writableEnded && !s.readableEnded);
  const server = net.createServer((socket) => {
    if (inUse() || !isLocal(socket.remoteAddress)) return socket.destroy();
    sockets.add(socket);
    socket.on('error', () => {});
    socket.on('close', () => sockets.delete(socket));
    Promise.resolve(onConnection(socket)).catch(() => socket.destroy());
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ port, host }, () => resolve({
      port: server.address().port,
      close: () => new Promise((done) => { for (const s of sockets) s.destroy(); server.close(() => done()); }),
    }));
  });
}

function connect(host, port, wait = 10000) {
  if (net.isIP(host) && !isLocal(host)) return Promise.reject(new Error('that is not a home-network address'));
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port });
    const timer = setTimeout(() => socket.destroy(new Error('no answer from that device')), wait);
    socket.once('error', (e) => { clearTimeout(timer); reject(e); });
    socket.once('connect', () => {
      clearTimeout(timer);
      if (!isLocal(socket.remoteAddress)) { socket.destroy(); return reject(new Error('that is not a home-network address')); }
      socket.on('error', () => {});
      resolve(socket);
    });
  });
}

module.exports = { pair, acceptPair, open, accept, listen, connect, isLocal, pairKeys, sessionKeys };
