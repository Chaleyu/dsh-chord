import assert from 'node:assert/strict';
import test from 'node:test';

test('the settings route lists only mounted providers and honors custom route IDs', async () => {
  const { mountAgents } = await import('../dist/agents.js');
  type Route = {
    kind: string;
    path: string;
    handler(req: object, res: { writeHead(code: number): void; end(body: string): void }): void;
  };
  const routes: Route[] = [];
  let dispose!: () => void;
  const ctx: Parameters<typeof mountAgents>[0] = {
    inject: (services, callback) => {
      assert.deepEqual(services, ['webServer']);
      dispose = callback({ webServer: { register(route: Route) {
        assert.equal(routes.length, 0);
        routes.push(route);
        return () => routes.pop();
      } } }) as () => void;
    },
  };
  const mounted = new Map([['agy', 'custom-route'], ['codex', 'codex-native']]);
  mountAgents(ctx, mounted);
  assert.equal(routes.length, 1);
  assert.ok(routes[0]);
  assert.equal(routes[0].kind, 'exact');
  assert.equal(routes[0].path, '/api/dsh-chord/agents');
  let status = 0;
  let body = '';
  await routes[0].handler(
    { url: '/api/dsh-chord/agents?force=1' },
    { writeHead: (code) => { status = code; }, end: (value) => { body = value; } },
  );
  assert.equal(status, 200);
  const payload = JSON.parse(body);
  assert.equal(payload.ok, true);
  assert.deepEqual(payload.agents, [
    { id: 'agy', name: 'Antigravity', provider: 'custom-route' },
    { id: 'codex', name: 'Codex (App Server)', provider: 'codex-native' },
  ]);
  mounted.clear();
  await routes[0].handler({}, { writeHead() {}, end: value => { body = value; } });
  assert.deepEqual(JSON.parse(body).agents, []);
  dispose();
  assert.equal(routes.length, 0);
  mountAgents(ctx, mounted);
  assert.equal(routes.length, 1);
  dispose();
});

test('a deployment without webServer simply never serves the route', async () => {
  const { mountAgents } = await import('../dist/agents.js');
  const ctx: Parameters<typeof mountAgents>[0] = { inject: (_services, callback) => callback({ webServer: undefined }) };
  assert.doesNotThrow(() => mountAgents(ctx, new Map()));
});
