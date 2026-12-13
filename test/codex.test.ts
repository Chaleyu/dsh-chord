import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment';
import { Context } from '@deepseek-ai/cordis';
import { createAssistantMessage, LlmRuntime, type GenerateOptions } from '@deepseek-ai/dsh-llm';
import { CodexAdapter, registerCodex } from '../dist/codex/provider.js';
import { resolveBridgeConfig, Semaphore } from '../dist/core.js';

const provider = 'codex-native';
const model = 'large';
const sessionId = 'session' as NonNullable<GenerateOptions['sessionId']>;
const user = (text: string) => ({ role: 'user' as const, content: [{ type: 'text' as const, text }] });
const assistant = createAssistantMessage({ content: [{ type: 'text', text: 'hello' }], source: { provider, model } });
const history = [user('question'), assistant, user('next')];

async function setup(t: TestContext) {
  await mkdir('.tmp', { recursive: true });
  const dir = await mkdtemp(join(process.cwd(), '.tmp', 'codex-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const binary = join(dir, 'codex.ts');
  await copyFile(new URL('./helpers/codex-server.ts', import.meta.url), binary);
  await chmod(binary, 0o755);
  const config = resolveBridgeConfig({ cacheDir: dir, workingDirectory: dir, codexPath: binary, requestTimeoutMs: 8000 });
  const settings = () => config;
  const limiter = new Semaphore(1);
  const open = () => new CodexAdapter(binary, settings, limiter, async () => dir);
  const run = async (messages: GenerateOptions['messages'], overrides: Partial<GenerateOptions> = {}) => {
    const adapter = open();
    try {
      const events = await Array.fromAsync(adapter.stream({ provider, model, sessionId, messages, ...overrides }));
      assert.deepEqual(events.map(event => event.type), ['block-start', 'text-delta', 'block-end', 'finish']);
      const end = events.at(-1);
      assert.ok(end?.type === 'finish');
      return (end.replayState?.response as { threadId: string }).threadId;
    } finally { adapter.dispose(); }
  };
  const calls = async () => (await readFile(join(dir, 'calls.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  return { dir, settings, limiter, open, run, calls };
}

test('native Codex registers in the DSH model menu with paginated models and reasoning efforts', async t => {
  const { settings, limiter } = await setup(t);
  const ctx = new Context();
  const llm = ctx.plugin(LlmRuntime);
  t.after(() => llm.dispose());
  const handle = ctx.plugin({ inject: ['llm'], apply(scope) { registerCodex(scope, settings, limiter); } });
  t.after(() => handle.dispose());
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual((await ctx.llm.listModels(provider)).map(item => item.id), ['small', 'large']);
  const resolved = await ctx.llm.resolveCallConfig({ provider, model });
  assert.equal(resolved.model, model);
});

test('new Codex processes resume only the matching DSH history and pass the selected model and effort', async t => {
  const { run, calls } = await setup(t);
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
  const { run, calls } = await setup(t);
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
  const { run, open, limiter, calls } = await setup(t);
  const controller = new AbortController();
  const adapter = open();
  const stream = adapter.stream({ provider, model, sessionId, messages: [user('wait')], signal: controller.signal });
  await stream.next();
  controller.abort();
  await assert.rejects(Array.fromAsync(stream), /abort/i);
  adapter.dispose();
  await assert.rejects(run([user('fail')]), /failed/);
  await run([user('question')]);
  assert.equal(limiter.stats.inUse, 0);
  const rpc = await calls();
  assert.ok(rpc.some(row => row.method === 'turn/interrupt'));
  assert.ok(!rpc.some(row => row.method === 'thread/resume'));
});

test('a missing native thread starts from DSH history and restores the new binding', async t => {
  const { dir, run, calls } = await setup(t);
  const thread = await run([user('question')]);
  await unlink(join(dir, thread));
  const replacement = await run(history);
  assert.notEqual(replacement, thread);
  assert.match((await calls()).at(-1).params.input[0].text, /question.*hello.*next/s);
  assert.equal(await run([...history, assistant, user('continue')]), replacement);
});

test('restarting with image history reuses the thread without repeating vision, but a different attachment forks', async t => {
  const { open, limiter, calls } = await setup(t);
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
