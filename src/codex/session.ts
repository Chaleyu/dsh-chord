import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm';
import { record } from '../acp-wire.js';
import { blocksToPlainText, cleanSystemPromptText, extractSystemPrompt } from '../session-history.js';
import type { ImageRelay } from '../tools/image-understanding.js';
import { CodexServer } from './server.js';

interface Binding {
  threadId: string;
  turnId: string;
  count: number;
  digest: string;
}

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function readBinding(file: string): Promise<Binding | undefined> {
  try {
    const data: unknown = JSON.parse(await readFile(file, 'utf8'));
    if (!record(data)) return;
    const { threadId, turnId, count, digest } = data;
    if (typeof threadId === 'string' && threadId && typeof turnId === 'string' && turnId &&
        typeof count === 'number' && Number.isSafeInteger(count) && count > 0 && typeof digest === 'string') {
      return { threadId, turnId, count, digest };
    }
  } catch (error) {
    if (!(error instanceof SyntaxError) && !(record(error) && error.code === 'ENOENT')) throw error;
  }
}

interface SessionOptions {
  binary: string;
  cwd: string;
  stateDir: string;
  resume: boolean;
  convert?: ImageRelay;
  signal: AbortSignal;
}

export async function* runCodex(options: GenerateOptions, session: SessionOptions): AsyncGenerator<StreamChunk> {
  const { binary, cwd, stateDir, signal } = session;
  const { sessionId, messages, model, reasoningEffort } = options;
  const persistent = Boolean(sessionId && session.resume && options.purpose === undefined);
  const file = join(stateDir, hash([sessionId, cwd, process.env.CODEX_HOME]) + '.json');
  const system = cleanSystemPromptText(extractSystemPrompt(messages, options.system));
  const conversation = messages.filter(m => m.role !== 'system');
  const history = conversation.map(m => {
    const images = m.content.flatMap(block => block.type === 'image' ? [block.attachment.attachmentId] : []);
    return { role: m.role, text: blocksToPlainText(m.content), ...(images.length ? { images } : {}) };
  });
  const binding = persistent ? await readBinding(file) : undefined;
  const candidate = binding && binding.count < history.length &&
    hash(history.slice(0, binding.count)) === binding.digest ? binding : undefined;
  const server = new CodexServer(binary, cwd, signal);
  try {
    await server.initialize();
    const config = {
      model, cwd, sandbox: 'read-only', approvalPolicy: 'never',
      developerInstructions: system || undefined,
    };
    let threadId: string | undefined;
    if (candidate) {
      try {
        const { thread } = await server.request('thread/resume', {
          ...config, threadId: candidate.threadId, excludeTurns: true,
        });
        if (!record(thread) || thread.id !== candidate.threadId) throw new Error('Unexpected resumed Codex thread');
        let last: unknown = Array.isArray(thread.turns) ? thread.turns.at(-1) : undefined;
        if (!last) {
          const { data } = await server.request('thread/turns/list', {
            threadId: candidate.threadId, limit: 1, sortDirection: 'desc',
          });
          if (!Array.isArray(data)) throw new Error('Invalid Codex turn history');
          last = data[0];
        }
        if (record(last) && last.id === candidate.turnId && last.status === 'completed') threadId = candidate.threadId;
      } catch (error) {
        if (!(error instanceof Error && /^Codex: (no rollout found for thread id|thread not found)/i.test(error.message))) throw error;
      }
    }
    const pending = candidate && threadId ? conversation.slice(candidate.count) : conversation;
    const converted = session.convert && pending.some(m => m.content.some(block => block.type === 'image'))
      ? await session.convert(pending, signal) : pending;
    const inputs = converted.map(m => ({ role: m.role, text: blocksToPlainText(m.content) }));
    const text = inputs.length === 1 && inputs[0]?.role === 'user' ? inputs[0].text :
      inputs.map(item => '[' + item.role + ']\n' + item.text).join('\n\n');
    if (!text.trim()) throw new Error('Codex needs a text prompt');
    if (!threadId) {
      const { thread } = await server.request('thread/start', { ...config, ephemeral: !persistent });
      if (!record(thread) || typeof thread.id !== 'string' || !thread.id) throw new Error('Missing Codex thread id');
      if (thread.ephemeral === persistent) throw new Error('Unexpected Codex persistence mode');
      threadId = thread.id;
    }
    const stream = server.turn(threadId, text, model, reasoningEffort);
    let answer = '';
    let step = await stream.next();
    while (!step.done) {
      if (!answer) yield { type: 'block-start', blockType: 'text', index: 0 };
      answer += step.value;
      yield { type: 'text-delta', index: 0, text: step.value };
      step = await stream.next();
    }
    signal.throwIfAborted();
    if (!answer) throw new Error('Codex returned no assistant text');
    yield { type: 'block-end', index: 0, block: { type: 'text', text: answer } };
    const turnId = step.value;
    if (persistent) {
      const digest = hash([...history, { role: 'assistant', text: answer }]);
      const next: Binding = { threadId, turnId, count: history.length + 1, digest };
      const temp = file + '.' + randomUUID();
      await mkdir(stateDir, { recursive: true, mode: 0o700 });
      await writeFile(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' });
      await rename(temp, file);
    }
    yield { type: 'finish', reason: { kind: 'stop' }, replayState: { response: { threadId, turnId } } };
  } finally { server.close(); }
}
