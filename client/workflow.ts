import { defaultWorkflow, defaultWorkflowText, parseWorkflow, stage, type Stage, type Workflow } from '../src/workflow';
import type { Models, Named, Store } from '../vendor/zui/types';
import type { SettingsFieldState } from '@deepseek-ai/dsh-client-ui-primitives';

export type Catalog = { main?: Store<{ key: string }>; models?: Models };
export function catalogStore() {
  let current: Catalog = {};
  const listeners = new Set<() => void>();
  function publish(value: Catalog) {
    current = value;
    for (const listener of listeners) listener();
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => current,
    attach(value: Catalog) {
      publish(value);
      return () => { if (current === value) publish({}); };
    },
  };
}

const localDefaults = [
  ['规划', '只读检查任务和依赖，列明假设、验收条件与最小可验证改动。'],
  ['实现', '仅实现约定范围，保留无关改动。运行针对性检查并报告改动路径和证据。'],
  ['评审', '独立只读审查差异，检查正确性、权限、边界和回归。标注路径和行号。'],
  ['验证', '复现验收检查，报告实际结果、失败项和未验证风险。不要修改源码。'],
] as const;

type Props = {
  catalog: Store<Catalog>;
  field: SettingsFieldState;
  zh: boolean;
  disabled: boolean;
  edit(text: string): void;
  reset(): void;
};

export const workflowField = {
  field: 'workflow',
  format: (value: unknown) => typeof value === 'string' ? value : defaultWorkflowText,
  parse(text: string) {
    try { return { kind: 'set' as const, value: JSON.stringify(parseWorkflow(text)) }; }
    catch { return undefined; }
  },
};

