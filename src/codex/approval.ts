import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { symbols, type Context } from '@deepseek-ai/cordis';
import { ToolCallId, type GenerateOptions } from '@deepseek-ai/dsh-llm';
import { record } from '../acp-wire.js';
import { waitWithSignal } from '../concurrency.js';

type Dict = Record<string, unknown>;
type ApprovalText = { en: string; zh: string };
export type Approval = (toolName: string, reason: string, signal: AbortSignal, displayReason?: ApprovalText, itemId?: string) => Promise<boolean>;

function identity(value: object | undefined): unknown {
  return value && (Reflect.get(value, symbols.original) ?? value);
}

export function hostApproval(ctx: Context, options: GenerateOptions): Approval | undefined {
  if (!options.sessionId || options.purpose !== undefined) return;
  const agent = ctx.get('agents')?.get(options.sessionId);
  const approval = ctx.get('approval');
  if (!agent || !approval) return;
  const isCurrent = () => identity(ctx.get('agents')?.get(agent.id)) === identity(agent) &&
    identity(ctx.get('approval')) === identity(approval);
  return async (toolName, reason, signal, displayReason, itemId) => {
    if (!isCurrent() || signal.aborted) return false;
    const request = {
      agent, toolName, reason, signal,
      ...(displayReason ? { displayReason } : {}),
      ...(itemId ? { callId: ToolCallId('codex-native-' + itemId) } : {}),
    };
    const decision = await approval.request(request);
    return decision === 'allowed-once' && !signal.aborted && isCurrent();
  };
}

async function localPath(root: string, path: unknown): Promise<string> {
  if (typeof path !== 'string' || !path || path.split(sep).includes('..') || /[\x00-\x1f]/.test(path)) throw new Error('Invalid patch path');
  const rel = relative(root, resolve(root, path));
  const parts = rel.split(sep);
  if (!rel || isAbsolute(rel) || parts.includes('..') || parts.some(p => /^\.(git|codex|agents)$/i.test(p))) {
    throw new Error('Patch outside workspace');
  }
  let current = root;
  for (const part of parts) {
    current = resolve(current, part);
    try {
      const stat = await lstat(current);
      if (!stat.isDirectory() && (!stat.isFile() || stat.nlink > 1)) throw new Error('Unsafe patch path');
    } catch (error) {
      if (record(error) && error.code === 'ENOENT') break;
      throw error;
    }
  }
  return rel;
}

async function describeChanges(cwd: string, changes: unknown) {
  if (!Array.isArray(changes) || !changes.length) throw new Error('Missing patch');
  const root = await realpath(cwd);
  const entries: { action: 'add' | 'update' | 'delete' | 'move'; name: string; diff: string }[] = [];
  let length = 0;
  for (const change of changes) {
    if (!record(change) || !record(change.kind) || typeof change.diff !== 'string') throw new Error('Invalid patch');
    const kind = change.kind.type;
    if (kind !== 'add' && kind !== 'update' && kind !== 'delete') throw new Error('Unknown edit');
    const path = await localPath(root, change.path);
    const target = change.kind.move_path;
    if (target != null && kind !== 'update') throw new Error('Invalid move');
    const move = target == null ? '' : ' → ' + await localPath(root, target);
    const action: typeof entries[number]['action'] = move ? 'move' : kind;
    length += path.length + move.length + change.diff.length + 1;
    if (length > 32000) throw new Error('Patch too large');
    entries.push({ action, name: path + move, diff: change.diff });
  }
  const format = (lang: keyof ApprovalText) => {
    const zh = lang === 'zh';
    const labels = zh
      ? { add: '新建', update: '修改', delete: '删除', move: '移动' }
      : { add: 'Create', update: 'Edit', delete: 'Delete', move: 'Move' };
    const summary = entries.map(({ action, name }) => labels[action] + '  ' + name);
    const diffs = entries.map(({ diff }, i) => (entries.length > 1 ? summary[i] + '\n' : '') + diff);
    return [
      zh ? 'Codex · 仅本次更改 ' + entries.length + ' 个文件' : 'Codex · One-time edit of ' + entries.length + (entries.length === 1 ? ' file' : ' files'),
      ...summary, (zh ? '工作目录  ' : 'Workspace  ') + root,
      '', zh ? '变更内容' : 'Changes', diffs.join('\n\n'),
    ].join('\n');
  };
  return { zh: format('zh'), en: format('en') };
}

