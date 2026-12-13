import type { Context } from '@deepseek-ai/cordis';
import type { AdapterRegistrationHandle, LlmConfigurableProvider } from '@deepseek-ai/dsh-llm';
import { AgyAcpAdapter } from './adapter.js';
import { AgyModelCatalog } from './catalog.js';
import type { Semaphore } from './concurrency.js';
import type { AgentDriver } from './driver.js';
import type { ImageBytesLoader } from './session-sync.js';
import type { ResolvedBridgeConfig } from './types.js';

export function registerAcpProvider(ctx: Context, opts: {
  driver: AgentDriver;
  getConfig: () => ResolvedBridgeConfig;
  limiter: Semaphore;
  loadImage?: ImageBytesLoader;
  cacheFile?: string;
}) {
  const initial = opts.getConfig();
  const id = initial.providerId;
  const catalog = new AgyModelCatalog({
    cacheDir: initial.cacheDir,
    cacheFile: opts.cacheFile,
    getMaxContextWindow: () => opts.getConfig().maxContextWindow,
    listModels: opts.driver.listModels.bind(opts.driver),
  });
  let disposed = false;
  let lastError: string | undefined;
  let route: AdapterRegistrationHandle | undefined;

  const entry = (): LlmConfigurableProvider => ({
    provider: id,
    displayName: adapter.providerInfo(id).name,
    settingsNs: 'dsh-chord',
    settingsPath: [],
    declared: false,
    nativeAuth: { env: [], oauth: true },
    ...(lastError ? { error: lastError } : {}),
  });
  const adapter: AgyAcpAdapter = new AgyAcpAdapter({
    ...opts,
    catalog,
    catalogDeadlineMs: 250,
    onCatalogError: (error) => {
      if (disposed || error === lastError) return;
      lastError = error;
      directory.replace([entry()]);
    },
    onCatalogLoaded: () => {
      if (!disposed) ctx.emit('llm/models-updated', id);
    },
    onTierUpdated: () => {
      if (disposed || entry().displayName === lastDisplayName) return;
      lastDisplayName = entry().displayName;
      route?.replace([id]);
      directory.replace([entry()]);
    },
  });
  let lastDisplayName = entry().displayName;
  const directory = ctx.llm.registerConfigurableProviders([entry()]);
  try {
    route = ctx.llm.registerAdapter([id], adapter);
  } catch (error) {
    directory();
    throw error;
  }
  ctx.effect(() => () => {
    disposed = true;
    void adapter.dispose().catch((error) => ctx.logger.warn('ACP shutdown failed', id, error));
  });
  return adapter;
}
