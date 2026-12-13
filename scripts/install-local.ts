import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isMap, isScalar, isSeq, parseDocument } from 'yaml';

const [profileDir, tarball] = process.argv.slice(2);
if (!profileDir || !tarball) {
  console.error('usage: node --experimental-strip-types scripts/install-local.ts <profile-dir> <tarball>');
  process.exit(2);
}
const NAME = 'dsh-chord';
const legacy = 'dsh-acp-bridge';
const modules = join(profileDir, 'node_modules');
const target = join(modules, NAME);
const oldManifest = join(modules, legacy, 'package.json');
const legacyUrls = ['dsh-agy-bridge', legacy].map(repo => 'git+https://github.com/Chaleyu/' + repo + '.git');
const migrate = existsSync(oldManifest) && legacyUrls.includes(JSON.parse(readFileSync(oldManifest, 'utf8')).repository?.url);

function migrateOverrides(source: string): string {
  if (!source.includes('acp-bridge')) return source;
  const doc = parseDocument(source);
  if (doc.errors.length) throw doc.errors[0];
  if (!isSeq(doc.contents)) return source;
  const edits: Array<[number, number, string]> = [];
  for (const row of doc.contents.items) {
    if (!isMap(row) || row.has('insert')) continue;
    const id = row.getIn(['id'], true);
    const name = row.getIn(['name'], true);
    if (!isScalar(id) || !id.range || id.value !== 'acp-bridge') continue;
    if (name !== undefined && (!isScalar(name) || (name.value !== legacy && name.value !== NAME))) continue;
    edits.push([id.range[0], id.range[1], 'acp-bridge']);
    if (isScalar(name) && name.value === legacy && name.range) edits.push([name.range[0], name.range[1], legacy]);
  }
  for (const [start, end, key] of edits.sort((a, b) => b[0] - a[0])) {
    source = source.slice(0, start) + source.slice(start, end).replace(key, NAME) + source.slice(end);
  }
  return source;
}

const pkgPath = join(profileDir, 'package.json');
type Profile = { dependencies?: Record<string, string>; dsh: { profile: { bundles: string[] } } };
const pkg: Profile = JSON.parse(readFileSync(pkgPath, 'utf8'));
pkg.dependencies ??= {};
pkg.dependencies[NAME] = 'file:' + tarball;
const bundles = pkg.dsh?.profile?.bundles;
if (!Array.isArray(bundles)) throw new Error('profile package.json has no dsh.profile.bundles');
const patch = join(profileDir, 'cordis.patch.yml');
const previous = existsSync(patch) ? readFileSync(patch, 'utf8') : '';
const updated = migrateOverrides(previous);
const archive = JSON.parse(execFileSync('/usr/bin/tar', ['-xOzf', tarball, 'package/package.json'], { encoding: 'utf8' }));
if (archive.name !== NAME) throw new Error('Expected a dsh-chord package');
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
execFileSync('/usr/bin/tar', ['-xzf', tarball, '-C', target, '--strip-components=1']);

if (updated !== previous) writeFileSync(patch, updated);
if (migrate) delete pkg.dependencies[legacy];
const kept = bundles.filter(b => b !== NAME && !(migrate && b === legacy));
const current = bundles.findIndex(b => b === NAME || (migrate && b === legacy));
const at = current >= 0 ? current : kept.indexOf('@xmanrui/dsh-im');
kept.splice(at >= 0 ? at : kept.length, 0, NAME);
pkg.dsh.profile.bundles = kept;
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

const runtime = join(homedir(), '.dsh', 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies');
const bundledNode = join(runtime, 'node', 'bin', 'node');
const bundledPnpm = join(runtime, 'pnpm', 'bin', 'pnpm.mjs');
const nodeBin = existsSync(bundledNode) ? bundledNode : process.execPath;
const pnpmArgs = ['install', '--lockfile-only', '--prefer-offline'];
let lockOk = false;
try {
  if (existsSync(bundledPnpm)) execFileSync(nodeBin, [bundledPnpm, ...pnpmArgs], { cwd: profileDir, stdio: 'inherit' });
  else execFileSync('pnpm', pnpmArgs, { cwd: profileDir, stdio: 'inherit' });
  lockOk = true;
} catch (error) {
  console.warn('warning: lockfile reconciliation failed: ' + String(error));
  console.warn('run `pnpm install --lockfile-only` in ' + profileDir + ' before using the plugin manager.');
}

const installed = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8')).version;
const wired = existsSync(join(target, 'dist', 'index.js'));
console.log(`installed ${NAME}@${installed} dist=${wired ? 'ok' : 'MISSING'} bundles=${kept.length} lock=${lockOk ? 'ok' : 'STALE'}`);
if (!wired) process.exit(1);
