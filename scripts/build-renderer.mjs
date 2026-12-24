// Bundles the window into dist/renderer.
import { build } from 'esbuild';
import { appendFileSync, cpSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist', 'renderer');

// A theme copy that doesn't match its theme.lock never gets into a build.
const shared = createRequire(import.meta.url)('../src/main/theme/loader.js').readSharedTheme();
if (shared.state === 'refused') throw new Error(`src/theme is refused: ${shared.reason}. Take the themes in again with "npm run theme:sync -- --tag <version>".`);

// Nearby sync is switched off; a developer's build asks for it (src/nearby/README.md).
const NEARBY = JSON.stringify(process.env.TAPDEX_NEARBY_SYNC === '1' ? '1' : '');
const panelStyle = (file) => { if (NEARBY === '"1"') appendFileSync(file, readFileSync(join(root, 'src/nearby/recon-sync/panel.css'))); };

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, 'src/renderer/index.html'), join(out, 'index.html'));

await build({
  entryPoints: { app: join(root, 'src/renderer/app.js'), style: join(root, 'src/renderer/style.css') },
  outdir: out, bundle: true, format: 'iife', platform: 'browser', target: ['chrome130'], minify: true, legalComments: 'linked', logLevel: 'warning',
  loader: { '.json': 'json', '.txt': 'text', '.md': 'text' }, define: { 'process.env.TAPDEX_NEARBY_SYNC': NEARBY, 'process.env.NODE_ENV': '"production"' },
});
panelStyle(join(out, 'style.css'));

// The page that opens a shared card (for the website), kept separate from the app.
const site = join(root, 'dist', 'site', 'card');
rmSync(join(root, 'dist', 'site'), { recursive: true, force: true });
mkdirSync(site, { recursive: true });
cpSync(join(root, 'site/card/index.html'), join(site, 'index.html'));
cpSync(join(root, 'site/card/card.css'), join(site, 'card.css'));
await build({ entryPoints: { card: join(root, 'site/card/card.js') }, outdir: site, bundle: true, format: 'iife', platform: 'browser', target: ['chrome130'], minify: true, legalComments: 'linked', logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"' } });

// The privacy page for the website, from the same words as the app's Privacy screen.
const { PRIVACY } = createRequire(import.meta.url)('../src/shared/pages.js');
const html = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
mkdirSync(join(root, 'dist', 'site', 'privacy'), { recursive: true });
writeFileSync(join(root, 'dist', 'site', 'privacy', 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>RT TapDex: privacy</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>body{font:16px/1.55 system-ui,"Segoe UI",Roboto,sans-serif;color:#e8e6ff;background:#120f2e;margin:0}main{max-width:700px;margin:0 auto;padding:24px 16px 48px}h1{color:#ffe08a}h2{font-size:18px;margin:22px 0 4px}p{margin:0}</style></head>
<body><main><h1>RT TapDex: privacy</h1>
${PRIVACY.map(([h, t]) => `<h2>${html(h)}</h2><p>${html(t)}</p>`).join('\n')}
</main></body></html>
`);

// The same screens for the phone (Capacitor's web folder): the desktop page plus the phone bridge.
const mobile = join(root, 'dist', 'mobile');
const { version } = createRequire(import.meta.url)('../package.json');
rmSync(mobile, { recursive: true, force: true });
mkdirSync(mobile, { recursive: true });
const page = readFileSync(join(root, 'src/renderer/index.html'), 'utf8');
// The phone also reads cards inside the window, so it may run the reader's compiled code and its worker (files in the app only).
const phonePage = page.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'").replace("img-src 'self' data: blob:", "img-src 'self' data: blob:; connect-src 'self' data: https://api.github.com https://www.wikidata.org").replace('initial-scale=1', 'initial-scale=1, viewport-fit=cover');
if (!phonePage.includes('connect-src') || !phonePage.includes('wasm-unsafe-eval') || !phonePage.includes('viewport-fit')) throw new Error('The phone page could not be made from index.html.');
writeFileSync(join(mobile, 'index.html'), phonePage);
await build({
  entryPoints: { app: join(root, 'src/mobile/entry.js'), style: join(root, 'src/renderer/style.css') },
  outdir: mobile, bundle: true, format: 'iife', platform: 'browser', target: ['chrome120'], minify: true, legalComments: 'linked', logLevel: 'warning',
  loader: { '.json': 'json', '.txt': 'text', '.md': 'text' }, define: { 'process.env.TAPDEX_NEARBY_SYNC': NEARBY, 'process.env.NODE_ENV': '"production"', 'process.env.TAPDEX_VERSION': JSON.stringify(version), 'process.env.TAPDEX_CHANNEL': JSON.stringify(process.env.TAPDEX_CHANNEL || 'web') },
});
panelStyle(join(mobile, 'style.css'));

// The text reader's files for the phone. The language data is unpacked here: Android's build tools rename .gz files.
const ocr = join(mobile, 'ocr');
mkdirSync(ocr, { recursive: true });
cpSync(join(root, 'node_modules/tesseract.js/dist/worker.min.js'), join(ocr, 'worker.min.js'));
for (const kind of ['', '-simd', '-relaxedsimd']) cpSync(join(root, `node_modules/tesseract.js-core/tesseract-core${kind}-lstm.wasm.js`), join(ocr, `tesseract-core${kind}-lstm.wasm.js`));
writeFileSync(join(ocr, 'eng.traineddata'), gunzipSync(readFileSync(join(root, 'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'))));

// The background remover's files for the phone.
const ortOut = join(mobile, 'ort');
mkdirSync(ortOut, { recursive: true });
for (const f of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) cpSync(join(root, 'node_modules/onnxruntime-web/dist', f), join(ortOut, f));
cpSync(join(root, 'assets/u2netp.onnx'), join(ortOut, 'u2netp.onnx'));
