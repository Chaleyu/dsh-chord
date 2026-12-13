import { ReasoningEffortId, type LlmResolvedModelInfo } from '@deepseek-ai/dsh-llm';
import { record } from '../acp-wire.js';
import { CodexServer } from './server.js';

export const CODEX = 'codex-native';

function parseModel(value: unknown): LlmResolvedModelInfo | undefined {
  if (!record(value) || value.hidden === true || typeof value.model !== 'string' || !value.model.trim()) return;
  const id = value.model;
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
    ...(efforts.length ? { reasoning: { efforts, defaultEffort: efforts.find(e => e.id === value.defaultReasoningEffort)?.id ?? efforts[0]!.id } } : {}),
  };
}

export async function discoverModels(binary: string, cwd: string, signal: AbortSignal) {
  const server = new CodexServer(binary, cwd, signal);
  try {
    await server.initialize();
    const models = new Map<string, LlmResolvedModelInfo>();
    const cursors = new Set<string>();
    let cursor: string | undefined;
    do {
      const { data, nextCursor } = await server.request('model/list', { cursor, includeHidden: false });
      if (!Array.isArray(data)) throw new Error('Invalid Codex model list');
      for (const item of data) {
        const model = parseModel(item);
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
