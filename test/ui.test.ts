import assert from 'node:assert/strict';
import test from 'node:test';
import type { Limit, SlotProps } from '../vendor/zui/types.js';

import { mountClientBundle, type ElementStub } from './helpers/client-harness.ts';

const root = new URL('..', import.meta.url);

test('vendored zui host half keeps its identity', async () => {
  const host = await import('../dist/ui/zui-host.js');
  assert.deepEqual([...host.inject], ['connection', 'credentials']);
  assert.equal(typeof host.apply, 'function');
  assert.equal(typeof host.Config, 'object');
});

test('quota keeps all windows and distinguishes unknown, exhausted, stale and empty results', async () => {
  const { window } = await mountClientBundle(new URL('client.js', root), { inspectZui: true });
  const { parseQuota, QuotaPanel, QuotaButton, makeT } = window.inspectZui;
  const limits: Limit[] = [null, '', 0, 99.9, '100'].map(percentage => ({ type: 'TOKENS_LIMIT', unit: 6, percentage }));
  limits.push({ type: 'EXTRA', percentage: 30 });
  const snap = parseQuota({ ok: true, quota: { limits } });
  assert.deepEqual(snap.windows.map(w => w.usedPct), [null, null, 0, 99.9, 100, 30]);
  const render = (snap: ReturnType<typeof parseQuota> | null, error?: string) => JSON.stringify(QuotaPanel({ quota: { snap, error }, lang: 'en', t: makeT(null, 'en') }));
  const button = (snap: object, error?: string) =>
    QuotaButton({ lang: 'zh', t: makeT(null, 'zh'), quota: { snap, error } }).children[0].props;
  const usage = (five: number | null, week: number | null, number?: number) => parseQuota({ ok: true, quota: { limits: [
    { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: five },
    { type: 'CREDIT_LIMIT', unit: 6, number, percentage: week },
  ] } });
  const rings = (...args: Parameters<typeof usage>) => JSON.stringify(button(usage(...args)).children);
  assert.equal(button(usage(40, 16)).label, '5 小时已用 40% · 每周已用 16%');
  assert.equal(button(usage(40, null)).label, '5 小时限额 · 剩余 60%');
  assert.doesNotMatch(button(usage(40, 16), 'offline').label, /%/);
  assert.doesNotMatch(JSON.stringify(button(snap).children), /dsc-quota-ring/);
  const ringNodes = (five: number | null, week: number) => button(usage(five, week)).children.children[1].children[0].children[0] as ElementStub[];
  assert.deepEqual(ringNodes(60, 25.5).map(ring => [
    ring.props['data-kind'], ring.props['data-tone'], ring.children[1].props.strokeDashoffset,
  ]), [['fiveHour', 'warn', 40], ['weekly', 'ok', 74.5]]);
  assert.equal(button(usage(59.9, 85)).children.children[0], '59.9%');
  assert.equal(button(usage(0, 100)).children.children[0], '0%');
  assert.match(rings(59.9, 60), /"fiveHour","data-tone":"ok".*?"weekly","data-tone":"warn"/);
  assert.match(rings(85, 84.9), /"fiveHour","data-tone":"error".*?"weekly","data-tone":"warn"/);
  const trigger = button(usage(100, 0)).children;
  assert.equal(trigger.props['aria-expanded'], false);
  assert.doesNotMatch(render(usage(100, 0)), /dsc-quota-ring/);
  const icon = trigger.children[1];
  const [outer, inner] = icon.children[0].children[0];
  assert.equal(icon.props.height, 24);
  assert.equal(outer.children[0].props.r * 2 + icon.props.strokeWidth, icon.props.height);
  assert.equal(outer.children[1].props.strokeDashoffset, 0);
  assert.ok(inner.children[0].props.r < outer.children[0].props.r);
  assert.equal(ringNodes(null, 40)[0]!.children[0].props.r, outer.children[0].props.r);
  assert.equal(rings(0, 100).match(/dsc-quota-arc/g)?.length, 1);
  assert.match(rings(0, 85, 1), /"data-kind":"weekly","data-tone":"error"/);
  assert.doesNotMatch(rings(0, 85, 2), /"data-kind":"weekly"/);
  assert.doesNotMatch(rings(100, null), /dsc-quota-arc/);
  assert.match(render(snap, 'offline'), /out of date/);
  assert.match(render(snap), /0% left/);
  assert.match(render(snap), /0.1% left/);
  assert.match(render(snap), /100% left/);
  assert.match(render(parseQuota({ ok: true, quota: null })), /No quota data/);
  assert.match(render(null, 'offline'), /offline/);
  assert.equal(parseQuota({ ok: false, configured: false }).kind, 'unconfigured');
});

