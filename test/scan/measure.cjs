'use strict';
// How well printed cards are read, in many kinds of lettering. Every person here is made up. Draws cards in the app's window with the
// fonts this computer has, reads each the old way (once, as it is) and the new way, and counts the fields that came out right.
//   node test/scan/measure.cjs            (on Linux under xvfb-run)
const { _electron: electron } = require('playwright-core');
const esbuild = require('esbuild');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readCard } = require('../../src/shared/readcard');

const root = path.join(__dirname, '..', '..');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tapdex-scan-'));
const env = { ...process.env, TAPDEX_DATA_DIR: data, TAPDEX_DISABLE_UPDATES: '1', TAPDEX_SOFTWARE_GL: '1' }; delete env.ELECTRON_RUN_AS_NODE;

const PEOPLE = [
  { name: 'Ana Reyes', title: 'Creative Director', company: 'Lumen Print Studio', phone: '+1 555 010 4477', email: 'ana@lumenprint.com', website: 'www.lumenprint.com' },
  { name: 'Marcus Bell', title: 'Sales Manager', company: 'Harbor Coffee Company', phone: '+1 555 010 2931', email: 'marcus@harborcoffee.com', website: 'harborcoffee.com/Menu' },
  { name: 'Priya Natarajan', title: 'Architect', company: 'Northfield Design Group', phone: '+1 555 010 8812', email: 'priya@northfield.design', website: 'www.northfield.design' },
  { name: 'Jonas Weber', title: 'Photographer', company: 'Weber Media', phone: '+1 555 010 6604', email: 'jonas@webermedia.net', website: 'www.webermedia.net' },
];
const PLAIN = ['Arial', 'Helvetica', 'Segoe UI', 'DejaVu Sans', 'Liberation Sans', 'Times New Roman', 'Liberation Serif', 'Georgia', 'P052', 'Courier New', 'Futura', 'Didot', 'URW Gothic', 'Copperplate', 'Impact', 'Nimbus Sans Narrow'];
const SCRIPT = ['Segoe Script', 'Segoe Print', 'Gabriola', 'Ink Free', 'Comic Sans MS', 'Snell Roundhand', 'Apple Chancery', 'Brush Script MT', 'Bradley Hand', 'Noteworthy', 'Savoye LET', 'Zapfino', 'Papyrus', 'Z003'];
const LOOKS = ['light', 'dark', 'photo'];

function draw({ person, font, look, everything }) {
  const c = document.createElement('canvas'); c.width = 1400; c.height = 800; const g = c.getContext('2d');
  const paper = look === 'dark' ? '#1d2433' : '#f6f3ec', ink = look === 'dark' ? '#e9ecf3' : '#23252b';
  g.fillStyle = paper; g.fillRect(0, 0, 1400, 800);
  g.save();
  if (look === 'photo') { g.translate(700, 400); g.rotate(0.02); g.translate(-700, -400); g.filter = 'blur(1.1px)'; }
  g.fillStyle = ink; g.textBaseline = 'alphabetic';
  const fancy = `"${font}", sans-serif`, plain = everything ? fancy : 'Arial, "Liberation Sans", sans-serif';
  g.font = `88px ${fancy}`; g.fillText(person.name, 90, 190);
  g.font = `44px ${plain}`; g.fillText(person.title, 90, 270); g.fillText(person.company, 90, 340);
  g.font = `40px ${plain}`; g.fillText(person.phone, 90, 560); g.fillText(person.email, 90, 630); g.fillText(person.website, 90, 700);
  g.restore();
  if (look === 'photo') {                                       // uneven light and the grain of a phone picture
    const shade = g.createLinearGradient(0, 0, 1400, 800); shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,.45)');
    g.fillStyle = shade; g.fillRect(0, 0, 1400, 800);
    const p = g.getImageData(0, 0, 1400, 800); let seed = 7;
    for (let i = 0; i < p.data.length; i += 4) { seed = (seed * 16807) % 2147483647; const n = (seed % 29) - 14; p.data[i] += n; p.data[i + 1] += n; p.data[i + 2] += n; }
    g.putImageData(p, 0, 0);
  }
  return c;
}
const has = (font) => {
  const g = document.createElement('canvas').getContext('2d'); const text = 'Handwriting mmm 0123 lli';
  return ['monospace', 'serif'].some((base) => { g.font = `60px ${base}`; const a = g.measureText(text).width; g.font = `60px "${font}", ${base}`; return g.measureText(text).width !== a; });
};

