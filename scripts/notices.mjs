// Writes assets/THIRD-PARTY-NOTICES.txt from what is installed: every package that goes into a build, with its licence text.
// Run after changing a dependency: npm run notices
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED = /^\(?(MIT|BSD-2-Clause|BSD-3-Clause|0BSD|Apache-2\.0|ISC|Zlib|MPL-2\.0|CC0-1\.0|BlueOak-1\.0\.0|Python-2\.0)\)?$/;
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const listed = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' }).trim().split('\n').slice(1);
// Capacitor is listed as a build tool but its code ships inside the Android app.
const phone = ['@capacitor/android', '@capacitor/core', '@capacitor/app', '@capacitor/clipboard', '@capacitor/filesystem', '@capacitor/share'].map((n) => join(root, 'node_modules', n));
const seen = new Map();
for (const dir of [...listed, ...phone]) {
  const pkg = read(join(dir, 'package.json'));
  const licence = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type ?? '';
  if (!ALLOWED.test(licence)) throw new Error(`${pkg.name} has the licence "${licence || 'none'}": ask the owner before it ships.`);
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying|notice)([.-].*)?$/i.test(f));
  const text = file ? readFileSync(join(dir, file), 'utf8').trim() : `Licensed under ${licence}. ${pkg.homepage || pkg.repository?.url || ''}`.trim();
  seen.set(`${pkg.name} ${pkg.version}`, { licence, text });
}
const apache = [...seen.values()].find((v) => v.licence === 'Apache-2.0' && v.text.includes('TERMS AND CONDITIONS'))?.text;
if (!apache) throw new Error('No copy of the Apache 2.0 licence was found to include.');
const extra = [
  ['U²-Net, the small model (u2netp.onnx), used by the background remover', 'Apache-2.0', 'Copyright Xuebin Qin and the U²-Net authors. https://github.com/xuebinqin/U-2-Net'],
  ['Tesseract English language data (eng.traineddata)', 'Apache-2.0', 'Copyright the Tesseract OCR authors. https://github.com/tesseract-ocr/tessdata_best'],
  ['AndroidX libraries (Android app only)', 'Apache-2.0', 'Copyright The Android Open Source Project. https://developer.android.com/jetpack/androidx'],
];
let out = 'RT TapDex uses the work of others. Thank you.\nThe desktop app also includes Electron (MIT) and Chromium, whose licences are in the files LICENSE.electron.txt and LICENSES.chromium.html beside the app.\n';
for (const [name, v] of [...seen].sort((a, b) => a[0].localeCompare(b[0]))) out += `\n${'-'.repeat(60)}\n${name} (${v.licence})\n\n${v.text}\n`;
for (const [name, licence, note] of extra) out += `\n${'-'.repeat(60)}\n${name} (${licence})\n\n${note}\n`;
out += `\n${'-'.repeat(60)}\nApache License 2.0, for the items above that use it\n\n${apache}\n`;
if (!existsSync(join(root, 'assets'))) throw new Error('No assets folder.');
writeFileSync(join(root, 'assets/THIRD-PARTY-NOTICES.txt'), out.replace(/\r\n/g, '\n'));
const list = [...seen].sort((a, b) => a[0].localeCompare(b[0])).map(([name, v]) => `| ${name} | ${v.licence} |`);
writeFileSync(join(root, 'THIRD_PARTY_NOTICES.md'), `# Third-party notices\n\nRT TapDex uses the work of others. The full licence texts ship with the app (Help, Licences) and are in [assets/THIRD-PARTY-NOTICES.txt](assets/THIRD-PARTY-NOTICES.txt).\n\n| Package | Licence |\n| --- | --- |\n${list.join('\n')}\n${extra.map(([n, l]) => `| ${n} | ${l} |`).join('\n')}\n| Electron (desktop apps) | MIT |\n`);
console.log(`${seen.size} packages, ${out.length} characters`);
