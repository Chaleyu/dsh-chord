import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const hosts = [
  ['0.2.3-alpha.2', '1'],
  ['0.2.3-alpha.3', '2'],
  ['0.2.3-alpha.4', '3'],
  ['0.3.0-alpha.1', '4'],
  ['0.3.0-rc.1', 'stable'],
] as const;

async function checkHost(version: string, revision: string) {
  const workspace = mkdtempSync(resolve('.tmp/host.'));
  try {
    const archive = execFileSync('npm', ['pack', '--silent', '--ignore-scripts', '--pack-destination', workspace], { encoding: 'utf8' }).trim();
    const manifest = join(workspace, 'package.json');
    writeFileSync(manifest, JSON.stringify({ private: true, type: 'module' }));
    const suffix = revision === 'stable' ? '' : '-alpha.' + revision;
    const packages = ['app-boot', 'llm', 'attachment', 'subagent', 'tools', 'web', 'util-values'];
    execFileSync('npm', [
      'install', revision === 'stable' ? '--prefer-online' : '--prefer-offline', '--ignore-scripts', '--no-audit', '--no-fund', '--no-save', './' + archive,
      ...packages.map(name => `@deepseek-ai/dsh-${name}@${version}`),
      ...['group', 'loader', 'include'].map(name => `@deepseek-ai/cordis-plugin-${name}@1.2.0${suffix}`),
      `@deepseek-ai/cordis@4.2.0${suffix}`, `@deepseek-ai/cosmokit@1.10.0${suffix}`,
      `@deepseek-ai/schemastery@3.20.0${suffix}`,
    ], { cwd: workspace, stdio: 'inherit' });
    const local = createRequire(manifest);
    const load = (name: string) => import(pathToFileURL(local.resolve(name)).href);
    const { evaluatePluginCompatibility, getDshRuntimeVersion } = await load('@deepseek-ai/dsh-app-boot');
    const plugin = local('dsh-chord/package.json');
    assert.equal(getDshRuntimeVersion(), version);
    assert.equal(evaluatePluginCompatibility(plugin), undefined);
    const entry = await load('dsh-chord');
    assert.equal(entry.name, plugin.name);
    assert.equal(typeof entry.apply, 'function');
    assert.equal(plugin.bin[plugin.name], 'dist/cli.js');
    console.log('Loaded', plugin.name, plugin.version, 'on DSH', version);
    for (const file of ['test', 'src', 'client', 'vendor', 'scripts/client-options.ts', 'scripts/bump-version.ts', '.githooks/pre-commit', 'tsconfig.json']) cpSync(file, join(workspace, file), { recursive: true });
    for (const file of ['dist', 'client.js', 'package.json', 'icon.svg']) {
      cpSync(join(workspace, 'node_modules/dsh-chord', file), join(workspace, file), { recursive: true });
    }
    execFileSync(process.execPath, [resolve('node_modules/typescript/bin/tsc'), '--noEmit'], { cwd: workspace, stdio: 'inherit' });
    const tests = readdirSync(join(workspace, 'test')).filter(file => file.endsWith('.test.ts')).map(file => join('test', file));
    execFileSync(process.execPath, ['--experimental-strip-types', '--test', '--test-force-exit', ...tests], {
      cwd: workspace, stdio: 'inherit', env: { ...process.env, DSH_HOST_CHECK: '1' },
    });
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

mkdirSync('.tmp', { recursive: true });
const [version, revision] = process.argv.slice(2);
if (version && revision) await checkHost(version, revision);
else if (version) throw new Error('Expected a DSH version and Cordis revision');
else for (const [version, revision] of hosts) await checkHost(version, revision);
