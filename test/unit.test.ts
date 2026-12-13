import assert from 'node:assert/strict';
import test from 'node:test';
import { Semaphore } from '../dist/concurrency.js';
import { resolveBridgeConfig, normalizeEffort, DEFAULT_POOL_SIZE } from '../dist/config.js';
import {
  buildImageAgentPrompt,
  normalizeAspectRatio,
  parseImageReply,
  sniffImage,
} from '../dist/tools/agy-image.js';
import { stripDelegationGuide, wrapDelegationGuide } from '../dist/guide-marker.js';

test('semaphore enforces the global limit and drains in order', async () => {
  const semaphore = new Semaphore(2);
  const events: string[] = [];
  const releaseA = await semaphore.acquire();
  const releaseB = await semaphore.acquire();
  assert.deepEqual(semaphore.stats, { limit: 2, inUse: 2, queued: 0 });
  const third = semaphore.acquire().then((release) => {
    events.push('third');
    return release;
  });
  await Promise.resolve();
  assert.equal(events.length, 0);
  releaseA();
  const releaseC = await third;
  assert.deepEqual(events, ['third']);
  assert.equal(semaphore.stats.inUse, 2);
  releaseB();
  releaseC();
  assert.equal(semaphore.stats.inUse, 0);
});

test('semaphore rejects a queued waiter on abort', async () => {
  const semaphore = new Semaphore(1);
  const release = await semaphore.acquire();
  const controller = new AbortController();
  const pending = semaphore.acquire(controller.signal);
  controller.abort(new Error('stop'));
  await assert.rejects(pending, /stop/);
  release();
  assert.equal(semaphore.stats.inUse, 0);
});

test('queue pressure, cancellation and expiry never consume a permit', async () => {
  const policy = { queueLimit: 1, queueTimeoutMs: 20 };
  const gate = new Semaphore(1, () => policy);
  const release = await gate.acquire();
  const pending = gate.acquire();
  await assert.rejects(gate.acquire(), /queue full/);
  await assert.rejects(pending, /queue timed out/);
  assert.deepEqual(gate.stats, { limit: 1, inUse: 1, queued: 0 });
  policy.queueLimit = 0;
  await assert.rejects(gate.acquire(), /queue full/);
  policy.queueLimit = 2;
  const controller = new AbortController();
  const aborted = gate.acquire(controller.signal);
  const next = gate.acquire();
  controller.abort(new Error('cancel waiting'));
  await assert.rejects(aborted, /cancel waiting/);
  gate.setLimit(2);
  const finish = await next;
  release();
  finish();
  assert.deepEqual(gate.stats, { limit: 2, inUse: 0, queued: 0 });
});

test('queue bounds and prompt timeout honor explicit zero where supported', () => {
  const defaults = resolveBridgeConfig();
  assert.equal(defaults.queueLimit, 128);
  assert.equal(defaults.queueTimeoutMs, 120000);
  assert.equal(defaults.requestTimeoutMs, 1800000);
  const config = resolveBridgeConfig({ queueLimit: 0, queueTimeoutMs: 0, requestTimeoutMs: 0 });
  assert.equal(config.queueLimit, 0);
  assert.equal(config.queueTimeoutMs, 1);
  assert.equal(config.requestTimeoutMs, 0);
});

test('poolSize resolves to the documented default and stays bounded', () => {
  assert.equal(resolveBridgeConfig({}).poolSize, DEFAULT_POOL_SIZE);
  assert.equal(resolveBridgeConfig({ poolSize: 0 }).poolSize, 1);
  assert.equal(resolveBridgeConfig({ poolSize: 99 }).poolSize, 8);
  assert.equal(normalizeEffort('XHIGH'), 'xhigh');
  assert.equal(normalizeEffort('bogus'), 'medium');
});

test('search override and delegation guide default to on, proxy to direct', () => {
  const cfg = resolveBridgeConfig({});
  assert.equal(cfg.searchOverride, true);
  assert.equal(cfg.delegationGuide, true);
  assert.equal(cfg.readImageAgy, true);
  assert.equal(cfg.registerSubagentTools, true);
  assert.equal(cfg.agyImageTool, true);
  assert.equal(cfg.proxy, undefined);
});

test('image prompt carries verbatim arguments and machine-readable reply lines', () => {
  const prompt = buildImageAgentPrompt({ prompt: 'a red fox', name: 'fox', aspectRatio: '16:9' });
  assert.match(prompt, /"a red fox"/);
  assert.match(prompt, /IMAGE_PATH=/);
  assert.equal(normalizeAspectRatio('16x9'), '16:9');
  assert.equal(normalizeAspectRatio('7:5'), null);
  assert.deepEqual(parseImageReply('IMAGE_PATH=/tmp/a.png'), { path: '/tmp/a.png' });
});

