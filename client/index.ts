import type { Services } from '../vendor/zui/types';
import zui from '../vendor/zui/client';
import settings, { type SettingsContext } from './settings';

export interface RequireModule {
  (id: 'react'): typeof import('react');
  (id: 'react-dom'): typeof import('react-dom');
  (id: '@deepseek-ai/dsh-client-ui-primitives'): typeof import('@deepseek-ai/dsh-client-ui-primitives');
}

type Dispose = () => void;

type Scope = SettingsContext &
  Services & {
    get(name: 'contextMenus'): { notify?(message: string): void } | undefined;
    inject(services: string[], run: (scope: Scope) => Dispose | void): unknown;
  };

declare global {
  interface Window {
    __ModuleLoader__: {
      load(module: { id: string; factory(require: RequireModule): { inject: string[]; apply(ctx: Scope): void } }): void;
    };
  }
}

window.__ModuleLoader__.load({
  id: 'dsh-chord',
  factory(require) {
    return {
      inject: ['slots'],
      apply(ctx) {
        if (typeof ctx.slots?.register !== 'function' || typeof ctx.slots?.inject !== 'function' || typeof ctx.inject !== 'function') {
          const message = document.documentElement.lang.toLowerCase().startsWith('zh')
            ? '协奏曲界面与当前 DSH 不兼容，已暂停加载。请更新 dsh-chord 后重启 DSH。'
            : 'Chord UI stopped because this DSH version is incompatible. Update dsh-chord and restart DSH.';
          console.warn(message);
          ctx.get?.('contextMenus')?.notify?.(message);
          return;
        }
        for (const key of ['model-picker', 'sidebar-quota']) {
          try {
            const saved = window.localStorage.getItem('acp-bridge:' + key);
            if (saved !== null && window.localStorage.getItem('dsh-chord:' + key) === null) {
              window.localStorage.setItem('dsh-chord:' + key, saved);
            }
          } catch {}
        }
        for (const registration of [zui, settings]) {
          try {
            const feature = registration.factory(require);
            ctx.inject(feature.inject, (scope: Scope) => {
              try {
                return feature.apply(scope);
              } catch (error) {
                console.error('[dsh-chord] bundled apply failed', registration.id, error);
              }
            });
          } catch (error) {
            console.error('[dsh-chord] bundled factory failed', registration.id, error);
          }
        }
      },
    };
  },
});
