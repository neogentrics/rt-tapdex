// Bundles the window into dist/renderer.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist', 'renderer');

// A theme copy that doesn't match its theme.lock never gets into a build.
const shared = createRequire(import.meta.url)('../src/main/theme/loader.js').readSharedTheme();
if (shared.state === 'refused') throw new Error(`src/theme is refused: ${shared.reason}. Take the themes in again with "npm run theme:sync -- --tag <version>".`);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, 'src/renderer/index.html'), join(out, 'index.html'));

await build({
  entryPoints: { app: join(root, 'src/renderer/app.js'), style: join(root, 'src/renderer/style.css') },
  outdir: out, bundle: true, format: 'iife', platform: 'browser', target: ['chrome130'], minify: true, legalComments: 'linked', logLevel: 'warning',
  loader: { '.json': 'json' }, define: { 'process.env.NODE_ENV': '"production"' },
});

// The page that opens a shared card (for the website), kept separate from the app.
const site = join(root, 'dist', 'site', 'card');
rmSync(join(root, 'dist', 'site'), { recursive: true, force: true });
mkdirSync(site, { recursive: true });
cpSync(join(root, 'site/card/index.html'), join(site, 'index.html'));
cpSync(join(root, 'site/card/card.css'), join(site, 'card.css'));
await build({ entryPoints: { card: join(root, 'site/card/card.js') }, outdir: site, bundle: true, format: 'iife', platform: 'browser', target: ['chrome130'], minify: true, legalComments: 'linked', logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"' } });

// The same screens for the phone (Capacitor's web folder): the desktop page plus the phone bridge.
const mobile = join(root, 'dist', 'mobile');
const { version } = createRequire(import.meta.url)('../package.json');
rmSync(mobile, { recursive: true, force: true });
mkdirSync(mobile, { recursive: true });
const page = readFileSync(join(root, 'src/renderer/index.html'), 'utf8');
const phonePage = page.replace("img-src 'self' data: blob:", "img-src 'self' data: blob:; connect-src https://api.github.com").replace('initial-scale=1', 'initial-scale=1, viewport-fit=cover');
if (!phonePage.includes('connect-src') || !phonePage.includes('viewport-fit')) throw new Error('The phone page could not be made from index.html.');
writeFileSync(join(mobile, 'index.html'), phonePage);
await build({
  entryPoints: { app: join(root, 'src/mobile/entry.js'), style: join(root, 'src/renderer/style.css') },
  outdir: mobile, bundle: true, format: 'iife', platform: 'browser', target: ['chrome120'], minify: true, legalComments: 'linked', logLevel: 'warning',
  loader: { '.json': 'json' }, define: { 'process.env.NODE_ENV': '"production"', 'process.env.TAPDEX_VERSION': JSON.stringify(version), 'process.env.TAPDEX_CHANNEL': JSON.stringify(process.env.TAPDEX_CHANNEL || 'web') },
});
