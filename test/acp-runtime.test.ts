import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Context } from '@deepseek-ai/cordis';
import SubagentRuntime from '@deepseek-ai/dsh-subagent';
import ToolsService from '@deepseek-ai/dsh-tools';
import { registerAgySubagentTool } from '../dist/tools/subagent-tool.js';
import { LlmRuntime, createAssistantMessage, createToolResultMessage, type GenerateOptions } from '@deepseek-ai/dsh-llm';
import { AgyAcpAdapter, Semaphore, resolveBridgeConfig } from '../dist/core.js';
import { agyDriver } from '../dist/drivers/agy.js';
import { AcpWorkerClient } from '../dist/acp-client.js';
import { AgyModelCatalog } from '../dist/catalog.js';
import { readSessionModels } from '../dist/acp-models.js';
import { ModelDiscovery } from '../dist/model-discovery.js';
import { registerAcpProvider } from '../dist/providers.js';

declare module '@deepseek-ai/dsh-llm/types' {
  interface LlmRequestPurposeMap {
    ephemeral: true;
  }
}

const server = fileURLToPath(new URL('./helpers/acp-agent.ts', import.meta.url));
type Rpc = { method: string; params: {
  sessionId: string; prompt: { text: string }[]; cwd: string; mcpServers: unknown[]; _meta?: unknown;
  configId?: string; value?: string; modelId?: string;
} };
type SessionId = NonNullable<GenerateOptions['sessionId']>;
const session = (id: string) => id as SessionId;
async function setup(t: TestContext, args: string[] = []) {
  await mkdir('.tmp', { recursive: true });
  const dir = await mkdtemp(join(process.cwd(), '.tmp', 'dsh-runtime-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const config = resolveBridgeConfig({
    cacheDir: dir, workingDirectory: dir, providerId: 'fixture', providerName: 'Fixture',
    poolSize: 1, startupTimeoutMs: 2000, requestTimeoutMs: 5000,
  });
  const driver = {
    ...agyDriver, history: undefined, id: 'fixture',
    discoverBinary: () => process.execPath,
    supportsSessionPerProcess: async () => false,
    acpArgv: () => ['--experimental-strip-types', server, ...args],
  };
  return {
    opts: { getConfig: () => config, driver, limiter: new Semaphore(1) },
    calls: async () => (await readFile(join(dir, 'fixture-rpc.jsonl'), 'utf8')).trim().split('\n').map((line): Rpc => JSON.parse(line)),
  };
}