test('delegation guide is wrapped and stripped without touching other prompt text', () => {
  const wrapped = `Persona line\n\n${wrapDelegationGuide('Tool use policy:\n- delegate')}\n\nTail line`;
  assert.equal(stripDelegationGuide(wrapped), 'Persona line\n\nTail line');
  assert.equal(stripDelegationGuide('no guide here'), 'no guide here');
});

test('one catalog cache file per ACP backend', async (t) => {
  const path = await import('node:path');
  const fsp = await import('node:fs');
  const { AgyModelCatalog } = await import('../dist/catalog.js');
  fsp.mkdirSync('.tmp', { recursive: true });
  const dir = fsp.mkdtempSync(path.resolve('.tmp', 'acp-cat-'));
  t.after(() => fsp.rmSync(dir, { recursive: true, force: true }));
  const agy = new AgyModelCatalog({ cacheDir: dir, cacheFile: 'agy.json' });
  agy.update([{ modelId: 'model-a', name: 'Model A' }]);
  const codex = new AgyModelCatalog({ cacheDir: dir, cacheFile: 'codex.json' });
  assert.equal(codex.snapshot, undefined, 'a second backend starts without the first backend models');
  const agyAgain = new AgyModelCatalog({ cacheDir: dir, cacheFile: 'agy.json' });
  assert.deepEqual(
    agyAgain.snapshot?.entries.map((entry) => entry.id),
    ['model-a'],
    'each backend reloads only its own cache',
  );
});

test('withDeadline stops waiting but leaves the handshake running', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { withDeadline } = await import('../dist/adapter.js');
  let finished = false;
  const slow = new Promise<void>((resolve) => setTimeout(() => { finished = true; resolve(); }, 120));
  const deadline = withDeadline(slow, 10);
  t.mock.timers.tick(10);
  await deadline;
  assert.equal(finished, false, 'the pending handshake is not cancelled');
  t.mock.timers.tick(110);
  await slow;
  assert.equal(finished, true);
});

test('Codex is independently configurable and legacy ACP discovery is retired', async () => {
  const { resolveBridgeConfig } = await import('../dist/config.js');
  assert.equal(resolveBridgeConfig({}).codexEnabled, true);
  assert.equal(resolveBridgeConfig({ codexEnabled: false }).codexEnabled, false);
  assert.equal('additionalAcpAgents' in resolveBridgeConfig({ additionalAcpAgents: ['claude'] }), false);
});

test('bracketed effort tiers collapse into one family and preserve an advertised base route', async (t) => {
  const { mkdir, mkdtemp, rm } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { AgyModelCatalog } = await import('../dist/catalog.js');
  await mkdir('.tmp', { recursive: true });
  const dir = await mkdtemp(join(process.cwd(), '.tmp', 'acp-family-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const catalog = new AgyModelCatalog(dir);
  const { entries } = catalog.update([
    { modelId: 'gpt-6.2-sol[low]', name: '6.2 Sol (low)' },
    { modelId: 'gpt-6.2-sol[high]', name: '6.2 Sol (high)' },
    { modelId: 'gpt-6.3-astra[xhigh]', name: '6.3 Astra (xhigh)' },
    { modelId: 'gpt-6.3-astra[ultra]', name: '6.3 Astra (ultra)' },
    { modelId: 'gpt-6.3-astra[persistent]', name: '6.3 Astra (persistent)' },
    { modelId: 'gpt-6.2-sol', name: '6.2 Sol' },
  ]);
  const ids = entries.map((entry) => entry.id);
  assert.deepEqual(ids, ['gpt-6.2-sol', 'gpt-6.3-astra'], 'tiers collapse per family');
  const sol = entries[0];
  assert.ok(sol && entries[1]);
  assert.deepEqual([...sol.effortToRawModelId.keys()], ['low', 'high']);
  assert.equal(catalog.resolveRawModelId(entries[1].id, 'persistent'), 'gpt-6.3-astra[persistent]');
  assert.equal(catalog.resolveRawModelId(sol.id), 'gpt-6.2-sol');
  assert.equal(catalog.resolveRawModelId(sol.id, 'high'), 'gpt-6.2-sol[high]');
  assert.deepEqual([...entries[1].effortToRawModelId.keys()], ['xhigh', 'ultra', 'persistent']);
  const variants = ['x-high', 'x[high]', 'x-low'].map(modelId => ({ modelId, name: modelId }));
  for (const order of [variants, variants.toReversed()]) {
    const snapshot = catalog.update(order);
    assert.deepEqual(snapshot.entries.map(entry => entry.id), ['x', 'x-high']);
    assert.equal(catalog.resolveRawModelId('x', 'high'), 'x[high]');
    assert.equal(catalog.resolveRawModelId('x-high'), 'x-high');
  }
});

test('image sniffing identifies PNG dimensions', () => {
  const png = Buffer.alloc(32);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
  png.writeUInt32BE(1920, 16);
  png.writeUInt32BE(1080, 20);
  const info = sniffImage(png);
  assert.equal(info?.mime, 'image/png');
  assert.equal(info?.width, 1920);
  assert.equal(info?.height, 1080);
});
