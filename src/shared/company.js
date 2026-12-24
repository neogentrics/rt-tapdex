'use strict';
// Looking a company up, only when asked and only by its name. The source is Wikidata, whose facts are public domain (CC0).
// Used by the computer app (from the main process) and by the phone app.
const API = 'https://www.wikidata.org/w/api.php';
const tidy = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const companyName = (s) => tidy(s, 120);
const address = (params) => `${API}?${new URLSearchParams({ format: 'json', origin: '*', ...params })}`;

// An official website from Wikidata: https only (http is tried as https), no spaces, nothing absurdly long.
function website(entity) {
  for (const claim of entity?.claims?.P856 ?? []) {
    const value = claim?.mainsnak?.datavalue?.value;
    if (claim?.rank === 'deprecated' || typeof value !== 'string') continue;
    const url = value.replace(/^http:\/\//i, 'https://');
    if (/^https:\/\/[^\s]+$/.test(url) && url.length <= 500) return url;
  }
  return '';
}

async function read(fetcher, url) {
  let answer;
  try {
    answer = await fetcher(url, { headers: { 'Api-User-Agent': 'RTTapDex (https://github.com/neogentrics/rt-tapdex)' }, signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error('Wikidata could not be reached. Check your connection and try again.');
  }
  if (!answer.ok) throw new Error(`Wikidata did not answer (${answer.status}). Try again later.`);
  return answer.json();
}

// Things that are only named after a company: news stories, papers and Wikimedia's own pages.
const NOT_A_COMPANY = /^(wikimedia|wikinews article|scientific article|scholarly article)/i;

/** Up to five things on Wikidata with that name, those with an official website first: { name, about, website, page }. */
async function lookUp(fetcher, name) {
  const search = companyName(name);
  if (!search) throw new Error('This card has no company name.');
  const found = ((await read(fetcher, address({ action: 'wbsearchentities', search, language: 'en', uselang: 'en', type: 'item', limit: '8' }))).search ?? [])
    .filter((f) => /^Q\d+$/.test(f?.id) && !NOT_A_COMPANY.test(f.description ?? ''));
  if (!found.length) return [];
  const all = (await read(fetcher, address({ action: 'wbgetentities', ids: found.map((f) => f.id).join('|'), props: 'claims' }))).entities ?? {};
  const list = found.map((f) => ({ name: tidy(f.label, 120) || search, about: tidy(f.description, 200), website: website(all[f.id]), page: `https://www.wikidata.org/wiki/${f.id}` }));
  return [...list.filter((c) => c.website), ...list.filter((c) => !c.website)].slice(0, 5);
}

module.exports = { lookUp, companyName };
