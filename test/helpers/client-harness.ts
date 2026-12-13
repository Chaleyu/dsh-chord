import { build } from 'esbuild';
import { clientOptions } from '../../scripts/client-options.ts';
import { readFile } from 'node:fs/promises';
import type { Group, Limit, SlotProps, Translate, Usage } from '../../vendor/zui/types.js';

type Dispose = () => void;
type EventHandler = (state: object, reset: boolean) => void;
interface Options {
  inspectZui?: boolean;
  fetch?: typeof fetch;
  dockEntries?: SlotProps[];
  storage?: Record<string, string>;
  missingServices?: string[];
  main?: { getSnapshot(): { key: string } };
  on?(event: string, handler: EventHandler): Dispose;
  accountUi?: { getSnapshot(): object; clientMetadata(locale: string): object };
  account?: { getBalance(metadata: object): Promise<object> };
  modelDirectories?: { directoryFor(id: string): { store: object; select?(value: string): unknown } };
  sessions?: { subagentAddress(id: string): object | undefined };
  subagents?: object;
}

export type ElementStub = { type: Component; props: SlotProps; children: any[] };
type Component = (props: SlotProps) => ElementStub;
type Entry = { select?(owner: SlotProps): unknown; name: string; id?: string; key?: string; inject?(id: string): SlotProps };
type Registration = Entry & { Component: Component; live: boolean };
type LoaderEntry = {
  id: string;
  factory(require: (name: string) => unknown): { inject: string[]; apply(ctx: object): void };
};
type Inspect = {
  parseQuota(input: { ok: boolean; configured?: boolean; quota?: { limits?: Limit[] } | null }): { kind: string; windows: Usage[] };
  QuotaPanel(props: SlotProps): ElementStub;
  QuotaButton(props: SlotProps): ElementStub;
  makeT(t: Translate | null, lang: string): Translate;
  orderProviders(groups: Group[], query: string, name: (group: Group) => string): Group[];
  selectActivity(input: object): { toolRuns: object[] };
  scopeActivity(input: object): { agents: { id: string; state: string }[] };
  deriveActivity(input: object): { count: number; total?: number; label: string; avatars: object[]; running?: object[] };
  createForeignSlots(scope: object): object;
  renderForeign(foreign: object, entry: object, base: object, owner: object): ElementStub;
  renderModelOption(foreign: object, entry: object, base: object, owner: object, index: number): ElementStub;
  VendorLogo(props: { id: string; name: string }): ElementStub;
};

const noop = () => {};
const react = {
  Component: class {},
  Fragment: 'Fragment',
  createElement: (type: unknown, props: object | null, ...children: unknown[]) => ({ type, props: props ?? {}, children }),
  useState: (init: unknown) => [typeof init === 'function' ? init() : init, noop],
  useEffect: noop,
  useLayoutEffect: noop,
  useMemo: (fn: () => unknown) => fn(),
  useCallback: (fn: unknown) => fn,
  useRef: (current: unknown) => ({ current }),
  useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
};

class SettingsFormModelStub {
  bind() { return { getSnapshot: () => null, subscribe: () => noop }; }
  shell() { return { status: 'ready', writable: true, dirty: false, saving: false }; }
  field() { return {}; }
  actions() { return { save: noop, discard: noop, edit: noop, resetField: noop }; }
  dispose() {}
}

const primitives = new Proxy({}, {
  get: (_target, key) => key === 'SettingsFormModel' ? SettingsFormModelStub : () => null,
});

function requireModule(name: string) {
  if (name === 'react') return react;
  if (name === 'react-dom') return { createPortal: (node: unknown) => node };
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return primitives;
  throw new Error('unexpected require: ' + name);
}

let inspected: Promise<string> | undefined;

async function instrumentClient() {
  const result = await build({
    ...clientOptions,
    write: false,
    logLevel: 'silent',
    plugins: [{
      name: 'inspect-zui',
      setup(builder) {
        builder.onLoad({ filter: /vendor\/zui\/client\.ts$/ }, async ({ path }) => {
          const source = await readFile(path, 'utf8');
          const expose = `window.inspectZui = { parseQuota, QuotaPanel, QuotaButton, orderProviders, makeT,
            selectActivity, scopeActivity, deriveActivity, createForeignSlots, renderForeign, renderModelOption, VendorLogo };`;
          return { loader: 'ts', contents: 'import { selectActivity, scopeActivity, deriveActivity } from "./activity";\n' +
            source.replace('function parseQuota(', expose + 'function parseQuota(') };
        });
      },
    }],
  });
  return result.outputFiles[0]!.text;
}

