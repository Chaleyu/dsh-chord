import type { Agent, AgentEntry, Background, Calls, Job, Projections, SessionView, SlotProps, ToolBlock, Statuses, Summaries, Timeline, Timing, Todo, Translate, Workflow } from './types';

const MAX_AVATARS = 3;

const EMPTY: never[] = [];

export function formatDuration(ms: number, t: Translate) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  const join = t('duration.join');
  if (hours > 0) return hours + t('duration.hours') + join + pad(minutes) + t('duration.minutes');
  if (minutes > 0) return minutes + t('duration.minutes') + join + pad(seconds) + t('duration.seconds');
  return seconds + t('duration.seconds');
}

export function todoSummary(todos: Todo[]) {
  let completed = 0;
  let active = 0;
  for (const item of todos) {
    if (item?.status === 'completed') completed += 1;
    else if (item?.status === 'in_progress') active += 1;
  }
  const total = todos.length;
  const status = active > 0 ? 'running' : completed === total ? 'completed' : 'pending';
  return { total, completed, active, status };
}

export function classifyChild(entry: AgentEntry, summaries: Summaries, statuses: Statuses) {
  const id = entry.id;
  const summary = summaries ? summaries[id] : undefined;
  let statusRunning;
  try {
    statusRunning = statuses && typeof statuses.get === 'function' ? statuses.get(id)?.running : undefined;
  } catch (error) {
    statusRunning = undefined;
  }
  const running = (statusRunning ?? summary?.running) === true;
  const timing = summary?.projectionValues?.subagentTiming;
  const lastTurnCompleted = timing?.lastTurnCompleted;
  const state = running
    ? 'running'
    : lastTurnCompleted === true
      ? 'done'
      : lastTurnCompleted === false
        ? 'ended'
        : 'idle';
  return {
    id,
    label: entry.label || id,
    mode: entry.mode,
    external: entry.mode === 'external',
    createdAt: typeof entry.createdAt === 'number' ? entry.createdAt : 0,
    title: typeof summary?.title === 'string' ? summary.title : undefined,
    timing,
    state,
    running,
  };
}

export function buildChildren(snapshot: Projections[string] | undefined, summaries: Summaries, statuses: Statuses) {
  const entries = snapshot?.values?.subagentCatalog;
  if (!Array.isArray(entries)) return EMPTY;
  const out = [];
  for (const entry of entries) {
    if (entry && typeof entry.id === 'string') out.push(classifyChild(entry, summaries, statuses));
  }
  return out;
}

export function elapsedOf(timing: Timing | undefined, running: boolean, now: number) {
  if (!timing || typeof timing.settledMs !== 'number') return undefined;
  if (!timing.active || typeof timing.active.since !== 'number') return timing.settledMs;
  const end = running ? now : timing.active.through;
  return timing.settledMs + Math.max(0, end - timing.active.since);
}

export const isLiveJob = (job: Job) => Boolean(job) && (job.status === 'running' || job.status === 'stopping');

export function normalizeText(value: unknown) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

export const FOREGROUND_GRACE_MS = 5000;

const CALL_SKEW_MS = 1000;

const BACKGROUND_ACK_MS = 10000;

export function jobOrigin(job: Job, calls: Calls, backgroundCalls: Background) {
  const key = normalizeText(job.label);
  const acks = backgroundCalls.get(key);
  if (acks !== undefined && typeof job.startedAt === 'number') {
    for (const time of acks) {
      if (time >= job.startedAt - CALL_SKEW_MS && time - job.startedAt <= BACKGROUND_ACK_MS) return 'background';
    }
  }
  const call = calls.get(key);
  if (call === undefined) return 'none';
  if (call.open) {
    return typeof call.time !== 'number' ||
      typeof job.startedAt !== 'number' ||
      job.startedAt >= call.time - CALL_SKEW_MS
      ? 'foreground'
      : 'none';
  }
  return 'settled-call';
}

export function isForegroundJob(job: Job, calls: Calls, backgroundCalls: Background, now: number) {
  const origin = jobOrigin(job, calls, backgroundCalls);
  if (origin === 'foreground') return true;
  if (origin !== 'settled-call') return false;
  const settled = calls.get(normalizeText(job.label))?.time;
  if (typeof settled !== 'number') return true;
  return now - settled < FOREGROUND_GRACE_MS;
}

export function isSettledForegroundJob(job: Job, calls: Calls, backgroundCalls: Background) {
  if (jobOrigin(job, calls, backgroundCalls) !== 'settled-call') return false;
  const settled = calls.get(normalizeText(job.label))?.time;
  if (typeof settled !== 'number') return true;
  return !(typeof job.finishedAt === 'number' && job.finishedAt - settled >= FOREGROUND_GRACE_MS);
}

