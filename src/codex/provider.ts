import { realpath } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { LlmAdapter, LlmError, resolveRetryPolicy, type GenerateOptions, type LlmResolvedModelInfo, type StreamChunk } from '@deepseek-ai/dsh-llm';
import { findCodexCli, isExecutableFile } from '../binary.js';
import { Semaphore, waitWithSignal } from '../concurrency.js';
import type { ResolvedBridgeConfig } from '../types.js';
import { CODEX, discoverModels } from './catalog.js';
import type { ImageRelay } from '../tools/image-understanding.js';
import { Handoffs, ParkedServers } from './tools.js';
import { hostApproval, hostPermission, type Approval, type Permission } from './approval.js';
import { runCodex, type IdleThread } from './session.js';

function binaryPath(configured = process.env.CODEX_PATH) {
  if (configured) return isExecutableFile(configured) ? resolve(configured) : undefined;
  return findCodexCli(process.env.PATH ?? '');
}

export async function probeCodex() {
  const binary = binaryPath();
  if (!binary) return { ok: true, available: false, rawModelCount: 0 };
  const models = await discoverModels(binary, tmpdir(), AbortSignal.timeout(30_000));
  return { ok: true, available: true, rawModelCount: models.length, binaryPath: binary };
}

type Settings = () => ResolvedBridgeConfig;
type Directory = (options: GenerateOptions, signal: AbortSignal) => Promise<string | undefined>;

export class CodexAdapter extends LlmAdapter {
  readonly #active = new Map<string, AbortController>();
  readonly #handoffs = new Handoffs();
  readonly #idle = new ParkedServers<IdleThread>();
  readonly #lifetime = new AbortController();
  readonly #sessions = new Map<string, Semaphore>();
  #models: LlmResolvedModelInfo[] = [];
  #refresh?: Promise<LlmResolvedModelInfo[]>;
  #expires = 0;

  constructor(
    private readonly binary: string,
    private readonly settings: Settings,
    private readonly limiter: Semaphore,
    private readonly directory: Directory,
    private readonly approver?: (options: GenerateOptions) => Approval | undefined,
    private readonly permission?: (options: GenerateOptions) => Promise<Permission>,
  ) { super(); }

  override providerInfo(provider: string) { return { id: provider, name: 'Codex' }; }

  override providerRetryPolicy() {
    const policy = resolveRetryPolicy(undefined, CODEX);
    return policy.mode === 'normal' ? { ...policy, retryableCodes: policy.retryableCodes.filter(code => code !== 'TIMEOUT') } : policy;
  }