async function waitForPrompts(calls: () => Promise<Rpc[]>, count: number) {
  while ((await calls()).filter(c => c.method === 'session/prompt').length < count) {
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}

const user = (text: string): GenerateOptions['messages'][number] => ({ role: 'user', content: [{ type: 'text', text }] });
const assistant = (text: string, replayState?: unknown) => createAssistantMessage({
  content: [{ type: 'text', text }],
  source: { provider: 'fixture', model: 'large', replayState },
});
async function turn(adapter: AgyAcpAdapter, model: string, messages: GenerateOptions['messages']) {
  const stream = adapter.stream({ provider: 'fixture', model, messages, sessionId: session('chat') });
  const chunks = await Array.fromAsync(stream);
  assert.equal(chunks.filter((c) => c.type === 'text-delta').map((c) => c.text).join(''), 'fixture reply');
  const finish = chunks.at(-1);
  assert.ok(finish?.type === 'finish');
  return finish.replayState;
}

test('a late catalog updates the DSH menu once and subsequent reads leave the registry quiet', async (t) => {
  const { opts, calls } = await setup(t, ['--slow']);
  const ctx = new Context();
  const llm = ctx.plugin(LlmRuntime);
  t.after(() => llm.dispose());
  let topologyChanges = 0;
  ctx.on('llm/adapters-updated', () => { topologyChanges++; });
  const loaded = Promise.withResolvers<string>();
  let publications = 0;
  ctx.on('llm/models-updated', (provider) => { publications++; loaded.resolve(provider); });
  const provider = ctx.plugin({ inject: ['llm'], apply(scope) { registerAcpProvider(scope, opts); } });
  t.after(() => provider.dispose());
  await new Promise((resolve) => setImmediate(resolve));
  const registered = topologyChanges;
  assert.ok(registered > 0);
  const results = await Promise.all([ctx.llm.listModels('fixture'), ctx.llm.listModels('fixture')]);
  assert.deepEqual(results, [[], []]);
  assert.equal(await loaded.promise, 'fixture');
  for (let i = 0; i < 5; i++) {
    assert.deepEqual((await ctx.llm.listModels('fixture')).map((m) => m.id), ['small', 'large']);
  }
  assert.equal(topologyChanges, registered);
  assert.equal(publications, 1);
  assert.equal((await calls()).filter((rpc) => rpc.method === 'session/new').length, 1);
});

test('a generic backend replays cold history in order, then continues the same warm session', async (t) => {
  const { opts, calls } = await setup(t);
  const adapter = new AgyAcpAdapter(opts);
  t.after(() => adapter.dispose());
  const history = [user('first question'), assistant('first answer'), user('next question')];
  const replay = await turn(adapter, 'large', history);
  await turn(adapter, 'large', [...history, assistant('fixture reply', replay), user('last question')]);
  const rpc = await calls();
  const prompts = rpc.filter((c) => c.method === 'session/prompt').map((c) => c.params);
  assert.equal(prompts[0]!.sessionId, prompts[1]!.sessionId);
  assert.match(prompts[0]!.prompt.map((p) => p.text).join('\n'), /first question[\s\S]*first answer[\s\S]*next question/);
  assert.equal(prompts[1]!.prompt.map((p) => p.text).join('\n'), 'last question');
  assert.deepEqual(rpc.filter((c) => c.method === 'session/set_config_option').map((c) => c.params.value), ['large']);
  assert.ok(rpc.filter((c) => c.method === 'session/new').every((c) => !c.params._meta && c.params.mcpServers.length === 0));
});

test('ephemeral requests and forks cannot append to the main session, and edits force replay', async (t) => {
  const { opts, calls } = await setup(t);
  const adapter = new AgyAcpAdapter(opts);
  t.after(() => adapter.dispose());
  const replay = await turn(adapter, 'small', [user('original')]);
  const history = [user('original'), assistant('fixture reply', replay)];
  for (const request of [{ sessionId: session('chat'), purpose: 'ephemeral' as const }, { sessionId: session('fork') }]) {
    await Array.fromAsync(adapter.stream({
      provider: 'fixture', model: 'small', ...request, messages: [...history, user('side')],
    }));
  }
  await turn(adapter, 'small', [...history, user('continue')]);
  await turn(adapter, 'small', [user('edited'), history[1]!, user('retry')]);
  const rpc = await calls();
  const prompts = rpc.filter(c => c.method === 'session/prompt').map(c => c.params);
  const ids = prompts.map(p => p.sessionId);
  const edited = prompts.at(-1)!.prompt.map(p => p.text).join('\n');
  assert.match(edited, /edited/);
  assert.doesNotMatch(edited, /original/);
  assert.equal(ids.length, 5);
  assert.equal(ids[0], ids[3]);
  assert.equal(new Set(ids).size, 4);
  assert.ok(!rpc.some(c => c.method === 'session/load'));
});

test('a crashed prompt fails once and the next turn gets a fresh process', async (t) => {
  const { opts, calls } = await setup(t, ['--crash-once']);
  const adapter = new AgyAcpAdapter(opts);
  t.after(() => adapter.dispose());
  await assert.rejects(turn(adapter, 'small', [user('first')]), /exited unexpectedly/);
  await turn(adapter, 'small', [user('next')]);
  const rpc = await calls();
  for (const method of ['initialize', 'session/prompt']) assert.equal(rpc.filter(c => c.method === method).length, 2);
});

test('timed out and aborted prompts each cancel once before closing the session', { timeout: 5000 }, async (t) => {
  const { opts, calls } = await setup(t, ['--hold']);
  const adapter = new AgyAcpAdapter(opts);
  t.after(() => adapter.dispose());
  const timeout = { prompt: 'timeout', timeoutMs: 25 };
  await assert.rejects(adapter.pool.runText(timeout), /timed out/);
  const ctrl = new AbortController();
  const active = Array.fromAsync(adapter.stream({
    provider: 'fixture', model: 'small', sessionId: session('chat'), messages: [user('stop')], signal: ctrl.signal,
  }));
  await waitForPrompts(calls, 2);
  ctrl.abort(new Error('stop'));
  await assert.rejects(active, /stop/);
  const rpc = await calls();
  for (const { params } of rpc.filter(c => c.method === 'session/prompt')) {
    assert.deepEqual(rpc.filter(c => c.params.sessionId === params.sessionId).map(c => c.method).slice(-3),
      ['session/prompt', 'session/cancel', 'session/close']);
  }
  assert.equal(adapter.limiter.stats.inUse, 0);
});

test('an ACP peer without model controls can stream on its default route', async (t) => {
  const { opts, calls } = await setup(t, ['--fixed']);
  const adapter = new AgyAcpAdapter(opts);
  t.after(() => adapter.dispose());
  assert.deepEqual((await adapter.listModels('fixture')).map((m) => m.id), ['default']);
  await turn(adapter, 'default', [user('test')]);
  assert.ok(!(await calls()).some((c) => c.method.startsWith('session/set_')));
});

test('a stale worker spawn recycles the master and retries once', async (t) => {
  const { opts, calls } = await setup(t, ['--stale-worker']);
  const adapter = new AgyAcpAdapter(opts);
  t.after(() => adapter.dispose());
  await turn(adapter, 'large', [user('hello')]);
  assert.equal((await calls()).filter((c) => c.method === 'initialize').length, 2);
});

test('a stale worker hit on the turn path swaps the master and keeps streaming', async (t) => {
  const { opts, calls } = await setup(t, ['--stale-worker=2']);
  const adapter = new AgyAcpAdapter(opts);
  t.after(() => adapter.dispose());
  await turn(adapter, 'large', [user('hello')]);
  const rpc = await calls();
  assert.equal(rpc.filter((c) => c.method === 'initialize').length, 2);
  assert.equal(rpc.filter((c) => c.method === 'session/new').length, 3);
});

test('mixed model controls retain every route across new and loaded sessions', async (t) => {
  const { opts, calls } = await setup(t, ['--mixed']);
  const client = new AcpWorkerClient({
    agyPath: process.execPath, driver: opts.driver, cwd: opts.getConfig().workingDirectory, startupTimeoutMs: 2000,
  });
  t.after(() => client.dispose());
  const created = await client.createSession({});
  const active = client.prompt(created.sessionId, [{ type: 'text', text: 'one' }]);
  await assert.rejects(client.prompt(created.sessionId, []), /active prompt/);
  await active;
  assert.deepEqual(created.availableModels.map((model) => model.modelId), ['small', 'legacy', 'large']);
  await client.loadSession({ sessionId: 'restored' });
  for (const sessionId of [created.sessionId, 'restored']) {
    for (const model of ['large', 'legacy', 'small']) await client.setModel(sessionId, model);
    assert.deepEqual((await calls()).filter((rpc) => rpc.method.startsWith('session/set_') && rpc.params.sessionId === sessionId)
      .map(({ method, params }) => [method, params.configId, params.value ?? params.modelId]), [
      ['session/set_config_option', 'model-picker', 'large'],
      ['session/set_model', undefined, 'legacy'],
      ['session/set_model', undefined, 'small'],
    ]);
  }
});

test('a disk catalog is immediately visible and replaced by one live discovery', { timeout: 5000 }, async (t) => {
  const { opts, calls } = await setup(t, ['--slow']);
  const cacheDir = opts.getConfig().cacheDir;
  new AgyModelCatalog(cacheDir).update([{ modelId: 'removed', name: 'Removed' }]);
  const loaded = Promise.withResolvers<void>();
  const adapter = new AgyAcpAdapter({ ...opts, onCatalogLoaded: loaded.resolve });
  t.after(() => adapter.dispose());
  const list = async () => (await adapter.listModels('fixture')).map((model) => model.id);
  assert.deepEqual(await Promise.all([list(), list()]), [['removed'], ['removed']]);
  await loaded.promise;
  assert.deepEqual(await list(), ['small', 'large']);
  assert.equal((await calls()).filter(({ method }) => method === 'session/new').length, 1);
});

test('an empty live catalog removes stale models and preserves the discovery error', { timeout: 5000 }, async (t) => {
  const { opts, calls } = await setup(t, ['--empty']);
  const cacheDir = opts.getConfig().cacheDir;
  new AgyModelCatalog(cacheDir).update([{ modelId: 'removed', name: 'Removed' }], { name: 'Pro' });
  const failed = Promise.withResolvers<void>();
  const errors: (string | undefined)[] = [];
  const adapter = new AgyAcpAdapter({ ...opts, onCatalogError(error) {
    errors.push(error);
    failed.resolve();
  } });
  t.after(() => adapter.dispose());
  assert.deepEqual((await adapter.listModels('fixture')).map(({ id }) => id), ['removed']);
  await failed.promise;
  assert.equal(adapter.catalog.tier, undefined);
  await adapter.resolveModel('fixture', 'removed');
  await adapter.resolveModel('fixture', 'removed');
  await assert.rejects(adapter.runText({ prompt: 'test' }), /fixture returned no models/);
  await assert.rejects(turn(adapter, 'small', [user('test')]), /fixture returned no models/);
  assert.deepEqual(await adapter.listModels('fixture'), []);
  assert.deepEqual(errors, ['fixture returned no models']);
  assert.equal(new AgyModelCatalog(cacheDir).defaultModelId(), undefined);
  assert.equal((await calls()).filter(({ method }) => method === 'session/new').length, 1);
});

test('expiry, backoff and recovery run automatically and stop on disposal', async (t) => {
  const { opts } = await setup(t);
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 100 });
  const catalog = new AgyModelCatalog(opts.getConfig().cacheDir);
  const errors: (string | undefined)[] = [];
  let probes = 0;
  let changes = 0;
  const discovery = new ModelDiscovery(catalog, 'fixture', {
    onCatalogLoaded() { changes++; },
    onCatalogError(error) { errors.push(error); },
  }, async publish => {
    probes++;
    if (probes === 2 || probes === 3) throw new Error('offline');
    const modelId = probes === 1 ? 'old' : 'new';
    publish([{ modelId, name: modelId }], undefined, false);
  });
  t.after(() => discovery.dispose());
  const advance = async (ms: number) => {
    t.mock.timers.tick(ms);
    await new Promise(resolve => setImmediate(resolve));
  };
  await discovery.ensure();
  await advance(300_000);
  assert.equal(catalog.defaultModelId(), 'old');
  assert.equal(probes, 2);
  await advance(14_999);
  await discovery.refresh();
  assert.equal(probes, 2);
  await advance(1);
  assert.equal(probes, 3);
  await advance(29_999);
  assert.equal(probes, 3);
  await advance(1);
  assert.equal(catalog.defaultModelId(), 'new');
  assert.deepEqual(errors, ['offline', 'offline', undefined]);
  await advance(300_000);
  assert.equal(changes, 2);
  assert.equal(probes, 5);
  discovery.dispose();
  await advance(600_000);
  assert.equal(probes, 5);
});

