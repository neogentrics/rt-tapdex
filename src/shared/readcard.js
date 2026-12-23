'use strict';
// Turns the lines read off a card into name, title, company and so on. A guess, always shown for the person to fix.
const EMAIL = /[A-Za-z0-9._%+-]+\s?@\s?[A-Za-z0-9-]+(?:\s?\.\s?[A-Za-z0-9-]+)+/;
const URL_ = /(?:https?:\/\/)?(?:www\.)?(?:[A-Za-z0-9-]+\.)+(?:com|net|org|io|co|uk|de|fr|es|it|nl|ca|au|us|biz|info|dev|app|design|studio|me|tv|ai)(?:\/[^\s,;|]*)?/i;
const PHONE = /(?:\+?\d[\d\s().-]{6,}\d)/;
const TITLE = /\b(director|manager|engineer|designer|developer|founder|owner|president|officer|consultant|analyst|specialist|assistant|associate|agent|broker|advisor|adviser|coordinator|supervisor|lead|chief|ceo|cto|cfo|coo|partner|architect|editor|author|writer|artist|photographer|producer|professor|teacher|doctor|nurse|attorney|lawyer|realtor|stylist|chef|technician|representative|sales|marketing)\b/i;
const COMPANY = /\b(inc|llc|ltd|limited|corp|corporation|company|co\.|gmbh|plc|group|studio|studios|labs?|agency|partners|solutions|services|systems|technologies|press|media|university|college|clinic|bank|realty|foundation|club|shop|salon|bakery|cafe)\b\.?/i;
const ADDRESS = /\b(street|st\.|road|rd\.|avenue|ave\.?|suite|floor|drive|dr\.|boulevard|blvd|lane|way|city|county|[A-Z]{2}\s\d{5})\b/i;
const LABEL = /^\s*(?:t|p|m|c|o|f|e|w|tel|phone|mobile|cell|office|direct|fax|email|e-mail|mail|web|website)\s*[:.|)-]\s*/i;

const tidy = (s) => String(s ?? '').replace(/[|•·]+/g, ' ').replace(/\s+/g, ' ').trim();
const looksLikeName = (s) => /^[\p{L}][\p{L}'.\- ]{2,40}$/u.test(s) && s.split(' ').length >= 2 && s.split(' ').length <= 4;
const titleCase = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : s);

/** One letter added, dropped or swapped: the usual way a scan misreads a word. */
function oneApart(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const rest = (s, n) => s.slice(i + n);
  return a.length === b.length ? rest(a, 1) === rest(b, 1) : a.length > b.length ? rest(a, 1) === rest(b, 0) : rest(a, 0) === rest(b, 1);
}

/** lines: [{ text, height }] in reading order (height = letter size on the picture; 0 if unknown). */
function readCard(lines) {
  const out = { name: '', title: '', company: '', phone: '', email: '', website: '', location: '' };
  const rest = [];
  for (const raw of (lines ?? []).slice(0, 60)) {
    let text = tidy(raw?.text);
    if (!text) continue;
    const mail = text.match(EMAIL);
    if (mail) { if (!out.email) out.email = mail[0].replace(/\s/g, '').toLowerCase(); text = tidy(text.replace(mail[0], ' ')); }
    const fax = /\bfax\b|^\s*f\s*[:.|]/i.test(text);
    const phone = text.match(PHONE);
    if (phone && phone[0].replace(/\D/g, '').length >= 7 && phone[0].replace(/\D/g, '').length <= 15) { if (!out.phone && !fax) out.phone = tidy(phone[0]); text = tidy(text.replace(phone[0], ' ')); }
    const web = text.match(URL_);
    if (web) { if (!out.website) out.website = web[0].replace(/[.,]+$/, '').toLowerCase(); text = tidy(text.replace(web[0], ' ')); }
    text = tidy(text.replace(LABEL, ''));
    if (text.replace(/[^\p{L}]/gu, '').length < 2 || /^(fax|tel|phone|email|mobile|web)\b.{0,3}$/i.test(text)) continue;
    rest.push({ text, height: Number(raw.height) || 0 });
  }
  const take = (pick) => { const i = rest.findIndex(pick); return i < 0 ? '' : rest.splice(i, 1)[0].text; };
  // The name: of the lines that look like one, the biggest; a line with a job word or a company word is not it.
  const names = rest.filter((l) => looksLikeName(l.text) && !TITLE.test(l.text) && !COMPANY.test(l.text) && !ADDRESS.test(l.text));
  if (names.length) { const best = names.reduce((a, b) => (b.height > a.height * 1.05 ? b : a)); rest.splice(rest.indexOf(best), 1); out.name = titleCase(best.text); }
  out.title = take((l) => TITLE.test(l.text) && !COMPANY.test(l.text));
  out.location = take((l) => ADDRESS.test(l.text) || /,\s*[A-Z]{2}\b/.test(l.text));
  out.company = take((l) => COMPANY.test(l.text));
  if (!out.company && out.email) {                                   // a line that matches the email's domain
    const domain = out.email.split('@')[1]?.split('.')[0] ?? '';
    if (domain && !/^(gmail|yahoo|outlook|hotmail|icloud|aol|proton|protonmail|live)$/.test(domain)) out.company = take((l) => l.text.toLowerCase().replace(/[^a-z0-9]/g, '').includes(domain.replace(/[^a-z0-9]/g, '')));
  }
  if (!out.company) out.company = take((l) => l.height > 0 && !TITLE.test(l.text));
  // The email and the web address usually share a domain; if they differ by one letter, the web address is the better reading.
  if (out.email && out.website) {
    const [user, host] = out.email.split('@'); const site = out.website.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
    if (oneApart(host ?? '', site)) out.email = `${user}@${site}`;
  }
  return out;
}

module.exports = { readCard };
