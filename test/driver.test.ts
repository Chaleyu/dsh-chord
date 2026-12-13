import assert from 'node:assert/strict';
import test from 'node:test';
import { AgyModelCatalog } from '../dist/catalog.js';
import { agyDriver } from '../dist/drivers/agy.js';


const AUTH_KEYS = ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'AGY_ADC_AUTH', 'DSH_AGY_LOCAL_KEY'];
const PROXY_KEYS = ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'https_proxy', 'http_proxy', 'all_proxy'];

test('agy driver strips ambient API keys and is direct by default', () => {
  const base: NodeJS.ProcessEnv = { PATH: '/usr/bin', KEEP: 'yes' };
  for (const key of AUTH_KEYS) base[key] = 'value-' + key;
  for (const key of PROXY_KEYS) base[key] = 'http://ambient:1';

  const direct = agyDriver.sanitizeEnv(base);
  assert.equal(direct.PATH, '/usr/bin');
  assert.equal(direct.KEEP, 'yes');
  for (const key of [...AUTH_KEYS, ...PROXY_KEYS]) {
    assert.equal(direct[key], undefined, key + ' must be stripped');
  }
  assert.equal(base.GEMINI_API_KEY, 'value-GEMINI_API_KEY', 'input snapshot is not mutated');
});

test('agy driver exports the configured proxy in both cases', () => {
  const env = agyDriver.sanitizeEnv({ GEMINI_API_KEY: 'x' }, 'http://127.0.0.1:7890');
  for (const key of PROXY_KEYS) assert.equal(env[key], 'http://127.0.0.1:7890');
  assert.equal(env.GEMINI_API_KEY, undefined);
});

test('agy driver maps auth, quota and policy banners to stable codes', () => {
  const auth = agyDriver.classifyInBandError(
    '⚠ API error (attempt 1): UNAUTHENTICATED (code 401): Request had invalid authentication credentials.',
  );
  assert.equal(auth?.code, 'INVALID_CREDENTIAL');
  assert.match(auth.message, /Antigravity upstream authentication error: UNAUTHENTICATED \(code 401\)/);
  assert.match(auth.message, /run 'agy login' to refresh credentials/);

  const quota = agyDriver.classifyInBandError(
    '⚠ API error (attempt 1): RESOURCE_EXHAUSTED (code 429): Resource has been exhausted.',
  );
  assert.equal(quota?.code, 'QUOTA');
  assert.match(quota.message, /quota\/policy rejection/);

  const policy = agyDriver.classifyInBandError(
    '⚠ PERMISSION_DENIED (code 403): The caller does not have permission.',
  );
  assert.equal(policy?.code, 'QUOTA');

  const args = agyDriver.classifyInBandError('⚠ INVALID_ARGUMENT (code 400): bad request');
  assert.equal(args?.code, 'INVALID_ARGS');

  assert.equal(agyDriver.classifyInBandError('ordinary stream text'), undefined);
});

test('agy driver recognizes only the standalone interruption notice', () => {
  assert.equal(
    agyDriver.isInterruptedNotice(
      '⚠ The stream was interrupted. Please continue the task you were working on.',
    ),
    true,
  );
  assert.equal(
    agyDriver.isInterruptedNotice(
      '⚠ The stream was interrupted. Please continue the task you were working on.\nmore',
    ),
    false,
  );
  assert.equal(agyDriver.isInterruptedNotice('normal text'), false);
});

test('agy driver pins the ACP argv and per-session opt-in', () => {
  assert.deepEqual(agyDriver.acpArgv(), ['acp', '--stdio']);
  assert.deepEqual(agyDriver.acpArgv(['--process-per-session']), [
    'acp',
    '--stdio',
    '--process-per-session',
  ]);
  assert.deepEqual(agyDriver.sessionProcessArgs(true), ['--process-per-session']);
  assert.deepEqual(agyDriver.sessionProcessArgs(false), []);
});

test('agy driver reports a missing configured binary verbatim', () => {
  assert.throws(
    () => agyDriver.discoverBinary('/nonexistent/agy-for-test'),
    /dsh-chord: configured Antigravity CLI binary was not found or is not executable: \/nonexistent\/agy-for-test/,
  );
});

test('agy driver groups models and keeps an empty catalog empty', () => {
  assert.deepEqual(agyDriver.listModels([]), []);
  const entries = agyDriver.listModels([{ modelId: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' }]);
  assert.equal(entries.length, 1);
  assert.ok(entries[0]);
  assert.equal(entries[0].id, 'claude-sonnet-5-5');
  assert.equal(entries[0].contextWindow, 200_000);

  assert.equal(new AgyModelCatalog({ cacheDir: '/tmp/dsh-driver-test' }).defaultModelId(), undefined);
});

test('agy driver normalizes the ACP capability handshake', () => {
  assert.deepEqual(
    agyDriver.capabilities({
      protocolVersion: 1,
      image: true,
      loadSession: true,
      systemPromptAppend: false,
    }),
    { protocolVersion: 1, image: true, loadSession: true, systemPromptAppend: false },
  );
});