function pickAvatars(children: Agent[]) {
  const rank = (agent: Agent) => (agent.running ? 0 : agent.state === 'done' ? 1 : 2);
  return children
    .map((agent, index) => ({ agent, index }))
    .sort(
      (left, right) =>
        rank(left.agent) - rank(right.agent) || right.agent.createdAt - left.agent.createdAt || left.index - right.index,
    )
    .slice(0, MAX_AVATARS)
    .map((item) => item.agent)
    .sort((left, right) => Number(left.running) - Number(right.running));
}

export const agentTools = ['subagent', 'subagent_fork', 'subagent_acp', 'subagent_agy_ui', 'subagent_chord', 'subagent_codex', 'subagent_claude_code'] as const;
const isAgentTool = (name: string) => agentTools.some(tool => name === tool);

const BEFORE_HISTORY = 'before';

function turnAt(turns: Timeline, time?: number) {
  if (typeof time !== 'number' || !turns.turns) return undefined;
  let last;
  for (const turn of turns.turnOrder) {
    const location = turns.turns.get(turn);
    const start = location?.start?.time;
    if (typeof start !== 'number') return last;
    if (time < start - CALL_SKEW_MS) return last ?? BEFORE_HISTORY;
    last = turn;
    const end = location?.end?.time;
    if (typeof end !== 'number' || time <= end + BACKGROUND_ACK_MS) return turn;
  }
  return last;
}

function turnClosed(turns: Timeline, turn?: number | 'before') {
  if (typeof turn !== 'number' || turns.latest === undefined) return false;
  if (turn < turns.latest) return true;
  return turns.turns?.get(turn)?.status === 'closed';
}

export type ToolRun = NonNullable<ReturnType<typeof toolRowOf>>;

export function scopeActivity({
  turns,
  toolRuns,
  workflowRuns,
  children,
  settledJobs,
  sessionId,
  projections,
}: {
  turns: Timeline;
  toolRuns: ToolRun[];
  workflowRuns: Workflow[];
  children: Agent[];
  settledJobs: Job[];
  sessionId: string;
  projections: Projections;
}) {
  const boundary = turns.boundary;
  const inBatch = (turn?: number | 'before') =>
    turn === undefined || boundary === undefined ? true : turn === BEFORE_HISTORY ? false : turn >= boundary;
  const agents: Agent[] = [];
  const runs = [];
  const jobs = [];
  const archiveAgents = [];
  const archiveRuns = [];
  let archived = false;
  let runningRuns = 0;
  let anonymous = 0;
  const dispatchTurn = new Map<string, number>();
  const foreground = new Set<string>();
  const awaitingChild = new Set<string>();
  const activeCalls: Agent[] = [];
  const knownChildren = new Set(children.map(child => child.id));
  for (const run of toolRuns) {
    if (!run.agent) continue;
    const childId = resolveChildId({ meta: run.meta }, run.argName || run.receiptName, sessionId, projections);
    const background = run.meta?.kind === 'activation' || run.meta?.kind === 'continuable';
    if (childId && knownChildren.has(childId)) {
      if (background) awaitingChild.add(childId);
      if (run.meta?.kind === 'foreground' && !run.failed) foreground.add(childId);
      if (typeof run.turn === 'number')
        dispatchTurn.set(childId, Math.max(dispatchTurn.get(childId) ?? run.turn, run.turn));
      continue;
    }
    if (run.running) {
      if (run.name === 'subagent_acp') activeCalls.push({
        id: 'call:' + run.id, label: run.detail || run.name, createdAt: run.callTime ?? 0,
        external: true, anonymous: true, running: true, state: 'running',
      });
      continue;
    }
    if (!inBatch(run.turn) || (background && !run.failed)) continue;
    const finished = run.meta?.kind === 'foreground' || turnClosed(turns, run.turn);
    const state = run.failed ? (run.interrupted ? 'ended' : 'failed') : finished ? 'done' : 'idle';
    if (state === 'idle') continue;
    anonymous += 1;
    agents.push({
      id: childId || 'call:' + run.id,
      label: run.argName || run.receiptName || run.detail || run.name,
      mode: undefined,
      external: false,
      createdAt: run.callTime || 0,
      timing: undefined,
      state,
      running: false,
      anonymous: true,
    });
  }
  for (const child of children) {
    const turn = dispatchTurn.get(child.id) ?? turnAt(turns, child.createdAt);
    if (inBatch(turn)) {
      if (child.running) continue;

      if (child.state === 'idle' && !foreground.has(child.id) && (awaitingChild.has(child.id) || !turnClosed(turns, turn))) continue;

      agents.push(child.state === 'idle' ? { ...child, state: 'done' } : child);
    } else if (child.state === 'done') archiveAgents.push(child);
    else if (child.state !== 'idle') archived = true;
  }
  for (const run of workflowRuns) {
    if (inBatch(run.turn)) {
      if (run.status === 'running') runningRuns += 1;
      else runs.push(run);
    } else if (run.status === 'completed') archiveRuns.push(run);
    else if (run.status !== 'running') archived = true;
  }
  for (const job of settledJobs) if (inBatch(turnAt(turns, job.startedAt))) jobs.push(job);
  if (archiveAgents.length > 0 || archiveRuns.length > 0) archived = true;
  const total = children.length + workflowRuns.length + jobs.length + anonymous;
  return { agents, activeCalls, runs, jobs, archiveAgents, archiveRuns, archived, runningRuns, total };
}

