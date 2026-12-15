import { randomUUID } from 'node:crypto';
import { LlmError, ToolCallId, type GenerateOptions, type ToolSchema } from '@deepseek-ai/dsh-llm';
import { record } from '../acp-wire.js';
import { computeToolsFingerprint, encodeMcpToolName, sanitizeMcpToolArguments, truncateToolOutputUtf8 } from '../mcp-bridge.js';
import { blocksToPlainText } from '../session-history.js';
import type { CodexServer, ToolRequest } from './server.js';

export function toolDirectory(options: GenerateOptions) {
  const used = new Set<string>();
  const byName = new Map<string, ToolSchema>();
  const active = options.sessionId && options.purpose === undefined
    ? options.tools?.filter(tool => !tool.deferLoading) ?? [] : [];
  const specs = active.map(tool => {
    const name = encodeMcpToolName('dsh_' + tool.name, used);
    byName.set(name, tool);
    return { type: 'function', name, description: tool.description, inputSchema: tool.parameters };
  });
  return { specs, byName, fingerprint: computeToolsFingerprint(active) };
}

export function autoReviewInstructions(tools: ReturnType<typeof toolDirectory>) {
  const available = ['dsh_apply_patch', 'dsh_write', 'dsh_edit', 'dsh_read', 'dsh_bash'].filter(name => tools.byName.has(name));
  return [
    'DSH Auto review is active. The read-only sandbox applies to native Codex operations. DSH reviews host tool requests separately.',
    'Use only dsh_ tools for commands and file changes. Never use native shell, native apply_patch or escalation.',
    available.length ? 'Available DSH workspace tools include ' + available.join(', ') + '.' : '',
    tools.byName.has('dsh_apply_patch') ? 'For new files prefer an Add File patch through dsh_apply_patch to avoid overwriting existing files.' : '',
    'For an authorized change, submit the matching host tool request for review before concluding it is blocked. Report success only after the tool confirms it.',
    'If the required tool is unavailable or the operation is denied, stop and report it. Never retry through another tool.',
  ].filter(Boolean).join(' ');
}

export function toolBlock(request: ToolRequest, tools: ReturnType<typeof toolDirectory>) {
  const { namespace, tool, arguments: args, callId } = request.params;
  const schema = typeof tool === 'string' ? tools.byName.get(tool) : undefined;
  if (namespace != null || !schema || !record(args) || typeof callId !== 'string' || !callId) return;
  return {
    type: 'tool-call' as const, id: ToolCallId('codex-' + randomUUID()), name: schema.name,
    arguments: JSON.stringify(sanitizeMcpToolArguments(args, schema)),
  };
}

interface Handoff {
  server: CodexServer;
  stream: ReturnType<CodexServer['turn']>;
  threadId: string;
  request: ToolRequest;
  block: NonNullable<ReturnType<typeof toolBlock>>;
  cwd: string;
  model: string;
  fingerprint: string;
  prefix: string;
}

export class ParkedServers<T extends { server: CodexServer }> {
  readonly #live = new Map<string, T & { cleanup: () => void }>();

  park(key: string, pending: T, timeoutMs: number, limit = Infinity) {
    this.#live.get(key)?.server.close();
    while (this.#live.size >= limit) this.#live.values().next().value!.server.close();
    const timer = timeoutMs ? setTimeout(() => pending.server.close(), timeoutMs).unref() : undefined;
    const cleanup = () => {
      clearTimeout(timer);
      pending.server.closed.removeEventListener('abort', cleanup);
      if (this.#live.get(key)?.cleanup === cleanup) this.#live.delete(key);
    };
    this.#live.set(key, { ...pending, cleanup });
    pending.server.closed.addEventListener('abort', cleanup, { once: true });
    if (pending.server.closed.aborted) cleanup();
  }

  pop(key: string) {
    const entry = this.#live.get(key);
    entry?.cleanup();
    return entry;
  }

  interrupt(key: string) { this.#live.get(key)?.server.close(); }

  dispose() {
    for (const entry of this.#live.values()) entry.server.close();
    this.#live.clear();
  }
}

export class Handoffs extends ParkedServers<Handoff> {
  take(options: GenerateOptions, cwd: string, fingerprint: string, prefix: (count: number) => string, maxBytes: number) {
    if (!options.sessionId || options.purpose !== undefined) return;
    const pending = this.pop(options.sessionId);
    const messages = options.messages.filter(m => m.role !== 'system');
    const last = messages.findLast(m => m.role === 'assistant');
    const call = last?.content.find(b => b.type === 'tool-call' && b.id.startsWith('codex-'));
    if (!pending) {
      if (call?.type === 'tool-call' && messages.at(-1)?.role === 'tool') {
        const replay = last?.source.replayState;
        const response = record(replay) && record(replay.response) ? replay.response : undefined;
        if (response?.callId === call.id && typeof response.expiresAt === 'number' && Date.now() >= response.expiresAt) {
          throw new LlmError('Codex tool wait timed out. Check the result before retrying. / Codex 等待工具超时，重试前请核对执行结果。', 'TIMEOUT');
        }
        throw new Error('Codex tool turn expired. Check the result before retrying. / Codex 工具调用已失效，重试前请核对执行结果。');
      }
      return;
    }
    const { block, server } = pending;
    const index = last ? messages.indexOf(last) : -1;
    const result = messages.slice(index + 1).find(m => m.role === 'tool' && m.toolCallId === block.id);
    if (pending.cwd !== cwd || pending.model !== options.model || pending.fingerprint !== fingerprint ||
        call?.type !== 'tool-call' || call.id !== block.id || call.name !== block.name ||
        call.arguments !== block.arguments || result?.role !== 'tool' || pending.prefix !== prefix(index)) {
      server.close();
      throw new Error('Codex tool result does not match the pending turn');
    }
    pending.request.reply(truncateToolOutputUtf8(blocksToPlainText(result.content), maxBytes), !result.isError);
    return pending;
  }
}
