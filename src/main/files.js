'use strict';
// The text-file calls the wallet needs, on a computer. Paths are relative to the data folder and may not leave it.
const fs = require('node:fs/promises');
const path = require('node:path');

function nodeFiles(root) {
  const at = (p) => { const full = path.resolve(root, p); if (!full.startsWith(path.resolve(root) + path.sep)) throw new Error('Outside the data folder.'); return full; };
  return {
    async read(p) { try { return await fs.readFile(at(p), 'utf8'); } catch { return null; } },
    async write(p, text) { await fs.mkdir(path.dirname(at(p)), { recursive: true }); await fs.writeFile(at(p), text, 'utf8'); },
    async rename(a, b) { await fs.rename(at(a), at(b)); },
    async remove(p) { await fs.rm(at(p), { force: true }); },
    async list(p) { try { return await fs.readdir(at(p)); } catch { return []; } },
  };
}

module.exports = { nodeFiles };