function describeCommand(params: Dict): ApprovalText {
  const format = (zh: boolean) => {
    const lines = [
      zh ? 'Codex · 在沙箱外执行一次命令' : 'Codex · Run once outside the sandbox',
      zh ? '此命令可能影响工作区以外的文件。' : 'This command may affect files outside the workspace.',
      (zh ? '工作目录  ' : 'Working directory  ') + JSON.stringify(params.cwd),
      (zh ? '命令  ' : 'Command  ') + JSON.stringify(params.command),
    ];
    if (params.additionalPermissions != null) lines.push((zh ? '附加权限  ' : 'Permissions  ') + JSON.stringify(params.additionalPermissions));
    if (params.networkApprovalContext != null) lines.push((zh ? '网络访问  ' : 'Network  ') + JSON.stringify(params.networkApprovalContext));
    if (params.reason != null) lines.push((zh ? '请求原因  ' : 'Reason  ') + JSON.stringify(params.reason));
    return lines.join('\n');
  };
  return { zh: format(true), en: format(false) };
}

export async function decideApproval(
  method: string, params: Dict, changes: unknown, cwd: string, ask: Approval | undefined, signal: AbortSignal,
) {
  const denied = { decision: 'decline' };
  if (!ask || signal.aborted || params.grantRoot != null || params.environmentId != null) return denied;
  try {
    let tool: string;
    let display: ApprovalText;
    if (method === 'item/fileChange/requestApproval') {
      tool = 'codex_apply_patch';
      display = await describeChanges(cwd, changes);
    } else if (method === 'item/commandExecution/requestApproval') {
      if (params.kind != null && params.kind !== 'command') return denied;
      if (typeof params.command !== 'string' || !params.command.trim() || typeof params.cwd !== 'string') return denied;
      if (params.availableDecisions != null && (!Array.isArray(params.availableDecisions) || !params.availableDecisions.includes('accept'))) return denied;
      tool = 'codex_command';
      display = describeCommand(params);
    } else return denied;
    if (Math.max(display.en.length, display.zh.length) > 32000 || signal.aborted) return denied;
    const approved = await waitWithSignal(ask(tool, display.en, signal, display, typeof params.itemId === 'string' ? params.itemId : undefined), signal);
    if (!approved || signal.aborted) return denied;
    if (tool === 'codex_apply_patch' && (await describeChanges(cwd, changes)).en !== display.en) return denied;
    return signal.aborted ? denied : { decision: 'accept' };
  } catch { return denied; }
}

export type Permission = 'read-only' | 'workspace-write' | 'danger-full-access' | 'auto';

export async function hostPermission(ctx: Context, options: GenerateOptions): Promise<Permission> {
  if (!options.sessionId || options.purpose !== undefined) return 'read-only';
  const agent = ctx.get('agents')?.get(options.sessionId);
  const presets: unknown = ctx.get('permissionPresets');
  if (!agent || !record(presets) || typeof presets.current !== 'function' || typeof presets.resolve !== 'function') return 'read-only';
  const { session } = agent;
  const mode: unknown = presets.current(session);
  if (mode === 'auto') return 'auto';
  if (mode !== 'workspace-write' && mode !== 'danger-full-access') return 'read-only';
  const spec: unknown = presets.resolve(mode);
  if (!record(spec) || spec.sandbox !== mode) return 'read-only';
  if (mode === 'workspace-write') return spec.approval === 'ask' ? mode : 'read-only';
  if (spec.approval !== 'never' || ctx.get('approval')?.overrideOf?.(session) !== 'never') return 'read-only';
  if (typeof session.readEvents !== 'function' || typeof session.isOwnSeq !== 'function') return 'read-only';
  const events: unknown = await session.readEvents();
  if (!Array.isArray(events)) return 'read-only';
  let previous: unknown;
  let selected: unknown;
  for (const event of events) {
    if (event.type !== 'permission/preset' || !session.isOwnSeq(event.seq)) continue;
    previous = selected;
    selected = event.data.preset;
  }
  return typeof previous === 'string' && previous !== mode && selected === mode &&
    identity(ctx.get('agents')?.get(agent.id)) === identity(agent) && presets.current(session) === mode ? mode : 'read-only';
}