test('newer catalog notifications win over pending discovery', async (t) => {
  const { opts } = await setup(t);
  const catalog = new AgyModelCatalog(opts.getConfig().cacheDir);
  const ready = Promise.withResolvers<void>();
  const discovery = new ModelDiscovery(catalog, 'fixture', {}, async publish => {
    await ready.promise;
    publish([{ modelId: 'old', name: 'Old' }], { name: 'Pro' }, false);
  });
  t.after(() => discovery.dispose());
  const pending = discovery.ensure();
  discovery.publish([{ modelId: 'new', name: 'New' }], undefined, true);
  ready.resolve();
  await pending;
  assert.equal(catalog.defaultModelId(), 'new');
  assert.equal(catalog.tier, undefined);
  assert.deepEqual(catalog.toResolvedModelInfo('fixture', 'new').inputModalities, ['text', 'image']);
});

test('live config changes refresh the menu and route the next warm turn', async (t) => {
  const { opts, calls } = await setup(t, ['--dynamic']);
  let changes = 0;
  const adapter = new AgyAcpAdapter({ ...opts, onCatalogLoaded() { changes++; } });
  t.after(() => adapter.dispose());
  const first = user('first');
  const replay = await turn(adapter, 'large', [first]);
  const models = await adapter.listModels('fixture');
  assert.deepEqual(models.map(m => m.id), ['small', 'new']);
  assert.deepEqual(models[0]!.inputModalities, ['text']);
  assert.deepEqual((await adapter.resolveModel('fixture', 'new')).inputModalities, ['text']);
  await turn(adapter, 'new', [first, assistant('fixture reply', replay), user('next')]);
  const rpc = await calls();
  assert.deepEqual(rpc.filter(c => c.method === 'session/set_config_option').map(c => c.params.configId),
    ['model-picker', 'replacement']);
  assert.equal(rpc.filter(c => c.method === 'session/new').length, 2);
  assert.equal(changes, 2);
});

