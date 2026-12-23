'use strict';
// The wallet on disk, the same on a computer and a phone. `files` is {read, write, rename, remove, list} over text files.
// wallet/<id>.json holds the details; wallet/<id>.front and .back hold the pictures as data URLs.
const { cleanContact, cleanPicture, newId } = require('./contact');
const { ID } = require('./card');

function createWallet(files) {
  const base = (id) => { if (!ID.test(id ?? '')) throw new Error('That is not a card.'); return `wallet/${id}`; };
  const put = async (file, text) => { await files.write(`${file}.tmp`, text); await files.rename(`${file}.tmp`, file); };
  const getText = async (file) => (await files.read(file)) ?? (await files.read(`${file}.tmp`));
  async function read(id) {
    const text = await getText(`${base(id)}.json`);
    if (text === null) return null;
    try { return cleanContact({ ...JSON.parse(text), id }); } catch { return null; }
  }
  async function write(saved, images) {
    for (const side of ['front', 'back']) if (images[side] !== undefined) {
      const picture = cleanPicture(images[side]);
      if (images[side] && !picture) throw new Error('That picture is too big or not a picture.');
      if (picture) await put(`${base(saved.id)}.${side}`, picture); else await files.remove(`${base(saved.id)}.${side}`);
    }
    await put(`${base(saved.id)}.json`, JSON.stringify(saved));
    return saved;
  }
  return {
    /** For sync: stores an entry as it is, pictures included, keeping its times. */
    put: (entry) => write(cleanContact(entry), { front: entry.front || '', back: entry.back || '' }),
    async list() {
      const ids = [...new Set((await files.list('wallet')).filter((n) => /\.json(\.tmp)?$/.test(n)).map((n) => n.split('.')[0]).filter((n) => ID.test(n)))];
      return (await Promise.all(ids.map(read))).filter(Boolean).sort((a, b) => b.added - a.added);
    },
    async get(id) {
      const entry = await read(id);
      if (!entry) throw new Error('That card is not here.');
      return { ...entry, front: cleanPicture(await getText(`${base(id)}.front`)), back: cleanPicture(await getText(`${base(id)}.back`)) };
    },
    /** images: { front, back } as data URLs; leave one out to keep what is there. */
    async save(entry, images = {}) {
      const e = cleanContact(entry);
      const id = e.id || newId();
      const now = Date.now();
      const old = e.id ? await read(e.id) : null;
      return write({ ...e, id, added: old?.added || e.added || now, updated: now }, images);
    },
    async remove(id) {
      for (const end of ['json', 'front', 'back']) { await files.remove(`${base(id)}.${end}.tmp`); await files.remove(`${base(id)}.${end}`); }
    },
  };
}

module.exports = { createWallet };
