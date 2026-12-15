import { hostApproval, hostPermission, decideApproval, type Approval, type Permission } from '../dist/codex/approval.js';
import { symlink, chmod, copyFile, mkdir, mkdtemp, readFile, rename, rm, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment';
import { Context, Service } from '@deepseek-ai/cordis';
import { createToolResultMessage, createAssistantMessage, LlmRuntime, type GenerateOptions } from '@deepseek-ai/dsh-llm';
import { CodexAdapter, registerCodex } from '../dist/codex/provider.js';
import { resolveBridgeConfig, Semaphore } from '../dist/core.js';

const provider = 'codex-native';
const model = 'large';
const sessionId = 'session' as NonNullable<GenerateOptions['sessionId']>;
const user = (text: string) => ({ role: 'user' as const, content: [{ type: 'text' as const, text }] });
const assistant = createAssistantMessage({ content: [{ type: 'text', text: 'hello' }], source: { provider, model } });
const history = [user('question'), assistant, user('next')];

async function runTurn(adapter: CodexAdapter, messages: GenerateOptions['messages'], overrides: Partial<GenerateOptions> = {}) {
  const events = await Array.fromAsync(adapter.stream({ provider, model, sessionId, messages, ...overrides }));
  assert.deepEqual(events.map(event => event.type), ['block-start', 'text-delta', 'block-end', 'finish']);
  const end = events.at(-1);
  assert.ok(end?.type === 'finish');
  return (end.replayState?.response as { threadId: string }).threadId;
}

async function setup(t: TestContext, codexPersistThreads?: boolean) {
  await mkdir('.tmp', { recursive: true });
  const dir = await mkdtemp(join(process.cwd(), '.tmp', 'codex-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const binary = join(dir, 'codex.ts');
  await copyFile(new URL('./helpers/codex-server.ts', import.meta.url), binary);
  await chmod(binary, 0o755);
  const config = resolveBridgeConfig({ cacheDir: dir, workingDirectory: dir, codexPath: binary, codexPersistThreads, requestTimeoutMs: 8000 });
  const settings = () => config;
  const limiter = new Semaphore(1);
  const open = (ask?: Approval, permission?: () => Promise<Permission>) => new CodexAdapter(binary, settings, limiter, async () => dir, () => ask, permission);
  const run = async (messages: GenerateOptions['messages'], overrides: Partial<GenerateOptions> = {}) => {
    const adapter = open();
    try { return await runTurn(adapter, messages, overrides); }
    finally { adapter.dispose(); }
  };
  const calls = async () => (await readFile(join(dir, 'calls.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  return { dir, settings, limiter, open, run, calls };
}

async function register(t: TestContext) {
  const { settings, limiter } = await setup(t);
  const ctx = new Context();
  const llm = ctx.plugin(LlmRuntime);
  t.after(() => llm.dispose());
  const handle = ctx.plugin({ inject: ['llm'], apply(scope) { registerCodex(scope, settings, limiter); } });
  t.after(() => handle.dispose());
  await new Promise(resolve => setImmediate(resolve));
  return { ctx, settings, limiter };
}

test('native Codex registers in the DSH model menu with paginated models and reasoning efforts', async t => {
  const { ctx, settings } = await register(t);
  assert.deepEqual((await ctx.llm.listModels(provider)).map(item => item.id), ['small', 'large', 'unknown']);
  const capacity = async (id: string) => (await ctx.llm.resolveModelInfo(provider, id)).context?.contextWindow;
  assert.equal(await capacity('small'), 258400);
  assert.equal(await capacity('unknown'), undefined);
  assert.equal(await capacity('large'), 475000);
  settings().maxContextWindow = 300000;
  assert.equal(await capacity('large'), 300000);
  settings().maxContextWindow = 0;
  assert.equal(await capacity('large'), 475000);
  const resolved = await ctx.llm.resolveCallConfig({ provider, model });
  assert.equal(resolved.model, model);
});

test('Codex reuses private threads by default and rebuilds from DSH history after eviction or restart', async t => {
  const { open, calls, settings, run, dir } = await setup(t);
  settings().poolSize = 1;
  const adapter = open();
  t.after(() => adapter.dispose());
  const turn = runTurn.bind(null, adapter);
  const controller = new AbortController();
  await turn([history[0]!], { signal: controller.signal });
  controller.abort();
  await turn([user('side')], { purpose: 'ephemeral', system: 'Classify only.' });
  await turn(history);
  await turn([user('other')], { sessionId: 'other' as typeof sessionId });
  await turn([...history, assistant, user('third')]);
  adapter.interrupt(sessionId);
  await turn([...history, assistant, user('third'), assistant, user('fourth')]);
  adapter.dispose();
  await run(history);
  const rpc = await calls();
  const turns = rpc.filter(c => c.method === 'turn/start');
  const side = rpc.filter(c => c.method === 'thread/start')[1].params;
  assert.equal(side.developerInstructions, 'Classify only.');
  assert.equal(side.sandbox, 'read-only');
  assert.equal(side.approvalPolicy, 'never');
  assert.equal(turns.length, 7);
  assert.equal(new Set(turns.map(c => c.params.threadId)).size, 6);
  assert.equal(turns[0].params.threadId, turns[2].params.threadId);
  assert.equal(turns[2].params.input[0].text, 'next');
  for (const i of [4, 5, 6]) assert.match(turns[i].params.input[0].text, /question.*hello.*next/s);
  assert.ok(rpc.filter(c => c.method === 'thread/start').every(c => c.params.ephemeral === true));
  await assert.rejects(readFile(join(dir, 'dsh-chord', 'codex')), { code: 'ENOENT' });
});

test('new Codex processes resume only the matching DSH history and pass the selected model and effort', async t => {
  const { run, calls } = await setup(t, true);
  const thread = await run([user('question')]);
  assert.equal(await run(history, { reasoningEffort: 'high' as GenerateOptions['reasoningEffort'] }), thread);
  const rpc = await calls();
  assert.deepEqual(rpc.map(row => row.method), ['thread/start', 'turn/start', 'thread/resume', 'thread/turns/list', 'turn/start']);
  assert.equal(rpc[0].params.ephemeral, false);
  assert.equal(rpc[0].params.sandbox, 'read-only');
  assert.equal(rpc[4].params.input[0].text, 'next');
  assert.equal(rpc[4].params.effort, 'high');
  assert.equal(rpc[4].params.model, model);
});

test('edited history, forks and ephemeral prompts do not append to a saved Codex thread', async t => {
  const { run, calls } = await setup(t, true);
  const thread = await run([user('question')]);
  assert.notEqual(await run(history, { sessionId: 'other' as typeof sessionId }), thread);
  assert.notEqual(await run(history, { purpose: 'ephemeral' }), thread);
  assert.notEqual(await run([user('edited'), assistant, user('next')]), thread);
  const rpc = await calls();
  assert.equal(rpc.filter(item => item.method === 'thread/resume').length, 0);
  assert.equal(rpc[4].params.ephemeral, true);
  assert.match(rpc.at(-1).params.input[0].text, /edited.*hello.*next/s);
});

test('Codex interrupted or failed turns release slots and do not advance saved history', async t => {
  const { run, open, limiter, calls } = await setup(t, true);
  const controller = new AbortController();
  const adapter = open();
  const stream = adapter.stream({ provider, model, sessionId, messages: [user('wait')], signal: controller.signal });
  await stream.next();
  controller.abort();
  await assert.rejects(Array.fromAsync(stream), /abort/i);
  adapter.dispose();
  await assert.rejects(run([user('fail')]), /failed/);
  await assert.rejects(run([user('overflow')]), { code: 'CONTEXT_WINDOW_EXCEEDED' });
  await run([user('question')]);
  assert.equal(limiter.stats.inUse, 0);
  const rpc = await calls();
  assert.ok(rpc.some(row => row.method === 'turn/interrupt'));
  assert.ok(!rpc.some(row => row.method === 'thread/resume'));
});

test('DSH receives Codex timeouts without automatically replaying the request', async t => {
  const { ctx, settings, limiter } = await register(t);
  const policy = ctx.llm.providerRetryPolicy(provider);
  assert.ok(policy.mode === 'normal' && !policy.retryableCodes.includes('TIMEOUT'));
  settings().requestTimeoutMs = 250;
  const events = await Array.fromAsync(ctx.llm.stream({ provider, model, sessionId, messages: [user('wait')] }));
  const end = events.at(-1);
  assert.ok(end?.type === 'finish' && end.reason.kind === 'error');
  assert.equal(end.reason.failure.code, 'TIMEOUT');
  assert.match(end.reason.failure.message, /250 ms/);
  assert.equal(limiter.stats.inUse, 0);
  settings().requestTimeoutMs = 0;
  const retry = await Array.fromAsync(ctx.llm.stream({ provider, model, sessionId, messages: [user('retry')] }));
  const success = retry.at(-1);
  assert.ok(success?.type === 'finish' && success.reason.kind === 'stop');
});

for (const status of ['missing', 'archived']) {
  test('DSH history restores a new binding when the native thread is ' + status, async t => {
    const { dir, run, calls } = await setup(t, true);
    const thread = await run([user('question')]);
    const file = join(dir, thread);
    const original = await readFile(file);
    if (status === 'archived') await rename(file, file + '.archived');
    else await unlink(file);
    const replacement = await run(history);
    assert.notEqual(replacement, thread);
    assert.match((await calls()).at(-1).params.input[0].text, /question.*hello.*next/s);
    assert.equal(await run([...history, assistant, user('continue')]), replacement);
    if (status === 'archived') assert.deepEqual(await readFile(file + '.archived'), original);
  });
}

test('restarting with image history reuses the thread without repeating vision, but a different attachment forks', async t => {
  const { open, limiter, calls } = await setup(t, true);
  let descriptions = 0;
  const image = (id: string) => ({
    role: 'user' as const, content: [{ type: 'image' as const, attachment: {
      attachmentId: id as ImageAttachmentRef['attachmentId'], name: 'same.png', width: 8, height: 8, bytes: 20, mediaType: 'image/png' as const,
    } }],
  });
  const round = async (messages: GenerateOptions['messages']) => {
    const adapter = open();
    try {
      await Array.fromAsync(adapter.streamWithImageRelay({ provider, model, sessionId, messages }, async (pending, signal) => {
        assert.equal(limiter.stats.inUse, 0);
        return limiter.withSlot(signal, async () => pending.map(m => m.content.some(b => b.type === 'image')
          ? user('caption ' + ++descriptions) : m));
      }));
    } finally { adapter.dispose(); }
  };
  await round([image('a')]);
  await round([image('a'), assistant, user('next')]);
  assert.equal(descriptions, 1);
  assert.equal((await calls()).at(-1).params.input[0].text, 'next');
  await round([image('b'), assistant, user('next'), assistant, user('changed')]);
  assert.equal(descriptions, 2);
  assert.equal((await calls()).filter(item => item.method === 'thread/start').length, 2);
});

for (const expired of [false, true]) {
  test(expired ? 'Codex reports a late tool result as TIMEOUT without replay' : 'Codex resumes one native turn for a matching tool result', async t => {
    const { open, limiter, calls, settings } = await setup(t);
    if (expired) settings().requestTimeoutMs = 2000;
    const adapter = open();
    t.after(() => adapter.dispose());
    const options = { provider, model, sessionId, tools: [
      { name: 'lookup', description: 'Lookup', parameters: { type: 'object' as const } },
      { name: 'hidden', description: 'Hidden', parameters: { type: 'object' as const }, deferLoading: true as const },
    ] };
    const events = await Array.fromAsync(adapter.stream({ ...options, messages: [user('bridge')] }));
    const end = events.find(e => e.type === 'block-end');
    assert.ok(end?.block.type === 'tool-call');
    const block = end.block;
    assert.equal(block.name, 'lookup');
    assert.equal(limiter.stats.inUse, 0);
    const finish = events.at(-1);
    assert.ok(finish?.type === 'finish' && finish.replayState);
    const source = { provider, model, replayState: finish.replayState };
    const messages = [user('bridge'), createAssistantMessage({ content: [block], source }),
      createToolResultMessage({ callId: block.id, isError: false, content: [{ type: 'text', text: 'value' }] })];
    if (expired) {
      const deadline = (finish.replayState.response as { expiresAt: number }).expiresAt;
      assert.ok(Number.isSafeInteger(deadline));
      await new Promise(resolve => setTimeout(resolve, deadline - Date.now() + 30));
      await assert.rejects(Array.fromAsync(adapter.stream({ ...options, messages })), { code: 'TIMEOUT' });
    } else {
      const reply = await Array.fromAsync(adapter.stream({ ...options, messages }));
      assert.deepEqual(reply.find(e => e.type === 'text-delta')?.text, 'value');
      await assert.rejects(Array.fromAsync(adapter.stream({ ...options, messages })), /expired/);
    }
    const rpc = await calls();
    assert.deepEqual(rpc.map(row => row.method), ['thread/start', 'turn/start', ...(expired ? ['turn/interrupt'] : [])]);
    assert.deepEqual(rpc[0].params.dynamicTools.map((tool: {name: string}) => tool.name), ['dsh_lookup']);
  });
}

test('native patches require explicit approval and abort stops a pending prompt', async t => {
  const { open, dir, limiter } = await setup(t);
  const target = join(dir, 'approved.txt');
  const run = async (ask?: Approval, signal?: AbortSignal) => {
    const adapter = open(ask);
    try {
      const events = await Array.fromAsync(adapter.stream({ provider, model, sessionId, messages: [user('patch')], signal }));
      return events.find(e => e.type === 'text-delta')?.text;
    } finally { adapter.dispose(); }
  };
  assert.equal(await run(), 'decline');
  let prompts = 0;
  const adapter = open(async () => ++prompts > 1);
  t.after(() => adapter.dispose());
  const declined = createAssistantMessage({ content: [{ type: 'text', text: 'decline' }], source: { provider, model } });
  const thread = await runTurn(adapter, [user('patch')]);
  assert.equal(await runTurn(adapter, [user('patch'), declined, user('missing-patch')]), thread);
  assert.equal(prompts, 1);
  const controller = new AbortController();
  await assert.rejects(run(async () => { controller.abort(); return true; }, controller.signal), /abort/i);
  assert.equal(limiter.stats.inUse, 0);
  await assert.rejects(readFile(target), { code: 'ENOENT' });
  assert.equal(await run(async (name, reason) => name === 'codex_apply_patch' && reason.includes('Create  approved.txt') && reason.endsWith('Changes\nOK')), 'accept');
  assert.equal(await readFile(target, 'utf8'), 'OK');
});

test('native approval rejects unsafe edits and persistent grants and shows the exact command', async t => {
  const { dir } = await setup(t);
  const signal = new AbortController().signal;
  await symlink(dir, join(dir, 'link'), 'junction');
  let prompts = 0;
  const ask: Approval = async (name, reason) => {
    prompts++;
    return name === 'codex_command' && reason.includes('echo ok') && reason.includes(dir);
  };
  for (const path of ['../outside', 'link/file', '.git/config']) {
    const changes = [{ kind: { type: 'add' }, path, diff: 'test' }];
    assert.equal((await decideApproval('item/fileChange/requestApproval', {}, changes, dir, ask, signal)).decision, 'decline');
  }
  const command = { cwd: dir, command: 'echo ok' };
  const method = 'item/commandExecution/requestApproval';
  assert.equal((await decideApproval(method, { ...command, grantRoot: dir }, null, dir, ask, signal)).decision, 'decline');
  assert.equal(prompts, 0);
  assert.equal((await decideApproval(method, command, null, dir, ask, signal)).decision, 'accept');
  assert.equal(prompts, 1);
});

test('Codex rejects sandbox downgrades and unconfirmed ephemeral mode before sending the prompt', async t => {
  const { run, calls } = await setup(t);
  await assert.rejects(run([user('question')], { model: 'unsafe' }), /sandbox/);
  await assert.rejects(run([user('question')], { model: 'unconfirmed' }), /persistence/);
  assert.deepEqual((await calls()).map(c => c.method), ['thread/start', 'thread/start']);
});

test('DSH approval grants only allowed-once for the current agent in a main turn', async () => {
  const ctx = new Context();
  const agent = { id: sessionId };
  const options = { provider, model, sessionId, messages: [user('patch')] };
  assert.equal(hostApproval(ctx, options), undefined);
  let outcome = 'rejected';
  ctx.provide('agents', { get: (id: string) => id === sessionId ? agent : undefined });
  ctx.provide('approval', { request: async (req: {agent: unknown}) => {
    assert.equal(req.agent, agent);
    return outcome;
  } });
  assert.equal(hostApproval(ctx, { ...options, purpose: 'ephemeral' }), undefined);
  const ask = hostApproval(ctx, options);
  assert.ok(ask);
  for (outcome of ['rejected', 'cancelled', 'unavailable', 'allowed-once']) {
    assert.equal(await ask('codex_apply_patch', 'patch', new AbortController().signal), outcome === 'allowed-once');
  }
});

test('DSH receives localized file summaries before the complete changes and refuses stale approvals', async t => {
  const { dir } = await setup(t);
  const ctx = new Context();
  const agent = { id: sessionId };
  ctx.provide('agents', { get: () => agent });
  const prompts: { callId: string; reason: string; displayReason: { en: string; zh: string } }[] = [];
  ctx.provide('approval', { request: async (req: typeof prompts[number]) => {
    prompts.push(req);
    return 'allowed-once';
  } });
  const ask = hostApproval(ctx, { provider, model, sessionId, messages: [user('patch')] });
  const signal = new AbortController().signal;
  const method = 'item/fileChange/requestApproval';
  const changes = [
    { path: 'a.txt', kind: { type: 'add' }, diff: 'line one\n  line two' },
    { path: 'b.txt', kind: { type: 'update', move_path: 'c.txt' }, diff: '-old\n+new' },
    { path: 'd.txt', kind: { type: 'delete' }, diff: 'deleted' },
  ];
  assert.equal((await decideApproval(method, { itemId: 'exec-012' }, changes, dir, ask, signal)).decision, 'accept');
  const prompt = prompts[0]!;
  assert.equal(prompt.callId, 'codex-native-exec-012');
  assert.equal(prompt.reason, prompt.displayReason.en);
  assert.match(prompt.displayReason.zh, /3 个文件.*新建  a.txt.*移动  b.txt → c.txt.*删除  d.txt.*工作目录.*变更内容/s);
  for (const text of Object.values(prompt.displayReason)) {
    for (const { diff } of changes) assert.ok(text.includes(diff));
  }
  const stale: Approval = async () => { changes[0]!.diff = 'replaced'; return true; };
  assert.equal((await decideApproval(method, {}, changes, dir, stale, signal)).decision, 'decline');
  changes[0]!.diff = 'x'.repeat(32001);
  assert.equal((await decideApproval(method, {}, changes, dir, ask, signal)).decision, 'decline');
  assert.equal(prompts.length, 1);
});

test('command approval discloses network and extra permissions in both languages', async t => {
  const { dir } = await setup(t);
  const command = { cwd: dir, command: 'echo ok', reason: 'test', additionalPermissions: { network: { enabled: true } },
    networkApprovalContext: { host: 'example.invalid' } };
  const prompts: string[] = [];
  const ask: Approval = async (_name, _reason, _signal, display) => {
    if (display) prompts.push(display.zh, display.en);
    return false;
  };
  const result = await decideApproval('item/commandExecution/requestApproval', command, null, dir, ask, new AbortController().signal);
  assert.equal(result.decision, 'decline');
  assert.equal(prompts.length, 2);
  assert.match(prompts[0]!, /沙箱外.*工作目录.*命令.*附加权限.*网络访问.*请求原因/s);
  for (const text of prompts) assert.match(text, /echo ok.*enabled.*example.invalid.*test/s);
});

test('traced Cordis approval services survive proxy changes but not disposal during approval', async t => {
  const ctx = new Context();
  const agent = { id: sessionId };
  ctx.provide('agents', { get: () => agent });
  let disposeOnRequest = false;
  class ApprovalService extends Service {
    constructor(scope: Context) { super(scope, 'approval'); }
    async request() {
      if (disposeOnRequest) handle.dispose();
      return 'allowed-once';
    }
  }
  const handle = ctx.plugin(ApprovalService);
  t.after(() => handle.dispose());
  await new Promise(resolve => setImmediate(resolve));
  const ask = hostApproval(ctx, { provider, model, sessionId, messages: [user('patch')] });
  assert.ok(ask);
  const signal = new AbortController().signal;
  assert.equal(await ask('codex_apply_patch', 'test', signal), true);
  disposeOnRequest = true;
  assert.equal(await ask('codex_apply_patch', 'test', signal), false);
  assert.equal(await ask('codex_apply_patch', 'test', signal), false);
});

test('DSH full access requires an explicit current selection owned by this session', async () => {
  const ctx = new Context();
  const options = { provider, model, sessionId, messages: [user('question')] };
  let mode = 'danger-full-access';
  let selected = 'auto';
  let own = true;
  let initial = true;
  const session = {
    readEvents: async () => [
      { type: 'permission/preset', seq: 0, data: { preset: 'workspace-write' } },
      { type: 'permission/preset', seq: 1, data: { preset: selected } },
    ].slice(initial ? 1 : 0),
    isOwnSeq: () => own,
  };
  const agent = { id: sessionId, session };
  ctx.provide('agents', { get: () => agent });
  ctx.provide('approval', { overrideOf: () => 'never' });
  assert.equal(await hostPermission(ctx, options), 'read-only');
  ctx.provide('permissionPresets', {
    current: () => mode,
    resolve: () => ({ sandbox: mode, approval: mode === 'workspace-write' ? 'ask' : 'never' }),
  });
  assert.equal(await hostPermission(ctx, options), 'read-only');
  selected = mode;
  assert.equal(await hostPermission(ctx, options), 'read-only');
  initial = false;
  assert.equal(await hostPermission(ctx, options), 'danger-full-access');
  const isOwnSeq = session.isOwnSeq;
  Reflect.deleteProperty(session, 'isOwnSeq');
  assert.equal(await hostPermission(ctx, options), 'read-only');
  session.isOwnSeq = isOwnSeq;
  assert.equal(await hostPermission(ctx, { ...options, purpose: 'ephemeral' }), 'read-only');
  own = false;
  assert.equal(await hostPermission(ctx, options), 'read-only');
  mode = 'auto';
  assert.equal(await hostPermission(ctx, options), 'auto');
  mode = 'workspace-write';
  assert.equal(await hostPermission(ctx, options), 'workspace-write');
  mode = 'custom';
  assert.equal(await hostPermission(ctx, options), 'read-only');
});

test('native Codex reapplies session permissions on resume and interrupts active turns', async t => {
  const { open, calls, dir } = await setup(t, true);
  let mode: Permission = 'workspace-write';
  const adapter = open(async () => false, async () => mode);
  t.after(() => adapter.dispose());
  const options = { provider, model, sessionId, tools: [
    { name: 'apply_patch', description: 'Edit', parameters: { type: 'object' as const } },
    { name: 'write', description: 'Write', parameters: { type: 'object' as const }, deferLoading: true as const },
  ] };
  await Array.fromAsync(adapter.stream({ ...options, messages: [user('question')] }));
  mode = 'danger-full-access';
  await Array.fromAsync(adapter.stream({ ...options, messages: history }));
  mode = 'auto';
  await Array.fromAsync(adapter.stream({ ...options, messages: [...history, assistant, user('auto')] }));
  mode = 'read-only';
  const stream = adapter.stream({ ...options, messages: [user('wait')] });
  await stream.next();
  adapter.interrupt(sessionId);
  await assert.rejects(Array.fromAsync(stream), /permissions/);
  const requests = (await calls()).filter(c => c.params.sandbox);
  assert.deepEqual(requests.map(c => [c.method, c.params.sandbox, c.params.approvalPolicy]), [
    ['thread/start', 'workspace-write', 'on-request'],
    ['thread/resume', 'danger-full-access', 'never'],
    ['thread/resume', 'read-only', 'never'],
    ['thread/start', 'read-only', 'on-request'],
  ]);
  assert.deepEqual(requests[0].params.runtimeWorkspaceRoots, [dir]);
  assert.match(requests[2].params.developerInstructions, /only dsh_/);
  assert.match(requests[2].params.developerInstructions, /Add File patch through dsh_apply_patch/);
  assert.doesNotMatch(requests[2].params.developerInstructions, /dsh_write/);
});