test('config updates in the session/new reply buffer reach the first turn', async (t) => {
  const { opts, calls } = await setup(t, ['--dynamic', '--coalesced']);
  const adapter = new AgyAcpAdapter(opts);
  t.after(() => adapter.dispose());
  assert.deepEqual((await adapter.listModels('fixture')).map(m => m.id), ['small', 'new']);
  await turn(adapter, 'new', [user('first')]);
  assert.equal((await calls()).find(c => c.method === 'session/set_config_option')!.params.configId, 'replacement');
});

test('a withdrawn model is rejected before a warm prompt is sent', async (t) => {
  const { opts, calls } = await setup(t, ['--dynamic']);
  const adapter = new AgyAcpAdapter(opts);
  t.after(() => adapter.dispose());
  const first = user('first');
  const replay = await turn(adapter, 'large', [first]);
  await assert.rejects(turn(adapter, 'large', [first, assistant('fixture reply', replay), user('next')]),
    /unavailable on Fixture/);
  assert.equal((await calls()).filter(c => c.method === 'session/prompt').length, 1);
});

test('loaded sessions accept idle config changes without a prompt', { timeout: 3000 }, async (t) => {
  const { opts, calls } = await setup(t, ['--dynamic']);
  const updated = Promise.withResolvers<void>();
  const client = new AcpWorkerClient({
    agyPath: process.execPath, driver: opts.driver, cwd: opts.getConfig().workingDirectory, startupTimeoutMs: 2000,
    onConfigModels(models) {
      if (models.some(model => model.modelId === 'new')) updated.resolve();
    },
  });
  t.after(() => client.dispose());
  await client.loadSession({ sessionId: 'loaded' });
  await updated.promise;
  await client.setModel('loaded', 'new');
  const rpc = await calls();
  assert.equal(rpc.at(-1)!.params.configId, 'replacement');
});