const JOB_RESULT: Record<string, string> = { completed: 'completed', killed: 'stopped', failed: 'failed' };
const WORKFLOW_RESULT: Record<string, string> = {
  completed: 'completed',
  cancelled: 'stopped',
  failed: 'failed',
  interrupted: 'stopped',
};

const agentResult = (agent: Agent) =>
  agent.state === 'done' ? 'completed' : agent.state === 'failed' ? 'failed' : 'stopped';

export function deriveActivity({
  agents,
  liveJobs,
  scope,
  canNavigate,
}: {
  agents: Agent[];
  liveJobs: Job[];
  scope: ReturnType<typeof scopeActivity>;
  canNavigate: boolean;
}) {
  const running = agents.filter((agent) => agent.running).concat(scope.activeCalls);
  const liveCount = running.length + liveJobs.length + scope.runningRuns;
  const results = [
    ...scope.agents.map(agentResult),
    ...scope.jobs.map((job) => JOB_RESULT[job.status] ?? 'stopped'),
    ...scope.runs.map((run) => WORKFLOW_RESULT[run.status] ?? 'stopped'),
  ];
  const failedCount = results.filter((result) => result === 'failed').length;
  const stoppedCount = results.filter((result) => result === 'stopped').length;

  const completedCount =
    results.length - failedCount - stoppedCount + scope.archiveAgents.length + scope.archiveRuns.length;
  const turn = {
    endedAgents: scope.agents,
    endedJobs: scope.jobs,
    endedRuns: scope.runs,
    archiveAgents: scope.archiveAgents,
    archiveRuns: scope.archiveRuns,
    failedCount,
    completedCount,
  };
  if (liveCount > 0) return { mode: 'live', label: 'activity.running', count: liveCount, avatars: running.slice(0, MAX_AVATARS), running, ...turn };
  const avatars = pickAvatars(scope.agents.concat(scope.archiveAgents));
  if (failedCount > 0) return { mode: 'summary', label: 'activity.failed', count: failedCount, avatars, ...turn };
  if (completedCount > 0) {
    const total = scope.total > completedCount ? scope.total : undefined;
    return { mode: 'summary', label: 'activity.completed', count: completedCount, total, avatars, ...turn };
  }
  if (stoppedCount > 0) return { mode: 'summary', label: 'activity.stopped', count: stoppedCount, avatars, ...turn };

  if (scope.archived && canNavigate) return { mode: 'summary', label: 'activity.completed', count: 0, avatars, ...turn };
  return { mode: 'none', label: null, count: 0, avatars: EMPTY, ...turn };
}

export const selectProjections = (state: SessionView) => state?.projectionsBySession;
export const selectById = (state: SessionView) => state?.byId;
export const selectSelf = <T>(value: T) => value;

function toolRowOf(key: string, node: SlotProps, root: ToolBlock) {
  if (!root || typeof root !== 'object') return null;
  const running = root.kind !== 'tool-result';
  const call = root.call && typeof root.call === 'object' ? root.call : root;
  const name = typeof call.name === 'string' && call.name !== '' ? call.name : 'tool';
  const raw = typeof call.argsRaw === 'string' ? call.argsRaw : typeof root.arguments === 'string' ? root.arguments : '';
  let detail = '';
  let background = false;
  let argName = '';
  if (raw !== '') {
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'string') detail = parsed;
      else if (parsed && typeof parsed === 'object') {
        background = parsed.run_in_background === true;
        if (typeof parsed.name === 'string') argName = parsed.name.trim();
        const hit =
          parsed.command ??
          parsed.cmd ??
          parsed.description ??
          parsed.prompt ??
          parsed.path ??
          parsed.file_path ??
          parsed.pattern ??
          parsed.query;
        if (typeof hit === 'string') detail = hit;
        else if (parsed.arguments && typeof parsed.arguments === 'object') {
          const inner = parsed.arguments.command ?? parsed.arguments.prompt;
          if (typeof inner === 'string') detail = inner;
        }
      }
    } catch (error) {
      detail = raw;
    }
  }
  const command = detail.replace(/\s+/g, ' ').trim();

  const time = typeof root.time === 'number' ? root.time : typeof root.callTime === 'number' ? root.callTime : undefined;
  const failed = root.kind === 'tool-result' && root.isError === true;
  return {
    id: root.callId || String(key),
    name,
    running,
    detail: command.slice(0, 90),
    command,
    time,
    background,
    turn: turnOf(node, root),
    agent: isAgentTool(name),
    argName,
    receiptName: root.meta && typeof root.meta === 'object' && typeof root.meta.name === 'string' ? root.meta.name : '',
    meta: root.meta,
    failed,
    interrupted: failed && root.error?.code === 'interrupted',
    callTime: typeof root.callTime === 'number' ? root.callTime : time,
  };
}

