import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { Context } from '@deepseek-ai/cordis';
import { computeHistoryPrefixDigest, createHistoryDigest } from '../dist/session-history.js';
import { apply } from '../dist/index.js';
import { lineReader, parseFrame, validResult } from '../dist/acp-wire.js';
import { hydrateAgyConversationDb, repairAgyConversationDbTail, plannerPayloadHasToolCalls, resolveAgyConversationDbPath } from '../dist/trajectory-db.js';

function scratch(t: TestContext) {
  mkdirSync('.tmp', { recursive: true });
  const path = mkdtempSync('.tmp/bridge-');
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

test('ACP frames retain split UTF-8 and enforce limits before and at the delimiter', () => {
  const lines: string[] = [];
  const read = lineReader(line => lines.push(line), 5);
  const input = Buffer.from('a🐟\n');
  for (const byte of input) read(Buffer.of(byte));
  read(Buffer.from('\n1\r\n22\n3'));
  read(Buffer.from('4\n'));
  assert.deepEqual(lines, ['a🐟', '1', '22', '34']);
  for (const suffix of ['', '\n']) {
    const accept = lineReader(() => assert.fail(), 5);
    accept(Buffer.from('123'));
    assert.throws(() => accept(Buffer.from('456' + suffix)), /exceeded/);
    assert.throws(() => lineReader(() => assert.fail(), 5)(Buffer.from('123456' + suffix)), /exceeded/);
  }
});

test('ACP rejects ambiguous envelopes and invalid method results', () => {
  for (const value of [null, [], {}, { id: 1, error: {}, result: null }, { method: 42 }, { id: {}, result: {} }]) {
    assert.throws(() => parseFrame(JSON.stringify(value)));
  }
  assert.deepEqual(parseFrame('{"id":0,"result":null}'), { id: 0, result: null });
  assert.equal(validResult('session/new', { sessionId: 1 }), false);
  assert.equal(validResult('session/new', { sessionId: 'id', models: { availableModels: [null] } }), false);
  assert.equal(validResult('session/load', { configOptions: [{ type: 'select', id: 'model', options: [{}] }] }), false);
  assert.equal(validResult('session/prompt', { usage: { inputTokens: '2' } }), false);
  const bad = { name: 'bad', value: 'bad', description: {} };
  for (const item of [bad, { options: [bad] }]) {
    assert.equal(validResult('session/load', { configOptions: [{ type: 'select', id: 'model', options: [item] }] }), false);
  }
  assert.equal(validResult('session/close', []), false);
  assert.equal(validResult('session/set_model', false), false);
  assert.equal(validResult('session/load', null), true);
});

test('trajectory hydration rolls back failed writes and repairs only interrupted tails', t => {
  const opts = { dbPath: scratch(t) + '/trajectory.db', sessionId: 'fixture' };
  const db = new DatabaseSync(opts.dbPath);
  try {
    db.exec(`CREATE TABLE trajectory_meta(trajectory_id TEXT);
      INSERT INTO trajectory_meta VALUES ('fixture');
      CREATE TABLE steps(idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, has_subtrajectory INTEGER,
        metadata BLOB, step_payload BLOB, step_format INTEGER);`);
    const rows = () => db.prepare('SELECT * FROM steps ORDER BY idx').all();
    const repair = () => repairAgyConversationDbTail(opts);
    assert.equal(repair().repaired, false);
    const hydrate = (requireEmpty = false) => hydrateAgyConversationDb({ ...opts, requireEmpty, steps: [
      { kind: 'user-input', text: 'fixture' }, { kind: 'planner-text', text: 'reply' },
    ] });
    assert.equal(hydrate().insertedRows, 2);
    const before = rows();
    assert.equal(repair().repaired, false);
    db.exec("CREATE TRIGGER reject_write BEFORE INSERT ON steps WHEN NEW.idx=1 BEGIN SELECT RAISE(ABORT,'rollback'); END");
    assert.throws(() => hydrate(true), /existing trajectory/);
    assert.throws(() => hydrate(), /rollback/);
    assert.throws(() => resolveAgyConversationDbPath('../foreign'), /Invalid trajectory/);
    assert.deepEqual(rows(), before);
    db.exec('DROP TRIGGER reject_write');
    const payload = Buffer.of(0xa2, 1, 2, 58, 0);
    assert.equal(plannerPayloadHasToolCalls(payload), true);
    db.prepare('INSERT INTO steps(idx, step_type, status, step_payload) VALUES (2,15,3,?)').run(payload);
    db.exec('INSERT INTO steps(idx,step_type,status) VALUES (3,14,3),(4,15,1)');
    assert.equal(repair().deletedRows, 3);
    assert.deepEqual(rows(), before);
    db.exec('INSERT INTO steps(idx,step_type,status) VALUES (5,132,3)');
    assert.equal(repair().appendedClosingStep, true);
    assert.equal(repair().repaired, false);
    assert.equal(rows().at(-1)?.idx, 6);
  } finally {
    db.close();
  }
});

test('incompatible DSH methods stop activation before any route or tool and report the update', async () => {
  const ctx = new Context();
  const warnings: string[] = [];
  ctx.logger.exporter({ export({ type, args }) { if (type === 'warn') warnings.push(String(args[0])); } });
  const unexpected = () => assert.fail('No partial registration');
  ctx.provide('llm', { registerConfigurableProviders: unexpected });
  ctx.provide('tools', { get: unexpected, register: unexpected });
  ctx.provide('systemPrompt', { section: unexpected });
  ctx.provide('subagents', {});
  ctx.provide('web', {});
  try {
    apply(ctx);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /llm.registerAdapter.*subagents.startActivation.*web.registerSearchProvider.*Update dsh-chord.*更新插件/);
  } finally { await ctx.fiber.dispose(); }
});

