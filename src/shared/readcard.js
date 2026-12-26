'use strict';
// Turns the lines read off a card into name, title, company and so on. A guess, always shown for the person to fix.
const { SITES, kindOfUrl, kindOfName, socialUrl } = require('./social');
const { readText } = require('./incoming');

const EMAIL = /[A-Za-z0-9._%+-]+\s?@\s?[A-Za-z0-9-]+(?:\s?\.\s?[A-Za-z0-9-]+)+/;
// Endings taken as a web address on their own. After "www." or "https://" any ending is taken.
const ENDINGS = 'com|net|org|io|co|uk|de|fr|es|it|nl|ca|au|us|biz|info|dev|app|design|studio|me|tv|ai|xyz|online|site|store|shop|tech|art|photography|photo|agency|media|consulting|company|solutions|services|group|digital|marketing|law|legal|health|care|dental|clinic|realty|estate|homes|build|construction|works|farm|coffee|cafe|bar|restaurant|fitness|yoga|beauty|salon|hair|fashion|events|wedding|music|film|games|blog|page|pro|one|life|world|club|academy|school|edu|gov|eu|ch|dk|se|fi|pl|pt|ie|nz|za|jp|br|mx|gg|ly|sh|cc|name|london|nyc|social';
const PATH = '(?:[/?#][^\\s,;|]*)?';
const URL_ = new RegExp(`(?:(?:https?:\\/\\/(?:www\\.)?|www\\.)(?:[A-Za-z0-9-]+\\.)+[A-Za-z]{2,24}|(?:[A-Za-z0-9-]+\\.)+(?:${ENDINGS})(?![A-Za-z0-9-]))${PATH}`, 'i');
const PHONE = /(?:\+?\d[\d\s().-]{6,}\d)/;
const TITLE = /\b(director|manager|engineer|designer|developer|founder|owner|president|officer|consultant|analyst|specialist|assistant|associate|agent|broker|advisor|adviser|coordinator|supervisor|lead|chief|ceo|cto|cfo|coo|partner|architect|editor|author|writer|artist|photographer|producer|professor|teacher|doctor|nurse|attorney|lawyer|realtor|stylist|chef|technician|representative|sales|marketing)\b/i;
const COMPANY = /\b(inc|llc|ltd|limited|corp|corporation|company|co\.|gmbh|plc|group|studio|studios|labs?|agency|partners|solutions|services|systems|technologies|press|media|university|college|clinic|bank|realty|foundation|club|shop|salon|bakery|cafe)\b\.?/i;
const ADDRESS = /\b(street|st\.|road|rd\.|avenue|ave\.?|suite|floor|drive|dr\.|boulevard|blvd|lane|way|city|county|[A-Z]{2}\s\d{5})\b/i;
const LABEL = /^\s*(?:t|p|m|c|o|f|e|w|tel|phone|mobile|cell|office|direct|fax|email|e-mail|mail|web|website)\s*[:.|)-]\s*/i;
const PERSONAL_MAIL = /^(gmail|yahoo|outlook|hotmail|icloud|aol|proton|protonmail|live)$/;

const tidy = (s) => String(s ?? '').replace(/[|•·]+/g, ' ').replace(/\s+/g, ' ').trim();
const looksLikeName = (s) => /^[\p{L}][\p{L}'.\- ]{2,40}$/u.test(s) && !/^www\b|\p{L}\.\p{L}{2}/iu.test(s) && s.split(' ').length >= 2 && s.split(' ').length <= 4;
const titleCase = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : s);

/** One letter added, dropped or swapped: the usual way a scan misreads a word. */
function oneApart(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const rest = (s, n) => s.slice(i + n);
  return a.length === b.length ? rest(a, 1) === rest(b, 1) : a.length > b.length ? rest(a, 1) === rest(b, 0) : rest(a, 0) === rest(b, 1);
}

// The usual ways a scan breaks an address. Each needs something that already says "address" (www, http, a common ending), so that
// ordinary words are left as they are.
const SOCIAL_HOSTS = 'linkedin|instagram|facebook|twitter|youtube|tiktok|github|pinterest|snapchat|patreon|threads';
function mend(text) {
  return String(text ?? '')
    .replace(/\b(https?)\s*[:;]\s*(\/\/|\\\\|\/[lI1|]|[lI1|]\/|[lI1|]{2}|\/)\s*/gi, '$1://')   // https:/l  https;//  https:ll
    .replace(/\b(?:vvww|wvvw|vwvw|wwvv|vvw|wvv)(?=\s*[.,]\s*[a-z0-9])/gi, 'www')
    .replace(/\bwww\s*[.,]\s*|\bwww\s+(?=[a-z0-9-]+\s*[.,])/gi, 'www.')
    .replace(new RegExp(`\\b(${SOCIAL_HOSTS})\\s*[ ,]\\s*com\\b`, 'gi'), '$1.com')
    .replace(/(?<=[A-Za-z0-9-])(?:\s+\.\s*|\.\s+)(?=(?:com|net|org|io|COM|NET|ORG|IO)\b)/g, '.')     // "anareyes .com"
    .replace(/(?<=[A-Za-z0-9-])\s?,(?=(?:com|net|org|io|dev)\b)/g, '.')                              // "anareyes,com"
    .replace(new RegExp(`((?:${SOCIAL_HOSTS})\\.com\\/(?:in\\/)?)\\s+(?=[\\w.-]+\\s*$)`, 'i'), '$1'); // "linkedin.com/in/ ana"
}