test('sidebar follows the main model directory and resets DeepSeek wallets across accounts', async () => {
  const events = new Map();
  let current: { key: string };
  const signedIn = { view: { status: 'credential-stored', links: { usageUrl: 'https://example.test/usage' } } };
  const directories = {
    main: { routable: true, current: { provider: 'deepseek-account', model: 'deepseek-v4' } },
    other: { routable: true, current: { provider: 'zai-coding-cn', model: 'glm-5' } },
  };
  const balance = {
    status: 'ready',
    value: [{ currency: 'CNY', balance: '1234.569' }, { currency: 'USD', balance: '0.0099999999999999999' }, { currency: 'USD', balance: '-0.001' }],
    bonusWallets: [{ currency: 'CNY', balance: '0' }, { currency: 'USD', balance: '1e-400' }],
  };
  let requests = 0;
  const bundle = await mountClientBundle(new URL('client.js', root), {
    inspectZui: true, storage: { 'dsh-chord:model-picker': 'native' },
    fetch: async (url, options) => {
      requests++;
      assert.equal(url, 'https://api.frankfurter.dev/v2/rate/USD/CNY');
      assert.equal(options?.credentials, 'omit');
      assert.equal(options?.referrerPolicy, 'no-referrer');
      assert.equal(options?.body, undefined);
      return Response.json({ base: 'USD', quote: 'CNY', rate: 7 });
    },
    on: (event, handler) => { events.set(event, handler); return () => events.delete(event); },
    main: { getSnapshot: () => current },
    accountUi: { getSnapshot: () => signedIn, clientMetadata: locale => ({ locale }) },
    account: { getBalance: async metadata => {
      assert.deepEqual(metadata, { locale: 'zh' });
      return { ok: true, value: balance };
    } },
    modelDirectories: { directoryFor: id => ({ store: { getSnapshot: () => directories[id as keyof typeof directories] } }) },
  });
  assert.deepEqual(bundle.failures, []);
  const sidebar = bundle.registered.find(entry => entry.id === 'dsh-chord-sidebar-quota');
  assert.ok(sidebar);
  assert.equal(sidebar.name, 'sidebar.footer.action');
  assert.equal(sidebar.Component({ wide: false }), null);
  const card = (id = 'main') => {
    current = { key: id };
    const node = sidebar.Component({ wide: true });
    return node.type(node.props)?.props;
  };
  const first = card();
  assert.equal(first.deepseek, true);
  const snap = await first.load();
  assert.deepEqual(snap.wallets.map((row: { amount: string }) => row.amount), ['¥1,234.63', '<¥0.01']);
  const { QuotaPanel, QuotaButton, makeT } = bundle.window.inspectZui;
  const tooltip = QuotaButton({ ...first, quota: { snap }, t: makeT(null, 'zh') }).children[0].props;
  assert.equal(tooltip.label, '账户余额 · ¥1,234.63 / 赠送余额 · <¥0.01');
  assert.equal(requests, 1);
  balance.value = [{ currency: 'CNY', balance: '100' }];
  balance.bonusWallets = [{ currency: 'CNY', balance: '500' }];
  const trigger = tooltip.children;
  assert.equal(trigger.props['aria-haspopup'], 'dialog');
  assert.equal(trigger.props['aria-expanded'], false);
  assert.equal(trigger.props['aria-label'], 'DeepSeek 余额');
  assert.doesNotMatch(JSON.stringify(trigger), /1,234|% left/);
  const tone = (snapshot: object, error?: string) => QuotaButton({
    ...first, quota: { snap: snapshot, error }, t: makeT(null, 'en'), lang: 'en',
  }).children[0].props.children.children[1].props['data-tone'];
  assert.equal(tone(snap), 'ok');
  assert.equal(tone(snap, 'offline'), undefined);
  assert.equal(tone({ ...snap, stale: true }), undefined);
  const balanceTone = async (amount: string) => {
    balance.value[0]!.balance = amount;
    return tone(await first.load());
  };
  assert.equal(await balanceTone('100'), 'ok');
  assert.equal(await balanceTone('99.9999999999999999999'), 'warn');
  assert.equal(await balanceTone('20'), 'warn');
  assert.equal(await balanceTone('19.99'), 'error');
  assert.equal(await balanceTone('0'), 'error');
  assert.equal(await balanceTone('-1'), 'error');
  const settings = bundle.registered.find(entry => entry.name === 'settings.section')!;
  const sidebarSettings = () => {
    const appearance = settings.Component({}).children[2];
    return appearance.type(appearance.props).children[1].children;
  };
  const fields = () => {
    const panel = sidebarSettings()[2];
    return panel.type(panel.props).children[0].map((field: ElementStub) => field.props);
  };
  assert.deepEqual(fields().map((field: SlotProps) => field.text), ['100', '20']);
  fields()[0].onEdit('150.50');
  fields()[1].onEdit('50');
  assert.equal(await balanceTone('150.49'), 'warn');
  assert.equal(await balanceTone('150.50'), 'ok');
  assert.equal(await balanceTone('49.99'), 'error');
  assert.equal(await balanceTone('50'), 'warn');
  for (const invalid of ['-1', '150.50', '200', '', 'foo', '0.001']) fields()[1].onEdit(invalid);
  assert.equal(fields()[1].text, '50');
  const select = (value: string) => sidebarSettings()[1].props.control.props.onChange({ target: { value } });
  select('USD');
  balance.value = [{ currency: 'CNY', balance: '350' }, { currency: 'USD', balance: '1.25' }];
  balance.bonusWallets = [{ currency: 'CNY', balance: '70' }];
  const converted = await card().load();
  assert.equal(converted.balance, 51.25);
  const dollarHint = QuotaButton({ ...first, quota: { snap: converted }, t: makeT(null, 'zh') }).children[0].props.label;
  assert.equal(dollarHint, '账户余额 · $51.25 / 赠送余额 · $10.00');
  const details = JSON.stringify(QuotaPanel({ ...first, quota: { snap: converted }, t: makeT(null, 'zh'), lang: 'zh' }));
  assert.ok(details.includes('$51.25') && details.includes('$10.00'));
  assert.doesNotMatch(details, /¥/);
  assert.equal(tone(converted), 'warn');
  assert.equal(fields()[1].text, '50');
  assert.match(fields()[1].label, /USD/);
  fields()[1].onEdit('60');
  assert.equal(tone(converted), 'error');
  select('auto');
  assert.equal(fields()[1].text, '60');
  assert.equal(requests, 1);
  balance.value = [{ currency: 'CNY', balance: '100' }];
  fields()[1].onReset();
  fields()[0].onReset();
  assert.equal(await balanceTone('49.99'), 'warn');
  assert.equal(await balanceTone('100'), 'ok');
  balance.value = [];
  assert.equal(tone(await first.load()), undefined);
  for (const lang of ['en', 'zh']) {
    const rendered = JSON.stringify(QuotaPanel({ ...first, quota: { snap }, t: makeT(null, lang), lang }));
    assert.match(rendered, lang === 'en' ? /Bonus balance/ : /赠送余额/);
    assert.ok(rendered.includes(signedIn.view.links.usageUrl));
    assert.match(rendered, lang === 'en' ? /Manage usage/ : /管理用量/);
    assert.doesNotMatch(rendered, /bigmodel|GLM|dsc-quota-ring/);
  }
  assert.equal(card('other').deepseek, false);
  assert.match(card('other').usageUrl, /^https:\/\/bigmodel\.cn\//);
  directories.main.routable = false;
  assert.equal(card(), undefined);
  directories.main.routable = true;
  for (const provider of ['deepseek-official', 'codex-native', 'unknown']) {
    directories.main.current.provider = provider;
    assert.equal(card(), undefined);
  }
  directories.main.current.provider = 'deepseek-account';
  events.get('account-ui/change')({ view: { status: 'signed-out' } }, true);
  assert.equal(card(), undefined);
  assert.equal(card('other').deepseek, false);
  events.get('account-ui/change')(signedIn, true);
  assert.notEqual(card().key, first.key);
  balance.status = 'failed';
  assert.equal((await card().load()).kind, 'failed');
  const failed = QuotaPanel({ ...card(), quota: { error: 'balance' }, t: makeT(null, 'en'), lang: 'en' });
  assert.ok(JSON.stringify(failed).includes(signedIn.view.links.usageUrl));
});

test('balance conversion follows language and safely handles unavailable rates', async () => {
  for (const cached of [false, true]) {
    let requests = 0;
    const bundle = await mountClientBundle(new URL('client.js', root), {
      inspectZui: true,
      storage: cached ? { 'dsh-chord:usd-cny': JSON.stringify({ rate: 7, fetchedAt: Date.now() - 90_000_000 }) } : {},
      fetch: async () => {
        requests++;
        return Response.json({ base: 'CNY', quote: 'USD', rate: 0.14 });
      },
      main: { getSnapshot: () => ({ key: 'main' }) },
      modelDirectories: { directoryFor: () => ({ store: { getSnapshot: () => ({
        routable: true, current: { provider: 'deepseek-account', model: 'deepseek-v4' },
      }) } }) },
      accountUi: { getSnapshot: () => ({ view: { status: 'credential-stored' } }), clientMetadata: () => ({}) },
      account: { getBalance: async () => ({ ok: true, value: {
        status: 'ready', value: [{ currency: 'CNY', balance: '140' }], bonusWallets: [],
      } }) },
    });
    const node = bundle.registered.find(e => e.name === 'sidebar.footer.action')!.Component({ wide: true });
    const load = (lang: string) => node.type({ ...node.props, lang }).props.load();
    assert.equal((await load('zh-CN')).balance, 140);
    assert.equal(requests, 0);
    const [snap] = await Promise.all([load('en'), load('en-US')]);
    await load('en');
    assert.equal(requests, 1);
    assert.equal(snap.balance, cached ? 20 : undefined);
    const { QuotaButton, makeT } = bundle.window.inspectZui;
    const hint = QuotaButton({ deepseek: true, lang: 'en', t: makeT(null, 'en'), quota: { snap } }).children[0].props.label;
    assert.match(hint, cached ? /Account balance · \$20.00.*cached/ : /Conversion unavailable/);
    assert.doesNotMatch(hint, /¥|0\.14|Frankfurter/);
    const panel = JSON.stringify(bundle.window.inspectZui.QuotaPanel({
      deepseek: true, lang: 'en', t: makeT(null, 'en'), quota: { snap },
    }));
    assert.match(panel, cached ? /\$20\.00.*cached/ : /Conversion unavailable/);
    assert.doesNotMatch(panel, /¥|Frankfurter/);
  }
});

test('subagent cards follow the child session and preserve foreground output and disclosure', async () => {
  const { registered } = await mountClientBundle(new URL('client.js', root));
  let toggled = false;
  const render = (tool: string, block: object, phase = 'result', running = false) => {
    const entry = registered.find(item => item.name === 'tool.call.toolview' && item.key === tool);
    assert.ok(entry);
    const wrapper = entry.Component({
      sessionId: 'parent', phase,
      block: { args: { text: (key: string) => key === 'description' ? 'Review project' : '' }, ...block },
      useSessions: (select: (state: object) => unknown) => select({
        projectionsBySession: { parent: { values: { subagentCatalog: [{ id: 'child', name: 'reviewer' }] } } },
        byId: { child: { projectionValues: { subagentTiming: { settledMs: 63000, lastTurnCompleted: true } } } },
      }),
      useSessionStatus: (select: (state: object) => unknown) => select(new Map([['child', { running }]])),
      useDisclosure: () => ({ expanded: true, toggle() { toggled = true; } }),
    });
    return wrapper.type(wrapper.props);
  };
  const state = (card: ElementStub) => card.props['data-state'];
  assert.equal(state(render('subagent', {}, 'preparing')), 'running');
  assert.equal(state(render('subagent_fork', {}, 'start')), 'running');
  assert.equal(state(render('subagent', { meta: { kind: 'activation', name: 'reviewer' } }, 'result', true)), 'running');
  assert.equal(state(render('subagent', { meta: { kind: 'activation', name: 'parent/reviewer' } })), 'done');
  assert.equal(state(render('subagent', { meta: { kind: 'activation', name: 'missing' } })), 'idle');
  assert.equal(state(render('subagent_agy_ui', { meta: { kind: 'continuable', subagentId: 'child' } })), 'done');
  assert.equal(state(render('subagent_acp', { isError: true })), 'failed');
  assert.equal(state(render('subagent_acp', { isError: true, error: { code: 'interrupted' } })), 'ended');
  const card = render('subagent_acp', {
    meta: { kind: 'foreground', runId: 'child' }, content: [{ type: 'text', text: 'Review complete' }],
  }, 'result', true);
  assert.equal(state(card), 'done');
  assert.match(JSON.stringify(card), /Review complete/);
  assert.equal(card.children[0].props['aria-expanded'], true);
  card.children[0].props.onClick();
  assert.equal(toggled, true);
});

test('activity snapshots count ACP results once with or without a catalog match', async () => {
  const { window } = await mountClientBundle(new URL('client.js', root), { inspectZui: true });
  const { selectActivity, scopeActivity } = window.inspectZui;
  const result = { kind: 'tool-result', callId: 'call', call: { name: 'subagent_acp', argsRaw: '{}' },
    meta: { kind: 'foreground', runId: 'child' } };
  const node = { kind: 'tool-call', data: { root: result } };
  const chat = { order: ['tool'], nodes: new Map([['tool', node]]) };
  const state = { views: new Map([['chat', chat]]) };
  const activity = selectActivity(state);
  assert.equal(selectActivity(state), activity);
  const next = () => selectActivity({ views: new Map([['chat', { ...chat }]]) });
  assert.equal(next().toolRuns[0], activity.toolRuns[0]);
  chat.nodes.set('tool', { ...node, data: { root: { ...result, callId: 'next' } } });
  assert.notEqual(next().toolRuns[0], activity.toolRuns[0]);
  const summarize = (children: object[]) => scopeActivity({ ...activity, children, settledJobs: [] }).agents;
  for (const children of [[], [{ id: 'child', state: 'done' }], [{ id: 'child', state: 'idle' }]]) {
    const agents = summarize(children);
    assert.equal(agents.length, 1);
    assert.equal(agents[0]?.id, 'child');
    assert.equal(agents[0]?.state, 'done');
  }
});

test('activity reports partial completion without hiding live or failed work', async () => {
  const { window } = await mountClientBundle(new URL('client.js', root), { inspectZui: true });
  const { scopeActivity, deriveActivity, makeT } = window.inspectZui;
  const activity = (status: string, toolRuns: object[] = []) => {
    const children = [{ id: 'child', state: 'done' }];
    const scope = scopeActivity({ turns: {}, toolRuns, workflowRuns: [{ status }], children, settledJobs: [] });
    return deriveActivity({ agents: children, liveJobs: [], scope });
  };
  const agents = Array.from({ length: 55 }, (_, id) => ({ id: String(id), running: true }));
  const live = deriveActivity({ agents, liveJobs: [], scope: scopeActivity({
    turns: {}, children: agents, toolRuns: [], workflowRuns: [], settledJobs: [],
  }) });
  assert.equal(live.count, 55);
  assert.equal(live.avatars.length, 3);
  assert.equal(live.running?.length, 55);
  const closed = { latest: 1, turnOrder: [1], turns: new Map([[1, { status: 'closed' }]]) };
  const dispatch = { id: 'call', name: 'subagent_acp', agent: true, turn: 1 };
  const scoped = (run: object, children: object[]) => scopeActivity({
    turns: closed, toolRuns: [{ ...dispatch, ...run }], children, workflowRuns: [], settledJobs: [],
  });
  const pending = deriveActivity({ agents: [], liveJobs: [], scope: scoped({ running: true }, []) });
  assert.equal(pending.count, 1);
  assert.equal(pending.label, 'activity.running');
  for (const children of [[], [{ id: 'child', state: 'idle' }]]) {
    const run = { name: 'subagent_agy_ui', meta: { kind: 'continuable', subagentId: 'child' } };
    assert.equal(scoped(run, children).agents.length, 0);
  }
  const partial = activity('cancelled');
  assert.equal(partial.count, 1);
  assert.equal(partial.total, 2);
  assert.equal(activity('completed').total, undefined);
  const scope = scopeActivity({
    turns: { boundary: 2, turnOrder: [1], turns: new Map([[1, { start: { time: 100 } }]]) },
    children: [], toolRuns: [], workflowRuns: [{ turn: 2, status: 'completed' }],
    settledJobs: [{ startedAt: 150, status: 'completed' }],
  });
  assert.equal(deriveActivity({ agents: [], liveJobs: [], scope }).total, undefined);
  assert.equal(activity('failed').label, 'activity.failed');
  assert.equal(activity('running').label, 'activity.running');
  assert.equal(activity('completed', [{ id: 'a', agent: true, failed: true, interrupted: true }]).total, 3);
  for (const lang of ['zh', 'en']) {
    const t = makeT(null, lang);
    assert.match(t('activity.ariaTotal', { ...partial, label: t(partial.label) }), /1.*2/);
  }
});

test('model options forward native team controls with the active session', async () => {
  const { window } = await mountClientBundle(new URL('client.js', root), { inspectZui: true });
  const { createForeignSlots, renderForeign } = window.inspectZui;
  const foreign = createForeignSlots({ locale: { bind: (ns: string) => (key: string) => ns + '.' + key } });
  const entry = {
    component: () => null,
    options: { key: 'agent-team' },
    locale: 'team',
    inject: (id: string) => ({ selectTeamMode: () => id }),
  };
  const useProjection = () => ({ enabled: true });
  const dismiss = () => {};
  for (const sessionId of ['first', 'second']) {
    const [element] = renderForeign(foreign, entry, { sessionId, useProjection }, { dismiss }).children;
    const { props } = element.type(element.props);
    assert.equal(props.selectTeamMode(), sessionId);
    assert.equal(props.t('mode'), 'team.mode');
    assert.equal(props.useProjection, useProjection);
    assert.equal(props.dismiss, dismiss);
  }
});

test('teamwork uses an inline switch with native visibility, confirmation and failures', async () => {
  const { window } = await mountClientBundle(new URL('client.js', root), { inspectZui: true });
  const { createForeignSlots, renderModelOption } = window.inspectZui;
  const calls: (string | [string, boolean])[] = [];
  const option = { options: { id: 'agent-team' }, locale: 'agent-team', component: () => null };
  const pane = {
    options: { key: 'agent-team' }, locale: 'agent-team',
    inject: (id: string) => ({
      selectTeamMode: async (enabled: boolean) => { calls.push([id, enabled]); return enabled ? null : 'locked'; },
      requestDisableConfirmation: () => calls.push('confirm'),
    }),
  };
  const panes = [pane];
  const foreign = createForeignSlots({
    slots: { entriesOfSlot: (key: string) => key === 'conversation.input.model.pane' ? panes : [] },
    locale: { bind: () => (key: string, args?: { message: string }) => args?.message ?? key },
  });
  const owner = { locked: false, dismiss: () => calls.push('dismiss'), reportFailure: (error: string) => calls.push(error) };
  const values = {
    agentTeam: { enabled: true } as { enabled: boolean } | undefined,
    modelSelection: { lastUsed: 'model' } as { lastUsed: string | null } | undefined,
  };
  const base = {
    sessionId: 'root',
    useSession: (select: (session: { subagent: object | null }) => boolean) => select({ subagent: null }),
    useSessions: (select: (sessions: { byId: object }) => boolean) => select({ byId: {} }),
    useProjection: (key: keyof typeof values) => values[key],
  };
  const render = () => {
    const [entry] = renderModelOption(foreign, option, base, owner, 0).children;
    const toggle = entry.type(entry.props);
    return toggle && toggle.type(toggle.props);
  };
  const [label, control] = render().children;
  assert.equal(label.children[1].props.label, 'mode.description');
  assert.equal(label.children[1].props.openOnClick, true);
  assert.equal(control.props.label, 'command.title');
  assert.equal(control.props.checked, true);
  await control.props.onChange(false);
  assert.deepEqual(calls.splice(0), ['dismiss', 'confirm']);
  values.modelSelection!.lastUsed = null;
  await render().children[1].props.onChange(false);
  assert.deepEqual(calls.splice(0), [['root', false], 'locked']);
  values.agentTeam!.enabled = false;
  await render().children[1].props.onChange(true);
  assert.deepEqual(calls.splice(0), [['root', true]]);
  owner.locked = true;
  assert.equal(render().children[1].props.disabled, true);
  owner.locked = false;
  values.modelSelection = undefined;
  assert.equal(render().children[1].props.disabled, true);
  values.agentTeam = undefined;
  assert.equal(render(), null);
  values.agentTeam = { enabled: true };
  base.useSession = select => select({ subagent: {} });
  assert.equal(render(), null);
  panes.pop();
  assert.equal(renderModelOption(foreign, option, base, owner, 0).children[0].props.entry, option);
});

type QuotaRoute = {
  path: string;
  methods: string[];
  requestBody: string;
  fetch(request: Request): Promise<Response>;
};

function quotaHost() {
  const registered: QuotaRoute[] = [];
  const services = {
    connection: { fetch: { register(spec: QuotaRoute) { registered.push(spec); return () => {}; } } },
    credentials: { resolve: async () => ({ value: 'key' }) },
  };
  return { registered, scope: { get: <K extends keyof typeof services>(name: K) => services[name] } };
}

test('quota route registers as a buffered GET behind the connection service', async (t) => {
  const { apply } = await import('../dist/ui/zui-host.js');
  const { registered, scope } = quotaHost();
  const disposer = apply(scope, {});
  assert.equal(registered.length, 1);
  const [route] = registered;
  assert.ok(route);
  assert.equal(route.path, '/api/dsh-zui/quota');
  assert.deepEqual(route.methods, ['GET']);
  assert.equal(route.requestBody, 'buffered');
  assert.equal(typeof route.fetch, 'function');
  const upstream = t.mock.method(globalThis, 'fetch', async (url: string, options: { headers: { Authorization: string } }) => {
    assert.equal(url, 'https://open.bigmodel.cn/api/monitor/usage/quota/limit');
    assert.equal(options.headers.Authorization, 'key');
    return Response.json({ code: 200, data: { level: 'key', limits: [{ percentage: 42 }] } });
  });
  const read = async (query = '') => {
    const response = await route.fetch(new Request('http://localhost' + route.path + query));
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return response.json();
  };
  const [fresh, concurrent] = await Promise.all([read(), read()]);
  assert.deepEqual(fresh.quota, { level: '[redacted]', limits: [{ percentage: 42 }] });
  assert.deepEqual(concurrent, fresh);
  assert.deepEqual(await read(), { ...fresh, cached: true });
  assert.equal(upstream.mock.callCount(), 1);
  upstream.mock.mockImplementation(async () => Response.json({ code: 500, msg: 'failed key' }));
  assert.deepEqual(await read('?force=1'), {
    ...fresh, cached: true, stale: true, lastError: 'upstream error 500: failed [redacted]',
  });
  assert.equal(upstream.mock.callCount(), 2);
  assert.equal(typeof disposer, 'function');
});

test('quota route stays dormant without the connection service', async () => {
  const { apply } = await import('../dist/ui/zui-host.js');
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    const disposer = apply({ get: () => undefined }, {});
    assert.equal(typeof disposer, 'function');
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /connection service is unavailable; GET \/api\/dsh-zui\/quota is not served/);
  } finally {
    console.warn = original;
  }
});

