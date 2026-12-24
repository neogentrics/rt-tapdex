'use strict';
// Record-by-record sync for apps that keep a database (docs/records.md). Pure apart from the two adapters:
//   list()            -> { key: { mtime, fields: { name: hash } } }   (build it with summarize)
//   get(keys)         -> { key: data }
//   commit(changes)   -> [{ key, ok, why }]   changes: [{ key, expect, data }]; data null removes.
//                        In one transaction, and refuse a record whose fields no longer match `expect`.

const { sha256 } = require('./sha256.js');

const stable = (v) => (Array.isArray(v) ? v.map(stable)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v);
const hashValue = (v) => sha256(JSON.stringify(stable(v)) ?? '');

// ignore: fields that change on their own (updatedAt and the like); they travel but never cause a sync.
function fieldHashes(data, ignore = []) {
  return Object.fromEntries(Object.entries(data).filter(([k, v]) => v !== undefined && !ignore.includes(k)).map(([k, v]) => [k, hashValue(v)]));
}

function summarize(records, { ignore = [] } = {}) {
  return Object.fromEntries(records.map(({ key, data, mtime = 0 }) => [key, { mtime, fields: fieldHashes(data, ignore) }]));
}

const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : null);
const names = (...objects) => [...new Set(objects.flatMap((o) => Object.keys(o || {})))];
const sameFields = (a, b) => names(a, b).every((k) => own(a, k) === own(b, k));

// base: { key: fields } as the last sync left it.
function planRecords(here, there, base = {}) {
  return names(here, there).sort().map((key) => {
    const h = own(here, key)?.fields ?? null;
    const t = own(there, key)?.fields ?? null;
    const b = own(base, key);
    const item = { key, here: h, there: t, send: [], receive: [], clash: [] };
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

  const keys = todo.map((t) => t.item.key);
  const hereData = keys.length ? await here.get(keys) : {};
  const thereData = keys.length ? await there.get(keys) : {};
  const toHere = [];
  const toThere = [];

  for (const { item, choice, deletion } of todo) {
    const { key, action } = item;
    const h = own(hereData, key);
    const t = own(thereData, key);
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
    const wanted = result === null ? null : fieldHashes(result, ignore);
    const differs = (fields) => (wanted === null ? fields !== null : fields === null || !sameFields(fields, wanted));
    if (differs(item.here)) toHere.push({ key, expect: item.here, data: result });
    if (differs(item.there)) toThere.push({ key, expect: item.there, data: result });
    if (wanted !== null) next.set(key, wanted);
  }

  const refused = new Map();
  for (const [side, changes] of [[here, toHere], [there, toThere]]) {
    if (!changes.length) continue;
    for (const r of await side.commit(changes)) if (!r.ok) refused.set(r.key, r.why || 'could not be saved');
  }
  for (const [key, why] of refused) {
    next.delete(key);
    keepBase(key);
    left.push({ key, why });
  }
  const done = keys.filter((k) => !refused.has(k));
  return { done, left, base: Object.fromEntries(next) };
}

module.exports = { fieldHashes, summarize, planRecords, applyRecords };
