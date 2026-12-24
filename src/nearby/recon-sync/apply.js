'use strict';
// The rules for file names, and carrying out a plan between two sides. Nothing from Node: the phone runs it too.
// A side is scan(), hash(path), read(path), write(path, chunks, options) and remove(path, options).

const OWN = '.recon-sync';
const REMOVED = `${OWN}-removed`;
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[\d¹²³]|lpt[\d¹²³])\s*(\..*)?$/i;
// Our own folders, and version control: copying a .git file by file breaks it, and a hook is a program.
const NEVER = /^(\.recon-sync.*|\.git|\.svn|\.hg)$/i;

// A path from another device is not trusted.
function safePath(rel) {
  return typeof rel === 'string' && rel.length > 0 && rel.length < 1000 && rel.split('/').every((s) =>
    s && s !== '.' && s !== '..' && !/[\\:*?"<>|\x00-\x1f]/.test(s) && !/[. ]$/.test(s) &&
    !RESERVED.test(s) && !NEVER.test(s));
}

// "a/b.md" -> { dir: "a/", name: "b", ext: ".md" }
function parts(rel) {
  const dir = rel.slice(0, rel.lastIndexOf('/') + 1);
  const file = rel.slice(dir.length);
  const dot = file.lastIndexOf('.');
  return dot > 0 ? { dir, name: file.slice(0, dot), ext: file.slice(dot) } : { dir, name: file, ext: '' };
}

// Makes `to` hold what `from` holds. A null hash means "no file".
async function put(from, fromRel, fromHash, to, toRel, toHash, stamp) {
  if (fromHash === null) return to.remove(toRel, { expect: toHash, stamp });
  return to.write(toRel, from.read(fromRel), { expect: toHash, hash: fromHash, stamp });
}

async function freeName(sides, rel) {
  const { dir, name, ext } = parts(rel);
  for (let n = 1; ; n++) {
    const next = `${dir}${name} (other device${n > 1 ? ` ${n}` : ''})${ext}`;
    const taken = [];
    for (const side of sides) taken.push(await side.hash(next));
    if (taken.every((h) => h === null)) return next;
  }
}

// choices[path]: for deletions 'delete' or 'restore'; for 'both-changed' 'here', 'there' or 'both'.
// With no choice the file is left exactly as it is.
async function applyPlan(plan, hereSide, thereSide, { choices = {}, base = {}, stamp = new Date().toISOString().replace(/[:.]/g, '-') } = {}) {
  const next = new Map();
  const done = [];
  const left = [];

  for (const item of plan) {
    const { path: rel, action, here, there } = item;
    const choice = Object.hasOwn(choices, rel) ? choices[rel] : undefined;
    const send = () => put(hereSide, rel, here, thereSide, rel, there, stamp);
    const receive = () => put(thereSide, rel, there, hereSide, rel, here, stamp);
    const stay = (why) => {
      left.push({ path: rel, why });
      if (Object.hasOwn(base, rel)) next.set(rel, base[rel]);
    };
    const moved = (did, hash) => {
      done.push({ path: rel, did });
      if (hash !== null) next.set(rel, hash);
    };

    try {
      if (action === 'same') { if (here !== null) next.set(rel, here); }
      else if (action === 'send') { await send(); moved('sent', here); }
      else if (action === 'receive') { await receive(); moved('received', there); }
      else if (action === 'deleted-here' && choice === 'delete') { await send(); moved('removed there', null); }
      else if (action === 'deleted-here' && choice === 'restore') { await receive(); moved('received', there); }
      else if (action === 'deleted-there' && choice === 'delete') { await receive(); moved('removed here', null); }
      else if (action === 'deleted-there' && choice === 'restore') { await send(); moved('sent', here); }
      else if (action === 'both-changed' && choice === 'here') { await send(); moved('sent', here); }
      else if (action === 'both-changed' && choice === 'there') { await receive(); moved('received', there); }
      else if (action === 'both-changed' && choice === 'both') {
        if (here === null) { await receive(); moved('received', there); }
        else if (there === null) { await send(); moved('sent', here); }
        else {
          const other = await freeName([hereSide, thereSide], rel);
          await put(thereSide, rel, there, hereSide, other, null, stamp);
          await put(hereSide, other, there, thereSide, other, null, stamp);   // never both ends of one connection
          next.set(other, there);
          await send();
          moved('kept both', here);
        }
      } else stay(action === 'clash' ? 'two names that differ only in capitals or accents' : 'waiting for your choice');
    } catch (error) {
      stay(error.message);
    }
  }
  return { done, left, base: Object.fromEntries(next) };
}

// The test for the file endings an app syncs (['.md', '.txt']); with none named, everything.
function wantedTypes(types) {
  const allowed = types && new Set(types.map((t) => t.toLowerCase()));
  return (rel) => !allowed || allowed.has(parts(rel).ext.toLowerCase());
}

module.exports = { OWN, REMOVED, NEVER, safePath, wantedTypes, applyPlan };
