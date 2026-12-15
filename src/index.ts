import { registerWorkflow } from './tools/workflow.js';
import type { Context } from '@deepseek-ai/cordis';
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment';
import { AgyAcpAdapter } from './adapter.js';
import { registerAcpProvider } from './providers.js';
import { Config, unwrapVolatileConfig, resolveBridgeConfig, type RawPluginConfig } from './config.js';
import { Semaphore } from './concurrency.js';
import { mountAgents } from './agents.js';
import { mountZui } from './zui.js';
import { agyDriver } from './drivers/agy.js';
import { registerCodex } from './codex/provider.js';
import type { ImageBytesLoader } from './session-sync.js';
import { registerAgyImageTool } from './tools/agy-image.js';
import { installDelegationGuide, installSessionModelTracker } from './tools/delegation-guide.js';
import {
  captureAttachments,
  installImageRelay,
  registerReadImageTool,
} from './tools/image-understanding.js';
import { applySearchTakeover, providerSelectionEditor } from './tools/provider-selection.js';
import { AgySearchProvider } from './tools/search-provider.js';
import { registerAgySearchTool } from './tools/search-tool.js';
import { registerAgySubagentTool } from './tools/subagent-tool.js';

export const name = 'dsh-chord';

export const inject = ['llm', 'tools', 'web', 'subagents', 'systemPrompt'] as const;

export { Config, AgyAcpAdapter, resolveBridgeConfig };

