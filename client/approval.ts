import type { ReactNode } from 'react';
import type { RequireModule } from './index';

interface Pending {
  kind: string;
  toolName: string;
  callId?: string;
  key: string;
  displayReason?: { en: string; zh: string };
  answerable: boolean;
  answer(decision: 'allowed-once' | 'rejected'): Promise<void>;
}

interface CardProps {
  matched: Pending;
  renderFactorySlot(name: string, props: {
    requestKey: string;
    title: string;
    description: string;
    canAnswer(): boolean;
    onAllow(): Promise<void>;
    onReject(): Promise<void>;
  }): ReactNode;
}

export interface ApprovalContext {
  slots: {
    factory?(name: string): unknown;
    inject(name: string, setup: () => unknown): unknown;
    register(options: {
      name: string;
      priority: number;
      select(props: { pendingInteraction?: Pending }): Pending | null;
    }, render: (props: CardProps) => ReactNode): unknown;
  };
}

export function registerApproval(ctx: ApprovalContext, require: RequireModule, chinese: () => boolean) {
  const card = 'conversation.approval.card';
  const composer = 'conversation.composer';
  const h = require('react').createElement;
  ctx.slots.inject(composer, () => {
    if (!ctx.slots.factory?.(card)) return;
    return ctx.slots.register({
      name: composer,
      priority: 0,
      select({ pendingInteraction: entry }) {
        if (entry?.kind !== 'approval' || !entry.callId?.startsWith('codex-native-') ||
            !entry.displayReason?.en || !entry.displayReason.zh || typeof entry.answer !== 'function') return null;
        return entry.toolName === 'codex_apply_patch' || entry.toolName === 'codex_command' ? entry : null;
      },
    }, ({ matched, renderFactorySlot }) => {
      const text = matched.displayReason![chinese() ? 'zh' : 'en'];
      const [title, ...details] = text.split('\n');
      return h('div', { className: 'chord-approval' }, renderFactorySlot(card, {
        requestKey: matched.key,
        title: title!,
        description: details.join('\n'),
        canAnswer: () => matched.answerable,
        onAllow: () => matched.answer('allowed-once'),
        onReject: () => matched.answer('rejected'),
      }));
    });
  });
}
