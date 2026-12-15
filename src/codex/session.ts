import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm';
import { record } from '../acp-wire.js';
import { blocksToPlainText, cleanSystemPromptText, extractSystemPrompt } from '../session-history.js';
import type { ImageRelay } from '../tools/image-understanding.js';
import type { Approval, Permission } from './approval.js';
import type { ResolvedBridgeConfig } from '../types.js';
import { autoReviewInstructions, type Handoffs, type ParkedServers, toolBlock, toolDirectory } from './tools.js';
import { CodexServer } from './server.js';

interface Binding {
  threadId: string;
  turnId: string;
  count: number;
  digest: string;
  fingerprint: string;
}

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function readBinding(file: string): Promise<Binding | undefined> {
  try {
    const data: unknown = JSON.parse(await readFile(file, 'utf8'));
    if (!record(data)) return;
    const { threadId, turnId, count, digest } = data;
    if (typeof threadId === 'string' && threadId && typeof turnId === 'string' && turnId &&
        typeof count === 'number' && Number.isSafeInteger(count) && count > 0 && typeof digest === 'string') {
      return { threadId, turnId, count, digest, fingerprint: typeof data.fingerprint === 'string' ? data.fingerprint : 'none' };
    }
  } catch (error) {
    if (!(error instanceof SyntaxError) && !(record(error) && error.code === 'ENOENT')) throw error;
  }
}

export type IdleThread = Binding & { server: CodexServer };

interface SessionOptions {
  binary: string;
  cwd: string;
  stateDir: string;
  config: ResolvedBridgeConfig;
  idle: ParkedServers<IdleThread>;
  convert?: ImageRelay;
  signal: AbortSignal;
  deadlineAt?: number;
  mode: Permission;
  approval?: Approval;
  handoffs: Handoffs;
}