test('mountZui waits for the same two services as the upstream plugin', async () => {
  const { mountZui } = await import('../dist/zui.js');
  const { registered, scope } = quotaHost();
  let services;
  mountZui(
    { inject: (deps, callback) => { services = deps; callback(scope); } },
    { endpoint: 'https://example.test', minIntervalSec: 45 },
  );
  assert.deepEqual(services, ['connection', 'credentials']);
  assert.equal(registered.length, 1);
  assert.equal(registered[0]?.path, '/api/dsh-zui/quota');
});

test('client.js registers the package id, not the bundled upstream ids', async () => {
  const bundle = await mountClientBundle(new URL('client.js', root));
  assert.deepEqual(bundle.registrations.map((entry) => entry.id), ['dsh-chord']);
  assert.deepEqual([...bundle.module.inject], ['slots']);
  assert.equal(typeof bundle.module.apply, 'function');
  assert.ok(!bundle.injectCalls.some((services) => services.includes('slots') && services.includes('configForms')));
  assert.ok(bundle.injectCalls.some((services) => services.length === 1 && services[0] === 'configForms'));
});

test('missing configForms still mounts the settings section', async () => {
  const bundle = await mountClientBundle(new URL('client.js', root), { missingServices: ['configForms'] });
  assert.deepEqual(bundle.failures, []);
  assert.ok(bundle.registered.some((entry) => entry.name === 'conversation.input.model'));
  for (const name of ['settings.section', 'settings.section.icon']) {
    assert.deepEqual(bundle.registered.filter(entry => entry.name === name).map(entry => entry.id), ['dsh-chord']);
  }
});