function turnOf(node: SlotProps, root?: ToolBlock) {
  const location = node?.location;
  if (location && (location.kind === 'step' || location.kind === 'turn') && typeof location.turn?.turn === 'number')
    return location.turn.turn;
  return typeof root?.turn === 'number' ? root.turn : undefined;
}

const EMPTY_TURNS = { turnOrder: EMPTY, turns: null, latest: undefined, boundary: undefined };

export function resolveChildId(block: ToolBlock, name: string, sessionId: string, projections?: Projections) {
  const meta = block?.meta;
  if (meta && typeof meta === 'object') {
    if (meta.kind === 'foreground' && typeof meta.runId === 'string') return meta.runId;
    if (typeof meta.subagentId === 'string') return meta.subagentId;
    if (typeof meta.childId === 'string') return meta.childId;
  }
  if (!name) return undefined;
  const entries = projections?.[sessionId]?.values?.subagentCatalog;
  if (!Array.isArray(entries)) return undefined;
  const localName = name.slice(name.lastIndexOf('/') + 1);
  let hit;
  for (const entry of entries) {
    if (entry && entry.name === localName && (!hit || (entry.createdAt ?? 0) > (hit.createdAt ?? 0))) hit = entry;
  }
  return hit?.id;
}

type ActivitySnapshot = { workflowRuns: Workflow[]; toolRuns: ToolRun[]; turns: Timeline };
const emptyActivity: ActivitySnapshot = { workflowRuns: [], toolRuns: [], turns: EMPTY_TURNS };
const snapshots = new WeakMap<object, ActivitySnapshot>();
const toolRows = new WeakMap<object, ToolRun>();
const orderedActivity = new WeakMap<object, { keys: string[]; nodes: object[]; snapshot: ActivitySnapshot }>();

export function selectActivity(value: SlotProps): ActivitySnapshot {
  const chat = value?.views?.get?.('chat');
  if (!chat || typeof chat !== 'object') return emptyActivity;
  const cached = snapshots.get(chat);
  if (cached) return cached;
  const order: string[] = chat.order ?? EMPTY;
  const stable = typeof chat.nodes?.source === 'function';
  const previous = stable ? orderedActivity.get(order) : undefined;
  const keys = previous?.keys ?? [];
  const nodes: object[] = [];
  const workflowRuns: Workflow[] = [];
  const toolRuns: ToolRun[] = [];
  let boundary: number | undefined;
  for (const key of previous?.keys ?? order) {
    const node = chat.nodes?.get(key);
    if (!node || (node.kind !== 'user' && node.kind !== 'workflow-run' && node.kind !== 'tool-call')) continue;
    if (!previous) keys.push(key);
    nodes.push(node);
    if (node.kind === 'user') boundary = turnOf(node);
    if (node.kind === 'workflow-run' && node.data) workflowRuns.push({ ...node.data, key, turn: turnOf(node) });
    if (node.kind !== 'tool-call' || !node.data?.root) continue;
    let run = toolRows.get(node);
    if (!run) {
      const parsed = toolRowOf(key, node, node.data.root);
      if (!parsed) continue;
      run = parsed;
      toolRows.set(node, run);
    }
    toolRuns.push(run);
  }
  const turnOrder: number[] = chat.timeline?.turnOrder ?? EMPTY;
  const turns = { turnOrder, turns: chat.timeline?.turns ?? null, latest: turnOrder.at(-1), boundary };
  if (previous && previous.snapshot.turns.turnOrder === turnOrder && previous.snapshot.turns.turns === turns.turns &&
      previous.nodes.length === nodes.length && nodes.every((node, index) => previous.nodes[index] === node)) {
    snapshots.set(chat, previous.snapshot);
    return previous.snapshot;
  }
  const snapshot = { workflowRuns, toolRuns, turns };
  if (stable) orderedActivity.set(order, { keys, nodes, snapshot });
  snapshots.set(chat, snapshot);
  return snapshot;
}