/** A web address as it is kept: the site in small letters, what follows as it was printed (paths mind their capitals). */
function address(found) {
  const m = /^((?:https?:\/\/)?[^/?#]+)(.*)$/i.exec(found.replace(/[.,;:]+$/, ''));
  return m ? m[1].toLowerCase().replace(/^http:\/\//, 'https://') + m[2].replace(/^\/$/, '') : '';
}

// "IG: @ana", "Instagram: ana", "Twitter @ana". A label needs a colon, a bar, a slash or an @, so "Discord Studios" is a company.
const NAMES = SITES.flatMap((s) => s.names).sort((a, b) => b.length - a.length).join('|');
const LABELLED = new RegExp(`(?<![\\p{L}\\p{N}@./])(${NAMES})(?![\\p{L}\\p{N}])\\s*(?:[:|/]\\s*@?|-\\s*@|@)\\s*([A-Za-z0-9_](?:[A-Za-z0-9._-]{0,48}[A-Za-z0-9_])?)(?![\\p{L}\\p{N}@])`, 'giu');
const BARE = /(?<![\p{L}\p{N}._%+-])@([A-Za-z0-9_](?:[A-Za-z0-9._]{0,28}[A-Za-z0-9_]))(?![\p{L}\p{N}@])/gu;
const FOLLOW = /^(follow( (me|us))?( on| at)?|connect( with (me|us))?|social( media)?|find (me|us)( on| at)?)\b[\s:]{0,3}$/i;
const SITE_WORD = new RegExp(`(?<![\\p{L}\\p{N}])(${NAMES.split('|').filter((n) => n.length > 2).join('|')})(?![\\p{L}\\p{N}])`, 'iu');

/** lines: [{ text, height }] in reading order (height = letter size on the picture; 0 if unknown). */
function readCard(lines) {
  const out = { name: '', title: '', company: '', phone: '', email: '', website: '', location: '', social: [], handles: [] };
  const rest = [];
  const from = {};                                          // which line each detail came off
  let mended = false;
  const link = (kind, url) => { if (url && !out.social.some((s) => s.url.toLowerCase() === url.toLowerCase()) && out.social.length < 12) out.social.push({ kind, url }); };
  for (const [n, raw] of (lines ?? []).slice(0, 60).entries()) {
    let text = mend(raw?.text).trim();
    if (!text) continue;
    const changed = text !== String(raw?.text ?? '').trim();
    const mail = text.match(EMAIL);
    if (mail) { if (!out.email) from.email = n; if (!out.email) out.email = mail[0].replace(/\s/g, '').toLowerCase(); text = text.replace(mail[0], ' '); }
    // Addresses: a social one goes to the links; the first of the others is the website.
    for (let k = 0; k < 4; k += 1) {
      const web = text.match(URL_); if (!web) break;
      const found = address(web[0]); const kind = kindOfUrl(found);
      if (kind !== 'Other') link(kind, socialUrl(kind, found)); else if (!out.website) { out.website = found; mended = changed; from.website = n; }
      text = text.replace(web[0], ' ');
    }
    text = text.replace(/(?<![\p{L}\p{N}./])in\/([A-Za-z0-9_-]{2,60})(?![\p{L}\p{N}])/iu, (m, h) => { link('LinkedIn', socialUrl('LinkedIn', h)); return ' '; });
    text = text.replace(LABELLED, (m, name, handle) => { const kind = kindOfName(name); const url = socialUrl(kind, handle); if (!url) return m; link(kind, url); return ' '; });
    // A handle on its own: taken for a site only when the line names one ("@ana on Instagram"). Otherwise the person is asked.
    const named = text.match(SITE_WORD);
    let bare = false;
    text = text.replace(BARE, (m, handle) => {
      bare = true;
      const kind = named ? kindOfName(named[1]) : ''; const url = kind ? socialUrl(kind, handle) : '';
      if (url) link(kind, url); else if (!out.handles.includes(handle) && out.handles.length < 4) out.handles.push(handle);
      return ' ';
    });
    text = tidy(text);
    if (bare && named) text = tidy(text.replace(SITE_WORD, ' ').replace(/^(on|at)\b|\b(on|at)$/i, ''));
    const fax = /\bfax\b|^\s*f\s*[:.|]/i.test(text);
    const phone = text.match(PHONE);
    if (phone && phone[0].replace(/\D/g, '').length >= 7 && phone[0].replace(/\D/g, '').length <= 15) { if (!out.phone && !fax) { out.phone = tidy(phone[0]); from.phone = n; } text = tidy(text.replace(phone[0], ' ')); }
    text = tidy(text.replace(LABEL, ''));
    if (text.replace(/[^\p{L}]/gu, '').length < 2 || /^(fax|tel|phone|email|mobile|web)\b.{0,3}$/i.test(text) || FOLLOW.test(text)) continue;
    rest.push({ text, height: Number(raw.height) || 0, n });
  }
  const take = (field, pick) => { const i = rest.findIndex(pick); if (i < 0) return ''; const [line] = rest.splice(i, 1); from[field] = line.n; return line.text; };
  // The name: of the lines that look like one, the biggest; a line with a job word or a company word is not it.
  const names = rest.filter((l) => looksLikeName(l.text) && !TITLE.test(l.text) && !COMPANY.test(l.text) && !ADDRESS.test(l.text));
  if (names.length) { const best = names.reduce((a, b) => (b.height > a.height * 1.05 ? b : a)); rest.splice(rest.indexOf(best), 1); out.name = titleCase(best.text); from.name = best.n; }
  out.title = take('title', (l) => TITLE.test(l.text) && !COMPANY.test(l.text));
  out.location = take('location', (l) => ADDRESS.test(l.text) || /,\s*[A-Z]{2}\b/.test(l.text));
  out.company = take('company', (l) => COMPANY.test(l.text));
  if (!out.company && out.email) {                                   // a line that matches the email's domain
    const domain = out.email.split('@')[1]?.split('.')[0] ?? '';
    if (domain && !PERSONAL_MAIL.test(domain)) out.company = take('company', (l) => l.text.toLowerCase().replace(/[^a-z0-9]/g, '').includes(domain.replace(/[^a-z0-9]/g, '')));
  }
  if (!out.company) out.company = take('company', (l) => l.height > 0 && !TITLE.test(l.text));
  // The email and the web address usually share a domain. If they differ by one letter, one was misread: the web address is taken
  // as the better reading, unless it was one that had to be mended.
  if (out.email && out.website) {
    const [user, host] = out.email.split('@'); const site = out.website.replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
    if (oneApart(host ?? '', site)) {
      if (mended && !PERSONAL_MAIL.test(host.split('.')[0])) out.website = out.website.replace(site, host); else out.email = `${user}@${site}`;
    }
  }
  // Only a reading that says how sure it was can be doubted, so only then is it said where each detail came from.
  if ((lines ?? []).some((l) => l?.confidence !== undefined)) out.from = from;
  return out;
}

const siteOfAddress = (v) => String(v).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];

/**
 * The details read off a card, put right by the QR code printed on it: a card link or contact in the code wins over the read text,
 * and a web address in it is exact where the reading may not be. Returns { person, notes }. Nothing in the code is opened.
 */
function withCode(person, text) {
  const out = { ...person, social: [...(person.social ?? [])] };
  const code = String(text ?? '').trim();
  let notes = '';
  if (!code) return { person: out, notes };
  const add = (list) => {
    const all = [...list, ...out.social].filter((s) => s?.url);
    out.social = all.filter((s, i) => all.findIndex((o) => o.url.toLowerCase().replace(/\/$/, '') === s.url.toLowerCase().replace(/\/$/, '')) === i).slice(0, 12);
  };
  let found = null;
  try { found = readText(code); } catch { /* not a card or a contact */ }
  if (found) {
    const their = found.person ?? found.card.person;
    for (const [key, value] of Object.entries(their)) if (key !== 'social' && value) out[key] = value;
    add(their.social ?? []);
    notes = found.notes ?? '';
  } else if (/^(https?:\/\/|www\.)\S+$/i.test(code)) {
    const url = address(code);
    const kind = kindOfUrl(url);
    if (kind !== 'Other') add([{ kind, url: socialUrl(kind, url) }]);
    else if (!out.website || siteOfAddress(out.website) === siteOfAddress(url)) out.website = url;
    else notes = `The QR code on the card: ${url}`;
  }
  return { person: out, notes };
}

module.exports = { readCard, withCode, mend };
