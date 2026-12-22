// Bundles the window into dist/renderer.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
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
