import type { ReactNode } from 'react';

export type Translate = (key: string, params?: Record<string, unknown>) => string;
export type SlotProps = Record<string, any>;
export type Store<T> = { subscribe(listener: () => void): () => void; getSnapshot(): T };
export type Named = { id: string; name: string };
export type Model = Named & {
  badge?: { tone: string; text: string | Record<string, string> };
  reasoning?: { defaultEffort?: string; efforts: Named[] };
};
export type Group = Named & { models: Model[] };
export type Selection = { provider: string; model: string; reasoningEffort?: string };
export type Directory = {
  current: Selection | null;
  groups: Group[];
  pending: Selection | null;
  status: 'idle' | 'loading' | 'ready' | 'selecting' | 'error';
  retainedEffort?: string;
  failures: (Named & { message: string })[];
  error: string | null;
  routable: boolean | null;
};
export type Wallet = { currency: string; balance: string };
export type Limit = {
  type?: unknown;
  unit?: unknown;
  number?: unknown;
  name?: unknown;
  percentage?: unknown;
  nextResetTime?: unknown;
};
export type Usage = { kind: string; type: string; name: string; usedPct: number | null; resetAt: number | null };
export type Snapshot = {
  kind: 'ok';
  fetchedAt: number;
  balance?: number;
  balanceHint?: { label: string; amount: string }[] | null;
  cachedRate?: boolean;
  wallets?: { label: string; amount: string }[];
  windows?: Usage[];
  level?: string | null;
  stale?: boolean;
  cached?: boolean;
  lastError?: string | null;
};
export type QuotaResult = Snapshot | { kind: 'failed'; error: string } | { kind: 'unconfigured' | 'noroute' };
export type Load = (force: boolean, signal: AbortSignal) => Promise<QuotaResult>;
export type QuotaView = { snap: Snapshot | null; loading: boolean; error: string | null; absent: string | null };
export type Toast = { key: number; text: string };
export type FaceProps = { name?: string; state?: string; size?: number; mono?: boolean };
export type BoundaryProps = { children?: ReactNode; fallback?: ReactNode; fallbackProps?: SlotProps };
export type Timing = { settledMs: number; active?: { since: number; through: number }; lastTurnCompleted?: boolean };
export type Summaries = Record<
  string,
  { title?: string; running?: boolean; projectionValues?: { subagentTiming?: Timing } }
>;
export type Statuses = Map<string, { running?: boolean }>;
export type AgentEntry = { id: string; name?: string; label?: string; mode?: string; createdAt?: number };
export type Agent = AgentEntry & {
  createdAt: number;
  label: string;
  running: boolean;
  state: string;
  timing?: Timing;
  title?: string;
  external: boolean;
  anonymous?: boolean;
};
export type Todo = { status: string; content: string };
export type Job = {
  id: string;
  status: string;
  label: string;
  startedAt: number;
  finishedAt?: number;
  kind: string;
  progress?: string;
  detail?: string;
};
export type Calls = Map<string, { open: boolean; time?: number }>;
export type Background = Map<string, number[]>;

export type Timeline = {
  turns: Map<number, { start?: { time: number }; end?: { time: number }; status?: string }> | null;
  latest?: number;
  boundary?: number;
  turnOrder: number[];
};
export type TreeItem = {
  agent: Agent;
  parentId: string;
  level: number;
  expandable: boolean;
  open: boolean;
  loading: boolean;
};
export type Anchor = { anchorRef: React.RefObject<HTMLButtonElement | null>; open: boolean; align?: string };
export type Toggle = { open: boolean; onToggle(): void; onClose(): void; t: Translate };
export type RowModel = { title: string; text: string } | null;
export type OpenAgent = (agent: Agent, parentId?: string) => void;
export type SessionAddress = { parentSessionId: string; childSessionId: string; mode: string };
export type Services = {
  inject(names: string[], run: (scope: SlotProps) => void | (() => void)): unknown;
  slots: {
    inject(name: string, register: () => unknown): () => void;
    register(options: SlotProps, render: (props: SlotProps) => React.ReactNode): () => void;
    entriesOfSlot(name: string): SlotProps[];
    entries(name: string): SlotProps[];
    subscribe(name: string, fn: () => void): () => void;
    getVersion(name: string): number;
  };
  locale: SlotProps;
  sessions: SlotProps;
  uiWorkspace: SlotProps;
  effect(setup: () => () => void, name: string): void;
  get(name: 'modelDirectories'): Models | undefined;
};

export type Workflow = { name: string; turn?: number; status: string; phases?: { members?: { status: string }[] }[] };
export type Account = Store<number> & { usageUrl?: string; load?: (currency: 'CNY' | 'USD') => Promise<QuotaResult>; refreshes: Store<number> };
export type Models = { directoryFor(sessionId: string): { store: Store<Directory> } };
export type AccountState = { view?: { status: string; links?: { usageUrl?: string } }; failed?: boolean };

export type Projections = Record<string, { values?: {
  subagentCatalog?: AgentEntry[];
  modelSelection?: { next?: Selection | null; lastUsed?: Selection | null };
} }>;
export type SessionView = { byId: Summaries; projectionsBySession: Projections };
export type ToolReceipt = { kind?: string; name?: string; childId?: string; subagentId?: string; runId?: string };
export type ToolBlock = {
  args?: { text(key: string): string | undefined };
  meta?: ToolReceipt;
  name?: string;
  kind?: string;
  time?: number;
  callTime?: number | null;
  callId?: string;
  call?: { name: string; argsRaw: string } | null;
  argsRaw?: string;
  arguments?: string;
  turn?: number;
  isError?: boolean;
  error?: { code?: string };
  content?: readonly { type: string; text?: string }[];
};
export type CardProps = {
  sessionId: string;
  toolName: string;
  phase: 'preparing' | 'start' | 'result';
  block: ToolBlock;
  lang: string;
  t?: Translate;
  useSessions?<T>(select: (state: SessionView) => T): T;
  useSessionStatus?<T>(select: (state: Statuses) => T): T;
  useDisclosure?(): { expanded: boolean; toggle(): void };
};