const norm = {
  name: (v) => v.toLowerCase().replace(/\s+/g, ' ').trim(), title: (v) => v.toLowerCase().trim(), company: (v) => v.toLowerCase().trim(),
  phone: (v) => v.replace(/\D/g, ''), email: (v) => v.toLowerCase(), website: (v) => v.replace(/^https?:\/\//, '').replace(/\/$/, ''),
};
const FIELDS = Object.keys(norm);

(async () => {
  const bundle = esbuild.buildSync({ entryPoints: [path.join(root, 'src/renderer/scan.js')], bundle: true, write: false, format: 'iife', globalName: 'tapdexScan', logLevel: 'silent' }).outputFiles[0].text;
  const app = await electron.launch({ args: [root, '--no-sandbox'], env });
  const win = await app.firstWindow(); await win.waitForSelector('body[data-state=ready]');
  // The page's own rules refuse added script tags, so the module is run through the debugger's door.
  await win.evaluate(`${bundle}; window.tapdexScan = tapdexScan;`);
  await win.evaluate(`window.drawCard = ${draw.toString()}; window.hasFont = ${has.toString()};`);
  const wanted = (process.env.SCAN_FONTS || '').split(',').filter(Boolean);
  const fonts = [];
  for (const [kind, list] of [['plain', PLAIN], ['script', SCRIPT]]) for (const font of list) if ((!wanted.length || wanted.includes(font)) && await win.evaluate((f) => window.hasFont(f), font)) fonts.push({ font, kind });
  console.log(`fonts here: ${fonts.map((f) => f.font).join(', ')}`);

  const tally = {}; const misses = [];
  let n = 0;
  for (const { font, kind } of fonts) for (const look of LOOKS) {
    const person = PEOPLE[n % PEOPLE.length], everything = n % 2 === 1; n += 1;
    const read = await win.evaluate(async (spec) => {
      const card = window.drawCard(spec);
      const api = async (url) => { const r = await window.tapdex.read.lines(url); if (!r.ok) throw new Error(r.error); return r.value; };
      const t0 = performance.now(); const old = await api(card.toDataURL('image/jpeg', 0.92)); const t1 = performance.now();
      const now = await window.tapdexScan.readCardPicture(card, api); const t2 = performance.now();
      return { old, now, oldMs: t1 - t0, newMs: t2 - t1, picture: window.keepPictures ? card.toDataURL('image/jpeg', 0.8) : '' };
    }, { person, font, look, everything });
    for (const way of ['old', 'now']) {
      const got = readCard(read[way]);
      for (const field of FIELDS) {
        const key = `${way} ${kind} ${field}`; tally[key] ??= { right: 0, all: 0 }; tally[key].all += 1;
        if (norm[field](got[field]) === norm[field](person[field])) tally[key].right += 1; else if (way === 'now') misses.push(`${font} / ${look}: ${field} "${got[field]}" for "${person[field]}"`);
      }
    }
    tally.time ??= { old: 0, now: 0, cards: 0 }; tally.time.old += read.oldMs; tally.time.now += read.newMs; tally.time.cards += 1;
  }
  await app.close();
  console.log(`cards: ${tally.time.cards}; seconds each: old ${(tally.time.old / tally.time.cards / 1000).toFixed(1)}, new ${(tally.time.now / tally.time.cards / 1000).toFixed(1)}`);
  console.log('lettering  field     old     new');
  for (const kind of ['plain', 'script']) for (const field of FIELDS) {
    const a = tally[`old ${kind} ${field}`], b = tally[`now ${kind} ${field}`]; if (!a) continue;
    console.log(`${kind.padEnd(10)} ${field.padEnd(9)} ${`${a.right}/${a.all}`.padEnd(7)} ${b.right}/${b.all}`);
  }
  if (process.env.SCAN_MISSES) console.log(misses.join('\n'));
})().catch((e) => { console.error(e); process.exit(1); });
