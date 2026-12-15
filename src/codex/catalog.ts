import { ReasoningEffortId, type LlmResolvedModelInfo } from '@deepseek-ai/dsh-llm';
import { record } from '../acp-wire.js';
import { CodexServer, rawModels } from './server.js';

export const CODEX = 'codex-native';

function positive(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

async function capacities(server: CodexServer, binary: string, cwd: string, signal: AbortSignal) {
  const windows = new Map<string, number>();
  const { config } = await server.request('config/read', {}).catch(() => ({ config: undefined }));
  signal.throwIfAborted();
  const override = record(config) ? positive(config.model_context_window) : undefined;
  for (const item of await rawModels(binary, cwd, signal)) {
    if (!record(item) || typeof item.slug !== 'string') continue;
    const size = override ?? positive(item.context_window);
    const percent = positive(item.effective_context_window_percent);
    if (!size || !percent || percent > 100) continue;
    const effective = Math.floor(Math.min(size, positive(item.max_context_window) ?? size) * percent / 100);
    if (effective > 0) windows.set(item.slug, effective);
  }
  return windows;
}

function parseModel(value: unknown, windows: Map<string, number>): LlmResolvedModelInfo | undefined {
  if (!record(value) || value.hidden === true || typeof value.model !== 'string' || !value.model.trim()) return;
  const id = value.model;
  const contextWindow = positive(value.contextWindow) ?? windows.get(id);
  const raw: unknown[] = Array.isArray(value.supportedReasoningEfforts) ? value.supportedReasoningEfforts : [];
  const efforts = raw.flatMap(item => {
    if (!record(item) || typeof item.reasoningEffort !== 'string' || !item.reasoningEffort) return [];
    const name = item.reasoningEffort;
    return [{ id: ReasoningEffortId(name), name, description: typeof item.description === 'string' ? item.description : name }];
  });
  return {
    provider: CODEX, id, name: typeof value.displayName === 'string' && value.displayName || id,
    description: typeof value.description === 'string' ? value.description : undefined,
    inputModalities: ['text'], systemPromptUpdate: 'in-history',
    ...(contextWindow ? { context: { contextWindow } } : {}),
    ...(efforts.length ? { reasoning: { efforts, defaultEffort: efforts.find(e => e.id === value.defaultReasoningEffort)?.id ?? efforts[0]!.id } } : {}),
  };
}

export async function discoverModels(binary: string, cwd: string, signal: AbortSignal) {
  const server = new CodexServer(binary, cwd, signal);
  try {
    await server.initialize();
    const windows = await capacities(server, binary, cwd, signal);
    const models = new Map<string, LlmResolvedModelInfo>();
    const cursors = new Set<string>();
    let cursor: string | undefined;
    do {
      const { data, nextCursor } = await server.request('model/list', { cursor, includeHidden: false });
      if (!Array.isArray(data)) throw new Error('Invalid Codex model list');
      for (const item of data) {
        const model = parseModel(item, windows);
        if (model) models.set(model.id, model);
      }
      if (nextCursor == null) break;
      if (typeof nextCursor !== 'string' || cursors.has(nextCursor) || cursors.size >= 100) throw new Error('Invalid Codex model cursor');
      cursors.add(nextCursor);
      cursor = nextCursor;
    } while (cursor);
    if (!models.size) throw new Error('No Codex models available. Check codex login.');
    return [...models.values()];
  } finally { server.close(); }
}