export async function* runCodex(options: GenerateOptions, session: SessionOptions): AsyncGenerator<StreamChunk> {
  const { binary, cwd, stateDir, signal } = session;
  const { sessionId, messages, model, reasoningEffort } = options;
  const { resumeSessions, codexPersistThreads, poolSize, idleTtlMs, maxToolOutputBytes } = session.config;
  const key = options.purpose === undefined ? sessionId : undefined;
  const persistent = Boolean(key && resumeSessions && codexPersistThreads);
  const file = join(stateDir, hash([sessionId, cwd, process.env.CODEX_HOME]) + '.json');
  const system = cleanSystemPromptText(extractSystemPrompt(messages, options.system));
  const conversation = messages.filter(m => m.role !== 'system');
  const history = conversation.map(m => {
    const images = m.content.flatMap(block => block.type === 'image' ? [block.attachment.attachmentId] : []);
    return { role: m.role, text: blocksToPlainText(m.content), ...(images.length ? { images } : {}) };
  });
  const tools = toolDirectory(options);
  signal.throwIfAborted();
  const auto = session.mode === 'auto';
  const sandbox = auto ? 'read-only' : session.mode;
  const ask = auto || sandbox === 'danger-full-access' ? undefined : session.approval;
  const handoffFingerprint = hash([tools.fingerprint, session.mode, Boolean(ask), persistent, system]);
  const bindingFingerprint = persistent ? tools.fingerprint : hash([handoffFingerprint, cwd, model, process.env.CODEX_HOME]);
  const prefix = (count: number) => hash(history.slice(0, count));
  const continuation = session.handoffs.take(options, cwd, handoffFingerprint, prefix, maxToolOutputBytes);
  const idle = key && !persistent ? session.idle.pop(key) : undefined;
  const binding = persistent && !continuation ? await readBinding(file) : idle;
  const candidate = resumeSessions && binding && binding.fingerprint === bindingFingerprint &&
    binding.count < history.length && prefix(binding.count) === binding.digest ? binding : undefined;
  const warm = candidate && idle;
  if (idle && !warm) idle.server.close();
  const server = continuation?.server ?? warm?.server ?? new CodexServer(binary, cwd, signal);
  let parked = false;
  try {
    server.bind(signal, ask);
    const start = async () => {
      if (!warm) await server.initialize();
      const workspace = sandbox === 'workspace-write';
      const config = {
        model, cwd, sandbox, approvalPolicy: ask ? 'on-request' : 'never', approvalsReviewer: 'user',
        runtimeWorkspaceRoots: [cwd],
        config: workspace ? { sandbox_workspace_write: {
          writable_roots: [], network_access: false, exclude_tmpdir_env_var: true, exclude_slash_tmp: true,
        } } : undefined,
        developerInstructions: options.purpose !== undefined ? system : [system, auto
          ? autoReviewInstructions(tools)
          : 'Use dsh_ tools for DSH operations and apply_patch for native file edits. Respect denied actions.'].filter(Boolean).join('\n\n'),
      };
      const openThread = async (method: 'thread/start' | 'thread/resume', params: Record<string, unknown>) => {
        const response = await server.request(method, { ...config, ...params });
        const policy = response.sandbox;
        const expected = workspace ? 'workspaceWrite' : sandbox === 'danger-full-access' ? 'dangerFullAccess' : 'readOnly';
        if (!record(policy) || policy.type !== expected ||
            (workspace && (response.cwd !== cwd || !Array.isArray(response.runtimeWorkspaceRoots) ||
              response.runtimeWorkspaceRoots.length !== 1 || response.runtimeWorkspaceRoots[0] !== cwd ||
              policy.networkAccess !== false || !policy.excludeTmpdirEnvVar || !policy.excludeSlashTmp ||
              !Array.isArray(policy.writableRoots) || policy.writableRoots.some(path => path !== cwd))) ||
            response.approvalPolicy !== config.approvalPolicy || response.approvalsReviewer !== 'user') {
          throw new Error('Codex did not confirm the requested sandbox and approval policy');
        }
        return response.thread;
      };
      let threadId = warm?.threadId;
      if (candidate && persistent) {
        try {
          const thread = await openThread('thread/resume', { threadId: candidate.threadId, excludeTurns: true });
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
          if (!(error instanceof Error)) throw error;
          const archived = 'Codex: session ' + candidate.threadId + ' is archived';
          if (!/^Codex: (no rollout found for thread id|thread not found)/i.test(error.message) &&
              error.message !== archived && !error.message.startsWith(archived + '.')) throw error;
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
        const ephemeral = !persistent;
        const thread = await openThread('thread/start', { ephemeral, dynamicTools: tools.specs.length ? tools.specs : undefined });
        if (!record(thread) || typeof thread.id !== 'string' || !thread.id) throw new Error('Missing Codex thread id');
        if (thread.ephemeral !== ephemeral) throw new Error('Unexpected Codex persistence mode');
        threadId = thread.id;
      }
      return { threadId, stream: server.turn(threadId, text, model, reasoningEffort) };
    };
    const { threadId, stream } = continuation ?? await start();
    let answer = '';
    let step = await stream.next();
    while (!step.done) {
      if (typeof step.value !== 'string') {
        const request = step.value;
        const block = toolBlock(request, tools);
        if (!block || !sessionId) {
          request.reply('Unknown or unavailable DSH tool', false);
          step = await stream.next();
          continue;
        }
        if (answer) yield { type: 'block-end', index: 0, block: { type: 'text', text: answer } };
        const index = answer ? 1 : 0;
        yield { type: 'block-start', index, blockType: 'tool-call' };
        yield { type: 'tool-call-delta', index, id: block.id, name: block.name, argumentsDelta: block.arguments };
        yield { type: 'block-end', index, block };
        signal.throwIfAborted();
        const expiresAt = session.deadlineAt ?? Date.now() + 1_800_000;
        session.handoffs.park(sessionId, {
          server, stream, threadId, request, block, cwd, model, fingerprint: handoffFingerprint, prefix: hash(history),
        }, Math.max(1, expiresAt - Date.now()));
        parked = true;
        yield { type: 'finish', reason: { kind: 'tool-calls' }, replayState: { response: { threadId, callId: block.id, expiresAt } } };
        return;
      }
      if (!answer) yield { type: 'block-start', blockType: 'text', index: 0 };
      answer += step.value;
      yield { type: 'text-delta', index: 0, text: step.value };
      step = await stream.next();
    }
    signal.throwIfAborted();
    if (!answer) throw new Error('Codex returned no assistant text');
    yield { type: 'block-end', index: 0, block: { type: 'text', text: answer } };
    const turnId = step.value;
    if (key && resumeSessions) {
      signal.throwIfAborted();
      const digest = hash([...history, { role: 'assistant', text: answer }]);
      const next: Binding = { threadId, turnId, count: history.length + 1, digest, fingerprint: bindingFingerprint };
      if (persistent) {
        const temp = file + '.' + randomUUID();
        await mkdir(stateDir, { recursive: true, mode: 0o700 });
        await writeFile(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' });
        await rename(temp, file);
      } else if (!server.closed.aborted) {
        server.bind(new AbortController().signal);
        session.idle.park(key, { ...next, server }, idleTtlMs, poolSize);
        parked = true;
      }
    }
    yield { type: 'finish', reason: { kind: 'stop' }, replayState: { response: { threadId, turnId } } };
  } finally { if (!parked) server.close(); }
}
