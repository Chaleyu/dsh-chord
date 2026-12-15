import test from 'node:test';
import assert from 'node:assert/strict';
import { Context } from '@deepseek-ai/cordis';
import { defaultWorkflow, defaultWorkflowText, parseWorkflow, stage } from '../dist/workflow.js';
import { registerWorkflow } from '../dist/tools/workflow.js';

test('workflow validates unique roles and complete model routes before delegation', () => {
  assert.deepEqual(parseWorkflow(defaultWorkflowText), defaultWorkflow);
  const plan = stage('Plan', 'Find dependencies');
  for (const stages of [[], [stage()], [plan, stage(' plan ', 'again')], [{ ...plan, model: 'm' }],
    [{ ...plan, effort: 'high' }], [{ ...plan, provider: 'p' }], Array(13).fill(plan)]) {
    assert.throws(() => parseWorkflow(JSON.stringify({ automatic: false, stages })));
  }
});

test('workflow resolves saved routes, gates recursion, forwards cancellation and tracks native children', async t => {
  const ctx = new Context();
  t.after(() => ctx.fiber.dispose());
  type Tool = { name: string; execute(args: object, exec: object): Promise<unknown> };
  const tools = new Map<string, Tool>();
  const runs: { label: string; delivery: string; agentOptions?: object; prompt: { text: string }[]; signal: AbortSignal }[] = [];
  let releases = 0;
  let section: { text(input: object): string } | undefined;
  ctx.provide('tools', {
    register(tool: Tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); },
    get(name: string) { return tools.get(name); },
  });
  ctx.provide('systemPrompt', { section(value: typeof section) { section = value; return () => { section = undefined; }; } });
  ctx.provide('subagents', {
    startActivation(spec: typeof runs[number]) {
      runs.push(spec);
      return { childId: 'child', result: Promise.resolve({ stopReason: 'completed', output: [{ type: 'text', text: 'OK' }] }),
        async dispose() { releases++; } };
    },
  });
  ctx.provide('llm', {
    listProviders: () => [{ id: 'local' }],
    listModels: () => [{ id: 'test' }],
    resolveModelInfo: () => ({ reasoning: { efforts: [{ id: 'high' }] } }),
    resolveCallConfig({ model }: { model: string }) { if (model !== 'test') throw new Error('bad model'); },
  });
  let raw = defaultWorkflowText;
  const dispose = registerWorkflow(ctx, () => raw);
  const run = tools.get('subagent_chord')!;
  const roles = tools.get('chord_roles')!;
  const controller = new AbortController();
  const session = { header: { origin: 'rewind', parentSession: 'previous' } };
  const exec = { agent: { session }, signal: controller.signal };
  const args = { role: 'Plan', prompt: 'Inspect this workspace' };
  assert.equal(section?.text({ session }), '');
  assert.deepEqual(JSON.parse(String(await roles.execute({}, exec))).stages, defaultWorkflow.stages);
  assert.deepEqual(JSON.parse(String(await roles.execute({ provider: 'local' }, exec))).models, [{ id: 'test', efforts: ['high'] }]);
  assert.deepEqual(await run.execute(args, exec), { kind: 'foreground', runId: 'child', output: [{ type: 'text', text: 'OK' }] });
  assert.equal(releases, 1);
  assert.equal(runs[0]?.agentOptions, undefined);
  assert.equal(runs[0]?.delivery, 'caller');
  const route = { provider: 'local', model: 'test', effort: 'high' };
  raw = JSON.stringify({ automatic: true, stages: [{ ...stage('Plan', 'Assess risks'), ...route }] });
  assert.match(section!.text({ session }), /chord_roles/);
  assert.deepEqual(await run.execute({ ...args, run_in_background: true }, exec), { kind: 'continuable', subagentId: 'child' });
  assert.deepEqual(runs[1]?.agentOptions, { provider: 'local', model: 'test', reasoningEffort: 'high' });
  assert.equal(runs[1]?.signal, controller.signal);
  assert.equal(runs[1]?.delivery, 'parent');
  assert.match(runs[1]!.prompt[0]!.text, /Assess risks.*Inspect this workspace/s);
  session.header.origin = 'subagent';
  assert.equal(section!.text({ session }), '');
  await assert.rejects(run.execute(args, exec), /top-level/);
  session.header.origin = 'rewind';
  await assert.rejects(run.execute({ ...args, role: 'missing' }, exec), /role/);
  raw = raw.replace('"test"', '"missing"');
  await assert.rejects(run.execute(args, exec), /bad model/);
  controller.abort();
  await assert.rejects(run.execute(args, exec), /abort/i);
  assert.equal(runs.length, 2);
  dispose();
  assert.equal(tools.size, 0);
  assert.equal(section, undefined);
});
