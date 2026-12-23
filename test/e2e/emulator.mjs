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
  adb('shell', 'am', 'start', '-W', '-n', `${ID}/.MainActivity`);
  let socket; for (let i = 0; i < 30 && !socket; i++) { await wait(1000); const pid = adb('shell', 'pidof', ID).trim(); socket = adb('shell', 'cat', '/proc/net/unix').includes(`webview_devtools_remote_${pid}`) && `webview_devtools_remote_${pid}`; }
  adb('forward', 'tcp:9333', `localabstract:${socket}`);
  let page; for (let i = 0; i < 30 && !page; i++) { await wait(500); try { page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.type === 'page'); } catch { /* not yet */ } }
  ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text); pending.get(d.id)?.(d); });
  await send('Runtime.enable');
}
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
async function js(expression) { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; }
async function until(expression, what) { for (let i = 0; i < 60; i++) { if (await js(expression)) return; await wait(500); } throw new Error(`never happened: ${what}`); }
const click = (sel) => js(`document.querySelector(${JSON.stringify(sel)}).click()`);
const type = (sel, v) => js(`{const i=document.querySelector(${JSON.stringify(sel)});i.value=${JSON.stringify(v)};i.dispatchEvent(new Event('input',{bubbles:true}))}`);
// Images that drop graphics to run faster (the "ATD" ones) never give a picture, so a screenshot is tried and then skipped.
async function shot(name) { await wait(700); const s = await Promise.race([send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }), wait(8000)]); if (s?.result?.data) writeFileSync(join(shots, `${name}.jpg`), Buffer.from(s.result.data, 'base64')); else console.log(`   (no picture for ${name})`); }
const front = () => adb('shell', 'dumpsys', 'activity', 'activities').match(/(?:topResumedActivity|mResumedActivity)[=:].*? u0 ([^\s}]+)/)?.[1] ?? '';

adb('shell', 'pm', 'clear', ID);
await open();
await until(`document.body.dataset.state === 'ready'`, 'the app starting'); assert.equal(await js('window.tapdex.platform'), 'android'); await shot('e1-welcome'); console.log('ok 1 the app starts');
await type('#welcome-name', 'Ana Rivera'); await click('#welcome-templates button'); await until(`!!document.querySelector('#f-name')`, 'the new card'); await type('#f-phone', '+1 555 0142'); await wait(1500);
assert.equal(await js(`window.tapdex.cards.list().then(r => r.value.length)`), 1); console.log('ok 2 a card is made and saved with the phone\'s own storage');
await click('#tab-show'); await until(`!!document.querySelector('#stage canvas, #stage .flat-stage')`, 'the floating card'); console.log(`ok 3 the card is shown (${await js(`document.querySelector('#stage canvas') ? '3D' : 'flat'`)})`); await shot('e3-show');
adb('shell', 'am', 'force-stop', ID); await open(); await until(`!!document.querySelector('#f-name') && document.querySelector('#f-name').value === 'Ana Rivera'`, 'the card coming back');
assert.equal(await js(`document.querySelector('#f-phone').value`), '+1 555 0142'); console.log('ok 4 the card is still there after the app is killed and reopened');
await click('#tab-share'); await until(`!!document.querySelector('#qr svg')`, 'the QR code'); await shot('e5-share'); console.log('ok 5 the share tab has a QR code');
for (const [button, what] of [['#s-vcard', 'contact file'], ['#s-export', 'card file'], ['#s-email', 'link']]) {
  await click(button); await wait(3500); const top = front(); assert.ok(!top.startsWith(ID), `no share sheet for the ${what}: ${top}`); console.log(`ok share sheet opens for the ${what} (${top})`);
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(2500); assert.ok(front().startsWith(ID), 'did not come back to the app');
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
console.log(`window errors: ${errors.length ? errors.join(' | ') : 'none'}`);
ws.close(); process.exit(0);
