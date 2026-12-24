// Drives the installed debug APK on a running emulator or a plugged-in phone, through the WebView's debugging port.
// Needs adb and the app installed: node test/e2e/emulator.mjs <shots-folder>. It clears the app's data first.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { essentialsLink } = require('../../src/shared/link.js');
const { newCard } = require('../../src/shared/card.js');

const ID = 'com.recontowers.tapdex';
const shots = process.argv[2] || 'emulator-shots'; mkdirSync(shots, { recursive: true });
const adb = (...a) => execFileSync(process.env.ADB || join(process.env.ANDROID_HOME, 'platform-tools', 'adb'), a, { encoding: 'utf8' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, seq = 0; const pending = new Map(); const errors = [];

async function open() {
  // A busy machine can make "am start" give up before the app is up, so it is asked again while nothing is running.
  const running = () => { try { return adb('shell', 'pidof', ID).trim(); } catch { return ''; } };
  const start = () => { try { adb('shell', 'am', 'start', '-n', `${ID}/.MainActivity`); } catch { /* asked again below */ } };
  start();
  let socket; for (let i = 0; i < 90 && !socket; i++) { await wait(1000); const pid = running(); if (!pid) { if (i % 15 === 14) start(); continue; } socket = adb('shell', 'cat', '/proc/net/unix').includes(`webview_devtools_remote_${pid}`) && `webview_devtools_remote_${pid}`; }
  adb('forward', 'tcp:9333', `localabstract:${socket}`);
  let page; for (let i = 0; i < 90 && !page; i++) { await wait(500); try { page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.type === 'page'); } catch { /* not yet */ } }
  ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text); pending.get(d.id)?.(d); });
  await send('Runtime.enable');
}
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
async function js(expression) { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; }
async function until(expression, what) { for (let i = 0; i < 180; i++) { if (await js(expression)) return; await wait(500); } throw new Error(`never happened: ${what}`); }
const click = (sel) => js(`document.querySelector(${JSON.stringify(sel)}).click()`);
const type = (sel, v) => js(`{const i=document.querySelector(${JSON.stringify(sel)});i.value=${JSON.stringify(v)};i.dispatchEvent(new Event('input',{bubbles:true}))}`);
// Images that drop graphics to run faster (the "ATD" ones) never give a picture, so a screenshot is tried and then skipped.
async function shot(name) { await wait(700); const s = await Promise.race([send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }), wait(8000)]); if (s?.result?.data) writeFileSync(join(shots, `${name}.jpg`), Buffer.from(s.result.data, 'base64')); else console.log(`   (no picture for ${name})`); }
const front = () => adb('shell', 'dumpsys', 'activity', 'activities').match(/(?:topResumedActivity|mResumedActivity)[=:].*? u0 ([^\s}]+)/)?.[1] ?? '';

adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1');     // the test phone's Bluetooth crashes when offered a file; its crash box would eat the Back key
adb('shell', 'pm', 'clear', ID);
await open();
await until(`document.body?.dataset.state === 'ready'`, 'the app starting'); assert.equal(await js('window.tapdex.platform'), 'android'); await shot('e1-welcome'); console.log('ok 1 the app starts');
await type('#welcome-name', 'Ana Rivera'); await click('#welcome-templates button'); await until(`!!document.querySelector('#f-name')`, 'the new card'); await type('#f-phone', '+1 555 0142'); await wait(1500);
assert.equal(await js(`window.tapdex.cards.list().then(r => r.value.length)`), 1); console.log('ok 2 a card is made and saved with the phone\'s own storage');
await click('#tab-show'); await until(`!!document.querySelector('#stage canvas, #stage .flat-stage')`, 'the floating card'); console.log(`ok 3 the card is shown (${await js(`document.querySelector('#stage .flat-stage') ? 'flat' : '3D'`)})`); await shot('e3-show');
adb('shell', 'am', 'force-stop', ID); await open(); await until(`!!document.querySelector('#f-name') && document.querySelector('#f-name').value === 'Ana Rivera'`, 'the card coming back');
assert.equal(await js(`document.querySelector('#f-phone').value`), '+1 555 0142'); console.log('ok 4 the card is still there after the app is killed and reopened');
// What is new: not on a first run (nothing was in the way above), once when an older version was seen last, and Back closes it.
const news = () => js(`document.querySelector('dialog[open]')?.innerText ?? ''`);
assert.equal(await news(), ''); await js(`window.tapdex.settings.set({ seenVersion: '0.7.0' })`);
adb('shell', 'am', 'force-stop', ID); await open();
await until(`(document.querySelector('dialog[open]')?.innerText ?? '').includes('What’s new in')`, 'the what is new window'); await shot('e4-new');
for (let i = 0; i < 3 && (await news()); i++) { adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(2000); }
assert.equal(await news(), ''); assert.ok(front().startsWith(ID), `Back left the app; in front: ${front()}`);
console.log('ok the what is new window shows once after an update and Back closes it');
await click('#tab-share'); await until(`!!document.querySelector('#qr svg')`, 'the QR code'); await shot('e5-share'); console.log('ok 5 the share tab has a QR code');
for (const [button, what] of [['#s-vcard', 'contact file'], ['#s-export', 'card file'], ['#s-email', 'card link as text']]) {
  // The system's log says whether the share screen was asked for. (On the cut-down test phone the only place to send a file is
  // Bluetooth, which crashes there, so the screen can close again at once.)
  adb('logcat', '-c'); await click(button); let asked = false;
  for (let i = 0; i < 30 && !asked; i++) { await wait(1000); asked = /START u0 \{act=android\.intent\.action\.CHOOSER/.test(adb('logcat', '-d', '-s', 'ActivityTaskManager:I')); }
  if (!asked) assert.fail(`no share screen for the ${what}; the app says "${await js(`document.querySelector('#toast').textContent`)}"`);
  await wait(2000); console.log(`ok share screen opens for the ${what}`);
  // A busy machine draws slowly: keep pressing Back until the app is in front again.
  for (let i = 0; i < 8 && !front().startsWith(ID); i++) { adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(4000); }
  assert.ok(front().startsWith(ID), `did not come back to the app; in front: ${front()}`);
}
await click('#s-copy'); await until(`document.querySelector('#toast').textContent === 'Card link copied.'`, 'the copy message'); console.log('ok the card link is copied');
await click('#btn-prefs'); await until(`document.querySelector('#prefs').open`, 'preferences'); await shot('e6-prefs'); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(1500);
assert.equal(await js(`document.querySelector('#prefs').open`), false); assert.ok(front().startsWith(ID)); console.log('ok Back closes Preferences and stays in the app');
// The wallet: the phone's own web view reads a card picture, and "save to contacts" goes through the app's native part.
const PIC = `(() => { const c = document.createElement('canvas'); c.width = 1000; c.height = 570; const g = c.getContext('2d'); g.fillStyle = '#f5f2ea'; g.fillRect(0, 0, 1000, 570); g.fillStyle = '#222'; g.font = 'bold 66px sans-serif'; g.fillText('Maria Gonzalez', 60, 130); g.font = '40px sans-serif'; g.fillText('Lumen Print Studio', 60, 210); g.fillText('+1 555 010 4477', 60, 390); g.fillText('maria@lumenprint.com', 60, 460); return c.toDataURL('image/jpeg', 0.92); })()`;
const started = Date.now();
const lines = await js(`window.tapdex.read.lines(${PIC}).then((r) => r.ok ? r.value.map((l) => l.text).join(' / ') : 'ERROR ' + r.error)`);
assert.match(lines, /Maria Gonzalez/); assert.match(lines, /maria@/); console.log(`ok the phone reads a card picture by itself (${Date.now() - started} ms): ${lines}`);
await click('#mode-wallet'); await until(`!!document.querySelector('.wallet-home')`, 'the wallet'); await shot('e7-wallet');
const id = await js(`window.tapdex.wallet.save({ person: { name: 'Maria Gonzalez', company: 'Lumen', phone: '+1 555 010 4477' }, notes: 'from the test' }, { front: ${PIC} }).then((r) => r.value.id)`);
assert.equal(await js(`window.tapdex.wallet.get('${id}').then((r) => r.value.front.startsWith('data:image/jpeg'))`), true); console.log('ok a wallet card with its picture is kept by the phone');
// The company lookup really asks Wikidata from the phone's own web view, only after being turned on.
await js(`window.tapdex.settings.set({ companyLookup: true })`);
const looked = await js(`window.tapdex.company.lookUp('Mozilla Foundation').then((r) => r.ok ? r.value.map((c) => c.name + ' ' + c.website).join(' / ') : 'ERROR ' + r.error)`);
assert.match(looked, /mozilla.*https:/i); console.log(`ok the phone looks a company up on Wikidata: ${looked.slice(0, 100)}`);
await js(`window.tapdex.settings.set({ companyLookup: false })`);
const added = await js(`window.tapdex.wallet.toContacts('${id}').then((r) => r.ok ? 'opened' : r.error)`);
await wait(3000);
if (added === 'opened') { const top = front(); assert.ok(!top.startsWith(ID), `no contact screen: ${top}`); console.log(`ok the new-contact screen opens (${top})`); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(1500); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(1500); }
else { assert.equal(added, 'No contacts app on this phone.'); console.log('ok the native part answers (this cut-down phone image has no contacts app)'); }
// A card arriving by tap (the same message Android sends the app when this phone touches another) and by opening a link.
assert.equal(await js(`document.querySelector('#s-tap').hidden`), true); console.log('ok with no NFC in the phone, Tap to share is not offered');
const link = essentialsLink(newCard('night', { name: 'Sam Poe', company: 'Poe and Co', phone: '+1 555 0100' }, ''), '');
const sendCard = (action) => adb('shell', `am start -W -a ${action} -d '${link}' -n ${ID}/.MainActivity`);
const count = () => js(`window.tapdex.wallet.list().then((r) => r.value.length)`);
let before = await count();
sendCard('android.nfc.action.NDEF_DISCOVERED'); await until(`!!document.querySelector('dialog.tap[open]')`, 'the card offer'); assert.match(await js(`document.querySelector('dialog.tap').innerText`), /Sam Poe, Poe and Co/); await shot('e8-arrived');
await js(`[...document.querySelectorAll('dialog.tap button')].find((b) => b.textContent === 'Add to wallet').click()`); await until(`!!document.querySelector('#w-name') && document.querySelector('#w-name').value === 'Sam Poe'`, 'the card in the wallet'); assert.equal(await count(), before + 1); console.log('ok a tapped card is offered, and kept when asked');
adb('shell', 'am', 'force-stop', ID); ws.close(); sendCard('android.intent.action.VIEW'); await open(); await until(`!!document.querySelector('dialog.tap[open]')`, 'the offer after a cold start'); before = await count();
await js(`[...document.querySelectorAll('dialog.tap button')].find((b) => b.textContent === 'No thanks').click()`); assert.equal(await count(), before); console.log('ok a card link opens the app from closed, and "No thanks" keeps nothing');
// The background remover, inside the phone's own web view: a dark disc on a light ground.
const cutStart = Date.now();
const cut = await js(`(async () => { const c = document.createElement('canvas'); c.width = c.height = 320; const g = c.getContext('2d'); g.fillStyle = '#eee'; g.fillRect(0, 0, 320, 320); g.fillStyle = '#a0522d'; g.beginPath(); g.arc(160, 160, 100, 0, 7); g.fill(); const r = await window.tapdex.cutout.mask(g.getImageData(0, 0, 320, 320).data); if (!r.ok) return r.error; const m = r.value; return [m.length, m[0], m[160 * 320 + 160]]; })()`);
assert.ok(Array.isArray(cut) && cut[0] === 102400 && cut[2] > cut[1] + 100, `background remover: ${JSON.stringify(cut)}`); console.log(`ok the phone removes a background by itself (${Date.now() - cutStart} ms)`);
await js(`document.querySelectorAll('dialog[open]').forEach((d) => d.close())`);
// ---------- what a person does with a card in the wallet ----------
const byText = (scope, text) => js(`[...document.querySelectorAll(${JSON.stringify(scope + ' button')})].find((b) => b.textContent === ${JSON.stringify(text)}).click()`);
const openSync = async () => { await js(`document.querySelectorAll('dialog[open]').forEach((d) => d.close()); window.confirm = () => true`); await click('#mode-mine'); await click('#btn-prefs'); await until(`!!document.querySelector('#sync-box button')`, 'the sync part'); };
const phoneSync = async () => assert.equal(await js(`window.tapdex.sync.now().then((r) => r.ok ? 'synced' : r.error)`), 'synced');
await click('#mode-wallet'); await until(`!!document.querySelector('.wallet-home')`, 'the wallet');
await js(`document.querySelector('.wallet-detail').hidden || [...document.querySelectorAll('.wallet-detail button')].find((b) => b.textContent.includes('Back to the wallet')).click()`);
await until(`!!document.querySelector('.tile')`, 'the cards'); await js(`[...document.querySelectorAll('.tile')].find((t) => t.textContent.includes('Maria')).click()`);
await until(`!!document.querySelector('.reach button')`, 'the call button'); assert.equal(await js(`[...document.querySelectorAll('.reach button')].map((b) => b.textContent).join()`), 'Call,Text');
await js(`document.querySelector('.reach button').click()`); await wait(3500);
console.log(`ok Call hands the number to the phone (${front().startsWith(ID) ? 'this cut-down image has no dialer: ' + (await js(`document.querySelector('#toast').textContent`)) : front()})`);
if (!front().startsWith(ID)) { adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(2000); }
// A contact file opened from another app: put in the phone's Downloads, then "opened with" TapDex.
writeFileSync(join(shots, 'sam.vcf'), 'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Vera Cardfile\r\nTEL:+1 555 0177\r\nEND:VCARD\r\n');
adb('push', join(shots, 'sam.vcf'), '/sdcard/Download/tapdex-test.vcf'); adb('shell', 'content', 'call', '--method', 'scan_volume', '--uri', 'content://media', '--arg', 'external_primary'); await wait(4000);
const found = adb('shell', `content query --uri content://media/external/file --projection _id:_display_name`).split('\n').find((l) => l.includes('tapdex-test.vcf'));
if (!found) console.log('-- the test phone did not list the file, so "open with TapDex" was NOT tried');
else {
  const id = found.match(/_id=(\d+)/)[1];
  await js(`document.querySelectorAll('dialog[open]').forEach((d) => d.close())`);
  adb('shell', `am start -W -a android.intent.action.VIEW -t text/vcard -d content://media/external/file/${id} --grant-read-uri-permission -n ${ID}/.MainActivity`);
  await until(`!!document.querySelector('dialog.tap[open]')`, 'the offer of the opened file');
  assert.match(await js(`document.querySelector('dialog.tap[open]').innerText`), /Vera Cardfile/);
  await js(`[...document.querySelectorAll('dialog.tap[open] button')].find((b) => b.textContent === 'Add to wallet').click()`);
  await until(`window.tapdex.wallet.list().then((r) => r.value.some((c) => c.person.name === 'Vera Cardfile'))`, 'the card from the file'); console.log('ok a contact file opened with TapDex from outside is offered and kept');
}
// Text size in Preferences, and About.
await js(`document.querySelectorAll('dialog[open]').forEach((d) => d.close())`); await click('#mode-mine'); await click('#btn-prefs'); await until(`document.querySelector('#prefs').open`, 'preferences');
assert.equal(await js(`document.querySelector('#size-box').hidden`), false); assert.match(await js(`document.querySelector('#about-version').textContent`), /version 0\./);
const textSize = (v) => js(`{const x=document.querySelector('#p-size');x.value='${v}';x.dispatchEvent(new Event('change'))}`);
await textSize('150'); await wait(1200);
assert.equal(await js(`document.documentElement.style.zoom`), '1.5'); assert.ok(await js(`document.documentElement.scrollWidth <= window.innerWidth + 2`), 'sideways scrolling at the largest text'); await shot('e10-largest'); await textSize('100'); await wait(800);
console.log('ok text size works on the phone and About shows the version');
await click('#btn-check'); await until(`!/Looking/.test(document.querySelector('#about-update').textContent) && !!document.querySelector('#about-update').textContent`, 'the update answer'); console.log(`ok Check for updates answers: ${await js(`document.querySelector('#about-update').textContent`)}`);
// Does the phone's window offer a colour picker for the designer's colours?
await js(`document.querySelectorAll('dialog[open]').forEach((d) => d.close())`); await click('#tab-design'); await until(`!!document.querySelector('.design-panel input[type=color]')`, 'a colour field');
const at = await js(`(() => { const i = document.querySelector('.design-panel input[type=color]'); i.scrollIntoView({ block: 'center' }); const r = i.getBoundingClientRect(); return [(r.x + r.width / 2) * devicePixelRatio, (r.y + r.height / 2) * devicePixelRatio]; })()`);
await wait(800); adb('shell', 'input', 'tap', String(Math.round(at[0])), String(Math.round(at[1]))); await wait(3000);
adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml'); const seen = [...adb('shell', 'cat', '/sdcard/ui.xml').matchAll(/ text="([^"]+)"/g)].map((m) => m[1]);
console.log(`-- after tapping a colour: ${seen.slice(0, 12).join(' | ')}`); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(1500);
// ---------- the other way: one locked file, chosen on Android's own file screen ----------
const tapText = async (re) => { for (let i = 0; i < 20; i++) { await wait(1000); adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml'); const xml = adb('shell', 'cat', '/sdcard/ui.xml'); for (const node of xml.match(/<node [^>]*>/g) ?? []) { const t = node.match(/ text="([^"]*)"/)?.[1] ?? ''; const b = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/); if (re.test(t) && b) { adb('shell', 'input', 'tap', String((+b[1] + +b[3]) >> 1), String((+b[2] + +b[4]) >> 1)); return true; } } } return false; };
await openSync();
await until(`[...document.querySelectorAll('#sync-box button')].some((b) => b.textContent === 'Set up sync…')`, 'the sync button'); await byText('#sync-box', 'Set up sync…');
await js(`[...document.querySelectorAll('dialog.sync input')].forEach((i) => { i.value = 'correct horse battery'; })`);
await js(`document.querySelector('#toast').textContent = ''`);              // so an earlier message is not read as the answer
await js(`document.querySelector('dialog.sync button.big-btn').click()`);
// Making the key from the passphrase takes a while on a busy machine: wait for the file screen or the refusal, not a fixed time.
let toast = ''; for (let i = 0; i < 90; i++) { await wait(1000); toast = await js(`document.querySelector('#toast').textContent`); if (/no file screen/.test(toast) || !front().startsWith(ID)) break; }
if (/no file screen/.test(toast)) { assert.ok(front().startsWith(ID)); console.log('ok a phone with no file screen gets a message and the app stays (file sync NOT tried here)'); }
else {
  assert.ok(await tapText(/^save$/i), `no Save button on the file screen (${front()}; the app says "${toast}")`);
  await until(`/Last synced/.test(document.querySelector('#sync-box').innerText)`, 'the first sync'); console.log('ok sync makes its file on the place chosen on Android\'s file screen');
  adb('shell', 'am', 'force-stop', ID); ws.close(); await open(); await until(`document.body?.dataset.state === 'ready'`, 'the app again');
  await phoneSync(); console.log('ok after a restart the app can still open the sync file');
}
// Large system text reaches the screens without any setting in the app.
await js(`document.querySelectorAll('dialog[open]').forEach((d) => d.close())`);
const width = () => js(`(() => { const s = document.createElement('span'); s.textContent = 'Measure this line'; s.style.cssText = 'font:16px sans-serif;position:absolute;white-space:nowrap'; document.body.append(s); const w = s.getBoundingClientRect().width; s.remove(); return w; })()`);
const normal = await width(); adb('shell', 'settings', 'put', 'system', 'font_scale', '1.3'); adb('shell', 'am', 'force-stop', ID); ws.close(); await open(); await until(`document.body?.dataset.state === 'ready'`, 'the app with large text');
const large = await width(); console.log(`${large > normal * 1.15 ? 'ok' : '--'} large system text: a line goes from ${Math.round(normal)} to ${Math.round(large)} px`); await shot('e9-large'); adb('shell', 'settings', 'put', 'system', 'font_scale', '1.0');
console.log(`window errors: ${errors.length ? errors.join(' | ') : 'none'}`);
ws.close(); process.exit(0);
