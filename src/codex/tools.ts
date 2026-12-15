import { randomUUID } from 'node:crypto';
import { ToolCallId, type GenerateOptions, type ToolSchema } from '@deepseek-ai/dsh-llm';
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
      if (call && messages.at(-1)?.role === 'tool') throw new Error('Codex tool turn expired. Check the result before retrying.');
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