const noop = () => {};
export function workflowEditor(React: typeof import('react')) {
  const h = React.createElement;
  function useSnapshot<T>(store?: Store<T>) {
    return React.useSyncExternalStore(React.useCallback((notify: () => void) => store?.subscribe(notify) ?? noop, [store]), () => store?.getSnapshot());
  }
  return function WorkflowEditor({ field, zh, disabled, edit, reset, catalog }: Props) {
    const { main, models } = React.useSyncExternalStore(catalog.subscribe, catalog.getSnapshot);
    const binding = useSnapshot(main);
    const directory = React.useMemo(() => {
      try { return binding?.key && models ? models.directoryFor(binding.key).store : undefined; }
      catch { return undefined; }
    }, [models, binding]);
    const groups = useSnapshot(directory)?.groups ?? [];
    const tr = (cn: string, en: string) => zh ? cn : en;
    let flow: Workflow;
    try {
      const raw = field.text ?? defaultWorkflowText;
      if (!field.invalid) parseWorkflow(raw);
      flow = JSON.parse(raw);
      if (!Array.isArray(flow.stages) || flow.stages.some(s => !s || typeof s.role !== 'string' || typeof s.brief !== 'string')) throw new Error();
    } catch {
      return h('div', null, tr('工作流配置无效。', 'Invalid workflow.'), h('button', { type: 'button', disabled, onClick: reset }, tr('重置', 'Reset')));
    }
    const { stages } = flow;
    const localized = (item: Stage) => {
      const index = defaultWorkflow.stages.findIndex(s => s.role === item.role);
      const copy = zh ? localDefaults[index] : undefined;
      return {
        role: copy?.[0] ?? item.role,
        brief: copy && defaultWorkflow.stages[index]?.brief === item.brief ? copy[1] : item.brief,
      };
    };
    const update = (patch: Partial<Workflow>) => edit(JSON.stringify({ ...flow, ...patch }));
    const button = (title: string, action: () => void, blocked = false) =>
      h('button', { type: 'button', disabled: disabled || blocked, onClick: action }, title);
    return h('details', { className: 'chord-flow' },
      h('summary', null, tr('工作流', 'Workflow'), ' · ', stages.map(s => localized(s).role || '…').join(' → ')),
      h('p', null, tr('用 /chord 启动。阶段由主模型依次协调，子智能体沿用 DSH 会话权限。', 'Run /chord. The main model coordinates stages. Children use DSH session permissions.')),
      h('label', null, h('input', { type: 'checkbox', checked: flow.automatic, disabled,
        onChange: () => update({ automatic: !flow.automatic }) }), tr('所有主会话自动使用工作流', 'Use automatically in all main sessions')),
      ...stages.map((item, i) => {
        const change = (patch: Partial<Stage>) => update({ stages: stages.map((s, j) => i === j ? { ...s, ...patch } : s) });
        const move = (to: number) => {
          const copy = stages.slice();
          copy.splice(i, 1);
          copy.splice(to, 0, item);
          update({ stages: copy });
        };
        const group = groups.find(g => g.id === item.provider);
        const model = group?.models.find(m => m.id === item.model);
        const choice = (name: string, value: string, options: Named[], fallback: string, select: (value: string) => void) =>
          h('select', { 'aria-label': name, disabled: disabled || (!value && !options.length), value,
            onChange: (e: React.ChangeEvent<HTMLSelectElement>) => select(e.target.value) },
            h('option', { value: '' }, fallback),
            value && !options.some(o => o.id === value) ? h('option', { value }, value + ' · ' + tr('未列出', 'Not listed')) : null,
            ...options.map(o => h('option', { key: o.id, value: o.id }, o.name || o.id)));
        return h('fieldset', { key: i, disabled },
          h('div', null, String(i + 1).padStart(2, '0'),
            h('input', { 'aria-label': tr('角色', 'Role'), value: localized(item).role, maxLength: 60, placeholder: tr('角色名', 'Role name'),
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => change({ role: e.target.value, brief: localized(item).brief }) }),
            button(tr('上移', 'Up'), () => move(i - 1), !i),
            button(tr('下移', 'Down'), () => move(i + 1), i === stages.length - 1),
            button(tr('移除', 'Remove'), () => update({ stages: stages.filter((_, j) => j !== i) }), stages.length === 1)),
          h('textarea', { 'aria-label': tr('阶段指令', 'Stage instructions'), rows: 3, value: localized(item).brief, maxLength: 3000,
            placeholder: tr('任务、约束和交付物', 'Task, constraints and deliverables'),
            onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => change({ brief: e.target.value }) }),
          h('div', null,
            choice(tr('提供方', 'Provider'), item.provider, groups, tr('继承主模型', 'Inherit model'), provider => change({ provider, model: '', effort: '' })),
            choice(tr('模型', 'Model'), item.model, group?.models ?? [], tr('选择模型', 'Choose model'), model => change({ model, effort: '' })),
            choice(tr('推理强度', 'Reasoning'), item.effort, model?.reasoning?.efforts ?? [], tr('默认强度', 'Default effort'), effort => change({ effort }))));
      }),
      !groups.length && h('p', null, tr('打开会话后可从模型目录选择。', 'Open a session to select a model from its directory.')),
      h('div', null, button(tr('＋ 添加阶段', '+ Add stage'), () => update({ stages: [...stages, stage()] }), stages.length >= 12),
        button(tr('恢复默认流程', 'Restore defaults'), () => update(defaultWorkflow))),
      field.invalid && h('p', { role: 'alert' }, tr('请填写唯一角色名、指令及完整模型，或继承主模型。', 'Enter unique roles, instructions and complete model routes or inherit the parent model.')));
  };
}

export const workflowCss = [
  '.chord-flow{min-width:0;width:100%;font-size:13px;line-height:1.55;overflow-wrap:anywhere}',
  '.chord-flow summary{cursor:pointer;font-weight:500;padding:10px 0}',
  '.chord-flow p,.chord-flow fieldset{color:var(--dsw-alias-label-secondary)}',
  '.chord-flow fieldset{min-width:0;margin:10px 0;padding:12px;display:grid;gap:8px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px}',
  '.chord-flow div{display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
  '.chord-flow :is(input:not([type=checkbox]),textarea,select,button){font:inherit;min-width:0;max-width:100%;color:var(--dsw-alias-label-primary);background:var(--dsw-specific-input-major);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:5px 8px;box-sizing:border-box}',
  '.chord-flow textarea{width:100%;resize:vertical}',
  '.chord-flow select,.chord-flow input:not([type=checkbox]){flex:1 1 120px}',
  '.chord-flow button:enabled{cursor:pointer}',
  '.chord-flow :disabled{opacity:.55}',
  '.chord-flow [role=alert]{color:var(--dsw-alias-danger,#d65850)}',
];
