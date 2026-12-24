'use strict';
// Which way each file should go. Pure: no files, no network, and clocks are only a hint.
//   here, there: { "a/b.md": { hash, mtime } }
//   base:        { "a/b.md": hash }  what both sides held after their last sync

const fold = (p) => p.normalize('NFC').toLowerCase();

function compare(here, there, base = {}) {
  const paths = [...new Set([...Object.keys(here), ...Object.keys(there)])].sort();
  const seen = new Map();
  for (const p of paths) seen.set(fold(p), (seen.get(fold(p)) || 0) + 1);

  return paths.map((path) => {
    const h = Object.hasOwn(here, path) ? here[path] : null;
    const t = Object.hasOwn(there, path) ? there[path] : null;
    const b = Object.hasOwn(base, path) ? base[path] : null;
    const hh = h ? h.hash : null;
    const th = t ? t.hash : null;

    let action;
    if (seen.get(fold(path)) > 1) action = 'clash';            // two names one computer can't tell apart
    else if (hh === th) action = 'same';
    else if (hh === b) action = th === null ? 'deleted-there' : 'receive'; // only the other side changed
    else if (th === b) action = hh === null ? 'deleted-here' : 'send';     // only this side changed
    else action = 'both-changed';                              // the person decides; never "newest wins"

    const newer = h && t && h.mtime !== t.mtime ? (h.mtime > t.mtime ? 'here' : 'there') : null;
    return { path, action, here: hh, there: th, newer };
  });
}

module.exports = { compare };
