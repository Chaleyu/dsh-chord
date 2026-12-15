import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import pkg from '../package.json' with { type: 'json' };

const deps = pkg.devDependencies;
const version = deps['@deepseek-ai/dsh-llm'];

async function checkHost() {
  const workspace = mkdtempSync(resolve('.tmp/host.'));
  try {
    const archive = execFileSync('npm', ['pack', '--silent', '--ignore-scripts', '--pack-destination', workspace], { encoding: 'utf8' }).trim();
    const manifest = join(workspace, 'package.json');
    writeFileSync(manifest, JSON.stringify({ private: true, type: 'module' }));
    const packages = ['app-boot', 'skill-filesystem', 'llm', 'attachment', 'subagent', 'tools', 'web', 'util-values'];
    execFileSync('npm', [
      'install', '--prefer-offline', '--ignore-scripts', '--no-audit', '--no-fund', '--no-save', './' + archive,
      ...packages.map(name => `@deepseek-ai/dsh-${name}@${version}`),
      ...['group', 'loader', 'include'].map(name => `@deepseek-ai/cordis-plugin-${name}@1.2.0`),
      ...(['@deepseek-ai/cordis', '@deepseek-ai/cosmokit', '@deepseek-ai/schemastery'] as const)
        .map(name => name + '@' + deps[name]),
    ], { cwd: workspace, stdio: 'inherit' });
    const local = createRequire(manifest);
    const load = (name: string) => import(pathToFileURL(local.resolve(name)).href);
    const { evaluatePluginCompatibility, getDshRuntimeVersion, loadProfileDirectory } = await load('@deepseek-ai/dsh-app-boot');
    const plugin = local('dsh-chord/package.json');
    assert.equal(getDshRuntimeVersion(), version);
    assert.equal(evaluatePluginCompatibility(plugin), undefined);
    for (const [name, range] of Object.entries(plugin.peerDependencies)) {
      if (name.startsWith('@deepseek-ai/dsh-')) assert.equal(range, plugin.engines.dsh, name);
    }
    for (const [name, pin] of Object.entries(deps)) {
      if (name.startsWith('@deepseek-ai/dsh-')) assert.equal(pin, version, name);
    }
    for (const runtime of ['0.3.0-rc.3', '0.3.0', '0.3.1-rc.1', '0.3.12']) {
      assert.equal(evaluatePluginCompatibility(plugin, {}, runtime), undefined, runtime);
    }
    for (const runtime of ['0.2.3', '0.3.0-rc.1', '0.4.0-alpha.1', '0.4.0', '1.0.0']) {
      assert.equal(evaluatePluginCompatibility(plugin, {}, runtime)?.exempted, false, runtime);
    }
    const profile = { private: true, dsh: { profile: { bundles: [plugin.name] } } };
    writeFileSync(manifest, JSON.stringify(profile));
    const boot = () => loadProfileDirectory('dsh', workspace, manifest, { userLayer: false });
    assert.deepEqual(boot().layers.map((layer: { packageName: string }) => layer.packageName), [plugin.name]);
    const installed = local.resolve('dsh-chord/package.json');
    writeFileSync(installed, JSON.stringify({ ...plugin, engines: { ...plugin.engines, dsh: '>=0.4.0' } }));
    const refused = boot();
    assert.equal(refused.layers.length, 0);
    assert.equal(refused.skippedBundles[0]?.packageName, plugin.name);
    assert.match(refused.skippedBundles[0].reason, /Update the plugin/i);
    writeFileSync(installed, JSON.stringify(plugin));
    assert.equal(boot().layers.length, 1);
    const { FileSystemSkillProvider } = await load('@deepseek-ai/dsh-skill-filesystem');
    const { Context } = await load('@deepseek-ai/cordis');
    const ctx = new Context();
    const control = new AbortController();
    try {
      const provider = new FileSystemSkillProvider(ctx, { signal: control.signal, invalidate() {} }, {
        providerName: 'dsh-chord', includeDefaultRoots: false, watch: false,
        bundledSkillDir: join(workspace, 'node_modules/dsh-chord/skills'),
      });
      const skills = await provider.list({});
      assert.deepEqual(skills.map((item: { name: string }) => item.name).sort(),
        ['chord', 'chord-arena', 'chord-help', 'chord-plan', 'chord-review']);
      for (const skill of skills) assert.equal((await provider.get(skill, {})).name, skill.name);
    } finally {
      control.abort();
      await ctx.fiber.dispose();
    }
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
await checkHost();