test('bridge and appearance share the only settings page', async () => {
  const bundle = await mountClientBundle(new URL('client.js', root));
  const names = bundle.registered.map((entry) => entry.name);
  const ids = bundle.registered.map((entry) => entry.id);
  const keys = bundle.registered.map((entry) => entry.key);
  const icons = bundle.registered.filter(entry => entry.name === 'settings.section.icon');
  assert.deepEqual(icons.map(entry => entry.id), ['dsh-chord']);
  const [bridgeIcon] = icons;
  assert.ok(bridgeIcon);
  const icon = bridgeIcon.Component({});
  assert.equal(icon.type, 'svg');
  assert.equal(icon.props.width, 16);
  assert.equal(icon.props.stroke, 'currentColor');
  assert.equal(icon.props.fill, 'none');
  assert.equal(bridgeIcon.Component({ size: 20 }).props.height, 20);
  const pages = bundle.registered.filter(entry => entry.name === 'settings.section');
  assert.deepEqual(pages.map(entry => entry.id), ['dsh-chord']);
  const section = pages[0];
  assert.ok(section);
  for (const lang of ['zh-CN', 'en']) {
    bundle.window.document.documentElement.lang = lang;
    const page: ElementStub = section.Component({});
    const [agents, config, appearance] = page.children;
    assert.equal(agents.props.t.label, lang === 'en' ? 'DSH Chord' : '协奏曲');
    assert.equal(agents.props.t.agentsTitle, lang === 'en' ? 'Local providers' : '本地模型提供方');
    const panel = config.children[0];
    const form = panel.type({ ...panel.props, useAcpConfig: () => ({ writable: true, fields: {} }) });
    assert.deepEqual(form.props.children.map((field: { props: SlotProps }) => field.props.key), ['poolSize', 'idleMinutes', 'workflow']);
    const editor = form.props.children[2];
    let draft = '';
    const view = editor.type({ ...editor.props, field: {}, edit: (text: string) => { draft = text; } });
    assert.equal(view.type, 'details');
    assert.equal(view.children[0].children[0], lang === 'en' ? 'Workflow' : '工作流');
    const cards = view.children.filter((child: { type?: unknown }) => child?.type === 'fieldset');
    assert.equal(cards.length, 4);
    assert.equal(cards[0].children[0].children[1].props.value, lang === 'en' ? 'Plan' : '规划');
    const store = editor.props.catalog;
    let updates = 0;
    const unsubscribe = store.subscribe(() => updates++);
    const detach = store.attach({ models: 'first' });
    const release = store.attach({ models: 'second' });
    detach();
    assert.equal(store.getSnapshot().models, 'second');
    release();
    assert.equal(store.getSnapshot().models, undefined);
    assert.equal(updates, 3);
    unsubscribe();
    cards[0].children[0].children[3].props.onClick();
    assert.equal(JSON.parse(draft).stages[0].role, 'Build');
    cards[1].children[1].props.onChange({ target: { value: 'Check logs' } });
    assert.equal(JSON.parse(draft).stages[1].brief, 'Check logs');
    view.children[2].children[0].props.onChange();
    assert.equal(JSON.parse(draft).automatic, true);
    const sections = appearance.type(appearance.props).children;
    assert.deepEqual(sections.map((section: { props: SlotProps }) => section.props.title), lang === 'en' ? ['Composer', 'Sidebar'] : ['输入区', '侧栏']);
  }
  assert.ok(ids.includes('todo'), 'zui todo capsule takes over the dock');
  assert.deepEqual(keys.filter(Boolean).sort(), ['subagent', 'subagent_acp', 'subagent_agy_ui', 'subagent_chord', 'subagent_claude_code', 'subagent_codex', 'subagent_fork', 'turn-trigger']);
  assert.ok(names.includes('conversation.input.model'), 'model seat is registered');
  assert.ok(names.includes('conversation.input.permission'), 'permission seat is registered');
  assert.deepEqual(bundle.failures, []);
  assert.deepEqual(bundle.configNamespaces, ['dsh-chord']);
  assert.equal(bundle.window.__DSH_ACP_BRIDGE_TEAM_TOGGLE__, undefined);
  assert.deepEqual(bundle.teamCalls, []);
  assert.ok(!names.includes('shell.overlay'));
});