  override async listModels(_provider: string) {
    if (Date.now() >= this.#expires && !this.#refresh) {
      const signal = AbortSignal.any([this.#lifetime.signal, AbortSignal.timeout(this.settings().startupTimeoutMs)]);
      this.#refresh = discoverModels(this.binary, tmpdir(), signal).then(models => {
        this.#expires = Date.now() + 60_000;
        this.#models = models;
        return models;
      }).finally(() => { this.#refresh = undefined; });
    }
    const models = await this.#refresh ?? this.#models;
    const cap = this.settings().maxContextWindow;
    return cap ? models.map(model => model.context && model.context.contextWindow > cap
      ? { ...model, context: { contextWindow: cap } } : model) : models;
  }

  override async resolveModel(provider: string, model: string, signal?: AbortSignal) {
    const models = await waitWithSignal(this.listModels(provider), signal);
    const found = models.find(item => item.id === model);
    if (!found) throw new Error('Unavailable Codex model: ' + model);
    return found;
  }

  override stream(options: GenerateOptions) {
    return this.streamWithImageRelay(options);
  }

  async *streamWithImageRelay(options: GenerateOptions, relay?: ImageRelay): AsyncGenerator<StreamChunk> {
    const config = this.settings();
    const controller = new AbortController();
    const signals = [this.#lifetime.signal, controller.signal];
    if (options.signal) signals.push(options.signal);
    const deadlineAt = config.requestTimeoutMs ? Date.now() + config.requestTimeoutMs : undefined;
    const deadline = config.requestTimeoutMs ? AbortSignal.timeout(config.requestTimeoutMs) : undefined;
    if (deadline) signals.push(deadline);
    const signal = AbortSignal.any(signals);
    const key = options.purpose === undefined && options.sessionId;
    const gate = key ? this.#sessions.get(key) ?? new Semaphore(1, this.settings) : undefined;
    if (key && gate) this.#sessions.set(key, gate);
    let unlock: (() => void) | undefined;
    try {
      unlock = await gate?.acquire(signal);
      if (key) this.#active.set(key, controller);
      this.limiter.setLimit(config.poolSize);
      let release: (() => void) | undefined = await this.limiter.acquire(signal);
      try {
        const root = !config.workingDirectory || (key && this.permission) ? await this.directory(options, signal) : undefined;
        const workspace = config.workingDirectory || root;
        const synced = key && root && (!config.workingDirectory || await realpath(root) === await realpath(config.workingDirectory));
        const mode = synced && this.permission ? await this.permission(options) : 'read-only';
        const cwd = resolve(workspace || tmpdir());
        const stateDir = join(config.cacheDir ?? join(homedir(), '.dsh', 'state'), 'dsh-chord', 'codex');
        const convert: ImageRelay | undefined = relay && (async messages => {
          release?.();
          release = undefined;
          const converted = await relay(messages, signal);
          release = await this.limiter.acquire(signal);
          return converted;
        });
        yield* runCodex(options, {
          binary: this.binary, mode, cwd, stateDir, signal, deadlineAt, config, convert, idle: this.#idle,
          handoffs: this.#handoffs,
          approval: workspace && options.sessionId && options.purpose === undefined ? this.approver?.(options) : undefined,
        });
      } finally { release?.(); }
    } catch (error) {
      if (deadline?.aborted && signal.reason === deadline.reason) {
        throw new LlmError(`Codex request timed out / Codex 请求超时 (${config.requestTimeoutMs} ms)`, 'TIMEOUT', { cause: error });
      }
      throw error;
    } finally {
      if (key && unlock) this.#active.delete(key);
      unlock?.();
      if (key && gate && !gate.stats.inUse && !gate.stats.queued) this.#sessions.delete(key);
    }
  }

  interrupt(id: string) {
    this.#active.get(id)?.abort(new Error('DSH permissions or working directory changed'));
    this.#handoffs.interrupt(id);
    this.#idle.interrupt(id);
  }

  dispose() { this.#lifetime.abort(); this.#handoffs.dispose(); this.#idle.dispose(); }
}

export function registerCodex(ctx: Context, settings: Settings, limiter: Semaphore) {
  const binary = binaryPath(settings().codexPath);
  if (!binary) return;
  const adapter = new CodexAdapter(binary, settings, limiter, async (options, signal) => {
    const agent = options.sessionId && ctx.get('agents')?.get(options.sessionId);
    if (agent) return ctx.get('workingDirectory')?.ensure(agent, signal);
  }, options => hostApproval(ctx, options), options => hostPermission(ctx, options));
  ctx.on('agent/disposed', ({ agent }) => adapter.interrupt(agent.id));
  ctx.on('session/event', (session, event) => {
    if (['permission/preset', 'approval/policy', 'sandbox/mode', 'working-directory/change'].includes(event.type)) {
      adapter.interrupt(session.id);
    }
  });
  const directory = ctx.llm.registerConfigurableProviders([{
    provider: CODEX, displayName: 'Codex', settingsNs: 'dsh-chord', settingsPath: [],
    declared: false, nativeAuth: { env: [], oauth: true },
  }]);
  try { ctx.llm.registerAdapter([CODEX], adapter); }
  catch (error) { directory(); adapter.dispose(); throw error; }
  ctx.effect(() => () => adapter.dispose());
  return CODEX;
}
