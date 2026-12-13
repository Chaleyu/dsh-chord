import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import type { GenerateOptions } from '@deepseek-ai/dsh-llm';
import { record } from '../acp-wire.js';
import { waitWithSignal } from '../concurrency.js';

type Dict = Record<string, unknown>;
export type Approval = (toolName: string, reason: string, signal: AbortSignal) => Promise<boolean>;

export function hostApproval(ctx: Context, options: GenerateOptions): Approval | undefined {
  if (!options.sessionId || options.purpose !== undefined) return;
  const agent = ctx.get('agents')?.get(options.sessionId);
  const approval = ctx.get('approval');
  if (!agent || !approval) return;
  return async (toolName, reason, signal) => {
    if (ctx.get('agents')?.get(agent.id) !== agent || ctx.get('approval') !== approval) return false;
    const decision = await approval.request({ agent, toolName, reason, signal });
    return decision === 'allowed-once' && !signal.aborted && ctx.get('agents')?.get(agent.id) === agent;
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
  const details = [root];
  for (const change of changes) {
    if (!record(change) || !record(change.kind) || typeof change.diff !== 'string') throw new Error('Invalid patch');
    const kind = change.kind.type;
    if (kind !== 'add' && kind !== 'update' && kind !== 'delete') throw new Error('Unknown edit');
    const path = await localPath(root, change.path);
    const target = change.kind.move_path;
    const move = target == null ? '' : ' → ' + await localPath(root, target);
    details.push(kind + ' ' + path + move, change.diff);
  }
  return details.join('\n');
}

export async function decideApproval(
  method: string, params: Dict, changes: unknown, cwd: string, ask: Approval | undefined, signal: AbortSignal,
) {
  const denied = { decision: 'decline' };
  if (!ask || signal.aborted || params.grantRoot != null || params.environmentId != null) return denied;
  try {
    let tool: string;
    let reason: string;
    if (method === 'item/fileChange/requestApproval') {
      tool = 'codex_apply_patch';
      reason = await describeChanges(cwd, changes);
    } else if (method === 'item/commandExecution/requestApproval') {
      if (params.kind != null && params.kind !== 'command') return denied;
      if (typeof params.command !== 'string' || !params.command.trim() || typeof params.cwd !== 'string') return denied;
      if (params.availableDecisions != null && (!Array.isArray(params.availableDecisions) || !params.availableDecisions.includes('accept'))) return denied;
      tool = 'codex_command';
      reason = 'Codex 请求在沙箱外执行一次命令 / Run once outside the sandbox\n' +
        JSON.stringify({ cwd: params.cwd, command: params.command, network: params.networkApprovalContext,
          permissions: params.additionalPermissions, reason: params.reason }, null, 2);
    } else return denied;
    if (reason.length > 32000 || signal.aborted) return denied;
    const approved = await waitWithSignal(ask(tool, reason, signal), signal);
    if (!approved || signal.aborted) return denied;
    if (tool === 'codex_apply_patch' && await describeChanges(cwd, changes) !== reason) return denied;
    return signal.aborted ? denied : { decision: 'accept' };
  } catch { return denied; }
}