test('uiEnabled defaults on and the quota overrides stay optional', async () => {
  const { resolveBridgeConfig } = await import('../dist/config.js');
  const defaults = resolveBridgeConfig({});
  assert.equal(defaults.uiEnabled, true);
  assert.equal('sessionsEnabled' in resolveBridgeConfig({ sessionsEnabled: true }), false);
  assert.deepEqual(defaults.quota, {
    endpoint: undefined,
    apiKeyRef: undefined,
    apiKey: undefined,
    minIntervalSec: undefined,
  });
  assert.equal(resolveBridgeConfig({ uiEnabled: false }).uiEnabled, false);
  assert.equal(
    resolveBridgeConfig({ quotaEndpoint: ' https://example.test/ ' }).quota.endpoint,
    'https://example.test/',
  );
  assert.equal(resolveBridgeConfig({ quotaMinIntervalSec: 90 }).quota.minIntervalSec, 90);
  assert.equal(resolveBridgeConfig({ quotaMinIntervalSec: 0 }).quota.minIntervalSec, undefined);
});

test('the native picker preference leaves the host model picker alone', async () => {
  const bundle = await mountClientBundle(new URL('client.js', root), {
    storage: { 'acp-bridge:model-picker': 'native', 'acp-bridge:sidebar-quota': 'off' },
  });
  assert.equal(bundle.window.localStorage.getItem('dsh-chord:model-picker'), 'native');
  assert.equal(bundle.window.localStorage.getItem('dsh-chord:sidebar-quota'), 'off');
  const live = bundle.registered.filter((entry) => entry.live);
  assert.ok(!live.some((entry) => entry.name === 'conversation.input.model'), 'seat yields to the host picker');
  assert.ok(live.some((entry) => entry.name === 'conversation.input.permission'), 'other seats stay mounted');
  assert.equal(bundle.window.__DSH_ACP_BRIDGE_SKIN__, undefined);
});