test('auxiliary turns use the new session catalog and negotiated image support', async (t) => {
  const { opts, calls } = await setup(t, ['--rotate', '--image']);
  const adapter = new AgyAcpAdapter(opts);
  t.after(() => adapter.dispose());
  const initial = await adapter.listModels('fixture');
  assert.deepEqual(initial[0]!.inputModalities, ['text', 'image']);
  assert.equal(await adapter.runText({ prompt: 'test' }), 'fixture reply');
  assert.equal(adapter.defaultModelId(), 'new');
  assert.deepEqual((await adapter.resolveModel('fixture', 'new')).inputModalities, ['text', 'image']);
  await assert.rejects(adapter.runText({ prompt: 'test', model: 'removed' }), /unavailable on Fixture/);
  const rpc = await calls();
  assert.equal(rpc.filter(c => c.method === 'session/close').length, 3);
  assert.equal(rpc.filter(c => c.method === 'session/prompt').length, 1);
});

test('aborting queued turns frees both queues and disposal permits a clean restart', { timeout: 5000 }, async (t) => {
  const { opts, calls } = await setup(t, ['--hold']);
  const adapter = new AgyAcpAdapter(opts);
  t.after(() => adapter.dispose());
  const active = turn(adapter, 'small', [user('first')]);
  while (!adapter.limiter.stats.inUse) await new Promise(resolve => setTimeout(resolve, 5));
  const ctrl = new AbortController();
  const requests = ['chat', 'other'].map(sessionId => Array.fromAsync(adapter.stream({
    provider: 'fixture', model: 'small', sessionId: session(sessionId), messages: [user('cancel')], signal: ctrl.signal,
  })));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(adapter.limiter.stats.queued, 1);
  ctrl.abort(new Error('cancelled'));
  await Promise.all(requests.map(p => assert.rejects(p, /cancelled/)));
  assert.equal(adapter.limiter.stats.queued, 0);
  await active;
  await adapter.dispose();
  assert.equal(adapter.limiter.stats.inUse, 0);
  await turn(adapter, 'small', [user('restart')]);
  const rpc = await calls();
  assert.equal(rpc.filter(c => c.method === 'initialize').length, 2);
  assert.equal(rpc.filter(c => c.method === 'session/prompt').length, 2);
});

