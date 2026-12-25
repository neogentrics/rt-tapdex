'use strict';
// Every screen, looked at the way the owner asks (24 December 2026):
//  1. every word can be read in every colour theme and every look, measured against what is really painted behind it;
//  2. nothing is cut off, pushed off the window or on top of something else, at several window and text sizes.
// Pictures of the screens and a report go to TAPDEX_SHOTS.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const { themes } = require('../../src/theme/themes.json');
const { looks } = require('../../src/theme/looks.json');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-screens-'));
const shots = process.env.TAPDEX_SHOTS || path.join(data, 'shots');
fs.mkdirSync(shots, { recursive: true });
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1', TAPDEX_SOFTWARE_GL: '1' }; delete env.ELECTRON_RUN_AS_NODE;
let step = 0; const log = (s) => console.log(`ok ${++step} ${s}`);
let app, win;

const size = async (w, h) => {
  await app.evaluate(({ BrowserWindow }, [a, b]) => { const x = BrowserWindow.getAllWindows()[0]; x.setMinimumSize(100, 100); x.setContentSize(a, b); }, [w, h]);
  await win.waitForTimeout(700);
};
const zoom = async (percent) => { await win.evaluate((p) => window.tapdex.textSize(p), percent); await win.waitForTimeout(600); };

// The words on screen: where each piece is and what colour it is painted.
const words = () => win.evaluate(() => {
  const open = document.querySelector('.rt-themepop:popover-open') || [...document.querySelectorAll('dialog[open]')].pop();
  const scope = open || document.body;
  // Themes use oklch() and friends, so let the browser turn any colour into the pixel it paints.
  const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (s) => { dot.clearRect(0, 0, 1, 1); dot.fillStyle = s; dot.fillRect(0, 0, 1, 1); const [r, g, b, a] = dot.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const name = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}`;
  const out = [];
  const add = (el, rects, text) => {
    const s = getComputedStyle(el);
    if (s.visibility !== 'visible' || el.closest('[hidden], .visually-hidden, :disabled, canvas, .stage')) return;
    let alpha = 1; for (let n = el; n; n = n.parentElement) alpha *= Number(getComputedStyle(n).opacity);
    if (alpha === 0) return;
    const c = rgba(s.webkitTextFillColor || s.color); c[3] *= alpha;
    const px = parseFloat(s.fontSize); const large = px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700);
    for (const r of rects) {
      if (r.width < 2 || r.height < 2) continue;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const top = document.elementFromPoint(x, y);
      if (!top || !(el === top || el.contains(top) || (el.tagName === 'OPTION'))) continue;
      let cut = false; for (let n = el.parentElement; n && !cut; n = n.parentElement) if (getComputedStyle(n).overflowY !== 'visible') { const b = n.getBoundingClientRect(); cut = r.top < b.top - 1 || r.bottom > b.bottom + 1; }
      if (cut) continue;
      // Retro CRT shades the outer edge of the window, like a real tube; a line there scrolls up into view.
      if (document.documentElement.dataset.surface === 'retro' && r.bottom > innerHeight - 18) continue;
      out.push({ key: `${name(el)} “${text.slice(0, 40)}”`, rect: [r.left, r.top, r.width, r.height], c, need: large ? 3 : 4.5, clipText: s.backgroundClip === 'text' || s.webkitBackgroundClip === 'text' });
    }
  };
  const walk = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent.trim(); const el = n.parentElement;
    if (!text || !el || ['SCRIPT', 'STYLE', 'OPTION'].includes(el.tagName) || (!open && el.closest('dialog, [popover]'))) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    add(el, [...range.getClientRects()], text);
  }
  for (const el of scope.querySelectorAll('input:not([type=checkbox]):not([type=file]):not([type=range]):not([type=color]), textarea, select')) {
    if (!open && el.closest('dialog, [popover]')) continue;
    const text = el.tagName === 'SELECT' ? el.selectedOptions[0]?.textContent : el.value;
    if (!text) continue;
    const r = el.getBoundingClientRect();
    add(el, [new DOMRect(r.left + 8, r.top + r.height * 0.25, Math.max(4, Math.min(r.width - 30, text.length * 6)), r.height * 0.5)], text);
  }
  return out;
});

const still = () => win.evaluate(() => {
  const quiet = new CSSStyleSheet(); quiet.replaceSync('*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }');
  window.__noText = new CSSStyleSheet();
  window.__noText.replaceSync('*, *::before, *::after, *::placeholder { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; }');
  window.__noText.disabled = true;
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, quiet, window.__noText];
});
const noText = (on) => win.evaluate((v) => new Promise((done) => { window.__noText.disabled = !v; requestAnimationFrame(() => requestAnimationFrame(done)); }), on);
const wear = (theme, tone, look) => win.evaluate(([t, n, l]) => new Promise((done) => { const d = document.documentElement.dataset; d.theme = t; d.tone = n; d.surface = l; document.activeElement?.blur(); requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 60))); }), [theme, tone, look]);

// What is really behind each piece of text, from a picture taken with the text left out.
const measure = async (items) => app.evaluate(async ({ BrowserWindow }, [list, cssWidth]) => {
  const page = BrowserWindow.getAllWindows()[0].webContents; await page.capturePage(); const image = await page.capturePage();   // the first can be the frame before
  const { width, height } = image.getSize(); const bits = image.toBitmap(); const k = width / cssWidth;
  const lin = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return list.map(({ rect: [x, y, w, h], c }) => {
    const found = [];
    for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) {
      const px = Math.round((x + (w * (i + 0.5)) / 12) * k), py = Math.round((y + (h * (j + 0.5)) / 5) * k);
      if (px < 0 || py < 0 || px >= width || py >= height) continue;
      const at = (py * width + px) * 4; const bg = [bits[at + 2], bits[at + 1], bits[at]];
      const fg = bg.map((v, n) => c[n] * c[3] + v * (1 - c[3]));
      const a = lum(...fg), b = lum(...bg);
      found.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
    }
    found.sort((p, q) => p - q);
    return found.length ? found[Math.floor(found.length * 0.15)] : 21;
  });
}, [items.map((i) => ({ rect: i.rect, c: i.c })), await win.evaluate(() => innerWidth)]);

// Cut off, off the window, or on top of each other.
const layout = () => win.evaluate(() => {
  const open = document.querySelector('.rt-themepop:popover-open') || [...document.querySelectorAll('dialog[open]')].pop();
  const scope = open || document.body;
  const name = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/)[0]}` : ''} “${(el.innerText || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 30)}”`;
  const seen = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility === 'visible' && !el.closest('[hidden], .visually-hidden') && (open || !el.closest('dialog, [popover]')); };
  // Where a thing can actually be seen: what has scrolled out of its box is not on top of anything.
  const box = (el) => {
    let { left, top, right, bottom } = el.getBoundingClientRect();
    for (let n = el.parentElement; n; n = n.parentElement) if (getComputedStyle(n).overflow !== 'visible') { const r = n.getBoundingClientRect(); left = Math.max(left, r.left); top = Math.max(top, r.top); right = Math.min(right, r.right); bottom = Math.min(bottom, r.bottom); }
    return { left, top, right, bottom };
  };
  const faults = [];
  const controls = [...scope.querySelectorAll('button, input, select, textarea, h1, h2, h3, legend, p, label > span')].filter(seen);
  for (const el of controls) {
    const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) && el.scrollWidth > el.clientWidth + 1 && s.textOverflow !== 'ellipsis' && el.clientWidth > 0) faults.push(`cut off sideways: ${name(el)}`);
    if (r.right > innerWidth + 1 || r.left < -1) faults.push(`past the edge of the window: ${name(el)}`);
  }
  for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) {
    const a = controls[i], b = controls[j];
    if (a.contains(b) || b.contains(a)) continue;
    const p = box(a), q = box(b);
    const w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
    if (w > 3 && h > 3) faults.push(`on top of each other: ${name(a)} and ${name(b)}`);
  }
  for (const box of [scope, ...scope.querySelectorAll('#main, .sidebar, .toolbar, dialog, .design-panel, .form')]) if (box.scrollWidth > box.clientWidth + 2) faults.push(`scrolls sideways: ${name(box)}`);
  return faults;
});

const closeDialogs = async () => { for (let i = 0; i < 3 && await win.evaluate(() => !!document.querySelector('dialog[open], [popover]:popover-open')); i++) { await win.keyboard.press('Escape'); await win.waitForTimeout(300); } };
const mine = async () => { await closeDialogs(); await win.click('#mode-mine'); if (await win.locator('#welcome-cancel').isVisible()) await win.click('#welcome-cancel'); await win.waitForSelector('#welcome', { state: 'hidden' }); };

const screens = [
  ['details', async () => { await mine(); await win.click('#tab-details'); }],
  ['design', async () => { await mine(); await win.click('#tab-design'); await win.waitForSelector('.design-canvas'); await win.click('.design-bar >> text=+ Text'); }],
  ['show', async () => { await mine(); await win.click('#tab-show'); await win.waitForSelector('#stage canvas, #stage .flat-stage'); }],
  ['share', async () => { await mine(); await win.click('#tab-share'); await win.waitForSelector('#qr svg'); }],
  ['wallet', async () => { await closeDialogs(); await win.click('#mode-wallet'); if (await win.locator('text=Back to the wallet').isVisible()) await win.click('text=Back to the wallet'); await win.waitForSelector('.wallet-home:visible'); }],
  ['wallet-card', async () => { await closeDialogs(); await win.click('#mode-wallet'); if (await win.locator('.wallet-home').isVisible()) await win.locator('.tile').first().click(); await win.waitForSelector('#w-name'); }],
  ['preferences', async () => { await mine(); await win.click('#btn-prefs'); await win.waitForSelector('#prefs[open]'); }],
  ['theme', async () => { await mine(); await win.click('#btn-theme'); await win.waitForSelector('.rt-themepop:popover-open'); }],
  ['help', async () => { await mine(); await win.click('#btn-prefs'); await win.locator('#help-links button').first().click(); await win.waitForSelector('dialog.help[open]'); }],
  ['new-card', async () => { await mine(); await win.click('#btn-new'); await win.waitForSelector('#welcome-name'); }],
];

(async () => {
  app = await electron.launch({ args: [root, '--no-sandbox', `--user-data-dir=${path.join(data, 'profile')}`], env });
  win = await app.firstWindow(); await win.waitForSelector('body[data-state=ready]');
  await size(1280, 820);
  await win.fill('#welcome-name', 'Ana Rivera'); await win.locator('#welcome-templates button').first().click(); await win.waitForSelector('#f-name');
  await win.fill('#f-phone', '+1 555 0100'); await win.fill('#f-email', 'ana@example.com'); await win.click('#social-add'); await win.fill('#social input', 'https://linkedin.com/in/ana'); await win.waitForTimeout(900);
  await win.click('#mode-wallet'); await win.waitForSelector('.wallet-home');
  for (const who of ['MECARD:N:Doe,John;ORG:Northwind Traders;TEL:5550111;EMAIL:john@example.com;;', 'MECARD:N:Okafor,Adaeze;TEL:5550122;;']) {
    await win.click('text=Add from a link or file…'); await win.fill('dialog.scan input', who); await win.click('text=Add from the link'); await win.waitForSelector('#w-name'); await win.click('text=Back to the wallet');
  }
  // Does every look reach every part of every screen? (the shared check of recon-theme)
  const { checkLooks } = await import('../../src/theme/look-check.js');
  const plain = {};
  for (const [screen, go] of screens) {
    await go(); await win.waitForTimeout(350);
    for (const { part, looks: in_, do: advice } of await win.evaluate(checkLooks)) plain[`${screen}: ${part}`] = `${in_.join(' ')}: ${advice}`;
  }
  await still();
  const report = { layout: {}, contrast: {}, plain };
  console.log('\nPARTS A LOOK LEAVES PLAIN'); for (const [k, v] of Object.entries(plain)) console.log(`${k}\n  ${v}`);

  // 1. layout and pictures
  for (const [w, h, text] of [[900, 600, 100], [1280, 820, 100], [1920, 1080, 100], [1280, 820, 150], [1920, 1080, 150], [390, 800, 100]]) {
    await size(w, h); await zoom(text);
    for (const [screen, go] of screens) {
      try {
        await go(); await win.waitForTimeout(350);
        const faults = [...new Set(await layout())];
        if (faults.length) report.layout[`${screen} ${w}x${h} text ${text}%`] = faults.slice(0, 12);
        await win.screenshot({ path: path.join(shots, `${screen}-${w}x${h}-${text}.png`) });
      } catch (e) { report.layout[`${screen} ${w}x${h} text ${text}%`] = [`could not be reached: ${String(e.message).split('\n')[0]}`]; }
    }
    log(`layout at ${w}x${h}, text ${text}%`);
  }

  console.log('\nLAYOUT'); for (const [k, v] of Object.entries(report.layout)) console.log(`${k}\n  ${v.join('\n  ')}`);

  // 2. every theme in every look
  await size(1280, 820); await zoom(100);
  const combos = themes.flatMap((t) => looks.map((l) => [t, l]));
  for (const [screen, go] of screens) {
    await go(); await win.waitForTimeout(350);
    let checked = 0;
    for (const [t, l] of combos) {
      await win.mouse.move(1, 1); await wear(t.id, t.tone, l.id);
      const items = (await words()).filter((i) => !i.clipText);
      await noText(true);
      const ratios = await measure(items);
      await noText(false);
      checked += items.length;
      items.forEach((item, n) => {
        if (ratios[n] >= item.need) return;
        const at = `${screen}: ${item.key}`;
        const row = (report.contrast[at] ||= { combos: 0, worst: 99, need: item.need, where: [] });
        row.combos++; row.worst = Math.min(row.worst, Math.round(ratios[n] * 100) / 100);
        row.where.push(`${t.id}/${l.id}=${ratios[n].toFixed(1)}`);
      });
    }
    const hard = Object.entries(report.contrast).filter(([k]) => k.startsWith(`${screen}: `));
    log(`${screen}: ${checked} pieces of text measured over ${combos.length} theme and look pairs, ${hard.length} hard to read`);
    for (const [k, v] of hard.slice(0, 10)) console.log(`  ${k} — ${v.combos} pairs, worst ${v.worst} (needs ${v.need}); e.g. ${v.where.slice(0, 4).join(' ')}`);   // said at once, so a stopped run still tells
  }
  await app.close();

  fs.writeFileSync(path.join(shots, 'report.json'), JSON.stringify(report, null, 1));
  const bad = Object.entries(report.contrast).sort((a, b) => b[1].combos - a[1].combos);
  console.log(`\nHARD TO READ: ${bad.length} pieces`);
  for (const [k, v] of bad.slice(0, 80)) console.log(`${k} — ${v.combos} pairs, worst ${v.worst} (needs ${v.need}); e.g. ${v.where.slice(0, 6).join(' ')}`);
  const pairs = {}; for (const v of Object.values(report.contrast)) for (const w of v.where) { const k = w.split('=')[0]; pairs[k] = (pairs[k] || 0) + 1; }
  console.log(`\nWORST PAIRS: ${Object.entries(pairs).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => `${k}:${n}`).join(' ')}`);
  assert.equal(Object.keys(report.layout).length + bad.length + Object.keys(plain).length, 0, 'screens with faults (see above)');
})().catch(async (e) => { console.error(e.message || e); await app?.close().catch(() => {}); process.exit(1); });
