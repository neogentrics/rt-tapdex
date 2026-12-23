// Starts a built (packaged) app with a throwaway data folder, checks that its window reaches the welcome screen, then closes it.
//   node test/e2e/packaged.mjs "<path to the program>" [picture.jpg]
import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [exe, shot] = process.argv.slice(2);
const data = mkdtempSync(join(tmpdir(), 'tapdex-smoke-'));
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1' }; delete env.ELECTRON_RUN_AS_NODE;
const extra = process.platform === 'linux' ? ['--no-sandbox'] : [];
const child = spawn(exe, ['--remote-debugging-port=9377', `--user-data-dir=${join(data, 'profile')}`, ...extra], { env, stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const stop = (code) => { try { if (process.platform === 'win32') execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' }); else child.kill('SIGKILL'); } catch { /* already closed */ } process.exit(code); };

let page;
for (let i = 0; i < 90 && !page; i++) { await wait(1000); try { page = (await (await fetch('http://127.0.0.1:9377/json')).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ } }
if (!page) { console.log('FAILED: the app showed no window'); stop(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const pending = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); pending.get(d.id)?.(d); });
const send = (method, params = {}) => new Promise((r) => { const id = ++n; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
await wait(3000);
const r = await send('Runtime.evaluate', { expression: 'JSON.stringify({state: document.body.dataset.state, welcome: !document.getElementById("welcome").hidden, looks: document.querySelectorAll("#welcome-templates button").length})', returnByValue: true });
const got = JSON.parse(r.result.result.value); console.log(JSON.stringify(got));
if (shot) { const s = await Promise.race([send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }), wait(8000)]); if (s?.result?.data) writeFileSync(shot, Buffer.from(s.result.data, 'base64')); }
stop(got.state === 'ready' && got.welcome && got.looks === 3 ? 0 : 1);
