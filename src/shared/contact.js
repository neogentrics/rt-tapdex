'use strict';
// Someone else's card in the wallet: their details, your notes, groups and tags, and pictures of the card (or its design, when it came
// as a digital card). Everything read in is cleaned: a card from a stranger is never trusted.
const { cleanCard, newId, ID } = require('./card');

const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, n);
const words = (list, max) => [...new Set((Array.isArray(list) ? list : []).map((t) => clip(t, 40).trim()).filter(Boolean))].slice(0, max);
const SOURCES = ['scan', 'file', 'link', 'typed'];
// Pictures are kept as data URLs made by the app itself from a canvas, so only these two kinds, and never anything with markup.
const PICTURE = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
const cleanPicture = (v, max = 3_000_000) => (typeof v === 'string' && v.length <= max && PICTURE.test(v) ? v : '');

function cleanContact(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const person = cleanCard({ person: r.person }).person;
  return {
    v: 1, id: ID.test(r.id ?? '') ? r.id : '', person,
    notes: clip(r.notes, 4000), tags: words(r.tags, 20), groups: words(r.groups, 20),
    source: SOURCES.includes(r.source) ? r.source : 'typed',
    design: r.design ? cleanCard({ design: r.design }).design : null,
    thumb: cleanPicture(r.thumb, 200_000),
    photo: cleanPicture(r.photo, 200_000),          // the person's photo or the company logo, cut from the card by you
    added: Number.isFinite(r.added) ? r.added : 0, updated: Number.isFinite(r.updated) ? r.updated : 0,
  };
}

const fold = (s) => String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** Every word typed must be found somewhere: name, title, company, contact details, notes, tags or groups. */
function matches(entry, query = '', { group = '', tag = '' } = {}) {
  if (group && !entry.groups.includes(group)) return false;
  if (tag && !entry.tags.includes(tag)) return false;
  const p = entry.person;
  const hay = fold([p.name, p.title, p.company, p.phone, p.email, p.website, p.location, ...p.social.map((s) => `${s.kind} ${s.url}`), entry.notes, ...entry.tags, ...entry.groups].join(' \n '));
  const digits = p.phone.replace(/\D/g, '');
  return fold(query).split(/\s+/).filter(Boolean).every((w) => hay.includes(w) || (/^\d{3,}$/.test(w) && digits.includes(w)));
}

/** A link or card file from someone else, as a wallet entry. */
const fromCard = (card, source) => { const c = cleanCard(card); return cleanContact({ person: c.person, design: c.design, source }); };

module.exports = { cleanContact, cleanPicture, matches, fromCard, newId };
