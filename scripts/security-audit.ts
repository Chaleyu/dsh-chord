import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve('src');
const allowSpawn = new Set(['src/codex/server.ts', 'src/acp-client.ts', 'src/tools/agy-image.ts']);
const violations: string[] = [];
let scanned = 0;

async function scan(file: string) {
  const rel = path.relative(process.cwd(), file).split(path.sep).join('/');
  const text = await readFile(file, 'utf8');
  const quota = rel === 'src/ui/zui-host.ts';
  const lines = text.split(/\r?\n/);
  scanned += 1;
  for (const [i, line] of lines.entries()) {
    const at = rel + ':' + (i + 1);
    if (!(quota && line.trim() === 'response = await fetch(endpoint + UPSTREAM_PATH, {') && /\bfetch\s*\(/.test(line)) violations.push(at + ': fetch() is not allowed in src');
    if (/\baxios\b/.test(line)) violations.push(at + ': axios is not allowed in src');
    if (/\b(refresh_token|access_token|client_secret)\b/i.test(line)) violations.push(at + ': credential/token handling is not allowed in src');
    if (!(quota && line.trim() === "const DEFAULT_ENDPOINT = 'https://open.bigmodel.cn';") && /https:\/\//.test(line)) violations.push(at + ': non-loopback HTTPS endpoint is not allowed in src');
    if (/\b(keychain|device_id|deviceId)\b/i.test(line) || /\bdevice[_ -]?fingerprint\b/i.test(line)) violations.push(at + ': device/credential identity logic is not allowed in src');
    if (/\bspawn\s*\(/.test(line) && !allowSpawn.has(rel)) violations.push(at + ': spawn() is only allowed in the approved CLI bridge files');
    if (/http:\/\//.test(line) && !/http:\/\/127\.0\.0\.1(?::|\/)/.test(line)) violations.push(at + ': only loopback HTTP is allowed in src');
  }
}

async function walk(dir: string) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(file);
    else if (entry.name.endsWith('.ts')) await scan(file);
  }
}

await walk(root);
if (violations.length > 0) {
  console.error('Security audit failed:');
  for (const violation of violations) console.error('- ' + violation);
  process.exit(1);
}
console.log('security audit OK: scanned ' + scanned + ' TypeScript files');