test('a separate thought level recovers the exact advertised ACP variant', () => {
  const result = readSessionModels({
    models: { availableModels: [{ modelId: 'x[high]', name: 'X (high)' }] },
    configOptions: [
      { type: 'select', category: 'model', id: 'model', currentValue: 'x', options: [{ value: 'x', name: 'X' }] },
      { type: 'select', category: 'thought_level', id: 'effort', currentValue: 'high' },
    ],
  }, 'fixture');
  assert.equal(result.currentModelId, 'x[high]');
  assert.deepEqual(result.availableModels.map(m => m.modelId), ['x[high]', 'x']);
});

test('teardown interrupts active work, aborts queued work and suppresses late publication', { timeout: 5000 }, async (t) => {
  const { opts, calls } = await setup(t, ['--hold']);
  let publications = 0;
  const adapter = new AgyAcpAdapter({ ...opts, onCatalogLoaded() { publications++; } });
  t.after(() => adapter.dispose());
  await adapter.listModels('fixture');
  const active = Array.fromAsync(adapter.stream({
    provider: 'fixture', model: 'small', sessionId: session('busy'), messages: [user('first')],
  }));
  await waitForPrompts(calls, 1);
  const queued = adapter.runText({ prompt: 'queued' });
  const settled = Promise.allSettled([active, queued]);
  await adapter.dispose();
  assert.deepEqual((await settled).map(r => r.status), ['rejected', 'rejected']);
  assert.deepEqual(adapter.limiter.stats, { limit: 1, inUse: 0, queued: 0 });
  assert.equal(publications, 1);
  assert.equal((await calls()).filter(c => c.method === 'session/prompt').length, 1);
});

