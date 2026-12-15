import { catalogStore, workflowEditor, workflowField, workflowCss, type Catalog } from './workflow';
import { registerApproval, type ApprovalContext } from './approval';
import { CURRENCY_PREF, displayCurrency } from './exchange';
import type { ReactNode } from 'react';
import type {
  SettingsFormActions,
  SettingsFormScope,
  SettingsFormShell,
  SettingsFieldState,
} from '@deepseek-ai/dsh-client-ui-primitives';
import { BALANCE_PREF, DEFAULT_THRESHOLDS, readThresholds, validThresholds } from './balance';
import type { RequireModule } from './index';

const FIELDS = ['poolSize', 'idleMinutes'] as const;

type Agent = { id: string; name: string; provider: string };
type FormScope = { modelDirectories?: Catalog['models']; uiSession?: { adapter: { current: Catalog['main'] } }; configForms: { get(id: string): SettingsFormScope<unknown> | undefined } };
type Projection = SettingsFormShell & { fields: Record<(typeof FIELDS)[number] | 'workflow', SettingsFieldState> };
type PageProps = SettingsFormActions & { useAcpConfig?<T>(select: (value: Projection) => T): T };
export type SettingsContext = ApprovalContext & {
  inject(services: string[], run: (scope: FormScope) => () => void): unknown;
  effect(setup: () => () => void, name: string): unknown;
  slots: {
    inject(name: string, register: () => unknown): unknown;
    register(
      options: { name: string; id: string; order?: number; label?: () => string; inject?: () => object },
      component: React.ComponentType<PageProps> | React.ComponentType<{ size?: number }>,
    ): unknown;
  };
}

export default { id: 'dsh-chord-settings', factory };

