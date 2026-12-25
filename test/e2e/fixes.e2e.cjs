'use strict';
// The faults found on 23 December 2026, kept fixed: a new card can always be started, the selected tab can be read in every theme and
// look, pop-ups close on an outside click, typed forms ask before throwing anything away, and closing never loses work.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const shots = process.env.TAPDEX_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-shots-'));
let step = 0; const log = (s) => console.log(`ok ${++step} ${s}`);
const errors = [];
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-fixes-'));
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1' }; delete env.ELECTRON_RUN_AS_NODE;
const themes = require('../../src/theme/themes.json').themes;
const looks = require('../../src/theme/looks.json').looks;

const cardsOnDisk = () => fs.readdirSync(path.join(data, 'cards'), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => fs.readFileSync(path.join(f.parentPath, f.name), 'utf8')).join('');

async function start() {
  const app = await electron.launch({ args: [root, '--no-sandbox', '--disable-gpu', `--user-data-dir=${path.join(data, 'profile')}`], env });
  const win = await app.firstWindow(); win.on('pageerror', (e) => errors.push(String(e))); win.on('console', (m) => { if (m.type() === 'error' && !/Autofill|DevTools/.test(m.text())) errors.push(m.text()); });
  await win.setViewportSize({ width: 1280, height: 860 }); await win.waitForSelector('body[data-state=ready]');
  return { app, win };
}

/** Contrast between each element's words and what is painted behind them, measured on the pixels of one picture of the window. */
async function contrasts(win, selectors) {
  const rects = await win.evaluate((list) => list.map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }), selectors);
  const png = (await win.screenshot({ animations: 'disabled', clip: { x: 0, y: 0, width: 1280, height: 860 }, scale: 'css' })).toString('base64');
  return win.evaluate(async ([b64, list]) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    return list.map((r) => {                       // the middle of the button: its words, without its border or bar
      const d = g.getImageData(Math.round(r.x + r.w * 0.12), Math.round(r.y + r.h * 0.22), Math.round(r.w * 0.76), Math.round(r.h * 0.56)).data; const L = [];
      for (let i = 0; i < d.length; i += 4) L.push(0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]));
      L.sort((a, b) => a - b);
      const at = (q) => L[Math.floor(q * (L.length - 1))];
      return Math.max(ratio(at(0.97), at(0.5)), ratio(at(0.03), at(0.5)));
    });
  }, [png, rects]);
}

(async () => {
  let { app, win } = await start();
  await win.fill('#welcome-name', 'Ana Rivera'); await win.locator('#welcome-templates button').first().click(); await win.waitForSelector('#f-name', { state: 'visible' }); await win.waitForTimeout(700);

  // #1: New card with a card already there
  await win.click('#btn-new');
  await win.waitForSelector('#welcome:not([hidden])');
  assert.equal(await win.locator('#welcome-templates button').count(), 5); assert.equal(await win.innerText('#welcome-title'), 'New card');
  await win.screenshot({ path: path.join(shots, 'f1-new-card.png') });
  await win.click('#welcome-cancel'); await win.waitForSelector('#f-name', { state: 'visible' });
  await win.click('#btn-new'); await win.fill('#welcome-name', 'Second Card'); await win.keyboard.press('Escape');
  await win.waitForSelector('dialog.ask[open]'); await win.click('dialog.ask >> text=Keep editing'); assert.equal(await win.inputValue('#welcome-name'), 'Second Card');
  await win.locator('#welcome-templates button').nth(1).click(); await win.waitForSelector('#f-name', { state: 'visible' }); await win.waitForTimeout(500);
  assert.equal(await win.locator('#cards li').count(), 2); log('a second card can be made, and leaving the screen with a name typed asks first');

  // #2: the selected tab, My cards/Wallet and the main buttons can be read in every theme and look
  const bad = [];
  for (const theme of themes) for (const look of looks) {
    await win.evaluate(([id, tone, surface]) => { const d = document.documentElement.dataset; d.theme = id; d.tone = tone; d.surface = surface; }, [theme.id, theme.tone, look.id]);
    await win.mouse.move(640, 500);
    const what = ['#tab-details', '#mode-mine', '#btn-new', '#tab-design', '#btn-theme'];
    (await contrasts(win, what)).forEach((r, i) => { if (r < 3) bad.push(`${theme.id}/${look.id} ${what[i]} ${r.toFixed(1)}`); });
  }
  console.log(bad.join('\n'));
  assert.deepEqual(bad, []); log(`the selected tab is readable in all ${themes.length} themes and ${looks.length} looks`);
  for (const [theme, tone, look] of [['dark', 'dark', 'solid'], ['forest', 'dark', 'crystal'], ['plum', 'dark', 'glass']]) {
    await win.evaluate(([id, t, surface]) => { const d = document.documentElement.dataset; d.theme = id; d.tone = t; d.surface = surface; }, [theme, tone, look]);
    await win.screenshot({ path: path.join(shots, `f2-${theme}-${look}.png`) });
  }

  // #5: the Theme button, and clicking outside closes pop-ups
  await win.click('#btn-theme'); await win.waitForSelector('.rt-themepop:popover-open'); await win.mouse.click(10, 300); await win.waitForSelector('.rt-themepop', { state: 'hidden' });
  await win.click('#btn-prefs'); await win.waitForSelector('#prefs[open]'); await win.mouse.click(10, 10); await win.waitForSelector('#prefs[open]', { state: 'hidden' });
  log('the Theme button opens the colours, and Theme and Preferences close on a click outside');
  await win.click('#btn-prefs'); await win.fill('#p-page', 'https://example.test/card/'); await win.keyboard.press('Escape');
  await win.waitForSelector('dialog.ask[open]'); await win.click('dialog.ask button:has-text("Throw away")'); await win.waitForSelector('#prefs[open]', { state: 'hidden' });
  log('Escape on a changed form asks before throwing it away');

  // Closing straight after typing keeps it
  await win.click('#tab-details'); await win.fill('#f-company', 'Typed Just Before Closing');
  await app.close();
  ({ app, win } = await start());
  const saved = cardsOnDisk();
  assert.match(saved, /Typed Just Before Closing/); log('what was typed an instant before closing is there after reopening');

  // A save that fails keeps the app open
  await win.locator('#cards .card-item').first().click(); await win.waitForSelector('#f-title', { state: 'visible' });
  const lock = (mode) => { for (const d of [path.join(data, 'cards'), ...fs.readdirSync(path.join(data, 'cards'), { recursive: true, withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => path.join(f.parentPath, f.name))]) fs.chmodSync(d, mode); };
  lock(0o500);
  await win.fill('#f-title', 'Cannot Be Saved');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await win.waitForTimeout(1500);
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
  assert.equal(await win.inputValue('#f-title'), 'Cannot Be Saved'); log('when saving fails the window stays open with the typing still there');
  lock(0o700);
  await app.close();
  assert.match(cardsOnDisk(), /Cannot Be Saved/); log('and saves and closes once it can');

  assert.deepEqual(errors.filter((e) => !/EACCES|permission denied/i.test(e)), []);
  console.log(`all passed; screenshots in ${shots}`);
})().catch((e) => { console.error(e); process.exit(1); });
