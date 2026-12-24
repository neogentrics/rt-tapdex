'use strict';
// The sync conversation over a channel from link.js or phone-link.js. The device that connected leads;
// the other one only answers, and only about the folder and records its app hands to serve().
// Nothing from Node here: the phone runs it too.

const { fitting } = require('./records.js');

const isBytes = (value) => value instanceof Uint8Array;
const FILE_OPS = ['read', 'write', 'remove', 'scan', 'hash'];

const words = (error) => (error.code ? `the other device could not do that (${error.code})` : error.message);

// side: localSide(folder). records: an adapter (records.js). remember(base): keep what was synced.
async function serve(channel, { side, records, base = {}, remember, onWrite, wait = 10 * 60 * 1000 }) {
  for (;;) {
    const request = await channel.receive(wait);
    const { op, path, options } = request;
    if (op === 'bye') { await channel.send({ ok: true }); return; }
    if (!side && FILE_OPS.includes(op)) {
      // A write has bytes on the way: take them off the line before answering.
      if (op === 'write') while (isBytes(await channel.receive()));
      await channel.send({ error: 'the other device has no folder to sync' });
      continue;
    }
    if (op === 'read') {
      try {
        for await (const chunk of side.read(path)) await channel.send(chunk);
        await channel.send({ ok: true });
      } catch (error) { await channel.send({ error: words(error) }); }
      continue;
    }
    let finished = op !== 'write';
    async function* incoming() {
      for (;;) {
        const part = await channel.receive();
        if (isBytes(part)) { yield part; continue; }
        finished = true;
        if (part.failed) throw new Error('the file could not be read');
        return;
      }
    }
    try {
      let value = null;
      let more = {};
      if (op === 'write') await side.write(path, incoming(), options);
      else if (op === 'remove') await side.remove(path, options);
      else if (op === 'scan') value = await side.scan();
      else if (op === 'hash') value = await side.hash(path);
      else if (op === 'base') value = base;
      else if (op === 'remember') { base = request.base; await remember?.(base); }
      else if (op === 'list') value = await records.list();
      else if (op === 'get') {
        value = await records.get(request.keys);
        // Asked for in pages, so that no message outgrows the link.
        if (request.page) ({ data: value, ...more } = fitting(value, request.keys));
      }
      else if (op === 'commit') value = await records.commit(request.changes);
      else throw new Error('this device does not know how to do that');
      if (op === 'write' || op === 'remove' || op === 'commit') onWrite?.();
      await channel.send({ ok: true, value, ...more });
    } catch (error) {
      // A write that failed early still has bytes on the way: take them off the line first.
      while (!finished) finished = !isBytes(await channel.receive());
      await channel.send({ error: words(error) });
    }
  }
}

// The other device, with the same shape as localSide() and a records adapter.
function remote(channel) {
  const answer = async (reply) => {
    const r = reply ?? await channel.receive(10 * 60 * 1000);
    if (r.error) throw new Error(r.error);
    return r.value;
  };
  const ask = async (request) => { await channel.send(request); return answer(); };
  return {
    scan: () => ask({ op: 'scan' }),
    hash: (path) => ask({ op: 'hash', path }),
    async *read(path) {
      await channel.send({ op: 'read', path });
      let last = null;
      try {
        for (;;) {
          const part = await channel.receive();
          if (!isBytes(part)) { last = part; break; }
          yield part;
        }
      } finally {
        while (!last) { const part = await channel.receive(); if (!isBytes(part)) last = part; }
      }
      await answer(last);
    },
    async write(path, chunks, options) {
      await channel.send({ op: 'write', path, options });
      let failure = null;
      try {
        for await (const chunk of chunks) await channel.send(chunk);
      } catch (error) { failure = error; }
      await channel.send({ end: true, failed: Boolean(failure) });
      const reply = await channel.receive(10 * 60 * 1000);
      if (failure) throw failure;
      await answer(reply);
    },
    remove: (path, options) => ask({ op: 'remove', path, options }),
    base: () => ask({ op: 'base' }),
    remember: (base) => ask({ op: 'remember', base }),
    list: () => ask({ op: 'list' }),
    get: (keys) => ask({ op: 'get', keys }),
    async getSome(keys) {
      await channel.send({ op: 'get', keys, page: true });
      const reply = await channel.receive(10 * 60 * 1000);
      if (reply.error) throw new Error(reply.error);
      const listed = (v) => (Array.isArray(v) ? v : []);
      return { data: reply.value, rest: listed(reply.rest), big: listed(reply.big) };
    },
    commit: (changes) => ask({ op: 'commit', changes }),
    bye: () => ask({ op: 'bye' }),
  };
}

module.exports = { serve, remote };
