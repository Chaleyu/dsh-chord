import type { Context } from '@deepseek-ai/cordis';
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { defaultWorkflowText, parseWorkflow } from '../workflow.js';
import { childOutput, settleForeground } from './subagent-tool.js';

const guide = 'For explicit skills (including /chord-plan, /chord-review, /chord-help and /chord-arena), follow only that skill, never add automatic stages. Otherwise follow the configured Chord stages in order for substantive tasks. Use chord_roles first. Skip all stages outside user scope, especially implementation for read-only requests. Delegate each applicable stage with subagent_chord, including the user constraints and relevant evidence from earlier stages. Stop on blocking findings or refusal. Never use a stage to expand permissions. Summarize results and unverified items.';

function nested(header: { origin?: string; delegationDepth?: number }) {
  return header.origin === 'subagent' || (header.delegationDepth ?? 0) > 0;
}

export function registerWorkflow(ctx: Context, read: () => unknown) {
  if (typeof ctx.llm.listProviders !== 'function' || typeof ctx.llm.listModels !== 'function' ||
      typeof ctx.llm.resolveModelInfo !== 'function' || typeof ctx.llm.resolveCallConfig !== 'function') {
    ctx.logger?.warn?.('Chord workflow paused due to missing DSH model APIs. Update Chord. 缺少模型接口，工作流已暂停，请更新协奏曲。');
    return () => {};
  }
  const workflow = () => {
    const raw = read() ?? defaultWorkflowText;
    if (typeof raw !== 'string') throw new Error('Invalid Chord workflow');
    return parseWorkflow(raw);
  };
  const disposers: Array<() => void> = [];
  const dispose = () => { for (const off of disposers.splice(0).reverse()) off(); };
  try {
    disposers.push(ctx.tools.register(defineTool({
      name: 'chord_roles',
      description: 'Inspect ordered Chord workflow roles and their configured routes. Empty routes inherit the parent model. Pass provider to list its live models and effort IDs.',
      parameters: { provider: { type: 'string' } },
      output: { schema: { type: 'string' }, render: (_, text) => [{ type: 'text', text }] },
      isConcurrencySafe: () => true,
      async execute({ provider }, { signal }) {
        const config = workflow();
        const providers = ctx.llm.listProviders().map(item => item.id);
        if (!provider) return JSON.stringify({ ...config, providers });
        if (!providers.includes(provider)) throw new Error('Unknown provider');
        const models = [];
        for (const model of await ctx.llm.listModels(provider)) {
          signal.throwIfAborted();
          try {
            const info = await ctx.llm.resolveModelInfo(provider, model.id, signal);
            models.push({ id: model.id, efforts: info.reasoning?.efforts.map(entry => entry.id) ?? [] });
          } catch {
            signal.throwIfAborted();
            models.push({ id: model.id, unavailable: true });
          }
        }
        return JSON.stringify({ provider, models });
      },
    })));
    disposers.push(ctx.tools.register(defineTool({
      name: 'subagent_chord',
      description: 'Run one configured Chord stage only when requested or Chord automatic mode is active. Use the exact role from chord_roles. Supply full task context and constraints. Wait by default. Use background only for independent work.',
      parameters: {
        role: { type: 'string', required: true },
        prompt: { type: 'string', required: true },
        run_in_background: { type: 'boolean' },
      },
      output: childOutput,
      async execute(args, { agent, signal }) {
        signal.throwIfAborted();
        if (!agent || nested(agent.session.header)) throw new Error('Chord requires a top-level session');
        const stage = workflow().stages.find(item => item.role === args.role.trim());
        if (!stage || !args.prompt.trim()) throw new Error('Check the role in chord_roles and provide a task');
        const { role, brief, provider, model, effort } = stage;
        const agentOptions = provider ? { provider, model, ...(effort ? { reasoningEffort: ReasoningEffortId(effort) } : {}) } : undefined;
        if (agentOptions) await ctx.llm.resolveCallConfig(agentOptions, signal);
        signal.throwIfAborted();
        const child = await ctx.subagents.startActivation({
          parent: agent, provider: 'spawn', label: role, signal,
          delivery: args.run_in_background ? 'parent' : 'caller',
          ...(agentOptions ? { agentOptions } : {}),
          prompt: [{ type: 'text', text: ['Chord role: ' + role, brief, 'Do not delegate further. Respect the original scope, permissions and refusals.', args.prompt].join('\n\n') }],
        });
        if (args.run_in_background) return { kind: 'continuable' as const, subagentId: child.childId };
        return settleForeground(child, signal);
      },
    })));
    disposers.push(ctx.systemPrompt.section({
      name: 'chord:workflow', order: 116.6,
      text(context) {
        if (!context.session || nested(context.session.header) || !ctx.tools.get('subagent_chord', context.scope)) return '';
        try { return workflow().automatic ? guide : ''; }
        catch { return 'Invalid Chord workflow. Ask the user to fix it in Settings before using Chord.'; }
      },
    }));
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
