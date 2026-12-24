'use strict';
// Reads a folder for compare(), and carries out a plan between two folders.
// Every replaced or removed file is kept under .recon-sync-removed/.

const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');
const { OWN, REMOVED, NEVER, safePath, wantedTypes, applyPlan } = require('./apply.js');

async function hashFile(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

// Refuses to go through a link, so nothing outside the root is read or written.
async function resolve(root, rel) {
  if (!safePath(rel)) throw new Error('this file name is not allowed');
  let at = root;
  for (const part of rel.split('/')) {
    at = path.join(at, part);
    const st = await fsp.lstat(at).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
    if (st && st.isSymbolicLink()) throw new Error('this is a link to somewhere else');
    // Windows gives long names a short one (GIT~1), which would slip past the check above.
    if (st && process.platform === 'win32' && part.includes('~') &&
        path.basename(await fsp.realpath(at)).toLowerCase() !== part.toLowerCase()) throw new Error('this file name is not allowed');
  }
  return at;
}

const current = async (file) => hashFile(file).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });

async function scan(root, wanted = () => true) {
  const files = [];
  const skipped = [];
  async function walk(dir, prefix) {
    for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
      if (NEVER.test(entry.name)) continue;
      const rel = prefix + entry.name;
      const full = path.join(dir, entry.name);
      if (!safePath(rel) || entry.isSymbolicLink()) skipped.push(rel);
      else if (entry.isDirectory()) await walk(full, `${rel}/`);
      else if (entry.isFile() && wanted(rel)) files.push([rel, { hash: await hashFile(full), mtime: (await fsp.stat(full)).mtimeMs }]);
    }
  }
  await walk(root, '');
  return { files: Object.fromEntries(files), skipped };
}

async function keep(root, rel, stamp) {
  const to = path.join(root, REMOVED, stamp, ...rel.split('/'));
  await fsp.mkdir(path.dirname(to), { recursive: true });
  await fsp.copyFile(await resolve(root, rel), to, fs.constants.COPYFILE_EXCL);
}

const changed = () => new Error('changed since it was compared');

// How much is kept aside. Links are counted as nothing and never followed.
async function measure(dir) {
  const st = await fsp.lstat(dir).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
  const sum = { files: 0, bytes: 0 };
  if (st?.isFile()) return { files: 1, bytes: st.size };
  if (!st?.isDirectory()) return sum;
  for (const name of await fsp.readdir(dir)) {
    const part = await measure(path.join(dir, name));
    sum.files += part.files;
    sum.bytes += part.bytes;
  }
  return sum;
}

// One end of a sync. remote.js offers the same five things for the other device.
// types: the file endings this app syncs (['.md', '.txt']). Other files are neither read nor written.
function localSide(root, { types } = {}) {
  const wanted = wantedTypes(types);
  const at = async (rel) => {
    if (typeof rel !== 'string' || !wanted(rel)) throw new Error('this type of file is not allowed');
    return resolve(root, rel);
  };
  const stampOk = (stamp) => { if (!/^[\w-]{1,60}$/.test(stamp)) throw new Error('this file name is not allowed'); return stamp; };
  return {
    // For this device's own screen only; the other device cannot ask for either.
    kept: () => measure(path.join(root, REMOVED)),
    clearKept: () => fsp.rm(path.join(root, REMOVED), { recursive: true, force: true }),
    scan: () => scan(root, wanted),
    hash: async (rel) => current(await at(rel)),
    async *read(rel) { yield* fs.createReadStream(await at(rel), { highWaterMark: 256 * 1024 }); },
    // Writes the chunks only if the file still is `expect` and the chunks add up to `hash`.
    async write(rel, chunks, { expect, hash, stamp }) {
      const to = await at(rel);
      if ((await current(to)) !== expect) throw changed();
      await fsp.mkdir(path.dirname(to), { recursive: true });
      const temp = path.join(path.dirname(to), `${OWN}-${crypto.randomUUID()}.tmp`);
      try {
        const handle = await fsp.open(temp, 'wx');
        try {
          for await (const chunk of chunks) await handle.writeFile(chunk);
          await handle.sync();
        } finally { await handle.close(); }
        if ((await hashFile(temp)) !== hash) throw changed();
        if (expect !== null) await keep(root, rel, stampOk(stamp));
        if ((await current(to)) !== expect) throw changed();
        await fsp.rename(temp, to);
      } finally {
        await fsp.rm(temp, { force: true });
      }
    },
    async remove(rel, { expect, stamp }) {
      const to = await at(rel);
      if ((await current(to)) !== expect) throw changed();
      await keep(root, rel, stampOk(stamp));
      await fsp.unlink(to);
    },
  };
}

// A folder given by its path is a side of this computer's.
function apply(plan, here, there, options) {
  const side = (end) => (typeof end === 'string' ? localSide(end) : end);
  return applyPlan(plan, side(here), side(there), options);
}

module.exports = { scan, apply, safePath, localSide };