async function handoffFixture(t: TestContext, timeout = 5000) {
  const { opts, calls } = await setup(t);
  opts.getConfig().requestTimeoutMs = timeout;
  opts.getConfig().queueLimit = 0;
  opts.limiter = new Semaphore(1, opts.getConfig);
  const adapter = new AgyAcpAdapter(opts);
  t.after(() => adapter.dispose());
  const messages: GenerateOptions['messages'] = [user('lookup')];
  const stream = () => Array.fromAsync(adapter.stream({
    provider: 'fixture', model: 'small', messages, sessionId: session('chat'),
    tools: [{ name: 'lookup', description: 'Look up a value', parameters: { type: 'object' } }],
  }));
  const handoff = async () => {
    const chunks = await stream();
    const finish = chunks.at(-1);
    assert.ok(finish?.type === 'finish');
    assert.equal(finish.reason.kind, 'tool-calls');
    const end = chunks.find(chunk => chunk.type === 'block-end' && chunk.block.type === 'tool-call');
    assert.ok(end?.type === 'block-end' && end.block.type === 'tool-call');
    const { block } = end;
    messages.push({ ...assistant('', finish.replayState), content: [block] });
    messages.push(createToolResultMessage({ callId: block.id, isError: false, content: [{ type: 'text', text: 'ok' }] }));
  };
  return { adapter, calls, stream, handoff };
}

test('a suspended MCP timeout cancels once and fails the continuation without a second prompt', { timeout: 5000 }, async t => {
  const { adapter, calls, handoff, stream } = await handoffFixture(t, 500);
  await handoff();
  while (!(await calls()).some(call => call.method === 'session/cancel')) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  await assert.rejects(stream(), /timed out/);
  const methods = (await calls()).map(call => call.method);
  assert.equal(methods.filter(name => name === 'session/prompt').length, 1);
  assert.equal(methods.filter(name => name === 'session/cancel').length, 1);
  assert.equal(adapter.limiter.stats.inUse, 0);
});

test('a single ACP prompt survives repeated MCP handoffs with one shared slot', { timeout: 5000 }, async (t) => {
  const { adapter, calls, stream, handoff } = await handoffFixture(t);
  for (let i = 0; i < 3; i++) {
    await handoff();
    const release = await adapter.limiter.acquire();
    try {
      await assert.rejects(stream(), /queue full/);
    } finally {
      release();
    }
    assert.equal(adapter.limiter.stats.inUse, 0);
    assert.equal(await adapter.runText({ prompt: 'nested' }), 'fixture reply');

  }
  const reply = await stream();
  assert.equal(reply.find(chunk => chunk.type === 'text-delta')?.text, 'fixture reply');
  assert.equal((await calls()).filter(c => c.method === 'session/prompt').length, 4);
});

async function subagentHost(t: TestContext) {
  const { opts, calls } = await setup(t);
  const agent = { id: 'parent', session: { header: {} } };
  const ctx = new Context();
  t.after(() => ctx.fiber.dispose());
  ctx.provide('agents', { get: (id: string) => id === agent.id ? agent : undefined });
  ctx.provide('workingDirectory', { ensure: () => opts.getConfig().workingDirectory });
  ctx.provide('sessionProjections', { register: () => ({ stateOf: () => ({}) }) });
  ctx.provide('systemPrompt', { tools() {} });
  await ctx.plugin(SubagentRuntime);
  await ctx.plugin(ToolsService);
  let registry: Parameters<ToolsService['include']>[0];
  ctx.tools.setRoot?.({
    register: () => assert.fail(),
    include(source) { registry = source; return () => {}; },
    get(name) { return registry.get(name); },
    getAll() { return registry.getAll(); },
  });
  return { ctx };
}

test('bridge cards receive only the run or child identifier and delivery kind', async t => {
  const { ctx } = await subagentHost(t);
  const dispose = registerAgySubagentTool(ctx, { toolName: 'subagent_agy_ui', providerId: 'agy', defaultModel: () => 'test' });
  assert.ok(dispose);
  t.after(dispose);
  const project = ctx.tools.get('subagent_agy_ui')?.output?.presentationMeta;
  assert.ok(project);
  const background = { kind: 'continuable', subagentId: 'child' };
  const foreground = { kind: 'foreground', runId: 'run' };
  assert.deepEqual(project({}, background), background);
  assert.deepEqual(project({}, { ...foreground, output: ['private'] }), foreground);
});
