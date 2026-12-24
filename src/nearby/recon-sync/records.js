'use strict';
// Record-by-record sync for apps that keep a database (docs/records.md). Pure apart from the two adapters:
//   list()            -> { key: { mtime, name, fields: { name: hash } } }   (build it with summarize)
//                        name is what a person would call the record; the other device shows it.
//   get(keys)         -> { key: data }
//   commit(changes)   -> [{ key, ok, why }]   changes: [{ key, expect, data }]; data null removes.
//                        In one transaction, and refuse a record whose fields no longer match `expect`.
// A sync with much data arrives in several commits of about 8 MB each.

const { sha256 } = require('./sha256.js');

const stable = (v) => (Array.isArray(v) ? v.map(stable)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v);
const hashValue = (v) => sha256(JSON.stringify(stable(v)) ?? '');

// ignore: fields that change on their own (updatedAt and the like); they travel but never cause a sync.
function fieldHashes(data, ignore = []) {
  return Object.fromEntries(Object.entries(data).filter(([k, v]) => v !== undefined && !ignore.includes(k)).map(([k, v]) => [k, hashValue(v)]));
}

function summarize(records, { ignore = [] } = {}) {
  return Object.fromEntries(records.map(({ key, data, mtime = 0, name }) => [key, { mtime, name, fields: fieldHashes(data, ignore) }]));
}

const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : null);

// Record data travels in messages, and one message holds 64 MB (link.js).
const BATCH = 20;                    // records asked for at once
const PAGE = 8 * 1024 * 1024;        // about this much data in one message or commit
const LIMIT = 48 * 1024 * 1024;      // one record larger than this cannot travel
const size = (value) => new TextEncoder().encode(JSON.stringify(value) ?? '').length;
const TOO_LARGE = 'too large to sync';

// As many of these records as fit in one message: the rest are asked for again.
function fitting(data, keys) {
  const some = [];
  const rest = [];
  const big = [];
  let total = 0;
  for (const key of keys) {
    const record = own(data, key);
    if (record === null) continue;
    const bytes = size(record);
    if (bytes > LIMIT) big.push(key);
    else if (total && total + bytes > PAGE) rest.push(key);
    else { some.push([key, record]); total += bytes; }
  }
  return { data: Object.fromEntries(some), rest, big };
}

// The other device hands over what fits (remote.getSome); an app's own adapter gives all it is asked for.
const fetchSome = async (side, keys) => (side.getSome ? side.getSome(keys) : { data: await side.get(keys), rest: [], big: [] });
const names = (...objects) => [...new Set(objects.flatMap((o) => Object.keys(o || {})))];
const sameFields = (a, b) => names(a, b).every((k) => own(a, k) === own(b, k));

// base: { key: fields } as the last sync left it.
function planRecords(here, there, base = {}) {
  return names(here, there).sort().map((key) => {
    const h = own(here, key)?.fields ?? null;
    const t = own(there, key)?.fields ?? null;
    const b = own(base, key);
    const name = own(here, key)?.name ?? own(there, key)?.name;
    const item = { key, name, here: h, there: t, send: [], receive: [], clash: [] };
    if (!h) item.action = !b ? 'receive' : sameFields(t, b) ? 'deleted-here' : 'both-changed';
    else if (!t) item.action = !b ? 'send' : sameFields(h, b) ? 'deleted-there' : 'both-changed';
    else {
      for (const f of names(h, t)) {
        const [hf, tf, bf] = [own(h, f), own(t, f), b ? own(b, f) : null];
        if (hf === tf) continue;
        if (b && hf === bf) item.receive.push(f);
        else if (b && tf === bf) item.send.push(f);
        else item.clash.push(f);
      }
      item.action = item.clash.length ? 'both-changed' : item.send.length && item.receive.length ? 'merge'
        : item.send.length ? 'send' : item.receive.length ? 'receive' : 'same';
    }
    return item;
  });
}

