import type { Context } from '@deepseek-ai/cordis';
import type { JsonValue } from '@deepseek-ai/dsh-util-values';
import { defineTool } from '@deepseek-ai/dsh-tools';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { SubagentActivation, SubagentResult } from '@deepseek-ai/dsh-subagent';

const SECTION_ORDER = 116.5;

const foregroundSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    kind: { type: 'string', required: true, const: 'foreground' },
    runId: { type: 'string', required: true },
    output: { type: 'array', required: true, items: { type: 'json' } },
  },
} as const;

function receiptMeta(_args: unknown, value: { kind: 'foreground'; runId: string } | { kind: 'continuable'; subagentId: string }): JsonValue {
  if (value.kind === 'foreground') return { kind: value.kind, runId: value.runId };
  return { kind: value.kind, subagentId: value.subagentId };
}

function outputValueText(values: JsonValue[]): string {
  return values
    .filter(
      (value): value is { type: 'text'; text: string } =>
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value) &&
        value.type === 'text' &&
        typeof value.text === 'string',
    )
    .map((value) => value.text)
    .join('');
}

function stopReasonError(result: SubagentResult): string | undefined {
  switch (result.stopReason) {
    case 'completed':
      return undefined;
    case 'aborted':
      return 'subagent run was cancelled';
    case 'error':
      return 'subagent run failed';
    case 'max-tokens':
      return 'subagent run hit its token limit before finishing';
    case 'refusal':
      return 'subagent declined the task';
    default:
      return `subagent run ended abnormally (${String(result.stopReason)})`;
  }
}

function withPartialText(error: string, output: readonly ContentBlock[]): string {
  const text = output
    .filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text')
    .map((block) => block.text)
    .join('');
  return text.length === 0 ? error : `${error}\nPartial output before the run ended:\n${text}`;
}

export const childOutput = {
  schema: {
    oneOf: [
      {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', required: true, const: 'continuable' },
          subagentId: { type: 'string', required: true },
        },
      },
      foregroundSchema,
    ],
  },
  presentationMeta: receiptMeta,
  render: (_args: unknown, value: {kind: 'foreground'; runId: string; output: JsonValue[]} | {kind: 'continuable'; subagentId: string}): ContentBlock[] => [{
    type: 'text',
    text:
      value.kind === 'continuable'
        ? `started subagent ${value.subagentId}`
        : outputValueText(value.output),
  }],
} as const;

export async function settleForeground(
  activation: SubagentActivation,
  signal: AbortSignal,
): Promise<{ kind: 'foreground'; runId: string; output: JsonValue[] }> {
  let cleanup: Promise<void> | undefined;
  const dispose = () => cleanup ??= activation.dispose();
  const cancel = () => { void dispose().catch(() => {}); };
  if (signal.aborted) cancel();
  else signal.addEventListener('abort', cancel, { once: true });
  try {
    const result = await activation.result;
    signal.throwIfAborted();
    const error = stopReasonError(result);
    if (error !== undefined) {
      const detail = result.diagnostic ? `${error}\n${result.diagnostic}` : error;
      throw new Error(withPartialText(detail, result.output));
    }
    return {
      kind: 'foreground',
      runId: activation.childId,
      output: result.output as unknown as JsonValue[],
    };
  } finally {
    signal.removeEventListener('abort', cancel);
    await dispose();
  }
}

export interface SubagentToolOptions {
  providerId: string;
  toolName: string;
  defaultModel: () => string | undefined;
  isAgySession?: (sessionId: string) => boolean;
}

export function registerAgySubagentTool(ctx: Context, options: SubagentToolOptions): (() => void) | undefined {
  const { providerId, toolName } = options;
  let disposeTool: (() => void) | undefined;
  try {
    disposeTool = ctx.tools.register(
      defineTool({
        name: toolName,
        description:
          'Delegate a frontend/UI implementation task to an Antigravity subagent (a separate agent driven by the ' +
          'official `agy acp` route) — UI design, styling research, visual implementation, screenshot verification — ' +
          'so it does not consume this conversation context. The subagent returns its result, not its intermediate ' +
          'steps. Provide COMPLETE context for every delegation: goals and acceptance criteria, exact file paths, ' +
          'constraints, and the expected output format. Background runs return a durable subagent id and notify you ' +
          'when they settle. This tool is suppressed when the current main model is already Antigravity.',
        parameters: {
          description: {
            type: 'string',
            required: true,
            description: 'A short (3-5 word) description of the delegated task, for display.',
          },
          prompt: {
            type: 'string',
            required: true,
            description:
              'The complete, self-contained task for the subagent. It does not share this conversation context, so ' +
              'include the goal, acceptance criteria, exact file paths, constraints, and expected output format.',
          },
          run_in_background: {
            type: 'boolean',
            description:
              'Whether to run in the background and return a durable subagent id immediately. Defaults to true. ' +
              'Set false to wait for the result when your next action depends on it.',
          },
          model: {
            type: 'string',
            description:
              'Optional Antigravity model id for the subagent. Omit to use the plugin default model.',
          },
        },
        output: childOutput,
        isConcurrencySafe: () => true,
        async execute(args, exec) {
          const agent = exec.agent as
            | (NonNullable<typeof exec.agent> & {
                model?: { current(): { provider: string; model: string } | undefined };
              })
            | undefined;
          if (!agent) throw new Error(`${toolName} requires a calling agent (exec.agent was undefined)`);
          const current = agent.model?.current();
          const sessionIsAgy = options.isAgySession?.(String(agent.id)) === true;
          if (current?.provider === providerId || sessionIsAgy) {
            throw new Error(
              `${toolName} is suppressed: this session's main model is already Antigravity (${providerId}). ` +
                'Continue in the current session; delegating to another Antigravity subagent would only compete for the same pool slots.',
            );
          }
          const model = args.model?.trim() || options.defaultModel();
          if (!model) {
            throw new Error(`${toolName}: no Antigravity model is available. Run \`agy login\` and retry.`);
          }
          const request = {
            prompt: [{ type: 'text', text: args.prompt }] as ContentBlock[],
            parent: agent,
            agentOptions: { provider: providerId, model },
          };
          if (args.run_in_background !== false) {
            const started = await ctx.subagents.startActivation({
              provider: 'spawn',
              label: args.description,
              ...request,
              signal: exec.signal,
              delivery: 'parent',
            });
            return { kind: 'continuable' as const, subagentId: started.childId };
          }
          const activation = await ctx.subagents.startActivation({
            provider: 'spawn',
            label: args.description,
            ...request,
            signal: exec.signal,
            delivery: 'caller',
          });
          return settleForeground(activation, exec.signal);
        },
      }),
    );
  } catch {
    return undefined;
  }

  let disposeSection: (() => void) | undefined;
  try {
    disposeSection = ctx.systemPrompt.section({
      name: `tool:${toolName}`,
      order: SECTION_ORDER,
      text: (context) =>
        ctx.tools.get(toolName, context.scope) === undefined
          ? ''
          : `Use ${toolName} in the background by default. Start independent delegations together in one assistant ` +
            'message and continue useful work while they run. Set `run_in_background: false` only when your next ' +
            'action depends on that subagent result. The tool is intentionally unavailable when the main model is ' +
            'already Antigravity (anti-nesting guard).',
    });
  } catch {
    disposeSection = undefined;
  }

  return () => {
    try { disposeTool?.(); } catch {}
    try { disposeSection?.(); } catch {}
  };
}
