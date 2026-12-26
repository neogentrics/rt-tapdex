'use strict';
// The sites a card can link to, one list for your own cards and the wallet's. A handle becomes the site's address; a pasted address is
// taken as it is (https only). Nothing is looked up: the address is built here, and shown before it is saved.

const plain = (h) => h.replace(/^@+/, '');
const HANDLE = /^[\p{L}\p{N}._-]{1,100}$/u;
const at = (base) => (h) => (HANDLE.test(h) ? `${base}${encodeURIComponent(h)}` : '');

// hosts: where the site lives. names: how a card may label a handle. make: the address for a handle ('' when the site has none).
const SITES = [
  { kind: 'LinkedIn', hosts: ['linkedin.com', 'lnkd.in'], names: ['linkedin', 'linked in', 'li'], make: at('https://www.linkedin.com/in/') },
  { kind: 'Instagram', hosts: ['instagram.com', 'instagr.am'], names: ['instagram', 'insta', 'ig'], make: at('https://www.instagram.com/') },
  { kind: 'X', hosts: ['x.com', 'twitter.com'], names: ['twitter', 'x'], make: at('https://x.com/') },
  { kind: 'GitHub', hosts: ['github.com'], names: ['github', 'gh'], make: at('https://github.com/') },
  { kind: 'Facebook', hosts: ['facebook.com', 'fb.com', 'fb.me'], names: ['facebook', 'fb'], make: at('https://www.facebook.com/') },
  { kind: 'YouTube', hosts: ['youtube.com', 'youtu.be'], names: ['youtube', 'yt'], make: at('https://www.youtube.com/@') },
  { kind: 'TikTok', hosts: ['tiktok.com'], names: ['tiktok', 'tik tok', 'tt'], make: at('https://www.tiktok.com/@') },
  { kind: 'Threads', hosts: ['threads.com', 'threads.net'], names: ['threads'], make: at('https://www.threads.com/@') },
  { kind: 'Bluesky', hosts: ['bsky.app', 'bsky.social'], names: ['bluesky', 'bsky'], make: (h) => at('https://bsky.app/profile/')(h.includes('.') ? h : `${h}.bsky.social`) },
  { kind: 'Pinterest', hosts: ['pinterest.com', 'pin.it'], names: ['pinterest'], make: at('https://www.pinterest.com/') },
  { kind: 'Snapchat', hosts: ['snapchat.com'], names: ['snapchat', 'snap'], make: at('https://www.snapchat.com/add/') },
  { kind: 'WhatsApp', hosts: ['wa.me', 'whatsapp.com'], names: ['whatsapp', 'whats app'], make: (h) => { const d = h.replace(/[^0-9]/g, ''); return /^[+0-9\s().-]+$/.test(h) && d.length >= 7 && d.length <= 15 ? `https://wa.me/${d}` : ''; } },
  { kind: 'Telegram', hosts: ['t.me', 'telegram.me'], names: ['telegram', 'tg'], make: at('https://t.me/') },
  { kind: 'Discord', hosts: ['discord.gg', 'discord.com'], names: ['discord'], make: () => '' },
  { kind: 'Twitch', hosts: ['twitch.tv'], names: ['twitch'], make: at('https://www.twitch.tv/') },
  { kind: 'Patreon', hosts: ['patreon.com'], names: ['patreon'], make: at('https://www.patreon.com/') },
];
const SOCIAL_KINDS = [...SITES.map((s) => s.kind), 'Other'];
const siteOf = (kind) => SITES.find((s) => s.kind === kind);

const hostOf = (text) => String(text ?? '').trim().replace(/^[a-z]+:\/\//i, '').split(/[/?#]/)[0].toLowerCase().replace(/^(www|m|mobile)\./, '');
/** The site an address belongs to, or 'Other'. */
function kindOfUrl(url) {
  const host = hostOf(url);
  return SITES.find((s) => s.hosts.some((h) => host === h || host.endsWith(`.${h}`)))?.kind ?? 'Other';
}
const kindOfName = (name) => SITES.find((s) => s.names.includes(String(name ?? '').toLowerCase().replace(/\s+/g, ' ')))?.kind ?? '';

/** Whether what was typed is a web address rather than a handle on the chosen site. A handle may have dots in it ("ana.reyes"). */
function looksLikeAddress(text, kind) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || /^www\./i.test(text) || text.includes('/') || kindOfUrl(text) !== 'Other') return true;
  if (kind === 'Other') return text.includes('.');
  return kind !== 'Bluesky' && /\.(com|net|org|io|co|uk|dev|app|me)$/i.test(text);
}

/** The https address for what was typed under this site, or '' when there is none. */
function socialUrl(kind, typed) {
  const text = String(typed ?? '').trim();
  if (!text) return '';
  if (looksLikeAddress(text, kind)) {
    let url;
    try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text.replace(/^http:\/\//i, 'https://') : `https://${text}`); } catch { return ''; }
    if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password) return '';
    const out = url.toString();
    return out.length <= 500 ? out : '';
  }
  return siteOf(kind)?.make(plain(text)) ?? '';
}

module.exports = { SITES, SOCIAL_KINDS, kindOfUrl, kindOfName, socialUrl };