function factory(require: RequireModule) {
  const React = require('react');
  const { useCallback, useEffect, useState } = React;
  const P = require('@deepseek-ai/dsh-client-ui-primitives');
  type CopyProps = { t: ReturnType<typeof pickCopy> };
  const inject = ['slots'];

  const SECTION_ID = 'dsh-chord';

  const AGENTS_ROUTE = '/api/dsh-chord/agents';

  const PICKER_PREF = 'dsh-chord:model-picker';
  const QUOTA_PREF = 'dsh-chord:sidebar-quota';

  const h = React.createElement;
  const WorkflowEditor = workflowEditor(React);
  const catalog = catalogStore();

  const COPY = {
    zh: {
      label: '协奏曲',
      bridgeConfigTitle: '桥接配置',
      poolSize: ['并发上限', '所有本地后端共享，可设为 1 至 8。'],
      idleMinutes: ['空闲回收（分钟）', '超过此时间后关闭空闲会话，填 0 保持常驻。'],
      unavailable: '当前部署没有提供该配置命名空间。',
      readOnly: '该部署的设置为只读。',
      save: '保存',
      saving: '保存中…',
      saveFailed: '保存未被接受，请检查标记的字段。',
      reset: '恢复默认',
      overridden: '已覆盖',
      invalidNumber: '请输入数字，留空表示使用默认值。',
      agentsTitle: '本地模型提供方',
      agentsRefresh: '重试',
      agentsEmpty: '当前没有已挂载的本地 提供方。',
      agentsError: '无法加载提供方。若重试后仍失败，请检查 DSH 兼容性并更新协奏曲。',
      loading: '加载中…',
      composerGroup: '输入区',
      sidebarGroup: '侧栏',
      pickerTitle: '增强模型选择器',
      pickerHint:
        '厂商图标双栏面板与思考强度滑杆，兼容原生模型菜单的插件选项（如智能体团队）。关闭后使用 DSH 原生模型选择器。',
      currencyTitle: 'API 余额显示币种',
      currencyAuto: '跟随语言',
      currencyHint: '悬停提示和点击后的明细均显示所选币种。两种币种共用以下门限，换算时仅向 Frankfurter 查询汇率。',
      yellow: ['API 余额黄线', '充值余额低于此值时显示黄色，否则显示绿色。修改后立即生效。'],
      red: ['API 余额红线', '充值余额低于此值时显示红色。不含赠送余额。'],
      thresholdError: '金额须非负，最多两位小数，红线须低于黄线。',
      quotaTitle: '侧栏显示余额与额度',
      quotaHint: '悬停查看 DeepSeek 余额或 GLM 额度，点击查看明细。双环的外环和数字表示 5 小时已用比例，内环表示每周已用比例。其他提供方自动隐藏。',
    },
    en: {
      label: 'DSH Chord',
      bridgeConfigTitle: 'Bridge settings',
      poolSize: ['Concurrency limit', 'Allow 1 to 8 simultaneous requests across all local backends.'],
      idleMinutes: ['Idle timeout (minutes)', 'Close idle sessions after this interval. Set to 0 to keep them open.'],
      unavailable: 'This deployment does not serve that configuration namespace.',
      readOnly: 'Settings are read-only on this deployment.',
      save: 'Save',
      saving: 'Saving…',
      saveFailed: 'The deployment rejected these values; the marked fields were kept for fixing.',
      reset: 'Reset to default',
      overridden: 'Overridden',
      invalidNumber: 'Enter a number, or leave it empty for the default.',
      agentsTitle: 'Local providers',
      agentsRefresh: 'Retry',
      agentsEmpty: 'No local providers are mounted.',
      agentsError: 'Could not load providers. If retrying fails, check DSH compatibility and update Chord.',
      loading: 'Loading…',
      composerGroup: 'Composer',
      sidebarGroup: 'Sidebar',
      pickerTitle: 'Enhanced model picker',
      pickerHint:
        'Two-column panel with vendor icons and an effort slider; keeps plugin options of the native model menu (such as agent teams). Turn it off to use the stock picker.',
      currencyTitle: 'API balance currency',
      currencyAuto: 'Follow language',
      currencyHint: 'The tooltip and details use the selected currency. Both currencies share the thresholds below. Only rates are requested from Frankfurter.',
      yellow: ['API balance warning', 'Yellow below this amount, green otherwise. Changes apply immediately.'],
      red: ['API balance critical level', 'The ring turns red below this amount after conversion. Bonuses are excluded.'],
      thresholdError: 'Use nonnegative amounts with up to two decimals. Red must be below yellow.',
      quotaTitle: 'Balance and quota in the sidebar',
      quotaHint:
        'Hover for your DeepSeek balance or GLM quota. Click for details. With two rings, the outer ring and number show 5-hour usage, and the inner ring shows weekly usage. Hidden for other providers.',
    },
  } as const;

  function pickCopy() {
    try {
      const lang = String((typeof document !== 'undefined' && document.documentElement.lang) || '');
      if (lang.toLowerCase().startsWith('zh')) return COPY.zh;
      if (
        lang === '' &&
        typeof navigator !== 'undefined' &&
        String(navigator.language || '')
          .toLowerCase()
          .startsWith('zh')
      )
        return COPY.zh;
    } catch {}
    return COPY.en;
  }

  function createConfigController(scope: FormScope) {
    let formScope = null;
    try {
      formScope = scope.configForms.get(SECTION_ID);
    } catch {
      formScope = null;
    }
    if (!formScope || typeof P.SettingsFormModel !== 'function') return null;
    if (typeof P.settingsNumberField !== 'function') return null;
    const form = new P.SettingsFormModel(
      formScope,
      [...FIELDS.map((key) => P.settingsNumberField(key)), workflowField],
    );
    const store = form.bind(() => {
      const projection: Projection = { ...form.shell(), fields: {} as Projection['fields'] };
      for (const key of [...FIELDS, 'workflow'] as const) {
        try {
          projection.fields[key] = form.field(key);
        } catch {
          projection.fields[key] = { text: '', overridden: false, invalid: false };
        }
      }
      return projection;
    });
    return { form, store, actions: form.actions() };
  }

  function ConfigPanel(props: PageProps & CopyProps) {
    const { t } = props;

    const state = typeof props.useAcpConfig === 'function' ? props.useAcpConfig((value) => value) : null;
    if (!state) {
      return h('p', { className: 'acpb-sectionIntro' }, t.unavailable);
    }
    const children = [];
    for (const key of FIELDS) {
      const [label, hint] = t[key];
      children.push(
        h(P.SettingsValueField, {
          key,
          id: 'acpb-' + key,
          label,
          hint,
          numeric: true,
          invalidLabel: t.invalidNumber,
          overriddenLabel: t.overridden,
          resetLabel: t.reset,
          disabled: !state.writable,
          ...state.fields[key],
          onEdit: (text) => props.edit(key, text),
          onReset: () => props.resetField(key),
        }),
      );
    }
    children.push(h(WorkflowEditor, {
      key: 'workflow', field: state.fields.workflow, zh: t === COPY.zh, catalog,
      disabled: !state.writable || state.saving,
      edit: text => props.edit('workflow', text), reset: () => props.resetField('workflow'),
    }));
    const labels = {
      save: t.save,
      saving: t.saving,
      saveFailed: t.saveFailed,
      readOnly: t.readOnly,
      unavailable: t.unavailable,
    };
    return h(P.SettingsForm, { labels, state, onSave: props.save, onDiscard: props.discard, children });
  }

  function readPref(key: string, fallback: string) {
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch {
      return fallback;
    }
  }

  function writePref(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value);
    } catch {}
    try {
      window.dispatchEvent(new CustomEvent(key));
    } catch {}
  }

  function Section({ title, children }: { title: string; children?: ReactNode }) {
    return h('section', { className: 'acpb-section' }, h('h3', { className: 'acpb-sectionTitle' }, title), children);
  }

  function Row({ title, hint, control }: { title: string; hint: string; control: ReactNode }) {
    return h(
      'div',
      { className: 'acpb-row' },
      h(
        'div',
        { className: 'acpb-rowText' },
        h('div', { className: 'acpb-rowTitle' }, title),
        hint ? h('div', { className: 'acpb-rowHint' }, hint) : null,
      ),
      h('div', { className: 'acpb-rowControl' }, control),
    );
  }

  function SwitchControl({ label, checked, onChange }: { label: string; checked: boolean; onChange(value: boolean): void }) {
    if (typeof P.Switch === 'function') return h(P.Switch, { checked, label, onChange });
    return h('input', {
      type: 'checkbox',
      checked,
      'aria-label': label,
      onChange: (event) => onChange(event.target.checked),
    });
  }

  function AgentsSection({ t }: CopyProps) {
    const [agents, setAgents] = useState<Agent[] | null | false>(null);
    const [attempt, retry] = useState(0);
    useEffect(() => {
      const controller = new AbortController();
      fetch(AGENTS_ROUTE, { signal: controller.signal, headers: { accept: 'application/json' } })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (controller.signal.aborted) return;
          if (!data?.ok || !Array.isArray(data.agents)) throw new Error('Invalid provider list');
          setAgents(
            data.agents.filter(
              (agent: Agent) =>
                typeof agent?.provider === 'string' &&
                agent.provider &&
                typeof agent.id === 'string' &&
                typeof agent.name === 'string',
            ),
          );
        })
        .catch(() => {
          if (!controller.signal.aborted) setAgents(false);
        });
      return () => controller.abort();
    }, [attempt]);
    let content;
    if (agents === false) {
      content = h(
        'div',
        { role: 'alert', className: 'acpb-error' },
        t.agentsError,
        h(
          P.Button,
          {
            variant: 'outline',
            size: 'sm',
            onClick: () => {
              setAgents(null);
              retry(attempt + 1);
            },
          },
          t.agentsRefresh,
        ),
      );
    } else if (!agents?.length) {
      content = h('p', { className: 'acpb-sectionIntro', role: 'status' }, agents ? t.agentsEmpty : t.loading);
    } else {
      content = h(
        'ul',
        { className: 'acpb-agentList' },
        agents.map((agent) =>
          h(
            'li',
            { key: agent.id, className: 'acpb-agent' },
            h('span', { className: 'acpb-agentName' }, agent.name),
            h('code', { className: 'acpb-agentId' }, agent.provider),
          ),
        ),
      );
    }
    return h(Section, { title: t.agentsTitle }, content);
  }

  function usePref(key: string, fallback: string) {
    const [value, setValue] = useState(() => readPref(key, fallback));
    useEffect(() => {
      const sync = () => setValue(readPref(key, fallback));
      window.addEventListener(key, sync);
      return () => window.removeEventListener(key, sync);
    }, [key, fallback]);
    const set = useCallback(
      (next: string) => {
        setValue(next);
        writePref(key, next);
      },
      [key],
    );
    return [value, set] as const;
  }

  function BalanceSettings({ t, currency }: CopyProps & { currency: string }) {
    const [draft, setDraft] = useState(() => {
      const { yellow, red } = readThresholds();
      return { yellow: String(yellow), red: String(red) };
    });
    const amount = (text: string) => /^\d+(?:\.\d{1,2})?$/.test(text.trim()) ? Number(text) : NaN;
    const values = (fields: typeof draft) => ({ yellow: amount(fields.yellow), red: amount(fields.red) });
    const invalid = !validThresholds(values(draft));
    return h('div', { className: 'acpb-thresholds' }, (['yellow', 'red'] as const).map(key => {
      const edit = (text: string) => {
        const next = { ...draft, [key]: text };
        setDraft(next);
        const thresholds = values(next);
        if (validThresholds(thresholds)) writePref(BALANCE_PREF, JSON.stringify(thresholds));
      };
      return h(P.SettingsValueField, {
        key, id: 'acpb-balance-' + key, label: t[key][0] + ' (' + currency + ')', hint: t[key][1],
        text: draft[key], numeric: true, disabled: false, invalid, invalidLabel: t.thresholdError,
        overridden: draft[key] !== String(DEFAULT_THRESHOLDS[key]), overriddenLabel: t.overridden,
        resetLabel: t.reset, onEdit: edit, onReset: () => edit(String(DEFAULT_THRESHOLDS[key])),
      });
    }));
  }

  function AppearanceSettings({ t }: CopyProps) {
    const [picker, setPicker] = usePref(PICKER_PREF, 'panel');
    const [quota, setQuota] = usePref(QUOTA_PREF, 'on');
    const [preference, setPreference] = usePref(CURRENCY_PREF, 'auto');
    const currency = displayCurrency(t === COPY.zh ? 'zh' : 'en', preference);
    return h(
      React.Fragment,
      null,
      h(
        Section,
        { title: t.composerGroup },
        h(Row, {
          title: t.pickerTitle,
          hint: t.pickerHint,
          control: h(SwitchControl, {
            label: t.pickerTitle,
            checked: picker !== 'native',
            onChange: (next) => setPicker(next ? 'panel' : 'native'),
          }),
        }),
      ),
      h(
        Section,
        { title: t.sidebarGroup },
        h(Row, {
          title: t.quotaTitle,
          hint: t.quotaHint,
          control: h(SwitchControl, {
            label: t.quotaTitle,
            checked: quota !== 'off',
            onChange: (next) => setQuota(next ? 'on' : 'off'),
          }),
        }),
        h(Row, {
          title: t.currencyTitle,
          hint: t.currencyHint,
          control: h('select', {
            className: 'acpb-currency', value: preference, 'aria-label': t.currencyTitle,
            onChange: (event: React.ChangeEvent<HTMLSelectElement>) => setPreference(event.target.value),
          },
          h('option', { value: 'auto' }, t.currencyAuto + (preference === 'auto' ? ' (' + currency + ')' : '')),
          h('option', { value: 'CNY' }, '¥ CNY'),
          h('option', { value: 'USD' }, '$ USD')),
        }),
        h(BalanceSettings, { t, currency }),
      ),
    );
  }

  function AcpSettingsPage(props: PageProps) {
    const t = pickCopy();
    return h(
      'div',
      { className: 'acpb-root' },
      h(AgentsSection, { t }),
      h(Section, { title: t.bridgeConfigTitle }, h(ConfigPanel, { ...props, t })),
      h(AppearanceSettings, { t }),
    );
  }

  const CSS = [
    ...workflowCss,
    '[data-slot="conversation.composer"]:has(.chord-approval) > [data-chain-overlay-fallback="conversation.composer"]{display:contents!important}',
    '.chord-approval{order:-1;flex:none;padding:4px calc(var(--dsh-composer-side-clearance,0px) + 16px) 6px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:18px}',
    '.chord-approval section{margin:auto;max-width:var(--dsh-chat-content-width,740px)}',
    '.chord-approval header,.chord-actions,.chord-toggle{display:flex;align-items:center;gap:6px}',
    '.chord-approval header{padding:6px 8px 6px 15px;border:1px solid var(--dsw-alias-border-l2);border-radius:26px;background:var(--dsw-specific-input-major);flex-wrap:wrap}',
    '.chord-toggle{flex:1 1 135px;min-width:0;padding:4px 0;border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}',
    '.chord-toggle strong{font-weight:500;overflow-wrap:anywhere}',
    '.chord-toggle svg{flex:none;color:var(--dsw-alias-label-secondary)}',
    '.chord-toggle svg:first-child{color:var(--dsw-alias-state-warn-primary)}',
    '.chord-actions{margin-left:auto;flex-wrap:wrap}',
    '.chord-actions button{border-radius:999px}',
    '.chord-approval [role=alert]{padding:4px 16px}',
    '.chord-review{max-height:min(24vh,210px);overflow:auto;margin:6px 10px 0;padding:8px 10px;white-space:pre-wrap;overflow-wrap:anywhere;tab-size:4;border-radius:12px;background:color-mix(in srgb,currentColor 4%,transparent)}',
    '.chord-meta{color:var(--dsw-alias-label-secondary);font-size:12px}',
    '.chord-meta:first-child{color:var(--dsw-alias-label-primary);font-weight:500}',
    '.chord-review pre{margin:7px 0 0;background:color-mix(in srgb,currentColor 4%,transparent);border-radius:8px;overflow:hidden;font:12px/19px ui-monospace,monospace;white-space:pre-wrap}',
    '.chord-review pre span{display:block;padding:0 9px}',
    '.chord-review .added{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 14%,transparent)}',
    '.chord-review .removed{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 13%,transparent)}',
    '.chord-review .hunk{color:var(--dsw-alias-label-secondary);font-size:11px}',
    '.acpb-root{min-width:0;overflow-wrap:anywhere;display:flex;flex-direction:column;gap:20px;max-width:720px;color:var(--dsw-alias-label-primary)}',
    '.acpb-section{display:flex;flex-direction:column;min-width:0}',
    '.acpb-sectionTitle{margin:0 0 8px;font-size:16px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary)}',
    '.acpb-sectionIntro{margin:4px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
    '.acpb-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:24px;padding:16px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2)}',
    '.acpb-row:last-child{border-bottom:0}',
    '.acpb-rowText{flex:1 1 14rem;min-width:0}',
    '.acpb-rowTitle{font-size:14px;line-height:20px}',
    '.acpb-rowHint{margin-top:4px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
    '.acpb-rowControl{max-width:100%;flex:none;display:flex;align-items:center}',
    '.acpb-error{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12px;line-height:18px;color:var(--dsw-alias-state-error-primary)}',
    '.acpb-currency{max-width:100%;padding:6px 8px;font:inherit;color:inherit;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md)}',
    '.acpb-thresholds{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:16px;padding-top:16px}',
    '.acpb-agentList{list-style:none;margin:4px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));gap:8px}',
    '.acpb-agent{min-width:0;border:0.5px solid var(--dsw-alias-settings-card-stroke);background:var(--dsw-alias-settings-card-fill);border-radius:var(--dsw-radius-xl);padding:12px 14px}',
    '.acpb-agentName{font-size:14px;line-height:22px;font-weight:500}',
    '.acpb-agentId{display:block;margin-top:2px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
  ].join('\n');

  function ChordIcon({ size = 16 }) {
    return h(
      'svg',
      {
        width: size, height: size, viewBox: '-34 -3 168 168', 'aria-hidden': true,
        fill: 'none', stroke: 'currentColor',
      },
      h('path', { transform: 'translate(49 81) skewX(10) scale(1.29 1) translate(-50 -81)', d: 'M35 101C18 92 32 72 58 71C82 70 100 78 100 96C100 115 79 126 53 126C22 126 0 112 0 91C0 69 23 55 44 42C63 30 72 23 67 17C60 8 36 17 42 38L70 134C75 151 60 162 40 162C22 162 10 155 10 145C10 130 36 129 36 143C36 146 35 149 32 151C46 154 62 149 58 138L29 42C22 18 42 0 62 0C80 0 89 15 84 31C77 54 46 59 26 76C5 95 26 114 53 114C73 114 86 106 81 96C74 81 33 83 37 100Q37.6 102.2 35 101Z', fill: 'currentColor', stroke: 'none' }),
    );
  }

  function apply(ctx: SettingsContext) {
    try {
      registerApproval(ctx, require, () => pickCopy() === COPY.zh);
    } catch (error) {
      console.warn('dsh-chord: using native approval layout', error);
    }
    let controller: ReturnType<typeof createConfigController> = null;
    if (typeof ctx.inject === 'function') {
      ctx.inject(['modelDirectories', 'uiSession'], scope => {
        return catalog.attach({ models: scope.modelDirectories, main: scope.uiSession?.adapter.current });
      });
      ctx.inject(['configForms'], (scope) => {
        try {
          controller = createConfigController(scope);
        } catch (error) {
          console.warn('[dsh-chord] config controller unavailable', error);
        }
        return () => {
          const previous = controller;
          controller = null;
          previous?.form?.dispose();
        };
      });
    }
    try {
      const style = document.createElement('style');
      style.textContent = CSS;
      document.head.appendChild(style);
      if (typeof ctx.effect === 'function') {
        ctx.effect(() => () => style.remove(), 'dsh-chord: settings surface teardown');
      }
    } catch (error) {
      console.warn('[dsh-chord] settings stylesheet skipped', error);
    }
    try {
      const pageProps = () => (controller ? { hooks: { acpConfig: controller.store }, ...controller.actions } : {});
      ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          { name: 'settings.section', id: SECTION_ID, order: 20, label: () => pickCopy().label, inject: pageProps },
          AcpSettingsPage,
        ),
      );
      ctx.slots.inject('settings.section.icon', () =>
        ctx.slots.register({ name: 'settings.section.icon', id: SECTION_ID }, ChordIcon),
      );
    } catch (error) {
      console.warn('[dsh-chord] settings section registration failed', error);
    }
  }

  return { inject, apply };
}