test('flipping the picker preference withdraws and re-registers the seat', async () => {
  const bundle = await mountClientBundle(new URL('client.js', root));
  const liveSeats = () => bundle.registered.filter((entry) => entry.name === 'conversation.input.model' && entry.live);
  assert.equal(liveSeats().length, 1);
  bundle.window.localStorage.setItem('dsh-chord:model-picker', 'native');
  bundle.window.dispatchEvent({ type: 'dsh-chord:model-picker' });
  assert.equal(liveSeats().length, 0);
  bundle.window.localStorage.setItem('dsh-chord:model-picker', 'panel');
  bundle.window.dispatchEvent({ type: 'dsh-chord:model-picker' });
  assert.equal(liveSeats().length, 1);
});

test('provider rail uses the native fish, monochrome brand marks and readable custom initials', async () => {
  const { window } = await mountClientBundle(new URL('client.js', root), { inspectZui: true });
  const { VendorLogo } = window.inspectZui;
  const fish = VendorLogo({ id: 'deepseek-account', name: 'DeepSeek 账号' }).children[0];
  assert.equal(typeof fish.type, 'function');
  assert.equal(fish.props.size, 21);
  const sources = new Map();
  for (const [id, name, kind] of [
    ['agy-acp', 'Antigravity (Google AI Pro)', 'gemini'],
    ['gemini-acp', 'Gemini CLI', 'gemini'],
    ['codex-native', 'Codex', 'openai'],
    ['codex-native', 'CLI', 'openai'],
    ['splash', 'Splash', 'splash'],
    ['openai-compatible', 'Splash', 'splash'],
    ['openai', 'OpenAI', 'openai'],
    ['openai-compatible', 'Qwen Token Plan', 'qwen'],
    ['agy-acp', 'Local', 'gemini'],
    ['provider', '智谱 GLM', 'zai'],
    ['zhipu', 'Local', 'zai'],
    ['provider', 'Z.ai', 'zai'],
    ['provider', 'MiMo', 'xiaomi'],
    ['provider', '小米', 'xiaomi'],
    ['xai', 'xAI', 'grok'],
    ['provider', 'Grok', 'grok'],
    ['provider', 'Gork', 'grok'],
    ['lm-studio', 'Local', 'lmstudio'],
    ['provider', 'LM Studio', 'lmstudio'],
    ['opencode', 'OpenCode', 'opencode'],
    ['provider', 'Open Code', 'opencode'],
    ['openroute', 'Local', 'openrouter'],
    ['provider', 'OpenRouter', 'openrouter'],
    ['copilot', 'Copilot', 'copilot'],
    ['provider', 'GitHubCopilot', 'copilot'],
    ['provider', 'Hunyuan', 'hunyuan'],
    ['provider', '腾讯混元', 'hunyuan'],
    ['provider', '通义千问', 'qwen'],
    ['custom', 'Claude Code', 'claude'],
  ] as const) {
    const result = VendorLogo({ id, name });
    assert.equal(result.props['data-vendor'], kind);
    const glyph = result.children[0];
    assert.equal(glyph.props.className, 'dsc-vlogo-mask');
    const url = glyph.props.style.maskImage.slice(4, -1);
    assert.match(url, /^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+=*$/);
    if (sources.has(kind)) assert.equal(url, sources.get(kind));
    sources.set(kind, url);
  }
  assert.equal(new Set(sources.values()).size, sources.size);
  for (const [name, label] of [['Custom', 'Cu'], ['Studio Local', 'SL'], ['本地代理', '本地']] as const) {
    const fallback = VendorLogo({ id: 'openai-compatible', name });
    assert.equal(fallback.props['data-vendor'], 'other');
    assert.equal(fallback.children[0], label);
  }
});

