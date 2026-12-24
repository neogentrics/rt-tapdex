// Takes the shared sync module (neogentrics/recon-sync) into this app at a tag.
//
//   node scripts/recon-sync.mjs v0.5.1            copy the files and write recon-sync.lock
//   node scripts/recon-sync.mjs v0.5.1 --check    compare the copies here with that tag; writes nothing
//   --source <url or folder>                      where to clone from (default: the GitHub repository)
//
// Only a person with access to recon-sync needs to run this. The copies are committed, so building and testing never reach
// for the other repository: test/nearby.test.cjs recomputes the hashes and fails if a copy was edited, removed or added to.
// Never edit a copy. Change it in recon-sync, tag it there, and run this with the new tag.
//
// The module is SWITCHED OFF in this app (see src/nearby/README.md). Its files are kept where no released build looks.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPOSITORY = 'neogentrics/recon-sync';
const PIECES = ['engine', 'link', 'find', 'screens', 'phone'];
const INTO = 'src/nearby/recon-sync';                         // not under src/main or src/shared: never packaged
const JAVA = 'android/app/src/debug/java/com/recontowers/sync';   // debug builds only: never in a released APK
export const LOCK = 'recon-sync.lock';

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const placeOf = (name) => (name.startsWith('android/') ? `${JAVA}/${name.slice(8)}` : `${INTO}/${name}`);
const list = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []);

/** What is wrong with the copies in the app at `root`, in words; an empty list when they are what the lock says. */
export function verify(root) {
  let lock;
  try { lock = JSON.parse(fs.readFileSync(path.join(root, LOCK), 'utf8')); } catch (err) { return [`${LOCK} can’t be read: ${err.message}`]; }
  const problems = [];
  for (const [file, hash] of Object.entries(lock.files)) {
    let bytes;
    try { bytes = fs.readFileSync(path.join(root, file)); } catch { problems.push(`${file} is missing`); continue; }
    if (sha256(bytes) !== hash) problems.push(`${file} was changed here: change it in ${REPOSITORY} instead`);
  }
  for (const dir of [INTO, JAVA]) {
    for (const name of list(path.join(root, dir))) if (!lock.files[`${dir}/${name}`]) problems.push(`${dir}/${name} isn’t in ${LOCK}`);
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  for (const [name, range] of Object.entries(lock.dependencies)) {
    if (pkg.devDependencies?.[name] !== range) problems.push(`package.json should have ${name} ${range} as a development package`);
  }
  return problems;
}

function run() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--source');
  const source = at === -1 ? `https://github.com/${REPOSITORY}.git` : args.splice(at, 2)[1];
  const check = args.includes('--check');
  const [tag] = args.filter((a) => a !== '--check');
  if (!/^v\d+\.\d+\.\d+$/.test(tag ?? '')) { console.error('Usage: node scripts/recon-sync.mjs <tag such as v0.5.1> [--check]'); process.exit(2); }
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recon-sync-'));
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }).trim();
  try {
    git('-c', 'core.autocrlf=false', '-c', 'advice.detachedHead=false', 'clone', '--quiet', '--depth', '1', '--branch', tag, source, dir);
    const commit = git('-C', dir, 'rev-parse', 'HEAD');
    if (git('-C', dir, 'rev-parse', '--verify', `refs/tags/${tag}^{commit}`) !== commit) throw new Error(`${tag} isn’t a tag`);
    const modules = JSON.parse(fs.readFileSync(path.join(dir, 'modules.json'), 'utf8'));
    const dependencies = {};
    const names = new Set();
    for (const piece of PIECES) {
      if (!modules[piece]?.files?.length) throw new Error(`${tag} has no ${piece}`);
      Object.assign(dependencies, modules[piece].dependencies);
      for (const name of modules[piece].files) {
        if (!/^(android\/)?[A-Za-z0-9][\w.-]*$/.test(name)) throw new Error(`“${name}” isn’t a plain file name`);
        names.add(name);
      }
    }
    const files = {};
    const bytes = new Map([...names].sort().map((name) => [placeOf(name), fs.readFileSync(path.join(dir, name))]));
    for (const [place, content] of bytes) files[place] = sha256(content);
    const lock = `${JSON.stringify({ source: REPOSITORY, tag, commit, dependencies, files }, null, 2)}\n`;
    if (check) {
      const before = fs.readFileSync(path.join(root, LOCK), 'utf8');
      const problems = [...verify(root), ...(before === lock ? [] : [`${LOCK} isn’t what ${tag} gives`])];
      if (problems.length) throw new Error(problems.join('\n'));
    } else {
      for (const d of [INTO, JAVA]) fs.rmSync(path.join(root, d), { recursive: true, force: true });
      for (const [place, content] of bytes) {
        fs.mkdirSync(path.dirname(path.join(root, place)), { recursive: true });
        fs.writeFileSync(path.join(root, place), content);
      }
      fs.writeFileSync(path.join(root, LOCK), lock);
    }
    console.log(`${check ? 'Matches' : 'Took in'} ${REPOSITORY} ${tag} (${commit.slice(0, 7)}): ${names.size} files`);
  } catch (err) {
    console.error(`✖ ${String(err.stderr || err.message).replace(/\/\/[^/@\s]+@/g, '//***@')}`);
    process.exitCode = 1;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run();