export async function mountClientBundle(file: URL, options: Options = {}) {
  const code = await (options.inspectZui ? inspected ??= instrumentClient() : readFile(file, 'utf8'));
  const document = {
    head: { appendChild: noop, querySelectorAll: () => [] },
    body: {},
    documentElement: { lang: '' },
    createElement: () => ({ textContent: '', setAttribute: noop, remove: noop }),
  };
  const loads: LoaderEntry[] = [];
  const store = new Map(Object.entries(options.storage ?? {}));
  const listeners = new Map<string, Set<() => void>>();
  const window = {
    document,
    __ModuleLoader__: Object.freeze({ load: (entry: LoaderEntry) => loads.push(entry) }),
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, String(value)),
    },
    addEventListener(type: string, fn: () => void) {
      const set = listeners.get(type) ?? new Set<() => void>();
      set.add(fn);
      listeners.set(type, set);
    },
    removeEventListener: (type: string, fn: () => void) => listeners.get(type)?.delete(fn),
    dispatchEvent: (event: { type: string }) => listeners.get(event.type)?.forEach(fn => fn()),
  } as const;
  const registered: Registration[] = [];
  let activeOwned: Registration[] | undefined;
  const failures: string[] = [];
  const configNamespaces: string[] = [];
  const teamCalls: [string, boolean][] = [];
  const injectCalls: string[][] = [];
  const services = new Proxy({}, { get: () => noop });
  const dockListeners = new Set<() => void>();
  const ctx = {
    slots: {
      factory: (name: string) => name === 'conversation.approval.card' ? {} : undefined,
      entries(name: string) {
        return [
          ...(options.dockEntries ?? []),
          ...registered.filter(item => item.live && item.name === name).map(item => ({ options: item, component: item.Component })),
        ];
      },
      entriesOfSlot(name: string) { return this.entries(name); },
      subscribe(name: string, notify: () => void) {
        if (name === 'conversation.input.dock') dockListeners.add(notify);
        return () => dockListeners.delete(notify);
      },
      inject(slot: string, setup: () => void) {
        const owned: Registration[] = [];
        const previous = activeOwned;
        activeOwned = owned;
        try {
          setup();
        } catch (error) {
          failures.push(slot + ': ' + String(error));
        } finally {
          activeOwned = previous;
        }
        return () => { for (const record of owned) record.live = false; };
      },
      register(entry: Entry, Component: Component) {
        const record = { ...entry, Component, live: true };
        registered.push(record);
        activeOwned?.push(record);
        return () => { record.live = false; };
      },
    },
    locale: { register: () => noop, bind: () => (key: string) => key, getSnapshot: () => ({ active: 'zh' }) },
    effect(fn: () => unknown) {
      try { return fn(); } catch (error) { failures.push('effect: ' + String(error)); return noop; }
    },
    on: options.on ?? (() => noop),
    get: noop,
    inject(services: string[], callback: (scope: object) => unknown) {
      injectCalls.push([...services]);
      if (services.some(name => options.missingServices?.includes(name))) return;
      const result = callback(ctx);
      if (result == null || typeof result === 'function' || result instanceof Promise ||
        (typeof result === 'object' && Symbol.iterator in result)) return result;
      failures.push('Invalid effect: ' + Object.prototype.toString.call(result));
    },
    configForms: { get(ns: string) { configNamespaces.push(ns); return { ns }; } },
    uiSession: { adapter: { current: options.main } },
    accountUi: options.accountUi,
    modelDirectories: options.modelDirectories,
    sessions: options.sessions ?? services, uiWorkspace: services,
    remote: {
      account: options.account,
      subagents: options.subagents,
      agentTeams: {
        async setEnabled(sessionId: string, enabled: boolean) {
          teamCalls.push([sessionId, enabled]);
          return { ok: true };
        },
      },
    },
  };

  new Function('window', 'document', 'fetch', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', code)(
    window, document, options.fetch ?? (async () => Response.json({})), noop, noop, noop, noop,
  );
  if (!loads[0]) throw new Error('Missing client module');
  const module = loads[0].factory(requireModule);
  module.apply(ctx);
  return {
    refreshDock: () => dockListeners.forEach(notify => notify()),
    registered, failures, configNamespaces, teamCalls, injectCalls, registrations: loads, module,
    window: window as typeof window & { inspectZui: Inspect; __DSH_ACP_BRIDGE_TEAM_TOGGLE__?: unknown; __DSH_ACP_BRIDGE_SKIN__?: unknown },
  };
}
