// Draws every app icon and start-up picture from assets/icon.svg, so there is one source to change.
// Run: npx electron scripts/icons.cjs  (on a machine with no screen: xvfb-run -a, and --no-sandbox), then commit.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const root = path.join(__dirname, '..');
const svg = fs.readFileSync(path.join(root, 'assets', 'icon.svg'), 'utf8');
const res = path.join(root, 'android', 'app', 'src', 'main', 'res');

const sized = (text, side) => text.replace('<svg ', `<svg width="${side}" height="${side}" `);
// Android's adaptive icon: the art alone, small enough to stay inside the circle every launcher keeps.
const foreground = svg
  .replace(/<rect x="16" y="16" width="480" height="480"[^>]*\/>/g, '')
  .replace('viewBox="0 0 512 512"', 'viewBox="-120 -120 752 752"');

async function draw(win, job) {
  const url = await win.webContents.executeJavaScript(`(async (job) => {
    const canvas = document.createElement('canvas');
    canvas.width = job.width; canvas.height = job.height;
    const g = canvas.getContext('2d', { alpha: !job.solid });
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(job.svg);
    await image.decode();
    if (job.back) { g.fillStyle = job.back; g.fillRect(0, 0, job.width, job.height); }
    if (job.round) { g.beginPath(); g.arc(job.width / 2, job.height / 2, job.width / 2, 0, Math.PI * 2); g.clip(); }
    g.drawImage(image, (job.width - job.side) / 2, (job.height - job.side) / 2, job.side, job.side);
    if (!job.solid) return canvas.toDataURL('image/png');
    const all = g.getImageData(0, 0, job.width, job.height).data;
    let rgb = '';
    for (let i = 0; i < all.length; i += 4) rgb += String.fromCharCode(all[i], all[i + 1], all[i + 2]);
    return btoa(rgb);
  })(${JSON.stringify(job)})`);
  fs.mkdirSync(path.dirname(job.out), { recursive: true });
  fs.writeFileSync(job.out, job.solid ? solidPng(Buffer.from(url, 'base64'), job.width, job.height) : Buffer.from(url.split(',')[1], 'base64'));
}

// A PNG with no see-through channel at all, which Apple asks of an app icon (a canvas always writes one).
function solidPng(rgb, width, height) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const n = Buffer.alloc(4), sum = Buffer.alloc(4);
    n.writeUInt32BE(data.length); sum.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([n, body, sum]);
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 2;
  const rows = [];
  for (let y = 0; y < height; y++) rows.push(Buffer.from([0]), rgb.subarray(y * width * 3, (y + 1) * width * 3));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const pngSize = (file) => { const b = fs.readFileSync(file); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html,<p>icons</p>');
  const jobs = [];
  const square = (out, side, art = svg, extra = {}) => jobs.push({ out, width: side, height: side, side: extra.side ?? side, svg: sized(art, extra.side ?? side), ...extra });
  square(path.join(root, 'build', 'icon.png'), 1024);
  for (const [name, scale] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    const dir = path.join(res, `mipmap-${name}`);
    square(path.join(dir, 'ic_launcher.png'), 48 * scale);
    // The round one for old launchers: the art on the night sky, cut to a circle.
    square(path.join(dir, 'ic_launcher_round.png'), 48 * scale, svg, { side: Math.round(48 * scale * 1.1), round: true, back: '#1d1840' });
    square(path.join(dir, 'ic_launcher_foreground.png'), 108 * scale, foreground);
  }
  for (const dir of fs.readdirSync(res).filter((d) => d.startsWith('drawable'))) {
    const out = path.join(res, dir, 'splash.png');
    if (!fs.existsSync(out)) continue;
    const [width, height] = pngSize(out);
    const side = Math.round(Math.min(width, height) * 0.4);
    jobs.push({ out, width, height, side, svg: sized(svg, side), back: '#0e1014' });
  }
  // iPhone: a full square with no see-through parts (the phone rounds the corners itself), and its start-up picture.
  const assets = path.join(root, 'ios', 'App', 'App', 'Assets.xcassets');
  // The same picture as on a computer, with the corners filled in.
  const full = svg.replace(/ rx="112"/g, '').replace('viewBox="0 0 512 512"', 'viewBox="16 16 480 480"');
  jobs.push({ out: path.join(assets, 'AppIcon.appiconset', 'AppIcon-512@2x.png'), width: 1024, height: 1024, side: 1024, svg: sized(full, 1024), back: '#1d1840', solid: true });
  for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
    jobs.push({ out: path.join(assets, 'Splash.imageset', name), width: 2732, height: 2732, side: 600, svg: sized(svg, 600), back: '#0e1014', solid: true });
  }
  for (const job of jobs) await draw(win, job);
  console.log(`${jobs.length} pictures written`);
  app.quit();
});