test('model search matches provider and model IDs or names without changing the catalog', async () => {
  const { window } = await mountClientBundle(new URL('client.js', root), { inspectZui: true });
  const { orderProviders, makeT } = window.inspectZui;
  const groups = [
    { id: 'a', name: 'Claude', models: [{ id: 'fast', name: 'Small' }, { id: 'slow', name: 'Large' }] },
    { id: 'codex-native', name: 'Codex', models: [{ id: 'other', name: 'Small' }] },
  ];
  const search = (query: string) => orderProviders(groups, query, group => group.name);
  assert.deepEqual(search(' SMALL ').map(g => g.models.length), [1, 1]);
  assert.equal(search('fast')[0]?.models[0]?.name, 'Small');
  assert.equal(search('claude')[0]?.models.length, 2);
  assert.equal(search('codex-native')[0]?.id, 'codex-native');
  assert.deepEqual(search('absent'), []);
  assert.deepEqual(search(''), groups);
  assert.equal(makeT(null, 'fr')('model.search'), 'Search providers or models');
});

test('the host directory owns model changes for supported continuable children only', async () => {
  const selections: [string, string][] = [];
  for (const supported of [true, false]) {
    const bundle = await mountClientBundle(new URL('client.js', root), {
      sessions: { subagentAddress: id => id === 'parent' ? undefined : { mode: id } },
      subagents: supported ? { selectModelByUser: assert.fail } : {},
      modelDirectories: { directoryFor: id => ({ store: {}, select: value => selections.push([id, value]) }) },
    });
    const seat = bundle.registered.find(entry => entry.name === 'conversation.input.model');
    assert.ok(seat?.inject);
    for (const id of ['parent', 'continuable', 'one-shot', 'unknown']) {
      const props: SlotProps = seat.inject(id);
      assert.equal(props.available, id === 'parent' || (supported && id === 'continuable'));
      if (!props.available) {
        const element = seat.Component({ ...props, t: (key: string) => key });
        assert.equal(element.type(element.props), null);
      }
      await props.select('model');
    }
  }
  assert.deepEqual(selections, [['parent', 'model'], ['continuable', 'model'], ['parent', 'model']]);
});

