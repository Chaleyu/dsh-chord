import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import process from 'node:process';

const file = process.argv[2];
type Pack = { name: string; version: string; entryCount: number; files: { path: string }[] };
const parsed: Pack | Pack[] = JSON.parse(file ? await readFile(file, 'utf8') :
  execFileSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], { encoding: 'utf8' }));
const pack = Array.isArray(parsed) ? parsed[0] : parsed;
if (!pack || !Array.isArray(pack.files)) {
  throw new Error('npm pack JSON has no files array');
}
const paths = new Set(pack.files.map((item) => item.path));
const required = [
  'package.json',
  'icon.svg', 'locale/zh.json', 'locale/en.json',
  'dist/codex/approval.js', 'dist/codex/tools.js',
  'LICENSE',
  'THIRD-PARTY-NOTICES.md',
  'README.md',
  'NOTICE.md',
  'LICENSES/ZCode-APACHE-2.0.txt',
  'LICENSES/LobeHub-MIT.txt',
  'LICENSES/decimal.js-light-MIT.txt',
  'docs/configuration.md',
  'docs/compatibility.md',
  'cordis.patch.yml',
  'dist/tools/workflow.js', 'dist/workflow.js',
  'skills/chord/SKILL.md', 'skills/chord-plan/SKILL.md', 'skills/chord-arena/SKILL.md', 'skills/chord-review/SKILL.md', 'skills/chord-help/SKILL.md',
  'dist/index.js',
  'dist/index.d.ts',
  'dist/core.js',
  'dist/codex/provider.js', 'dist/codex/server.js', 'dist/codex/catalog.js', 'dist/codex/session.js',
  'dist/core.d.ts',
  'dist/acp-transport.js',
  'dist/model-discovery.js',
  'dist/worker-pool.js',
  'dist/session-runtime.js',
  'dist/turn-queue.js',
  'dist/turn-usage.js',
  'dist/ui/zui-host.js',
  'dist/ui/zui-host.d.ts',
  'dist/cli.js',
  'client.js',
];
const missing = required.filter((item) => !paths.has(item));
const forbidden = [...paths].filter((item) =>
  /^dist\/ui\/settings\//.test(item) ||
  /^dist\/session(?:s\/|-manager\.)/.test(item) ||
  /(^|\/)node_modules\//.test(item) ||
  /(^|\/)\.DS_Store$/.test(item) ||
  /\.js\.map$/.test(item) ||
  /\.tsbuildinfo$/.test(item)
);
if (missing.length > 0 || forbidden.length > 0) {
  if (missing.length > 0) console.error('Missing required package files: ' + missing.join(', '));
  if (forbidden.length > 0) console.error('Forbidden package files: ' + forbidden.join(', '));
  process.exit(1);
}
console.log('package check OK: ' + pack.name + '@' + pack.version + ', ' + pack.entryCount + ' entries');
