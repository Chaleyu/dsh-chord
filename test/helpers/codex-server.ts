#!/usr/bin/env -S node --experimental-strip-types
import { appendFileSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { randomUUID } from 'node:crypto';

if (process.argv[2] === 'debug' && process.argv[3] === 'models') {
  console.log(JSON.stringify({ models: [
    { slug: 'small', context_window: 272000, effective_context_window_percent: 95 },
    { slug: 'large', context_window: 500000, max_context_window: 872000, effective_context_window_percent: 95 },
    { slug: 'private', context_window: 900000 },
    { slug: 'unknown', context_window: 800000 },
  ] }));
  process.exit(0);
}
if (process.argv[2] !== 'app-server') throw new Error('expected app-server');
const send = (frame: object) => console.log(JSON.stringify(frame));
let threadId = '';
let pending = '';

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params, result } = JSON.parse(line);
  if (!method && pending) {
    const turn = { id: pending, status: 'completed' };
    const base = { threadId, turnId: pending, itemId: 'reply' };
    if (id === 'patch' && result.decision === 'accept') writeFileSync('approved.txt', 'OK');
    const delta = id === 'patch' ? result.decision : result.contentItems[0].text;
    writeFileSync(threadId, JSON.stringify(turn));
    send({ method: 'item/agentMessage/delta', params: { ...base, delta } });
    send({ method: 'turn/completed', params: { threadId, turn } });
    pending = '';
    continue;
  }
  const reply = (result: object) => send({ id, result });
  if (method === 'initialize') reply({ userAgent: 'fixture' });
  else if (method === 'config/read') reply({ config: { model_context_window: null } });
  else if (method === 'model/list') {
    const model = params.cursor ? 'large' : 'small';
    reply({ data: [{ model, displayName: model, supportedReasoningEfforts: [
      { reasoningEffort: 'low' }, { reasoningEffort: 'high' },
    ], defaultReasoningEffort: 'low' }, params.cursor ? { model: 'unknown' } : { model: 'hidden', hidden: true }],
    nextCursor: params.cursor ? null : 'more' });
  } else if (method?.startsWith('thread/') || method?.startsWith('turn/')) {
    appendFileSync('calls.jsonl', line + '\n');
    const policy = {
      cwd: params.cwd, runtimeWorkspaceRoots: params.runtimeWorkspaceRoots,
      sandbox: {
        type: params.model === 'unsafe' || params.sandbox === 'workspace-write' ? 'workspaceWrite' :
          params.sandbox === 'danger-full-access' ? 'dangerFullAccess' : 'readOnly',
        writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: true, excludeSlashTmp: true,
      },
      approvalsReviewer: params.approvalsReviewer, approvalPolicy: params.approvalPolicy,
    };
    if (method === 'thread/start') {
      threadId = randomUUID();
      reply({ ...policy, thread: { id: threadId, ephemeral: params.model === 'unconfirmed' ? undefined : params.ephemeral } });
    } else if (method === 'thread/resume') {
      threadId = params.threadId;
      if (existsSync(threadId + '.archived')) {
        send({ id, error: { code: -32600, message: 'session ' + threadId + ' is archived. Run `codex unarchive ' + threadId + '` to unarchive it first.' } });
      } else if (!existsSync(threadId)) send({ id, error: { code: -32600, message: 'no rollout found for thread id ' + threadId } });
      else reply({ ...policy, thread: { id: threadId, turns: [] } });
    } else if (method === 'thread/turns/list') {
      reply({ data: [JSON.parse(readFileSync(threadId, 'utf8'))] });
    } else if (method === 'turn/start') {
      const turn = { id: randomUUID(), status: 'completed' };
      const base = { threadId, turnId: turn.id, itemId: 'a' };
      send({ method: 'item/agentMessage/delta', params: { ...base, threadId: 'unrelated', delta: 'ignore' } });
      reply({ turn });
      if (['patch', 'missing-patch'].includes(params.input[0].text)) {
        pending = turn.id;
        const changes = [{ kind: { type: 'add' }, path: 'approved.txt', diff: 'OK' }];
        if (params.input[0].text === 'patch') send({ method: 'item/started', params: { ...base, item: { id: 'a', type: 'fileChange', changes } } });
        send({ id: 'patch', method: 'item/fileChange/requestApproval', params: base });
        continue;
      }
      if (params.input[0].text === 'bridge') {
        pending = turn.id;
        send({ id: 'call', method: 'item/tool/call', params: { ...base, callId: 'c', tool: 'dsh_lookup', arguments: {} } });
        continue;
      }
      if (params.input[0].text === 'wait') {
        send({ method: 'item/agentMessage/delta', params: { ...base, delta: 'pending' } });
        continue;
      }
      if (params.input[0].text === 'overflow') {
        send({ method: 'turn/completed', params: { threadId, turn: {
          id: turn.id, status: 'failed', error: { codexErrorInfo: 'contextWindowExceeded' },
        } } });
        continue;
      }
      if (params.input[0].text === 'fail') turn.status = 'failed';
      writeFileSync(threadId, JSON.stringify(turn));
      send({ method: 'item/agentMessage/delta', params: { ...base, delta: 'hello' } });
      send({ method: 'item/completed', params: { ...base, item: { id: 'a', type: 'agentMessage', text: 'hello' } } });
      send({ method: 'turn/completed', params: { threadId, turn } });
    } else if (method === 'turn/interrupt') reply({});
  }
}
