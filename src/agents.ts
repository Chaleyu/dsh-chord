const candidates = [
  { id: 'agy', name: 'Antigravity' },
  { id: 'codex', name: 'Codex (App Server)' },
];

interface AgentsMountContext {
  inject(services: string[], callback: (scope: any) => unknown): unknown;
}

export function mountAgents(ctx: AgentsMountContext, mounted: ReadonlyMap<string, string>): void {
  ctx.inject(['webServer'], (scope) => {
    return scope.webServer?.register({
      kind: 'exact',
      path: '/api/dsh-chord/agents',
      handler: (_req: unknown, res: { writeHead(status: number, headers: Record<string, string>): void; end(body: string): void }) => {
        const agents = candidates.flatMap(({ id, name }) => {
          const provider = mounted.get(id);
          return provider ? [{ id, name, provider }] : [];
        });
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ ok: true, agents }));
      },
    });
  });
}
