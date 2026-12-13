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
}

export interface ApprovalContext {
  slots: {
    inject(name: string, setup: () => unknown): unknown;
    register(options: {
      name: string;
      priority: number;
      select(props: { pendingInteraction?: Pending }): Pending | null;
    }, render: (props: CardProps) => ReactNode): unknown;
  };
}

export function registerApproval(ctx: ApprovalContext, require: RequireModule, chinese: () => boolean) {
  const { createElement: h, useRef, useState } = require('react');
  const { Button } = require('@deepseek-ai/dsh-client-ui-primitives');

  function Card({ matched }: CardProps) {
    const zh = chinese();
    const command = matched.toolName === 'codex_command';
    const [title, ...lines] = matched.displayReason![zh ? 'zh' : 'en'].split('\n');
    const split = command ? -1 : lines.indexOf(zh ? '变更内容' : 'Changes');
    const summary = split < 0 ? lines : lines.slice(0, split);
    const diff = split < 0 ? [] : lines.slice(split + 1);
    const workspaceRow = summary.findIndex(line => line.startsWith(zh ? '工作目录  ' : 'Workspace  '));
    const files = command || split < 0 ? 0 : workspaceRow;
    const [expanded, setExpanded] = useState(files !== 1);
    const [failed, setFailed] = useState(false);
    const [pending, setPending] = useState(false);
    const busy = useRef(false);
    const decide = async (choice: 'allowed-once' | 'rejected') => {
      if (busy.current || !matched.answerable) return;
      busy.current = true;
      setPending(true);
      try { await matched.answer(choice); }
      catch { setFailed(true); busy.current = false; setPending(false); }
    };
    const reject = () => decide('rejected');
    const allow = () => decide('allowed-once');
    const composing = useRef(false);
    const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
      if (event.defaultPrevented || event.repeat || event.nativeEvent.isComposing || composing.current ||
          event.keyCode === 229 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if (event.key !== 'Enter' && event.key !== 'Escape') return;
      if (event.key === 'Enter' && (event.target as Element).closest('button')) return;
      event.preventDefault();
      event.stopPropagation();
      void (event.key === 'Escape' ? reject() : allow());
    };
    return h('div', {
      className: 'chord-approval', 'data-approval-key': matched.key, 'aria-busy': pending, onKeyDown,
      onCompositionStartCapture: () => { composing.current = true; },
      onCompositionEndCapture: () => { composing.current = true; },
      onKeyUpCapture: (e: React.KeyboardEvent) => { if (!e.nativeEvent.isComposing) composing.current = false; },
    },
      h('section', { 'aria-label': title },
        h('header', null,
          h('button', { type: 'button', className: 'chord-toggle', 'aria-expanded': expanded, onClick: () => setExpanded(!expanded) },
            h('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, 'aria-hidden': true },
              h('path', { d: 'M12 2 3.5 5v6c0 5 3.8 8.8 8.5 11 4.7-2.2 8.5-6 8.5-11V5ZM8 12l3 3 5-6' })),
            h('strong', null, command ? title : summary[0] || title),
            files > 1 && h('span', null, '+' + (files - 1)),
            h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, 'aria-hidden': true },
              h('path', { d: expanded ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5' }))),
          h('div', { className: 'chord-actions' },
            h(Button, { size: 'sm', variant: 'outline', disabled: pending || !matched.answerable, onClick: reject }, zh ? '拒绝' : 'Reject'),
            h(Button, { size: 'sm', variant: 'primary', disabled: pending || !matched.answerable, onClick: allow }, zh ? '允许一次' : 'Allow once'))),
        failed && h('div', { role: 'alert' }, zh ? '提交失败，请重试' : 'Could not submit. Try again.'),
        h('div', { hidden: !expanded, className: 'chord-review', 'data-approval-scroll': '', tabIndex: 0, role: 'group', 'aria-label': zh ? '审批详情' : 'Approval details' },
          summary.filter(Boolean).map((line, i) => h('div', { key: i, className: 'chord-meta' }, line)),
          diff.length > 0 && h('pre', null, diff.map((line, i) =>
            h('span', { key: i, className: line.startsWith('+') ? 'added' : line.startsWith('-') ? 'removed' : line.startsWith('@@') ? 'hunk' : undefined },
              line || ' '))))));
  }

  const composer = 'conversation.composer';
  ctx.slots.inject('conversation.approval.detail', () =>
    ctx.slots.inject(composer, () => ctx.slots.register({
      name: composer,
      priority: 0,
      select({ pendingInteraction: entry }) {
        if (entry?.kind !== 'approval' || !entry.callId?.startsWith('codex-native-') ||
            !entry.displayReason?.en || !entry.displayReason.zh || typeof entry.answer !== 'function') return null;
        return entry.toolName === 'codex_apply_patch' || entry.toolName === 'codex_command' ? entry : null;
      },
    }, ({ matched }) => h(Card, { key: matched.key, matched }))),
  );
}