export function apply(ctx: Context, config: RawPluginConfig = {}): void {
  const settings = () => resolveBridgeConfig(config);
  const initial = settings();

  const required = [
    ['llm.registerConfigurableProviders', ctx.llm?.registerConfigurableProviders],
    ['llm.registerAdapter', ctx.llm?.registerAdapter],
    ['tools.register', ctx.tools?.register],
    ['tools.get', ctx.tools?.get],
    ['systemPrompt.section', ctx.systemPrompt?.section],
  ] as const;
  const missing: string[] = required.filter(([, method]) => typeof method !== 'function').map(([key]) => key);
  if (initial.registerSubagentTools && typeof ctx.subagents?.startActivation !== 'function') missing.push('subagents.startActivation');
  if (initial.searchOverride && typeof ctx.web?.registerSearchProvider !== 'function') missing.push('web.registerSearchProvider');
  if (missing.length) {
    ctx.logger?.warn?.('dsh-chord: incompatible DSH APIs (' + missing.join(', ') +
      '). Chord did not start. Update dsh-chord and restart DSH. 协奏曲未启动，请更新插件后重启 DSH。');
    return;
  }
  const settingsNs = name;

  let disposed = false;

  const limiter = new Semaphore(initial.poolSize, settings);
  const attachments = captureAttachments(ctx);

  const loadImage: ImageBytesLoader = async (
    ref: ImageAttachmentRef,
    signal?: AbortSignal,
  ) => {
    const store = attachments();
    if (!store?.readImage) return undefined;
    const stored = await store.readImage(ref, signal);
    return {
      base64: Buffer.from(stored.data).toString('base64'),
      mimeType: stored.ref.mediaType,
    };
  };

  const adapter = registerAcpProvider(ctx, { driver: agyDriver, getConfig: settings, limiter, loadImage });
  const mountedBackends = new Map([[agyDriver.id, initial.providerId]]);
  if (initial.codexEnabled && initial.providerId !== 'codex-native') {
    const route = registerCodex(ctx, settings, limiter);
    if (route) mountedBackends.set('codex', route);
  }
  const routes = [...mountedBackends.values()].join(',');
  ctx.logger?.info?.('dsh-chord: local provider routes: ' + routes);

  const tracker = installSessionModelTracker(ctx, initial.providerId);
  const disposers: Array<() => void> = [];

  if (initial.uiEnabled) {
    try {
      mountZui(ctx, initial.quota);
    } catch (error) {
      ctx.logger?.warn?.('dsh-chord: zui half unavailable: ' + String(error));
    }
  }

  try {
    mountAgents(ctx, mountedBackends);
  } catch (error) {
    ctx.logger?.warn?.('dsh-chord: agents half unavailable: ' + String(error));
  }

  const searchProvider = new AgySearchProvider(() => adapter);
  const disposeSearchTool = registerAgySearchTool(ctx, searchProvider);
  if (disposeSearchTool) disposers.push(disposeSearchTool);
  let disposeSearchProvider: (() => void) | undefined;

  const mountSearchProvider = (enabled: boolean): void => {
    if (enabled) {
      if (disposeSearchProvider !== undefined) return;
      if (typeof ctx.web?.registerSearchProvider !== 'function') {
        ctx.logger?.warn?.('dsh-chord: web.registerSearchProvider unavailable. Update dsh-chord. 搜索接管已暂停，请更新插件。');
        return;
      }
      try {
        disposeSearchProvider = ctx.web.registerSearchProvider(searchProvider);
      } catch (error) {
        ctx.logger?.warn?.(`dsh-chord: failed to register the global search provider: ${String(error)}`);
        disposeSearchProvider = undefined;
      }
      return;
    }
    try { disposeSearchProvider?.(); } catch {}
    disposeSearchProvider = undefined;
  };

  const selectSearchProvider = async (enabled: boolean): Promise<void> => {
    if (enabled && !disposeSearchProvider) return;
    try {
      const changed = await applySearchTakeover(providerSelectionEditor(ctx), enabled);
      if (changed.length > 0) {
        ctx.logger?.info?.(
          `dsh-chord: ${enabled ? 'took over' : 'restored'} global web search (rows: ${changed.join(', ')})`,
        );
      }
    } catch (error) {
      ctx.logger?.warn?.(`dsh-chord: failed to update the global search selection: ${String(error)}`);
    }
  };

  const syncSearch = async (): Promise<void> => {
    const override = settings().searchOverride;
    if (!override) await selectSearchProvider(false);
    mountSearchProvider(override);
    if (override) await selectSearchProvider(true);
  };

  mountSearchProvider(initial.searchOverride);

  let disposeGuide: (() => void) | undefined;
  const syncGuide = (): void => {
    const enabled = settings().delegationGuide;
    if (enabled && disposeGuide === undefined) {
      disposeGuide = installDelegationGuide(ctx, tracker, initial.providerId);
    } else if (!enabled && disposeGuide !== undefined) {
      try { disposeGuide(); } catch {}
      disposeGuide = undefined;
    }
  };
  syncGuide();

  let disposeWorkflow: (() => void) | undefined;
  let disposeSubagent: (() => void) | undefined;
  const syncSubagent = (): void => {
    const enabled = settings().registerSubagentTools;
    if (enabled && disposeSubagent === undefined) {
      if (typeof ctx.subagents?.startActivation !== 'function') {
        ctx.logger?.warn?.('dsh-chord: subagents.startActivation unavailable. Update dsh-chord. 子智能体工具已暂停，请更新插件。');
        return;
      }
      disposeWorkflow ??= registerWorkflow(ctx, () => unwrapVolatileConfig(config).workflow);
      disposeSubagent = registerAgySubagentTool(ctx, {
        providerId: initial.providerId,
        toolName: 'subagent_agy_ui',
        defaultModel: () => adapter.defaultModelId(),
        isAgySession: (sessionId) => tracker.isAgySession(sessionId),
      });
    } else if (!enabled) {
      disposeWorkflow?.();
      disposeWorkflow = undefined;
      try { disposeSubagent?.(); } catch {}
      disposeSubagent = undefined;
    }
  };
  syncSubagent();

  let disposeReadImage: (() => void) | undefined;
  let disposeImageRelay: (() => void) | undefined;
  const syncImageUnderstanding = (): void => {
    const enabled = settings().readImageAgy;
    if (enabled) {
      if (disposeImageRelay === undefined) {
        disposeImageRelay = installImageRelay(
          ctx,
          () => adapter,
          attachments,
          initial.providerId,
        );
      }
      if (disposeReadImage === undefined) {
        disposeReadImage = registerReadImageTool(ctx, {
          adapter: () => adapter,
          attachments,
        });
      }
      return;
    }
    try { disposeReadImage?.(); } catch {}
    try { disposeImageRelay?.(); } catch {}
    disposeReadImage = undefined;
    disposeImageRelay = undefined;
  };
  syncImageUnderstanding();

  let disposeAgyImage: (() => void) | undefined;
  const syncAgyImage = (): void => {
    const enabled = settings().agyImageTool;
    if (enabled && disposeAgyImage === undefined) {
      disposeAgyImage = registerAgyImageTool(ctx, {
        getConfig: settings,
        adapter: () => adapter,
        driver: agyDriver,
        limiter,
        log: (message) => ctx.logger?.info?.(message),
      });
    } else if (!enabled && disposeAgyImage !== undefined) {
      try { disposeAgyImage(); } catch {}
      disposeAgyImage = undefined;
    }
  };
  syncAgyImage();

  const onSettingsUpdated = (ns: string): void => {
    if (ns !== settingsNs) return;
    void syncSearch();
    syncGuide();
    syncSubagent();
    syncImageUnderstanding();
    syncAgyImage();
  };
  const offSettings = (ctx.on as unknown as (
    event: string,
    listener: (ns: string) => void,
  ) => () => void)(
    'settings/document-updated',
    onSettingsUpdated,
  );

  const bootTimer = setTimeout(() => {
    if (disposed) return;
    void (async () => {
      const loader = ctx.get('loader') as { await?: () => Promise<void> } | undefined;
      await loader?.await?.();
      if (!disposed) await selectSearchProvider(settings().searchOverride);
    })();
  }, 0);
  bootTimer.unref?.();

  ctx.effect(() => () => {
    disposed = true;
    clearTimeout(bootTimer);
    try { offSettings(); } catch {}
    for (const dispose of disposers) {
      try { dispose(); } catch {}
    }
    try { disposeSearchProvider?.(); } catch {}
    try { disposeGuide?.(); } catch {}
    try { disposeSubagent?.(); } catch {}
    disposeWorkflow?.();
    try { disposeReadImage?.(); } catch {}
    try { disposeImageRelay?.(); } catch {}
    try { disposeAgyImage?.(); } catch {}
    tracker.dispose();
  });
}

export default {
  name,
  inject,
  Config,
  apply,
};