test('Timeline shares the capsule row and keeps native session props across reloads', async () => {
  const dockEntries: SlotProps[] = [];
  const bundle = await mountClientBundle(new URL('client.js', root), { dockEntries });
  const todo = bundle.registered.find(entry => entry.id === 'todo')!;
  const props = { sessionId: 'parent', actions: { update() {} }, t: () => 'Tasks', useStore() {} };
  assert.equal(todo.Component(props).props.className, 'dsc-row');
  const native = { options: { id: 'timeline' }, store: {}, locale: 'timeline', component() {}, inject() {} };
  const active = () => bundle.registered.filter(entry => entry.live && entry.id === 'timeline');
  for (const sessionId of ['parent', 'child']) {
    dockEntries.push(native);
    bundle.refreshDock();
    bundle.refreshDock();
    assert.equal(active().length, 1);
    assert.equal(todo.Component(props), null);
    const seat = active()[0]!;
    assert.equal(seat.inject, native.inject);
    assert.equal((seat as SlotProps).store, native.store);
    assert.equal((seat as SlotProps).locale, native.locale);
    const row = seat.Component({ ...props, sessionId });
    assert.equal(row.props.className, 'dsc-row');
    const [status, timeline] = row.children;
    assert.equal(timeline.type, native.component);
    assert.deepEqual(timeline.props, { ...props, sessionId });
    assert.notEqual(status.props.fallbackProps.actions, timeline.props.actions);
    dockEntries.pop();
    bundle.refreshDock();
    assert.equal(active().length, 0);
    assert.equal(todo.Component(props).props.className, 'dsc-row');
  }
  assert.deepEqual(bundle.failures, []);
});

test('Codex approvals keep native decisions and show multiline details only for Chord requests', async () => {
  const bundle = await mountClientBundle(new URL('client.js', root), {});
  const seat = bundle.registered.find(e => e.name === 'conversation.composer');
  assert.ok(seat?.select);
  const decisions: string[] = [];
  const entry = {
    key: 'approval:1', kind: 'approval', callId: 'codex-native-12', toolName: 'codex_apply_patch',
    displayReason: { zh: '文件修改\n修改 a.txt\n工作目录  /tmp\n\n变更内容\n-old\n+new', en: 'Edit\nEdit a.txt\n-old\n+new' },
    answerable: true, answer: async (value: string) => { decisions.push(value); },
  };
  assert.equal(seat.select({ pendingInteraction: { ...entry, toolName: 'bash' } }), null);
  assert.equal(seat.select({ pendingInteraction: { ...entry, callId: 'other' } }), null);
  const matched = seat.select({ pendingInteraction: entry });
  assert.equal(matched, entry);
  bundle.window.document.documentElement.lang = 'zh-CN';
  const wrapper = seat.Component({ matched });
  const card = wrapper.type(wrapper.props);
  const [header, , body] = card.children[0].children;
  const [toggle, actions] = header.children;
  assert.equal(toggle.children[1].children[0], '修改 a.txt');
  assert.equal(toggle.props['aria-expanded'], false);
  assert.equal(body.props.hidden, true);
  assert.deepEqual(Array.from(body.children[1].children[0], (row: SlotProps) => row.props.className), ['removed', 'added']);
  await actions.children[0].props.onClick();
  await actions.children[1].props.onClick();
  assert.deepEqual(decisions, ['rejected']);
});

test('incompatible client slots show an update notice before mounting any feature', async () => {
  const bundle = await mountClientBundle(new URL('client.js', root), {});
  const notices: string[] = [];
  bundle.window.document.documentElement.lang = 'zh-CN';
  bundle.module.apply({
    slots: {}, get: (key: string) => key === 'contextMenus' ? { notify: (message: string) => notices.push(message) } : undefined,
    inject: () => assert.fail('UI must not mount'),
  });
  assert.equal(notices.length, 1);
  assert.match(notices[0]!, /更新 dsh-chord/);
});