// choices[key]: 'delete' or 'restore' for a deletion; 'here' or 'there' for both-changed (only the
// clashing fields follow the choice; fields changed on one side only are kept from that side).
async function applyRecords(plan, here, there, { choices = {}, base = {}, ignore = [] } = {}) {
  const next = new Map();
  const todo = [];
  const left = [];
  const keepBase = (key) => { if (Object.hasOwn(base, key)) next.set(key, base[key]); };

  for (const item of plan) {
    const { key, action } = item;
    const choice = own(choices, key);
    const deletion = action === 'deleted-here' || action === 'deleted-there';
    if (action === 'same') { next.set(key, item.here); continue; }
    if ((deletion && choice !== 'delete' && choice !== 'restore') || (action === 'both-changed' && choice !== 'here' && choice !== 'there')) {
      keepBase(key);
      left.push({ key, why: 'waiting for your choice' });
      continue;
    }
    todo.push({ item, choice, deletion });
  }

  const refused = new Map();
  const sides = [[here, []], [there, []]];    // changes waiting to be committed
  let waiting = 0;
  const commit = async () => {
    for (const [side, changes] of sides) {
      if (!changes.length) continue;
      for (const r of await side.commit(changes.splice(0))) if (!r.ok) refused.set(r.key, r.why || 'could not be saved');
    }
    waiting = 0;
  };

  // What one record becomes, given what each side holds now.
  const settle = ({ item, choice, deletion }, h, t) => {
    const { key, action } = item;
    // Gone since the comparing: saying nothing about it must not be read as "delete it".
    if ((item.here && h === null) || (item.there && t === null)) return refused.set(key, 'changed since it was compared');
    let result;
    if (deletion) result = choice === 'delete' ? null : h ?? t;
    else if (!item.here || !item.there) {
      if (action === 'both-changed') result = choice === 'here' ? h : t;   // edited on one side, deleted on the other
      else result = h ?? t;
    } else {
      result = { ...h };
      for (const f of [...item.receive, ...(choice === 'there' ? item.clash : [])]) {
        if (Object.hasOwn(t, f)) result[f] = t[f]; else delete result[f];
      }
    }
    const bytes = result === null ? 0 : size(result);
    if (bytes > LIMIT) return refused.set(key, TOO_LARGE);
    const wanted = result === null ? null : fieldHashes(result, ignore);
    const differs = (fields) => (wanted === null ? fields !== null : fields === null || !sameFields(fields, wanted));
    if (differs(item.here)) sides[0][1].push({ key, expect: item.here, data: result });
    if (differs(item.there)) sides[1][1].push({ key, expect: item.there, data: result });
    if (wanted !== null) next.set(key, wanted);
    waiting += bytes;
  };

  const queue = new Map(todo.map((t) => [t.item.key, t]));
  while (queue.size) {
    const asked = [...queue.keys()].slice(0, BATCH);
    const theirs = await fetchSome(there, asked);
    const mine = await fetchSome(here, asked.filter((k) => !theirs.rest.includes(k) && !theirs.big.includes(k)));
    const later = new Set([...theirs.rest, ...mine.rest]);
    const big = new Set([...theirs.big, ...mine.big]);
    const now = asked.filter((k) => !later.has(k));
    if (!now.length) throw new Error('the other device sent something unexpected');
    for (const key of now) {
      const work = queue.get(key);
      queue.delete(key);
      if (big.has(key)) refused.set(key, TOO_LARGE);
      else settle(work, own(mine.data, key), own(theirs.data, key));
      if (waiting >= PAGE) await commit();
    }
  }
  await commit();

  for (const [key, why] of refused) {
    next.delete(key);
    keepBase(key);
    left.push({ key, why });
  }
  const done = todo.map((t) => t.item.key).filter((k) => !refused.has(k));
  return { done, left, base: Object.fromEntries(next) };
}

module.exports = { fieldHashes, summarize, planRecords, applyRecords, fitting };
