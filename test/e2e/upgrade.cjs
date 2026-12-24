// A real upgrade between two published releases, on a throwaway Windows or macOS machine. It uses the app's real data
// folder, so never run it on a computer whose cards matter. Run by .github/workflows/upgrade.yml.
//   node test/e2e/upgrade.cjs self <installed program> <new version>      Windows: the old app updates itself
//   node test/e2e/upgrade.cjs swap <old program> <new program> <new version>   macOS: the new app replaces the old one
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { execSync } = require('node:child_process');
const { _electron: electron } = require('playwright-core');

const [mode, oldExe] = process.argv.slice(2);
const newExe = mode === 'swap' ? process.argv[4] : oldExe;
const want = process.argv[mode === 'swap' ? 5 : 4];
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (command) => { try { return execSync(command, { encoding: 'utf8' }).trim(); } catch { return ''; } };

async function start(exe, extra = {}) {
  const app = await electron.launch({ executablePath: exe, env: { ...env, ...extra }, timeout: 120000 });
  const win = await app.firstWindow(); await win.waitForSelector('body[data-state=ready]', { timeout: 120000 });
  const version = (await win.evaluate(() => window.tapdex.version())).value;
  const data = await app.evaluate(({ app: a }) => a.getPath('userData'));
  return { app, win, version, data };
}

async function status(win, done, minutes) {
  let now;
  for (const end = Date.now() + minutes * 60000; Date.now() < end; await wait(3000)) {
    now = (await win.evaluate(() => window.tapdex.update.status())).value;
    if (done.includes(now.state)) break;
  }
  console.log('update status:', JSON.stringify(now).slice(0, 200));
  return now;
}

(async () => {
  const before = await start(oldExe);
  console.log('old version:', before.version); assert.notEqual(before.version, want);
  await before.win.fill('#welcome-name', 'Ana Rivera'); await before.win.locator('#welcome-templates button').first().click();
  await before.win.waitForSelector('#f-name'); await wait(3000);

  if (mode === 'swap') {
    const offer = await status(before.win, ['available', 'current', 'error'], 3);
    // The app says nothing when its own check fails, so ask again and print the reason.
    if (offer.state !== 'available') console.log('asked again:', JSON.stringify((await before.win.evaluate(() => window.tapdex.update.check())).value));
    assert.equal(offer.state, 'available', 'the old app should offer the download page'); assert.equal(offer.version, want);
    await before.app.close();
  } else {
    const ready = await status(before.win, ['ready', 'error', 'current'], 10);
    assert.equal(ready.state, 'ready', 'the update never became ready'); assert.equal(ready.version, want);
    await before.win.evaluate(() => window.tapdex.update.install()).catch(() => { /* the app is closing */ });   // "Restart to update"
    const installed = () => sh(`powershell -NoProfile -Command "(Get-Item '${oldExe}').VersionInfo.ProductVersion"`);
    const running = () => sh('tasklist /FI "IMAGENAME eq RT TapDex.exe" /NH').includes('RT TapDex.exe');
    for (const end = Date.now() + 5 * 60000; Date.now() < end && !(installed().startsWith(want) && running()); ) await wait(5000);
    console.log('installed program:', installed(), '| started again by itself:', running());
    assert.ok(installed().startsWith(want), 'the new version was not installed'); assert.ok(running(), 'the app did not start again');
    await wait(15000); sh('taskkill /F /IM "RT TapDex.exe"'); await wait(5000);
  }

  const after = await start(newExe, { TAPDEX_DISABLE_UPDATES: '1' });
  console.log('new version:', after.version); assert.equal(after.version, want);
  assert.equal(await after.win.inputValue('#f-name'), 'Ana Rivera'); console.log('the card is still there');
  await wait(3000);
  const seen = JSON.parse(fs.readFileSync(path.join(after.data, 'settings.json'), 'utf8')).seenVersion;
  console.log('"What\'s new" noted as seen for:', seen); assert.equal(seen, want);
  await after.app.close();
  console.log('upgrade ok');
})().catch((e) => { console.error(e.message.split('\n')[0]); if (process.platform === 'win32') sh('taskkill /F /IM "RT TapDex.exe"'); process.exit(1); });
