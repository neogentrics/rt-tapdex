'use strict';
// A folder in a phone app's own files, as one end of a sync: the same five things as folder.js,
// with the same checks, on top of the plugin's small file operations. Replaced and removed files
// are kept under .recon-sync-removed/.

const { OWN, REMOVED, NEVER, safePath, wantedTypes } = require('./apply.js');
const { b64, fromB64 } = require('./phone-link.js');

const changed = () => new Error('changed since it was compared');
const notAllowed = () => new Error('this file name is not allowed');

function phoneSide(plugin, folder, { types } = {}) {
  if (!safePath(folder)) throw new Error('name a folder in the app’s own files to sync, for example "documents"');
  const wanted = wantedTypes(types);
  const call = (method, args) => plugin[method]({ folder, ...args });
  const current = async (path) => (await call('digest', { path })).hash ?? null;

  // A path from the other device: a plain name of an allowed kind, with no link on the way.
  async function at(rel) {
    if (typeof rel !== 'string' || !wanted(rel)) throw new Error('this type of file is not allowed');
    if (!safePath(rel)) throw notAllowed();
    let dir = '';
    for (const part of rel.split('/')) {
      const { entries } = await call('list', { path: dir });
      if (entries.some((e) => e.name === part && e.kind === 'link')) throw new Error('this is a link to somewhere else');
      dir += dir ? `/${part}` : part;
    }
    return rel;
  }

  const keep = (path, stamp) => {
    if (!/^[\w-]{1,60}$/.test(stamp)) throw notAllowed();
    return call('copy', { path, to: `${REMOVED}/${stamp}/${path}` });
  };

  // Everything kept aside, deepest first, so that folders are empty when their turn comes.
  async function aside() {
    const found = [];
    async function walk(dir) {
      for (const { name, kind, size } of (await call('list', { path: dir })).entries) {
        const path = `${dir}/${name}`;
        if (kind === 'folder') await walk(path);
        found.push({ path, kind, size });
      }
    }
    await walk(REMOVED);
    return found;
  }

  return {
    async kept() {
      const files = (await aside()).filter((e) => e.kind === 'file');
      return { files: files.length, bytes: files.reduce((n, e) => n + e.size, 0) };
    },
    async clearKept() {
      for (const { path } of await aside()) await call('erase', { path });
      await call('erase', { path: REMOVED });
    },
    async scan() {
      const files = [];
      const skipped = [];
      async function walk(dir, prefix) {
        for (const { name, kind } of (await call('list', { path: dir })).entries) {
          if (NEVER.test(name)) continue;
          const rel = prefix + name;
          if (!safePath(rel) || kind === 'link') skipped.push(rel);
          else if (kind === 'folder') await walk(rel, `${rel}/`);
          else if (wanted(rel)) {
            const { hash, mtime } = await call('digest', { path: rel });
            if (hash) files.push([rel, { hash, mtime }]);
          }
        }
      }
      await walk('', '');
      return { files: Object.fromEntries(files), skipped };
    },
    hash: async (rel) => current(await at(rel)),
    async *read(rel) {
      const path = await at(rel);
      for (let offset = 0; ;) {
        const chunk = fromB64((await call('readAt', { path, offset })).data);
        if (!chunk.length) return;
        offset += chunk.length;
        yield chunk;
      }
    },
    // Writes the chunks only if the file still is `expect` and the chunks add up to `hash`.
    async write(rel, chunks, { expect, hash, stamp }) {
      const path = await at(rel);
      if ((await current(path)) !== expect) throw changed();
      const temp = `${path.slice(0, path.lastIndexOf('/') + 1)}${OWN}-${globalThis.crypto.randomUUID()}.tmp`;
      try {
        await call('append', { path: temp, data: '' });
        for await (const chunk of chunks) await call('append', { path: temp, data: b64(chunk) });
        if ((await current(temp)) !== hash) throw changed();
        if (expect !== null) await keep(path, stamp);
        if ((await current(path)) !== expect) throw changed();
        await call('move', { path: temp, to: path });
      } finally {
        await call('erase', { path: temp });
      }
    },
    async remove(rel, { expect, stamp }) {
      const path = await at(rel);
      if ((await current(path)) !== expect) throw changed();
      await keep(path, stamp);
      await call('erase', { path });
    },
  };
}

module.exports = { phoneSide };