test('apply mounts one configured route and releases tools on scope disposal', async t => {
  const ctx = new Context();
  const routes: string[] = [];
  const tools = new Set<string>();
  const register = () => Object.assign(() => {}, { replace() {} });
  ctx.provide('llm', {
    registerConfigurableProviders: register,
    registerAdapter(ids: string[]) { routes.push(...ids); return register(); },
    listProviders: () => [], listModels: () => [], resolveModelInfo: register, resolveCallConfig: register,
  });
  ctx.provide('tools', { get: () => undefined, register(tool: { name: string }) { tools.add(tool.name); return () => tools.delete(tool.name); } });
  ctx.provide('web', { registerSearchProvider: register });
  ctx.provide('subagents', { getProvider: () => undefined, startActivation() {} });
  ctx.provide('systemPrompt', { section: register });
  try {
    apply(ctx, { providerId: 'fixture', codexEnabled: false, uiEnabled: false,
      registerSubagentTools: true, searchOverride: false, cacheDir: scratch(t) });
    assert.deepEqual(routes, ['fixture']);
    assert.ok(tools.has('subagent_agy_ui'));
    assert.ok(tools.has('subagent_chord'));
    assert.ok(tools.has('chord_roles'));
  } finally {
    await ctx.fiber.dispose();
  }
  assert.equal(tools.size, 0);
});

test('late activation of unsupported integrations leaves search settings and tools untouched', async t => {
  const ctx = new Context();
  const config = { codexEnabled: false, uiEnabled: false, registerSubagentTools: false, searchOverride: false, cacheDir: scratch(t) };
  const register = () => Object.assign(() => {}, { replace() {} });
  const tools = new Set<string>();
  let changes = 0;
  const warnings: string[] = [];
  ctx.logger.exporter({ export({ type, args }) { if (type === 'warn') warnings.push(String(args[0])); } });
  ctx.provide('llm', { registerConfigurableProviders: register, registerAdapter: register });
  ctx.provide('tools', { get: () => undefined, register(tool: { name: string }) { tools.add(tool.name); return register(); } });
  ctx.provide('web', {});
  ctx.provide('subagents', {});
  ctx.provide('systemPrompt', { section: register });
  ctx.provide('configEditor', {
    configuration: () => [{ entry: { options: { id: 'web' } }, inherited: {}, override: {} }],
    edit: async () => { changes++; },
  });
  try {
    apply(ctx, config);
    config.registerSubagentTools = config.searchOverride = true;
    Reflect.apply(ctx.emit, ctx, ['settings/document-updated', 'dsh-chord']);
    assert.ok(warnings.some(line => line.includes('web.registerSearchProvider')));
    assert.ok(warnings.some(line => line.includes('subagents.startActivation')));
    assert.equal(tools.has('subagent_agy_ui'), false);
    assert.equal(changes, 0);
  } finally { await ctx.fiber.dispose(); }
});

test('incremental history hashing preserves independent hashes across forward and backward queries', () => {
  const messages = ['a', 'b', 'c'].map(text => ({ role: 'user' as const, content: [{ type: 'text' as const, text }] }));
  const digest = createHistoryDigest(messages, 'system');
  for (const end of [0, 1, 2, 3, 3, 1, 3]) {
    assert.equal(digest(end), computeHistoryPrefixDigest(messages, end, 'system'));
  }
});
