import { displayCurrency, readCurrencyPref, subscribeCurrency, summarizeWallets, type Currency } from '../../client/exchange';
import { BALANCE_PREF, balanceAmount, readThresholds } from '../../client/balance';
import { createWidgets } from './widgets';
import { createDock } from './dock';
import { createFaces } from './faces';
import { createCards } from './cards';
import { agentTools } from './activity';
import type {
  Models,
  Account,
  AccountState,
  SessionAddress,
  Services,
  Translate,
  SlotProps,
  Store,
  Named,
  Model,
  Group,
  Selection,
  Directory,
  Wallet,
  Limit,
  Usage,
  QuotaResult,
  Load,
  QuotaView,
  Toast,
  BoundaryProps,
} from './types';
import * as providerLogos from '../../client/provider-logos';
import type { RequireModule } from '../../client/index';

const PLUGIN_ID = 'dsh-zui';
const NS = 'dsh-zui';
const SLOT = 'conversation.input.dock';

const TODO_ID = 'todo';
const TODO_PRIORITY = -1;

const EMPTY: never[] = [];

const DICTS = {
  zh: {
    'todo.running': '处理中',
    'todo.pending': '待处理',
    'todo.completed': '已完成',
    'todo.title': '待办事项',
    'todo.aria': '待办事项：{label} {counter}',
    'todo.empty': '暂无待办',
    'activity.running': '活跃中',
    'model.switched': '已从 {from} 切换至 {to}',
    'activity.completed': '已完成',
    'activity.stopped': '已停止',
    'activity.failed': '失败',
    'activity.title': '智能体活动',
    'activity.aria': '智能体活动：{label} {count}',
    'activity.ariaTotal': '智能体活动：{label} {count}，共 {total} 条',
    'activity.summaryTitle': '本轮活动总结',
    'fallback.label': '状态胶囊显示失败，正在自动重试',
    'agent.running': '运行中',
    'agent.done': '已完成',
    'agent.ended': '已结束',
    'agent.failed': '失败',
    'agent.idle': '空闲',
    'summary.counts': '本轮共用了：子智能体 {agents} · 后台任务 {jobs} · 工作流 {flows}',
    'summary.earlier': '更早完成：子智能体 {agents} · 工作流 {flows}',
    'tool.title': '子智能体',
    'tool.running': '运行中',
    'tool.started': '已启动',
    'agent.openFor': '打开子智能体会话：{name}',
    'agent.stop': '停止',
    'agent.stopFailed': '停止失败',
    'agent.stopFailedReason': '停止失败：{reason}',
    'agent.openFailed': '无法打开子会话',
    'mode.one-shot': '一次性',
    'mode.continuable': '可续接',
    'mode.external': '外部执行',
    'mode.unknown': '模式未知',
    'directory.subagent': '子智能体目录',
    'directory.workflow': '工作流目录',
    'directory.commands': '命令目录',
    'quota.title': 'GLM 额度',
    'quota.deepseek': 'DeepSeek 余额',
    'quota.balance': '账户余额',
    'quota.fxUnavailable': '暂时无法换算，请稍后刷新',
    'quota.fxCached': '使用上次换算数据',
    'quota.bonus': '赠送余额',
    'quota.unavailable': '暂时无法读取账户余额',
    'quota.empty': '暂无额度数据',
    'quota.source': '用量来源：{name}',
    'quota.dual': '5 小时已用 {five}% · 每周已用 {week}%',
    'quota.left': '剩余 {value}%',
    'quota.other': '其他额度',
    'quota.updatedAt': '更新于 {time}',
    'quota.stale': '请刷新',
    'quota.staleSince': '数据可能过期 · 缓存于 {time}',
    'quota.refresh': '刷新',
    'quota.window.fiveHour': '5 小时限额',
    'quota.window.weekly': '每周限额',
    'quota.window.tool': '工具（月）',
    'quota.resetsAt': '{time} 重置',
    'quota.openUsage': '管理用量',
    'quota.failed': '额度查询失败：{message}',
    'directory.back': '返回',
    'directory.loading': '正在加载…',
    'directory.empty': '这里还没有子智能体',
    'directory.emptyCommands': '还没有运行过命令',
    'job.stop': '停止',
    'job.confirmStop': '确认停止',
    'job.stopFailed': '停止失败',
    'job.stopFailedReason': '停止失败：{reason}',
    'workflow.running': '运行中',
    'workflow.completed': '已完成',
    'workflow.cancelled': '已取消',
    'workflow.failed': '失败',
    'workflow.interrupted': '已中断',
    'workflow.members': '{settled}/{total} 个成员',
    'duration.hours': '小时',
    'duration.minutes': '分',
    'duration.seconds': '秒',
    'duration.join': '',
    'model.triggerEmpty': '请选择模型',
    'model.loading': '正在加载模型…',
    'model.aria': '选择模型，当前 {model}',
    'model.ariaEffort': '选择模型，当前 {model}，推理等级 {effort}',
    'model.effort': '推理等级',
    'model.providerDefault': 'Default',
    'model.listLoading': '正在刷新模型列表…',
    'model.retry': '重试',
    'model.empty': '暂无可用模型',
    'model.search': '搜索提供商或模型',
    'model.noMatch': '没有匹配的模型',
    'model.error': '模型操作失败：{message}',
    'model.sessionInUse': '当前会话已被占用，可能是其他正在运行的 DSH 导致的，请退出其他正在运行的 DSH 后重试。',
    'model.accountProvider': 'DeepSeek 账号',
    'model.count': '{count} 个模型',
    'model.providers': '模型服务',
    'model.models': '模型',
    'model.back': '返回',
    'trigger.request': '收到执行请求',
    'trigger.continue': '收到继续请求',
    'trigger.goal': '继续执行目标',
    'trigger.agent': '收到任务消息',
    'trigger.team': '收到团队消息',
    'trigger.subagent': '子任务状态更新',
    'trigger.subagent.completed': '子智能体已完成任务',
    'trigger.subagent.aborted': '子智能体任务已停止',
    'trigger.subagent.error': '子智能体任务失败',
    'trigger.subagent.maxTokens': '子智能体任务超出长度上限',
    'trigger.subagent.refusal': '子智能体拒绝了任务',
    'trigger.schedule': '定时任务触发',
    'trigger.job': '后台任务唤醒',
    'trigger.plugin': '插件唤醒',
    'trigger.github': 'GitHub 触发',
    'trigger.webhook': 'Webhook 触发',
  },
  en: {
    'todo.running': 'In progress',
    'todo.pending': 'To do',
    'todo.completed': 'Done',
    'todo.title': 'Tasks',
    'todo.aria': 'Tasks: {label} {counter}',
    'todo.empty': 'No to-dos yet',
    'activity.running': 'Active',
    'model.switched': 'Switched from {from} to {to}',
    'activity.completed': 'Done',
    'activity.stopped': 'Stopped',
    'activity.failed': 'Failed',
    'activity.title': 'Agent activity',
    'activity.aria': 'Agent activity: {label} {count}',
    'activity.ariaTotal': 'Agent activity: {label} {count} of {total}',
    'activity.summaryTitle': 'Turn summary',
    'fallback.label': 'Status capsules failed to render; retrying automatically',
    'agent.running': 'Running',
    'agent.done': 'Completed',
    'agent.ended': 'Ended',
    'agent.failed': 'Failed',
    'agent.idle': 'Idle',
    'summary.counts': 'Used this turn: {agents} subagents · {jobs} background jobs · {flows} workflows',
    'summary.earlier': 'Completed earlier: {agents} subagents · {flows} workflows',
    'tool.title': 'Subagent',
    'tool.running': 'Running',
    'tool.started': 'Started',
    'agent.openFor': 'Open subagent session: {name}',
    'agent.stop': 'Stop',
    'agent.stopFailed': 'Stop failed',
    'agent.stopFailedReason': 'Stop failed: {reason}',
    'agent.openFailed': 'Could not open the subagent session',
    'mode.one-shot': 'one-shot',
    'mode.continuable': 'continuable',
    'mode.external': 'external',
    'mode.unknown': 'unknown mode',
    'directory.subagent': 'Subagent directory',
    'directory.workflow': 'Workflow directory',
    'directory.commands': 'Command directory',
    'quota.title': 'GLM quota',
    'quota.deepseek': 'DeepSeek balance',
    'quota.balance': 'Account balance',
    'quota.fxUnavailable': 'Conversion unavailable. Try refreshing later.',
    'quota.fxCached': 'Using cached conversion data',
    'quota.bonus': 'Bonus balance',
    'quota.unavailable': 'Account balance unavailable',
    'quota.empty': 'No quota data',
    'quota.source': 'Usage source: {name}',
    'quota.dual': '5-hour usage {five}% · Weekly usage {week}%',
    'quota.left': '{value}% left',
    'quota.other': 'Other quota',
    'quota.updatedAt': 'Updated {time}',
    'quota.stale': 'Refresh needed',
    'quota.staleSince': 'May be out of date · cached {time}',
    'quota.refresh': 'Refresh',
    'quota.window.fiveHour': '5-hour limit',
    'quota.window.weekly': 'Weekly limit',
    'quota.window.tool': 'Tools (monthly)',
    'quota.resetsAt': 'Resets {time}',
    'quota.openUsage': 'Manage usage',
    'quota.failed': 'Quota lookup failed: {message}',
    'directory.back': 'Back',
    'directory.loading': 'Loading…',
    'directory.empty': 'No subagents yet',
    'directory.emptyCommands': 'No commands yet',
    'job.stop': 'Stop',
    'job.confirmStop': 'Confirm stop',
    'job.stopFailed': 'Stop failed',
    'job.stopFailedReason': 'Stop failed: {reason}',
    'workflow.running': 'Running',
    'workflow.completed': 'Completed',
    'workflow.cancelled': 'Cancelled',
    'workflow.failed': 'Failed',
    'workflow.interrupted': 'Interrupted',
    'workflow.members': '{settled}/{total} members',
    'duration.hours': 'h',
    'duration.minutes': 'm',
    'duration.seconds': 's',
    'duration.join': ' ',
    'model.triggerEmpty': 'Select model',
    'model.loading': 'Loading models…',
    'model.aria': 'Select model, current {model}',
    'model.ariaEffort': 'Select model, current {model}, effort {effort}',
    'model.effort': 'Effort',
    'model.providerDefault': 'Default',
    'model.listLoading': 'Refreshing model list…',
    'model.retry': 'Retry',
    'model.empty': 'No models available.',
    'model.search': 'Search providers or models',
    'model.noMatch': 'No matching models.',
    'model.error': 'Model action failed: {message}',
    'model.sessionInUse': 'This session is already in use. Quit other running DSH instances and try again.',
    'model.accountProvider': 'DeepSeek Account',
    'model.count': '{count} models',
    'model.providers': 'Providers',
    'model.models': 'Models',
    'model.back': 'Back',
    'trigger.request': 'Received a run request',
    'trigger.continue': 'Received a continue request',
    'trigger.goal': 'Goal continuation',
    'trigger.agent': 'Received an agent message',
    'trigger.team': 'Received a team message',
    'trigger.subagent': 'Subtask status update',
    'trigger.subagent.completed': 'Subagent finished its task',
    'trigger.subagent.aborted': 'Subagent task was stopped',
    'trigger.subagent.error': 'Subagent task failed',
    'trigger.subagent.maxTokens': 'Subagent task ran out of tokens',
    'trigger.subagent.refusal': 'Subagent declined the task',
    'trigger.schedule': 'Scheduled task fired',
    'trigger.job': 'Background job woke the session',
    'trigger.plugin': 'Plugin woke the session',
    'trigger.github': 'GitHub trigger',
    'trigger.webhook': 'Webhook trigger',
  },
};

const SIDEBAR_COLUMN = 'div:not([data-sidebar-drawer],[data-sidebar-collapsed]):has(>[data-shell-bottom])>div:has(>[data-slot="sidebar"])';
const QUOTA_FOOTER = '>[data-slot="sidebar.footer.action"]>:nth-child(1 of :not([data-slot-item]:empty)):nth-last-child(1 of :not([data-slot-item]:empty))';
const CSS = [
  '.dsc-row{box-sizing:border-box;flex:none;position:relative;width:calc(100% - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px));max-width:calc(var(--dsh-composer-card-max-width,780px) - 4 * var(--dsh-composer-dock-inset,8px));margin:0 auto;padding:0 0 2px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:13px;line-height:20px;container-type:inline-size}',
  '.dsc-row:empty{display:none}',
  '.dsc-row:has(>.timeline-dock){flex-wrap:wrap;row-gap:4px}',
  '.dsc-row>.timeline-dock{flex:0 1 auto;width:auto;max-width:100%;min-width:0;margin:0}',
  '.dsc-row .timeline-dock-bar{height:32px;max-width:100%;padding:0 2px 0 10px;gap:6px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:999px;corner-shape:round}',
  '.dsc-row .timeline-dock-bar:hover,.dsc-row .timeline-dock-bar:focus-within{border-color:var(--dsw-alias-border-l3)}',
  '.dsc-row .timeline-dock-title{max-width:min(16ch,24cqi);font-weight:400}',
  '.dsc-row .timeline-dock .timeline-progress{flex:0 1 clamp(32px,9cqi,72px);width:clamp(32px,9cqi,72px);height:6px}',
  '.dsc-row .timeline-dock-action{width:24px;height:24px}',
  '@container (max-width:420px){.dsc-row .timeline-dock-bar{gap:4px}.dsc-row .timeline-dock-title{max-width:18cqi}}',
  '.dsc-capsule-wrap{display:inline-flex;min-width:0;max-width:100%}',

  '.dsc-presence{transform-origin:bottom}',
  '.dsc-presence[data-phase=enter]{animation:dsc-dock-in 260ms cubic-bezier(.23,1,.32,1) both;will-change:transform,opacity}',
  '.dsc-presence[data-phase=exit]{animation:dsc-dock-out 180ms cubic-bezier(.23,1,.32,1) both;will-change:transform,opacity;pointer-events:none}',
  '@keyframes dsc-dock-in{from{opacity:0;transform:translate3d(0,32px,0) scale(.96)}to{opacity:1;transform:translate3d(0,0,0) scale(1)}}',
  '@keyframes dsc-dock-out{from{opacity:1;transform:translate3d(0,0,0) scale(1)}to{opacity:0;transform:translate3d(0,32px,0) scale(.97)}}',
  '@media (prefers-reduced-motion:reduce){.dsc-presence[data-phase=enter],.dsc-presence[data-phase=exit]{animation:none}}',

  '.dsc-arrive{animation:dsc-arrive 200ms cubic-bezier(.22,.61,.36,1)}',
  '@keyframes dsc-arrive{from{opacity:0;transform:translateY(4px)}}',
  '@media (prefers-reduced-motion:reduce){.dsc-arrive{animation:none}}',

  '.dsc-capsule{box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;height:32px;min-width:0;max-width:100%;padding:0 10px 0 8px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);box-shadow:var(--dsw-elevation-panel);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;white-space:nowrap;cursor:pointer;transition:background .12s ease,border-color .12s ease}',
  '@media(hover:hover){.dsc-capsule:hover{border-color:var(--dsw-alias-border-l3);--dsc-face-ring:var(--dsw-alias-interactive-bg-hover)}}',
  '.dsc-capsule[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover);--dsc-face-ring:var(--dsw-alias-interactive-bg-hover)}',
  '.dsc-capsule-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:auto;min-width:16px;height:16px;color:var(--dsw-alias-label-secondary)}',
  '.dsc-capsule-icon svg,.dsc-glyph svg,.dsc-stop svg,.dsc-back svg{display:block}',
  '.dsc-capsule-label{min-width:0;overflow:hidden;text-overflow:ellipsis}',
  '.dsc-capsule-count{flex:none;font-size:12px;line-height:16px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary)}',
  '@container (max-width:420px){.dsc-capsule-label{display:none}}',

  '.dsc-stack{display:inline-flex;align-items:center;height:16px;width:auto;justify-content:flex-start}',
  '.dsc-stack-slot{position:relative;flex:none;width:12px;height:16px}',
  '.dsc-stack-slot:last-child{width:16px}',
  '.dsc-stack-slot>.dsc-face{position:absolute;left:0;top:0}',

  '.dsc-face{--dsc-face-eye:rgba(255,255,255,.94);--dsc-face-ring:var(--dsw-specific-menu);--dsc-face-x:0px;--dsc-face-y:0px;display:block;flex:none;overflow:visible}',
  '.dsc-face-eyes{transform:translate(var(--dsc-face-x),var(--dsc-face-y));transition:transform 360ms ease-in-out}',
  '.dsc-face-lids{transform-box:fill-box;transform-origin:center}',
  '.dsc-face [data-eye-expression]{display:none}',
  '.dsc-face[data-expression=dots] [data-eye-expression=dots],.dsc-face[data-expression=pill] [data-eye-expression=pill],.dsc-face[data-expression=happy] [data-eye-expression=happy],.dsc-face[data-expression=focused] [data-eye-expression=focused],.dsc-face[data-expression=sad] [data-eye-expression=sad],.dsc-face[data-expression=confused] [data-eye-expression=confused]{display:inline}',
  '.dsc-face[data-motion=blink] .dsc-face-lids{animation:dsc-face-blink var(--dsc-face-blink-time,230ms) ease-in-out var(--dsc-face-blinks,2)}',
  '.dsc-face[data-motion=morph] .dsc-face-lids{animation:dsc-face-morph 180ms ease-in-out}',
  '.dsc-face-closed{opacity:0}',
  '.dsc-face[data-motion=blink] .dsc-face-closed{animation:dsc-face-closed-blink var(--dsc-face-blink-time,230ms) ease-in-out var(--dsc-face-blinks,2)}',
  '.dsc-face[data-motion=morph] .dsc-face-closed{animation:dsc-face-closed-morph 180ms ease-in-out}',
  '@keyframes dsc-face-blink{0%,70%,100%{transform:scaleY(1);opacity:1}35%{transform:scaleY(.333333);opacity:0}}',
  '@keyframes dsc-face-closed-blink{0%,70%,100%{opacity:0}35%{opacity:1}}',
  '@keyframes dsc-face-morph{0%,100%{transform:scaleY(1);opacity:1}40%,50%{transform:scaleY(.333333);opacity:0}}',
  '@keyframes dsc-face-closed-morph{0%,100%{opacity:0}40%,50%{opacity:1}}',
  '.dsc-face[data-motion=dots-wave] [data-eye-expression=dots] circle{animation:dsc-face-dot-float 500ms ease-in-out both}',
  '.dsc-face[data-motion=dots-wave] [data-eye-expression=dots] circle:nth-child(2){animation-delay:200ms}',
  '.dsc-face[data-motion=dots-wave] [data-eye-expression=dots] circle:nth-child(3){animation-delay:400ms}',
  '@keyframes dsc-face-dot-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.5px)}}',

  '.dsc-face[data-state=idle]{opacity:.82}',
  '@media (prefers-reduced-motion:reduce){.dsc-face [data-eye-expression=dots] circle,.dsc-face-body,.dsc-face-lids,.dsc-face-closed,.dsc-face-eyes{animation:none;transition:none}}',

  '.dsc-popover{z-index:1100;box-sizing:border-box;position:fixed;width:fit-content;min-width:min(280px,100vw - 24px);max-width:min(340px,100vw - 24px);max-height:min(60dvh,calc(100dvh - 128px));overflow:hidden auto;padding:6px;border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;cursor:default;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}',

  '.dsc-popover:focus{outline:none}',
  '.dsc-head{display:flex;align-items:center;gap:6px;min-height:32px;padding:2px 4px 6px 2px;font-weight:500;color:var(--dsw-alias-label-primary)}',
  '.dsc-back,.dsc-quota-refresh{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:999px;background:none;color:var(--dsw-alias-label-tertiary);cursor:pointer}',
  '@media(hover:hover){.dsc-back:hover,.dsc-quota-refresh:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}}',
  '.dsc-quota-refresh[aria-disabled=true]{cursor:default}',

  '.dsc-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:1px}',

  '.dsc-scroll{max-height:335px;overflow:hidden auto;overscroll-behavior:contain}',
  '.dsc-scroll>*{flex:none}',
  '.dsc-item{box-sizing:border-box;display:flex;align-items:center;gap:8px;width:100%;min-width:0;min-height:32px;margin:0;padding:5px 8px;border:0;border-radius:var(--dsw-radius-md);background:none;color:inherit;font:inherit;text-align:left}',
  '.dsc-item--clickable{position:relative;cursor:pointer}',
  '@media(hover:hover){.dsc-item--clickable:hover{background:var(--dsw-alias-interactive-bg-hover);--dsc-face-ring:var(--dsw-alias-interactive-bg-hover)}}',

  '.dsc-item-hit{position:absolute;inset:0;z-index:0;margin:0;padding:0;border:0;border-radius:inherit;background:none;cursor:pointer}',
  '.dsc-item--clickable>.dsc-glyph,.dsc-item--clickable>.dsc-main,.dsc-item--clickable>.dsc-chevron-space{position:relative;z-index:1;pointer-events:none}',
  '.dsc-item--clickable>.dsc-chevron,.dsc-item--clickable>.dsc-stop{position:relative;z-index:2}',
  '.dsc-glyph{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;color:var(--dsw-alias-label-tertiary)}',
  '.dsc-glyph--success{color:var(--dsw-alias-state-success-primary)}',
  '.dsc-glyph--strong{color:var(--dsw-alias-label-primary)}',
  '.dsc-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}',
  '.dsc-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary)}',

  '.dsc-title-line{display:flex;align-items:center;gap:8px;min-width:0}',
  '.dsc-title-line>.dsc-title{flex:0 1 auto}',
  '.dsc-modeltag{flex:none;min-width:0;max-width:50%;margin-left:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}',
  '.dsc-sub{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary)}',
  '.dsc-sub--error{color:var(--dsw-alias-state-error-primary)}',
  '.dsc-item[data-state=done]>.dsc-main .dsc-title{color:var(--dsw-alias-label-tertiary);text-decoration:line-through}',
  '.dsc-item[data-state=failed]>.dsc-main .dsc-title{color:var(--dsw-alias-state-error-primary)}',
  '.dsc-stop{flex:none;display:inline-flex;align-items:center;gap:4px;height:22px;margin-left:4px;padding:0 7px;border:0;border-radius:6px;background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:16px;cursor:pointer}',
  '@media(hover:hover){.dsc-stop:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}',
  '.dsc-stop:disabled{opacity:.5;cursor:default}',
  '.dsc-stop[data-armed]{color:var(--dsw-alias-state-error-primary)}',
  '.dsc-chevron{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;margin:0 0 0 -4px;padding:0;border:0;border-radius:6px;background:none;color:var(--dsw-alias-label-tertiary);cursor:pointer}',
  '@media(hover:hover){.dsc-chevron:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}}',
  '.dsc-chevron svg{transition:transform .15s ease}',
  '.dsc-chevron[aria-expanded=true] svg{transform:rotate(90deg)}',
  '.dsc-chevron-space{flex:none;width:20px;height:20px}',
  '.dsc-trailing{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;color:var(--dsw-alias-label-tertiary)}',
  '.dsc-count{flex:none;font-size:12px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary)}',
  '.dsc-sep{height:0;margin:5px 4px;border-top:0.5px solid var(--dsw-alias-border-l1)}',
  '.dsc-empty{padding:8px;font-size:12px;text-align:center;color:var(--dsw-alias-label-tertiary)}',

  '.dsc-todo-item{min-height:30px;padding:4px 8px}',
  '.dsc-todo-text{min-width:0;flex:1;overflow-wrap:anywhere;line-height:20px;color:var(--dsw-alias-label-primary)}',
  '.dsc-todo-item[data-status=pending] .dsc-todo-text{color:var(--dsw-alias-label-secondary)}',
  '.dsc-todo-item[data-status=completed] .dsc-todo-text{color:var(--dsw-alias-label-tertiary);text-decoration:line-through}',

  '.dsc-lamp{flex:none;width:8px;height:8px;border-radius:999px;background:var(--dsw-alias-label-tertiary)}',
  '.dsc-lamp--ongoing{background:var(--dsw-alias-state-business-primary);animation:dsc-pulse 1.6s ease-in-out infinite}',
  '.dsc-lamp--done{background:var(--dsw-alias-state-success-primary)}',
  '.dsc-lamp--error{background:var(--dsw-alias-state-error-primary)}',
  '@keyframes dsc-pulse{0%,100%{opacity:1}50%{opacity:.45}}',
  '@media (prefers-reduced-motion:reduce){.dsc-lamp--ongoing{animation:none}}',

  '.dsc-glyph--spin svg{color:var(--dsw-alias-label-primary)}',
  '.dsc-todo-spin{animation:dsc-rotate .9s linear infinite}',
  '.dsc-todo-spin path{transform-origin:8px 8px}',
  '@keyframes dsc-rotate{to{transform:rotate(360deg)}}',
  '@media (prefers-reduced-motion:reduce){.dsc-todo-spin{animation:none;opacity:.7}}',

  '.dsc-summary{margin:0;padding:3px 8px 5px;font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary)}',
  '.dsc-summary+.dsc-summary{padding-top:0}',

  '.dsc-toolcard{box-sizing:border-box;min-width:0;overflow-wrap:anywhere}',
  '.dsc-toolcard-head{box-sizing:border-box;display:flex;align-items:center;gap:8px;width:100%;min-width:0;min-height:30px;margin:0;padding:4px 8px;border:0;border-radius:var(--dsw-radius-md);background:none;color:inherit;font:inherit;font-size:13px;line-height:20px;text-align:left;cursor:pointer}',
  '@media(hover:hover){.dsc-toolcard-head:hover{background:var(--dsw-alias-interactive-bg-hover);--dsc-face-ring:var(--dsw-alias-interactive-bg-hover)}}',
  '.dsc-toolcard-head:focus-visible{outline:1.5px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
  '.dsc-toolcard-head>.dsc-main{flex:1;min-width:0}',
  '.dsc-toolcard-state{flex:none;display:inline-flex;align-items:center;gap:4px;font-size:12px;line-height:16px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary)}',
  '.dsc-toolcard-state svg{display:block}',
  '.dsc-toolcard-chevron{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;color:var(--dsw-alias-label-tertiary)}',
  '.dsc-toolcard-chevron svg{transition:transform .15s ease}',
  '.dsc-toolcard-head[aria-expanded=true] .dsc-toolcard-chevron svg{transform:rotate(90deg)}',
  '.dsc-toolcard-body{margin:2px 0 4px;padding:6px 8px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover)}',
  '.dsc-toolcard-desc{overflow-wrap:anywhere;margin:0 0 4px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
  '.dsc-toolcard-pre{margin:0;max-height:180px;overflow:auto;font-family:var(--dsw-font-family,ui-monospace,monospace);font-size:12px;line-height:18px;white-space:pre-wrap;word-break:break-word;color:var(--dsw-alias-label-secondary);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}',

  '.dsc-popover--wide{min-width:min(300px,100vw - 24px);max-width:min(460px,100vw - 24px)}',
  '.dsc-modelpop{display:flex;flex-direction:column;gap:1px;box-sizing:border-box;padding:3px}',
  '.dsc-modelsearch{box-sizing:border-box;width:100%;min-width:0;padding:6px 8px;margin-bottom:4px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);font:inherit}',
  '.dsc-modelpop-cols{display:flex;gap:6px;align-items:stretch;min-height:0}',
  '.dsc-modelpop-side{flex:none;width:36px;max-height:min(280px,38dvh);overflow:hidden auto;display:flex;flex-direction:column;align-items:center;gap:2px;padding-right:5px;border-right:0.5px solid var(--dsw-alias-border-l1)}',
  '.dsc-modelpop-side .dsc-mrow{justify-content:center;width:32px;min-height:32px;height:32px;padding:0}',
  '.dsc-vlogo{flex:none;display:inline-grid;place-items:center;width:24px;height:24px;font-size:11px;line-height:1;font-weight:600}',
  '.dsc-vlogo svg{display:block;width:21px;height:auto}',
  '.dsc-vlogo-mask{width:20px;height:20px;background:currentColor;mask:center/contain no-repeat}',
  '.dsc-modelpop[data-pane]>:not(.dsc-modelpop-detail){display:none}',
  '.dsc-modelpop-detail{display:flex;flex-direction:column;min-width:260px}',
  '.dsc-modelpop-detailhead{display:flex;align-items:center;gap:4px;min-height:30px;margin-bottom:3px;padding:0 2px 3px;border-bottom:0.5px solid var(--dsw-alias-border-l1)}',
  '.dsc-modelpop-detailtitle{font-size:13px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary)}',
  '.dsc-modelpop-options{display:flex;flex-direction:column;gap:1px;margin-top:3px;padding-top:3px;border-top:0.5px solid var(--dsw-alias-border-l1)}',
  '.dsc-team-row{position:relative;display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:34px;padding:0 8px;border-radius:var(--dsw-radius-md);color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}',
  '.dsc-team-label{display:inline-flex;align-items:center;gap:4px;min-width:0;overflow-wrap:anywhere}',
  '.dsc-team-label .dsc-team-info{position:relative;z-index:1;flex:none;width:20px;height:20px;padding:0;color:var(--dsw-alias-label-caption)}',
  '.dsc-team-row .dsc-team-switch{position:static}',
  '.dsc-team-switch::after{content:"";position:absolute;inset:0;border-radius:var(--dsw-radius-md)}',
  '.dsc-team-row:has(.dsc-team-switch:focus-visible){background:var(--dsw-alias-interactive-bg-hover)}',
  '@media (hover:hover){.dsc-team-row:has(.dsc-team-switch:not(:disabled)):hover{background:var(--dsw-alias-interactive-bg-hover)}}',
  `${SIDEBAR_COLUMN}{margin-right:calc(-1 * var(--dsw-radius-lg,16px));padding-right:var(--dsw-radius-lg,16px);border-right:none}`,
  `${SIDEBAR_COLUMN}+div{background-color:var(--dsw-alias-bg-base);border-left:.5px solid var(--dsw-alias-border-l3);border-bottom-left-radius:var(--dsw-radius-lg,16px);corner-bottom-left-shape:round}`,
  `${SIDEBAR_COLUMN} .dsc-quota-trigger{margin-inline-end:6px}`,
  `div:has(>div${QUOTA_FOOTER}.dsc-quota-trigger,>div${QUOTA_FOOTER}>.dsc-quota-trigger){flex-direction:row-reverse;align-items:center}`,
  `div:has(${QUOTA_FOOTER}.dsc-quota-trigger,${QUOTA_FOOTER}>.dsc-quota-trigger){width:auto;flex:none}`,
  `div:has(${QUOTA_FOOTER}.dsc-quota-trigger,${QUOTA_FOOTER}>.dsc-quota-trigger)+div{flex:1;min-width:0}`,
  '.dsc-quota-trigger,.dsc-quota-mark{corner-shape:round}',
  '.dsc-quota-trigger{box-sizing:border-box;display:grid;place-items:center;flex:none;margin-inline-start:auto;width:36px;height:36px;border:none;padding:0;border-radius:50%;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}',
  '.dsc-quota-trigger[data-dual=true]{display:flex;align-items:center;gap:5px;width:auto;padding:0 6px;border-radius:18px;font-size:12px;font-variant-numeric:tabular-nums}',
  '.dsc-quota-trigger:is(:hover,[aria-expanded=true]){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
  '.dsc-quota-trigger[data-stale=true]{color:var(--dsw-alias-state-warn-primary)}',
  '.dsc-quota-mark{box-sizing:border-box;display:grid;place-items:center;width:24px;height:24px;border:2px solid currentColor;border-radius:50%}',
  '.dsc-quota-mark:before{content:"";width:7px;height:7px;border-radius:1.5px;background:currentColor;opacity:.55;transform:rotate(45deg)}',

  '.dsc-modelpop-main{flex:0 1 auto;width:max-content;max-width:100%;min-width:0;max-height:min(280px,38dvh);overflow:hidden auto;display:flex;flex-direction:column;gap:1px}',
  '.dsc-modelpop-main .dsc-mrow{width:auto;flex:none;height:auto;white-space:normal}',
  '.dsc-mrow{box-sizing:border-box;display:flex;align-items:center;gap:6px;width:100%;min-height:28px;margin:0;padding:3px 8px;border:0;border-radius:var(--dsw-radius-md);background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:19px;text-align:left;cursor:pointer}',
  '@media(hover:hover){.dsc-mrow:hover:not([aria-disabled=true]){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}',
  '.dsc-mrow[aria-checked=true],.dsc-mrow[aria-selected=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',

  '.dsc-mrow[aria-disabled=true]{cursor:default}',
  '.dsc-mrow-copy{flex:1;min-width:0;display:flex;align-items:center;gap:6px;overflow:hidden}',
  '.dsc-mrow-name{min-width:0;overflow-wrap:anywhere}',
  '.dsc-mrow-check{flex:none;display:inline-flex;width:16px;height:16px;align-items:center;justify-content:center;color:var(--dsw-alias-state-success-primary)}',
  '.dsc-mrow-check svg{width:14px;height:14px}',
  '.dsc-badge{flex:none;display:inline-flex;align-items:center;padding:0 6px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:400;line-height:18px}',
  '.dsc-badge[data-tone=success]{color:var(--dsw-alias-state-success-primary)}',
  '.dsc-badge[data-tone=info],.dsc-badge[data-tone=brand]{color:var(--dsw-alias-brand-primary)}',
  '.dsc-badge[data-tone=warning]{color:var(--dsw-alias-state-warn-primary)}',

  '.dsc-modelpop-foot{flex:none;display:flex;flex-direction:column;gap:3px;margin-top:3px;padding:6px 6px 0;border-top:0.5px solid var(--dsw-alias-border-l1)}',
  '.dsc-modelpop-efforthead{display:flex;align-items:center;gap:8px;min-width:0}',
  '.dsc-modelpop-footlabel{flex:none;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:16px}',
  '.dsc-modelpop-effortvalue{flex:none;margin-left:auto;max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-size:12px;line-height:16px;font-weight:500}',
  '.dsc-effort-pill{box-sizing:border-box;display:inline-flex;align-items:center;min-height:24px;padding:2px 12px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}',
  '.dsc-effort-pill[aria-checked=true]{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-on-accent,#fff);font-weight:500}',
  '@media(hover:hover){.dsc-effort-pill:hover:not([aria-checked=true]):not([disabled]){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}',
  '.dsc-effort-pill[disabled]{opacity:.55;cursor:default}',
  '.dsc-modelpop-note{padding:6px 8px;color:var(--dsw-alias-label-tertiary);font-size:12px}',
  '.dsc-modelpop-error{flex:none;margin-top:4px;padding:5px 8px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}',

  '.dsc-modelseat-effort{flex:none;color:var(--dsw-alias-label-tertiary);font-size:12px;white-space:nowrap}',

  '.dsc-modelseat{display:flex;align-items:center;gap:2px;min-width:0;max-width:100%}',

  '.dsc-modeltrigger{box-sizing:border-box;display:flex;flex:0 1 auto;align-items:center;gap:6px;min-width:0;max-width:100%;min-height:28px;margin:0;padding:3px 8px;border:0;border-radius:var(--dsw-radius-md);background:none;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:19px;text-align:left;white-space:nowrap;overflow:hidden;cursor:pointer}',
  '.dsc-modeltrigger[disabled]{opacity:.55;cursor:default}',
  '@media(hover:hover){.dsc-modeltrigger:hover:not([disabled]){background:var(--dsw-alias-interactive-bg-hover)}}',
  '.dsc-modeltrigger:focus-visible{outline:1.5px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
  '.dsc-modeltrigger .dsc-mrow-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',

  '.dsc-trigger-glyph{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px}',

  '.dsc-quota-pop{display:flex;flex-direction:column;gap:10px;padding:0 6px;overflow-wrap:anywhere}',
  '.dsc-quota-head{display:flex;padding:2px 0 7px;border-bottom:1px solid var(--dsw-alias-border-l1);flex-wrap:wrap;align-items:center;gap:6px;min-height:28px}',
  '.dsc-quota-head .dsc-title{color:var(--dsw-alias-label-secondary);flex:1 1 auto;min-width:0;white-space:normal;overflow-wrap:anywhere}',
  '.dsc-quota-actions{display:flex;align-items:center;gap:6px;max-width:100%;margin-inline-start:auto}',
  '.dsc-quota-actions .dsc-badge{box-sizing:border-box;min-width:0;flex:0 1 auto;white-space:normal;overflow-wrap:anywhere}',
  '.dsc-quota-refresh[data-busy=true] svg{animation:dsc-rotate .9s linear infinite}',
  '.dsc-quota-status{font-size:12px;line-height:16px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary)}',
  '.dsc-quota-status[data-stale=true]{color:var(--dsw-alias-state-warn-primary)}',
  '.dsc-quota-error{font-size:12px;line-height:18px;overflow-wrap:anywhere;color:var(--dsw-alias-state-error-primary)}',
  '.dsc-quota-row{display:flex;flex-direction:column;gap:2px}',
  '.dsc-quota-rowhead{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;min-width:0}',
  '.dsc-quota-label{flex:1 1 5em;min-width:0;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary)}',
  '.dsc-quota-value{max-width:100%;overflow-wrap:anywhere;flex:none;font-weight:500;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}',
  '.dsc-quota-value[data-tone=warn]{color:var(--dsw-alias-state-warn-primary)}',
  '.dsc-quota-value[data-tone=error]{color:var(--dsw-alias-state-error-primary)}',
  '.dsc-quota-ring,.dsc-quota-mark[data-tone=ok]{color:var(--dsw-alias-state-success-primary)}',
  '.dsc-quota-ring[data-kind=weekly]{color:var(--dsw-alias-state-business-primary)}',
  '.dsc-quota-ring[data-tone=warn],.dsc-quota-mark[data-tone=warn]{color:var(--dsw-alias-state-warn-primary)}',
  '.dsc-quota-ring[data-tone=error],.dsc-quota-mark[data-tone=error]{color:var(--dsw-alias-state-error-primary)}',
  '.dsc-quota-arc{transition:stroke-dashoffset 300ms ease}',
  '.dsc-quota-reset{font-size:12px;line-height:16px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary)}',
  '.dsc-quota-foot{padding-top:6px;border-top:0.5px solid var(--dsw-alias-border-l1)}',
  '.dsc-quota-link{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:32px;margin:0 -6px;padding:4px 7px;border:0;border-radius:var(--dsw-radius-md);background:none;color:var(--dsw-alias-label-primary);font:inherit;text-decoration:none;cursor:pointer}',
  '@media(hover:hover){.dsc-quota-link:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}',
  '.dsc-quota-link svg{flex:none;display:block}',
  '@media (prefers-reduced-motion:reduce){.dsc-quota-arc{transition:none}.dsc-quota-refresh[data-busy=true] svg{animation:none}}',

  '@keyframes dsc-toast-in{from{opacity:0;margin-top:-10px}to{opacity:1;margin-top:0}}',
  '@media (prefers-reduced-motion:reduce){.dsc-switchtoast{animation:none}}',

  '.dsc-mrow:focus-visible,.dsc-effort-pill:focus-visible{outline:1.5px solid var(--dsw-alias-brand-primary);outline-offset:1px}',

  '.dsc-trigger{display:flex;align-items:flex-start;gap:6px;margin:2px 0;padding:1px 8px 1px 0}',
  '.dsc-trigger-face{flex:none;display:inline-flex;margin-top:2px}',
  '.dsc-trigger-head{flex:1;min-width:0;display:flex;align-items:center;gap:6px;min-height:24px;padding:2px 8px;border:0;border-radius:var(--dsw-radius-md);background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;text-align:left;cursor:pointer}',
  '@media(hover:hover){.dsc-trigger-head:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}',
  '.dsc-trigger-head:focus-visible{outline:1.5px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
  '.dsc-trigger-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.dsc-trigger-sender{flex:none;color:var(--dsw-alias-label-tertiary);font-size:11px}',
  '.dsc-trigger-time{flex:none;margin-left:auto;color:var(--dsw-alias-label-tertiary);font-size:11px;font-variant-numeric:tabular-nums}',
  '.dsc-trigger-chevron{flex:none;display:inline-flex;color:var(--dsw-alias-label-tertiary)}',
  '.dsc-trigger-chevron svg{transition:transform .15s ease}',
  '.dsc-trigger-chevron[data-open] svg{transform:rotate(90deg)}',
  '.dsc-trigger-body{margin:0 0 2px 26px;padding:6px 8px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;white-space:pre-wrap;word-break:break-word;max-height:180px;overflow:auto;font-family:var(--dsw-font-family,inherit)}',

  '.dsc-perm{display:contents}',
  '.dsc-perm[data-dsc-perm=full] button:not(:disabled){color:#e07b00}',
  '.dsc-perm[data-dsc-perm=write] button:not(:disabled){color:#0066dd}',
  '.dsc-perm[data-dsc-perm=read] button:not(:disabled){color:#1e8a3e}',
  '.dsc-perm[data-dsc-perm=auto] button:not(:disabled){color:#9e77ed}',
  'body[data-ds-dark-theme] .dsc-perm[data-dsc-perm=full] button:not(:disabled){color:#ff8a30}',
  'body[data-ds-dark-theme] .dsc-perm[data-dsc-perm=write] button:not(:disabled){color:#80beff}',
  'body[data-ds-dark-theme] .dsc-perm[data-dsc-perm=read] button:not(:disabled){color:#46bf72}',
  'body[data-ds-dark-theme] .dsc-perm[data-dsc-perm=auto] button:not(:disabled){color:#a888f2}',

  '.dsc-slider{position:relative;height:28px;border-radius:999px}',
  '.dsc-slider[data-disabled=true]{opacity:.5}',
  '.dsc-slider[data-disabled=true] .dsc-slider-range{cursor:default}',
  '.dsc-slider-visual{position:absolute;inset:0;border-radius:inherit;pointer-events:none}',
  '.dsc-slider-track{position:absolute;left:0;right:0;top:7px;height:14px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.18));box-shadow:inset 0 0 0 0.5px var(--dsw-alias-border-l1,rgba(127,127,127,.25));overflow:hidden}',
  '.dsc-slider-fill{position:absolute;left:0;top:0;bottom:0;border-radius:inherit;background:#22c55e;transition:width 120ms ease-out}',

  '.dsc-slider-fill[data-highspeed=true]{background:#3b82f6}',

  '.dsc-slider-fill::before{content:"";position:absolute;inset:0;border-radius:inherit;opacity:0;transition:opacity 200ms ease-out;background:linear-gradient(270deg in oklch shorter hue,#3b82f6 0%,#22c55e 100%)}',

  '.dsc-slider-fill[data-highspeed=true]::before{background:linear-gradient(90deg in oklab,#3b82f6 0%,#a855f7 100%)}',
  '.dsc-slider-fill[data-max=true]::before{opacity:1}',

  '.dsc-slider-bubbles{position:absolute;inset:0;overflow:hidden}',
  '.dsc-slider-bubble{position:absolute;left:0;right:0;opacity:0;animation:dsc-bubble-flow linear infinite}',
  '.dsc-slider-dot{display:block;border-radius:50%;background:#fff}',
  '@keyframes dsc-bubble-flow{0%{transform:translateX(104%);opacity:0}15%,80%{opacity:.4}100%{transform:translateX(-4%);opacity:0}}',
  '.dsc-slider-stops{position:absolute;left:11px;right:11px;top:0;bottom:0;display:flex;align-items:center;justify-content:space-between;pointer-events:none}',
  '.dsc-slider-stop{flex:none;width:3px;height:3px;border-radius:50%;background:var(--dsw-alias-label-tertiary,rgba(127,127,127,.7));transition:background 120ms ease-out,opacity 120ms ease-out}',
  '.dsc-slider-stop[data-filled=true]{background:#fff;opacity:.4}',
  '.dsc-slider-thumb{position:absolute;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:left 120ms ease-out}',
  '.dsc-slider-range{position:absolute;inset:0;margin:0;width:100%;height:100%;appearance:none;-webkit-appearance:none;background:transparent;outline:none;cursor:pointer}',
  '.dsc-slider-range::-webkit-slider-runnable-track{height:28px;background:transparent}',
  '.dsc-slider-range::-webkit-slider-thumb{appearance:none;-webkit-appearance:none;width:22px;height:22px;margin-top:3px;border:0;border-radius:50%;background:transparent}',

  '.dsc-slider:has(.dsc-slider-range:focus-visible){outline:1.5px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
  '@media (prefers-reduced-motion:reduce){.dsc-slider-bubbles{display:none}.dsc-slider-fill,.dsc-slider-fill::before,.dsc-slider-thumb,.dsc-slider-stop{transition:none}}',
  '@media (prefers-reduced-motion:reduce){.dsc-chevron svg,.dsc-toolcard-chevron svg,.dsc-trigger-chevron svg{transition:none}}',

  '.dsc-cmd-glyph{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:4px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font:600 9px/16px ui-monospace,SFMono-Regular,Consolas,monospace;text-align:center}',

  '.dsc-capsule:focus-visible,.dsc-item-hit:focus-visible,.dsc-item--clickable:focus-visible,.dsc-back:focus-visible,.dsc-stop:focus-visible,.dsc-chevron:focus-visible{outline:1.5px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
  '.dsc-quota-trigger:focus-visible,.dsc-quota-refresh:focus-visible,.dsc-quota-link:focus-visible{outline:1.5px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
].join('');

export default {
  id: PLUGIN_ID,
  factory(require: RequireModule) {
    const React = require('react');
    const h = React.createElement;
    const ReactDOM = require('react-dom');
    const { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback, useSyncExternalStore } = React;

    function makeT(t: Translate | null, lang: string) {
      const english: Record<string, string> = DICTS.en;
      const dict: Record<string, string> = lang === 'zh' ? DICTS.zh : english;
      return function tt(key: string, params?: Record<string, unknown>) {
        let text;
        try {
          text = typeof t === 'function' ? t(key, params) : undefined;
        } catch (error) {
          text = undefined;
        }
        if (typeof text !== 'string' || text === '' || text === key) text = dict[key] ?? english[key] ?? key;
        if (params) {
          for (const name of Object.keys(params)) {
            const token = '{' + name + '}';
            if (text.indexOf(token) >= 0) text = text.split(token).join(String(params[name]));
          }
        }
        return text;
      };
    }

    const widgets = createWidgets(React, ReactDOM, makeT);
    const { localeOf, ICON, EXTLINK_ICON, todoGlyph, Popover, SwitchToast } = widgets;
    const faces = createFaces(widgets);
    const { StatusDock, StatusBoundary } = createDock(widgets, faces);
    const { SubagentToolRow, TriggerNode } = createCards(widgets, faces);

    function createRevisionSource() {
      const listeners = new Set<() => void>();
      let revision = 0;
      return {
        getSnapshot: () => revision,
        subscribe(listener: () => void) {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        bump() {
          revision += 1;
          listeners.forEach((listener) => listener());
        },
      };
    }

    function useDirectory(service: Models | undefined, sessionId?: string, binding?: unknown) {
      const directory = useMemo(() => {
        try {
          return sessionId ? service?.directoryFor(sessionId) : undefined;
        } catch {
          return undefined;
        }
      }, [service, sessionId, binding]);
      const store = directory?.store;
      return useSyncExternalStore(
        useCallback((listener: () => void) => (store ? store.subscribe(listener) : NOOP), [store]),
        () => store?.getSnapshot() ?? null,
      );
    }

    const QUOTA_ROUTE = '/api/dsh-zui/quota';

    const QUOTA_USAGE_URL = 'https://bigmodel.cn/coding-plan/personal/usage';

    const QUOTA_ACTIVE_MS = 60_000;
    const QUOTA_IDLE_MS = 5 * 60_000;
    const QUOTA_IDLE_POLL_MS = 5 * 60_000;

    const QUOTA_BACKOFF_MS = [30_000, 60_000, 120_000, 300_000];
    const QUOTA_INITIAL: QuotaView = { snap: null, error: null, absent: null, loading: false };

    function quotaTone(used: number) {
      return used >= 85 ? 'error' : used >= 60 ? 'warn' : 'ok';
    }

    const quotaLimitType = (limit: Limit) =>
      limit && typeof limit === 'object' ? String(limit.type || '').toUpperCase() : '';
    const isQuotaTokenWindow = (type: string) => type === 'TOKENS_LIMIT' || type === 'CREDIT_LIMIT';

    function isFiveHourLimit(limit: Limit) {
      return isQuotaTokenWindow(quotaLimitType(limit)) && Number(limit.unit) === 3 && Number(limit.number) === 5;
    }
    function isWeeklyLimit(limit: Limit) {
      return (
        isQuotaTokenWindow(quotaLimitType(limit)) &&
        Number(limit.unit) === 6 &&
        (limit.number === undefined || Number(limit.number) === 1)
      );
    }

    function isToolLimit(limit: Limit) {
      return quotaLimitType(limit) === 'TIME_LIMIT' && Number(limit.unit) === 5 && Number(limit.number) === 1;
    }

    function toPercent(value: unknown) {
      if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
      const number = Number(value);
      if (!Number.isFinite(number)) return null;
      return Math.max(0, Math.min(100, number));
    }

    function toEpoch(value: unknown) {
      const number = Number(value);
      return Number.isFinite(number) && number > 0 ? number : null;
    }

    function parseQuota(
      payload: {
        ok?: boolean;
        configured?: boolean;
        error?: string;
        quota?: { limits?: Limit[]; level?: string };
        fetchedAt?: number;
        stale?: boolean;
        cached?: boolean;
        lastError?: string;
      } | null,
    ): QuotaResult {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { kind: 'noroute' };
      if (payload.ok !== true) {
        if (payload.configured === false) return { kind: 'unconfigured' };
        return {
          kind: 'failed',
          error: typeof payload.error === 'string' && payload.error !== '' ? payload.error : 'unknown error',
        };
      }
      const quota = payload.quota && typeof payload.quota === 'object' ? payload.quota : {};
      const limits = Array.isArray(quota.limits) ? quota.limits : EMPTY;
      const windows = limits
        .filter((limit) => limit && typeof limit === 'object' && !Array.isArray(limit))
        .map((limit) => ({
          kind: isFiveHourLimit(limit)
            ? 'fiveHour'
            : isWeeklyLimit(limit)
              ? 'weekly'
              : isToolLimit(limit)
                ? 'tool'
                : 'other',
          type: quotaLimitType(limit),
          name: typeof limit.name === 'string' ? limit.name.trim() : '',
          usedPct: toPercent(limit.percentage),
          resetAt: toEpoch(limit.nextResetTime),
        }));
      return {
        kind: 'ok',
        windows,
        level: typeof quota.level === 'string' && quota.level !== '' ? quota.level : null,
        fetchedAt:
          typeof payload.fetchedAt === 'number' && Number.isFinite(payload.fetchedAt) ? payload.fetchedAt : Date.now(),
        stale: payload.stale === true,
        cached: payload.cached === true,
        lastError: typeof payload.lastError === 'string' ? payload.lastError : null,
      };
    }

    async function fetchQuotaRoute(
      route: string,
      force: boolean,
      signal: AbortSignal,
    ): Promise<QuotaResult | { miss: 'noroute' | 'unconfigured' }> {
      let response;
      try {
        response = await fetch(route + (force ? '?force=1' : ''), { signal, headers: { accept: 'application/json' } });
      } catch (error) {
        return { kind: 'failed', error: String((error instanceof Error && error.message) || error) };
      }
      if (response.status === 404) return { miss: 'noroute' } as const;
      let payload;
      let json = true;
      try {
        payload = await response.json();
      } catch (error) {
        json = false;
      }
      if (!json || !response.ok) {
        return response.ok ? { miss: 'noroute' } : { kind: 'failed', error: 'HTTP ' + response.status };
      }
      const parsed = parseQuota(payload);
      return parsed.kind === 'ok' || parsed.kind === 'failed' ? parsed : { miss: parsed.kind };
    }

    async function fetchQuota(force: boolean, signal: AbortSignal): Promise<QuotaResult> {
      const result = await fetchQuotaRoute(QUOTA_ROUTE, force, signal);
      return 'miss' in result ? { kind: result.miss } : result;
    }

    const balanceFormats = (['trunc', 'halfExpand'] as const).map(
      (roundingMode) => new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2, roundingMode }),
    );

    const nonzeroBalance = (amount: string) => /[1-9]/.test(amount.split(/[eE]/, 1)[0]!);

    function formatWallet({ currency, balance }: Wallet) {
      const symbol = currency === 'CNY' ? '¥' : '$';
      if (!nonzeroBalance(balance)) return symbol + '0.00';
      const negative = balance.startsWith('-');
      const magnitude = negative ? balance.slice(1) : balance;
      const amount = balanceFormats[negative ? 1 : 0]!.format(magnitude as Intl.StringNumericLiteral);
      if (amount === '0.00') return (negative ? '-' : '<') + symbol + '0.01';
      return (negative ? '-' : '') + symbol + (amount === '∞' ? magnitude : amount);
    }

    async function fetchBalance(scope: SlotProps, currency: Currency): Promise<QuotaResult> {
      const metadata = scope.accountUi.clientMetadata(scope.locale.getSnapshot().active);
      const result = await scope.remote.account.getBalance(metadata);
      if (result.ok && result.value === null) return { kind: 'unconfigured' };
      if (!result.ok || result.value.status !== 'ready') return { kind: 'failed', error: 'balance' };
      const { value, bonusWallets }: { value: Wallet[]; bonusWallets: Wallet[] } = result.value;
      const bonus = bonusWallets.filter(({ balance }) => !balance.startsWith('-') && nonzeroBalance(balance));
      const rows = (paid: Wallet[], extra: Wallet[]) => [
        ...paid.map(wallet => ({ label: 'quota.balance', amount: formatWallet(wallet) })),
        ...extra.map(wallet => ({ label: 'quota.bonus', amount: formatWallet(wallet) })),
      ];
      const summary = await summarizeWallets(value, bonus, currency);
      return {
        kind: 'ok', fetchedAt: Date.now(),
        balance: balanceAmount(summary?.paid?.balance), cachedRate: summary?.cached,
        wallets: summary ? rows(summary.paid ? [summary.paid] : [], summary.bonus ? [summary.bonus] : []) : null,
      };
    }

    function useQuota(load: Load) {
      const [view, setView] = useState(QUOTA_INITIAL);
      const runRef = useRef<(force: boolean) => Promise<void> | null>(null);
      useEffect(() => {
        let alive = true;
        let timer: number | null = null;
        const lifetime = new AbortController();
        let inflight: Promise<void> | null = null;
        let lastActivity = Date.now();
        let failures = 0;
        const visible = () => document.visibilityState === 'visible';
        const clear = () => {
          if (timer !== null) {
            clearTimeout(timer);
            timer = null;
          }
        };
        const run = (force: boolean) => {
          if (inflight !== null) return inflight;
          setView((current) => ({ ...current, loading: true }));
          const task = load(force, AbortSignal.any([lifetime.signal, AbortSignal.timeout(25_000)]))
            .then((result) => {
              if (!alive) return;
              if (result.kind === 'ok') {
                failures = 0;
                setView({ snap: result, error: null, absent: null, loading: false });
              } else if (result.kind === 'failed') {
                failures += 1;
                setView((current) => ({ snap: current.snap, error: result.error, absent: null, loading: false }));
              } else {
                failures = 0;
                setView({ snap: null, error: null, absent: result.kind, loading: false });
              }
            })
            .catch((error) => {
              if (!alive) return;
              failures += 1;
              setView((current) => ({
                snap: current.snap,
                error: String((error instanceof Error && error.message) || error),
                absent: null,
                loading: false,
              }));
            })
            .finally(() => {
              inflight = null;
            });
          inflight = task;
          return task;
        };
        const schedule = (delay: number) => {
          clear();
          timer = setTimeout(() => {
            void tick();
          }, delay);
        };

        const tick = async () => {
          clear();
          if (!visible()) return;
          await run(false);
          if (!alive) return;
          const idle = Date.now() - lastActivity >= QUOTA_IDLE_MS;
          schedule(
            failures > 0
              ? QUOTA_BACKOFF_MS[Math.min(failures, QUOTA_BACKOFF_MS.length) - 1]!
              : idle
                ? QUOTA_IDLE_POLL_MS
                : QUOTA_ACTIVE_MS,
          );
        };
        runRef.current = run;

        const markActivity = () => {
          const wasIdle = Date.now() - lastActivity >= QUOTA_IDLE_MS;
          lastActivity = Date.now();
          if (wasIdle && visible()) void tick();
        };
        const onVisibility = () => {
          if (visible()) void tick();
          else clear();
        };
        document.addEventListener('keydown', markActivity, { passive: true });
        document.addEventListener('pointerdown', markActivity, { passive: true });
        document.addEventListener('wheel', markActivity, { passive: true });
        document.addEventListener('visibilitychange', onVisibility);
        if (visible()) void tick();
        return () => {
          alive = false;
          clear();
          runRef.current = null;
          lifetime.abort();
          document.removeEventListener('keydown', markActivity);
          document.removeEventListener('pointerdown', markActivity);
          document.removeEventListener('wheel', markActivity);
          document.removeEventListener('visibilitychange', onVisibility);
        };
      }, [load]);
      const refresh = useCallback(
        (force?: boolean) => (runRef.current ? runRef.current(force === true) : Promise.resolve()),
        [],
      );
      return useMemo(() => ({ ...view, refresh }), [view, refresh]);
    }

    function remaining(used: number, t: Translate) {
      return t('quota.left', { value: Number((100 - used).toPrecision(12)) });
    }

    function uniqueUsage(rows: Usage[], kind: string) {
      const matches = rows.filter(row => row.kind === kind);
      return matches.length === 1 ? matches[0]!.usedPct : null;
    }

    function quotaRings(fiveHour: number | null, weekly: number | null) {
      const dual = fiveHour !== null && weekly !== null;
      const rings = Object.entries({ fiveHour, weekly }).flatMap(([kind, used]) => {
        if (used === null) return [];
        const offset = dual ? 100 - used : used;
        const circle = { cx: 12, cy: 12, r: dual && kind === 'weekly' ? 6.5 : 10.5 };
        return [
          h(
            'g',
            { key: kind, className: 'dsc-quota-ring', 'data-kind': kind, 'data-tone': quotaTone(used) },
            h('circle', { ...circle, opacity: 0.24 }),
            offset < 100
              ? h('circle', {
                  ...circle,
                  className: 'dsc-quota-arc',
                  pathLength: 100,
                  strokeDasharray: 100,
                  strokeDashoffset: offset,
                  strokeLinecap: dual ? 'butt' : 'round',
                })
              : null,
          ),
        ];
      });
      if (!rings.length) return null;
      return h(
        'svg',
        {
          width: 24,
          height: 24,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 3,
          'aria-hidden': true,
        },
        h('g', { transform: 'rotate(-90 12 12)' }, rings),
      );
    }

    function quotaRow({
      id,
      label,
      usage,
      when,
      t,
    }: {
      id: string;
      label: string;
      usage: Usage;
      when(ms: number): string;
      t: Translate;
    }) {
      const tone = usage.usedPct === null ? undefined : quotaTone(usage.usedPct);
      return h(
        'div',
        { key: id, className: 'dsc-quota-row', 'data-window': id },
        h(
          'div',
          { className: 'dsc-quota-rowhead' },
          h('span', { className: 'dsc-quota-label' }, label),
          h(
            'span',
            { className: 'dsc-quota-value', 'data-tone': tone },
            usage.usedPct === null ? '--' : remaining(usage.usedPct, t),
          ),
        ),
        usage.resetAt === null
          ? null
          : h('div', { className: 'dsc-quota-reset' }, t('quota.resetsAt', { time: when(usage.resetAt) })),
      );
    }

    function QuotaPanel({
      quota,
      deepseek,
      usageUrl,
      t,
      lang,
      onRefresh,
    }: {
      quota: QuotaView;
      deepseek: boolean;
      usageUrl?: string;
      t: Translate;
      lang: string;
      onRefresh(): void;
    }) {
      const locale = localeOf(lang);

      const clock = (ms: number) =>
        new Date(ms).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

      const day = (ms: number) => new Date(ms).toLocaleDateString(locale, { month: 'short', day: 'numeric' });
      const snap = quota.snap;
      const busy = quota.loading;
      const level = snap && typeof snap.level === 'string' ? snap.level : null;
      const rows = snap?.windows ?? EMPTY;
      const stale = snap && (snap.stale || !!quota.error);
      let status = null;
      if (snap) {
        status = h(
          'div',
          {
            key: 'status',
            className: 'dsc-quota-status',
            'data-stale': stale ? 'true' : undefined,
            title: deepseek && quota.error ? t('quota.unavailable') : quota.error || snap.lastError || undefined,
          },
          t(stale ? 'quota.staleSince' : 'quota.updatedAt', { time: clock(snap.fetchedAt) }),
        );
      } else if (busy) {
        status = h('div', { key: 'status', className: 'dsc-quota-status' }, t('directory.loading'));
      } else if (quota.error) {
        status = h(
          'div',
          { key: 'status', className: 'dsc-quota-error', role: 'alert' },
          deepseek ? t('quota.unavailable') : t('quota.failed', { message: quota.error }),
        );
      }
      return h(
        'div',
        { className: 'dsc-quota-pop' },
        h(
          'div',
          { className: 'dsc-quota-head' },
          h('span', { className: 'dsc-title' }, t('quota.source', { name: deepseek ? 'DeepSeek' : 'GLM Coding Plan' })),
          h(
            'div',
            { className: 'dsc-quota-actions' },
            level
              ? h('span', { key: 'level', className: 'dsc-badge' }, level.charAt(0).toUpperCase() + level.slice(1))
              : null,
            h(
              'button',
              {
                type: 'button',
                className: 'dsc-quota-refresh',
                title: t('quota.refresh'),
                'aria-label': t('quota.refresh'),
                'aria-disabled': busy ? 'true' : undefined,
                'data-busy': busy ? 'true' : undefined,
                onClick: onRefresh,
              },
              ICON.refresh(),
            ),
          ),
        ),
        snap?.wallets?.map(({ label, amount }, index) =>
          h(
            'div',
            { key: index, className: 'dsc-quota-rowhead' },
            h('span', { className: 'dsc-quota-label' }, t(label)),
            h('span', { className: 'dsc-quota-value' }, amount),
          ),
        ),
        snap?.cachedRate ? h('div', { className: 'dsc-quota-status' }, t('quota.fxCached')) : null,
        snap && !rows.length && !snap.wallets?.length
          ? h('div', { className: 'dsc-quota-status' }, t(snap.wallets === null ? 'quota.fxUnavailable' : 'quota.empty'))
          : null,
        rows.map((usage, index) =>
          quotaRow({
            id: usage.kind + '-' + index,
            usage,
            t,
            label: [usage.kind === 'other' ? usage.type || t('quota.other') : t('quota.window.' + usage.kind), usage.name]
              .filter(Boolean)
              .join(' · '),
            when: usage.kind === 'fiveHour' ? clock : day,
          }),
        ),
        status,
        usageUrl &&
          h(
            'div',
            { className: 'dsc-quota-foot' },
            h(
              'a',
              { className: 'dsc-quota-link', href: usageUrl, target: '_blank', rel: 'noopener noreferrer' },
              t('quota.openUsage'),
              EXTLINK_ICON,
            ),
          ),
      );
    }

    const EMPTY_DIRECTORY: Directory = {
      current: null,
      routable: null,
      groups: [],
      failures: [],
      status: 'idle',
      pending: null,
      error: null,
    };

    function orderProviders(groups: Group[], query: string, providerName: (group: Group) => string) {
      const needle = query.trim().toLowerCase();
      if (needle) {
        const match = (id: string, name: string) => [id, name].some((value) => String(value).toLowerCase().includes(needle));
        groups = groups
          .map((group) =>
            match(group.id, providerName(group))
              ? group
              : {
                  ...group,
                  models: group.models.filter((model) => match(model.id, model.name)),
                },
          )
          .filter((group) => group.models.length);
      }
      const rank = (id: string) => (id === 'deepseek-account' ? 0 : id === 'deepseek-official' ? 1 : 2);
      return groups.slice().sort((left, right) => rank(left.id) - rank(right.id));
    }

    function badgeText(resolveText: unknown, text: string | Record<string, string>) {
      if (typeof resolveText === 'function') {
        try {
          const out = resolveText(text);
          if (typeof out === 'string' && out !== '') return out;
        } catch (error) {}
      }
      if (typeof text === 'string') return text;
      if (text && typeof text === 'object') return text.zh ?? text.en ?? Object.values(text)[0] ?? '';
      return '';
    }

    const NOOP = () => {};

    function createForeignSlots(ctx: Services) {
      const injected = (entry: SlotProps, sessionId: string) => {
        const inject = entry.inject ?? entry.options?.inject;
        if (typeof inject !== 'function') return {};
        const { hooks, keyedHooks, ...out } = inject(sessionId) || {};
        for (const name of Object.keys(hooks ?? {})) {
          out['use' + name.charAt(0).toUpperCase() + name.slice(1)] = observableHookOf(hooks[name]);
        }
        return out;
      };
      return {
        entries(key: string): SlotProps[] {
          try {
            const list = ctx.slots.entriesOfSlot(key);
            return Array.isArray(list) ? list : EMPTY;
          } catch (error) {
            return EMPTY;
          }
        },
        subscribe(key: string, fn: () => void) {
          try {
            return ctx.slots.subscribe(key, fn);
          } catch (error) {
            return NOOP;
          }
        },
        version(key: string) {
          try {
            return ctx.slots.getVersion(key);
          } catch (error) {
            return 0;
          }
        },
        props(entry: SlotProps, sessionId: string) {
          const props = injected(entry, sessionId);
          const ns = entry.locale ?? entry.options?.locale;
          if (ns && ctx.locale) props.t = ctx.locale.bind(ns);
          return props;
        },
      };
    }

    function useForeignSlotVersion(foreign: ReturnType<typeof createForeignSlots>, key: string) {
      return useSyncExternalStore(
        foreign ? (listener) => foreign.subscribe(key, listener) : () => NOOP,
        foreign ? () => foreign.version(key) : () => 0,
      );
    }

    class ForeignBoundary extends React.Component<BoundaryProps, { failed: boolean }> {
      constructor(props: BoundaryProps) {
        super(props);
        this.state = { failed: false };
      }
      static getDerivedStateFromError() {
        return { failed: true };
      }
      componentDidCatch(error: unknown) {
        console.error('[' + PLUGIN_ID + '] model menu contribution crashed', error);
      }
      render() {
        return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
      }
    }

    function standardPropsOf(base: SlotProps) {
      const out: SlotProps = {};
      for (const key of Object.keys(base)) {
        if (key === 'sessionId' || (key.startsWith('use') && typeof base[key] === 'function')) out[key] = base[key];
      }
      return out;
    }

    function ForeignEntry({
      foreign,
      entry,
      base,
      owner,
    }: {
      foreign: ReturnType<typeof createForeignSlots>;
      entry: SlotProps;
      base: SlotProps;
      owner: SlotProps;
    }) {
      const props = useMemo(() => foreign.props(entry, base.sessionId), [foreign, entry, base.sessionId]);
      return h(entry.component, { ...standardPropsOf(base), ...props, ...owner });
    }

    function renderForeign(
      foreign: ReturnType<typeof createForeignSlots>,
      entry: SlotProps,
      base: SlotProps,
      owner: SlotProps,
      fallback: React.ReactNode,
      index?: number,
    ) {
      const Component = entry && entry.component;
      if (typeof Component !== 'function' && !(Component && typeof Component === 'object')) return fallback ?? null;
      const options = entry.options || {};
      const key = options.id ?? options.key ?? 'entry-' + (index ?? 0);
      return h(ForeignBoundary, { key, fallback: fallback ?? null }, h(ForeignEntry, { foreign, entry, base, owner }));
    }

    let primitives: typeof import('@deepseek-ai/dsh-client-ui-primitives') | undefined;
    try {
      primitives = require('@deepseek-ai/dsh-client-ui-primitives');
    } catch {
      primitives = undefined;
    }

    function VendorLogo({ id, name }: Named) {
      const vendor = providerLogos.resolve(id, name);
      let glyph;
      if (vendor?.kind === 'deepseek' && primitives?.FishLogo) {
        glyph = h(primitives.FishLogo, { size: 21 });
      } else if (vendor?.src) {
        const maskImage = 'url(data:image/svg+xml;base64,' + vendor.src + ')';
        glyph = h('span', { className: 'dsc-vlogo-mask', style: { maskImage } });
      } else {
        glyph = providerLogos.initials(name || id);
      }
      return h('span', { className: 'dsc-vlogo', 'data-vendor': vendor?.kind ?? 'other', 'aria-hidden': true }, glyph);
    }

    const QUOTA_PREF = 'acp-bridge:sidebar-quota';

    function quotaPrefOn() {
      try {
        return window.localStorage.getItem(QUOTA_PREF) !== 'off';
      } catch (error) {
        return true;
      }
    }

    function SidebarQuota({
      main,
      models,
      account,
      t,
      lang,
    }: {
      main: Store<{ key: string }>;
      models: Models;
      account: Account;
      t: Translate;
      lang: string;
    }) {
      const [on, setOn] = useState(quotaPrefOn);
      useEffect(() => {
        const sync = () => setOn(quotaPrefOn());
        window.addEventListener(QUOTA_PREF, sync);
        return () => window.removeEventListener(QUOTA_PREF, sync);
      }, []);
      const binding = useSyncExternalStore<{ key: string }>(main.subscribe, main.getSnapshot);
      const state = useDirectory(models, on ? binding.key : undefined, binding);
      const provider = state?.routable ? state.current?.provider : undefined;
      const revision = useSyncExternalStore(account.subscribe, account.getSnapshot);
      const deepseek = provider === 'deepseek-account';
      const preference = useSyncExternalStore(subscribeCurrency, readCurrencyPref);
      const currency = displayCurrency(lang, preference);
      const accountLoad = account.load;
      const loadBalance = useMemo(() => accountLoad && (() => accountLoad(currency)), [accountLoad, currency]);
      const load = deepseek ? loadBalance : provider === 'zai-coding-cn' ? fetchQuota : undefined;
      if (!load) return null;
      return h(QuotaCard, {
        key: deepseek ? 'account-' + revision + currency : provider,
        usageUrl: deepseek ? account.usageUrl : QUOTA_USAGE_URL,
        load,
        refreshes: deepseek ? account.refreshes : null,
        deepseek,
        t,
        lang,
      });
    }

    function QuotaCard({
      load,
      refreshes,
      deepseek,
      usageUrl,
      t,
      lang,
    }: {
      load: Load;
      refreshes: Store<number> | null;
      deepseek: boolean;
      usageUrl?: string;
      t: Translate;
      lang: string;
    }) {
      const quota = useQuota(load);
      useEffect(() => refreshes?.subscribe(quota.refresh), [refreshes, quota.refresh]);
      const visible = quota.absent === null && (quota.snap !== null || quota.error !== null);
      if (!visible) return null;
      return h(QuotaButton, { quota, deepseek, usageUrl, t, lang, onRefresh: () => void quota.refresh(true) });
    }

    function quotaHint(quota: QuotaView, t: Translate, label: string) {
      const snap = quota.snap;
      if (quota.error || snap?.stale) return label + ' · ' + t('quota.stale');
      if (snap?.wallets === null) return t('quota.fxUnavailable');
      if (snap?.wallets?.length) {
        const lines = snap.wallets.map(wallet => t(wallet.label) + ' · ' + wallet.amount);
        if (snap.cachedRate) lines.push(t('quota.fxCached'));
        return lines.join(' / ');
      }
      for (const kind of ['weekly', 'fiveHour', 'tool']) {
        const used = uniqueUsage(snap?.windows ?? EMPTY, kind);
        if (used !== null) return t('quota.window.' + kind) + ' · ' + remaining(used, t);
      }
      return label;
    }

    function QuotaButton(props: Parameters<typeof QuotaPanel>[0]) {
      const { quota, deepseek } = props;
      const t = makeT(props.t, props.lang);
      const [open, setOpen] = useState(false);
      const anchorRef = useRef<HTMLButtonElement | null>(null);
      const onClose = useCallback(() => setOpen(false), []);
      const [thresholds, setThresholds] = useState(readThresholds);
      useEffect(() => {
        if (!deepseek) return;
        const sync = () => setThresholds(readThresholds());
        window.addEventListener(BALANCE_PREF, sync);
        return () => window.removeEventListener(BALANCE_PREF, sync);
      }, [deepseek]);
      const label = t(deepseek ? 'quota.deepseek' : 'quota.title');
      const stale = Boolean(quota.error || quota.snap?.stale);
      const balance = quota.snap?.balance;
      const tone = deepseek && !stale && balance !== undefined
        ? balance < thresholds.red ? 'error' : balance < thresholds.yellow ? 'warn' : 'ok'
        : undefined;
      const rows = stale ? EMPTY : quota.snap?.windows ?? EMPTY;
      const five = uniqueUsage(rows, 'fiveHour');
      const week = uniqueUsage(rows, 'weekly');
      const dual = five !== null && week !== null;
      const rings = quotaRings(five, week);
      const hint = dual ? t('quota.dual', { five, week }) : quotaHint(quota, t, label);
      const trigger = h('button', {
        ref: anchorRef,
        type: 'button',
        className: 'dsc-quota-trigger',
        title: primitives?.Tooltip ? undefined : hint,
        'aria-label': dual ? hint : label,
        'aria-expanded': open,
        'aria-haspopup': 'dialog',
        'data-dual': dual,
        'data-stale': stale,
        onClick: () => setOpen(value => !value),
      }, dual ? five + '%' : null, rings || h('span', { className: 'dsc-quota-mark', 'data-tone': tone, 'aria-hidden': true }));
      return h(React.Fragment, null,
        primitives?.Tooltip
          ? h(primitives.Tooltip, { label: hint, side: 'top', portal: true, disabled: open, children: trigger })
          : trigger,
        h(Popover, { open, anchorRef, onClose, label }, h(QuotaPanel, { ...props, t })),
      );
    }

    function TeamSwitch({
      useProjection,
      controls,
      owner,
    }: {
      useProjection(key: string): SlotProps;
      controls: SlotProps;
      owner: SlotProps;
    }) {
      if (!primitives) return null;
      const { selectTeamMode, requestDisableConfirmation, t } = controls;
      const mode = useProjection('agentTeam');
      const selection = useProjection('modelSelection');
      const [pending, setPending] = useState(false);
      if (mode === undefined) return null;
      const disabled = owner.locked || pending || selection === undefined;
      const select = async (enabled: boolean) => {
        if (disabled) return;
        if (!enabled && selection.lastUsed !== null) {
          owner.dismiss();
          requestDisableConfirmation();
          return;
        }
        setPending(true);
        try {
          const failure = await selectTeamMode(enabled);
          if (failure !== null) owner.reportFailure(t('mode.failed', { message: failure }));
        } catch (error) {
          owner.reportFailure(t('mode.failed', { message: error instanceof Error ? error.message : String(error) }));
        } finally {
          setPending(false);
        }
      };
      const label = t('command.title');
      const description = t('mode.description');
      return h(
        'div',
        { className: 'dsc-team-row' },
        h(
          'span',
          { className: 'dsc-team-label' },
          h('span', null, label),
          h(primitives.Tooltip, {
            label: description,
            side: 'top',
            delayMs: 300,
            maxWidth: 300,
            portal: true,
            openOnClick: true,
            children: h(
              primitives.Button,
              { variant: 'ghost', size: 'sm', className: 'dsc-team-info', 'aria-label': description },
              h(primitives.IconInfoOutlineRegular, { size: 11, ...{ 'aria-hidden': true } }),
            ),
          }),
        ),
        h(primitives.Switch, { className: 'dsc-team-switch', checked: mode.enabled, disabled, label, onChange: select }),
      );
    }

    function TeamOption({
      foreign,
      pane,
      base,
      owner,
      fallback,
    }: {
      foreign: ReturnType<typeof createForeignSlots>;
      pane: SlotProps;
      base: SlotProps;
      owner: SlotProps;
      fallback: React.ReactNode;
    }) {
      const { sessionId, useSession, useSessions, useProjection } = base;
      const addressedChild = useSession((snapshot: SlotProps) => snapshot.subagent !== null);
      const listedChild = useSessions((state: SlotProps) => state.byId[sessionId]?.origin === 'subagent');
      const controls = useMemo(() => foreign.props(pane, sessionId), [foreign, pane, sessionId]);
      if (addressedChild || listedChild) return null;
      if (
        typeof controls.selectTeamMode !== 'function' ||
        typeof controls.requestDisableConfirmation !== 'function' ||
        typeof controls.t !== 'function'
      )
        return fallback;
      return h(TeamSwitch, { useProjection, controls, owner });
    }

    function renderModelOption(
      foreign: ReturnType<typeof createForeignSlots>,
      entry: SlotProps,
      base: SlotProps,
      owner: SlotProps,
      index: number,
    ) {
      const fallback = renderForeign(foreign, entry, base, owner, null, index);
      if (entry.options?.id !== 'agent-team' || entry.locale !== 'agent-team') return fallback;
      const pane = foreign
        .entries('conversation.input.model.pane')
        .find((item) => item.options?.key === 'agent-team' && item.locale === 'agent-team');
      if (!pane || !primitives?.Switch || !primitives.Tooltip || !primitives.Button || !primitives.IconInfoOutlineRegular)
        return fallback;
      return h(
        ForeignBoundary,
        { key: 'agent-team:' + base.sessionId, fallback },
        h(TeamOption, { foreign, pane, base, owner, fallback }),
      );
    }

    function ModelSeat(props: SlotProps & { foreign: ReturnType<typeof createForeignSlots> }) {
      const { locked, available, seatFailed, directory, load, select, resolveText, t, foreign } = props;

      if (seatFailed) throw new Error('model directory unavailable - yielding seat to the built-in picker');
      const state = useSyncExternalStore<Directory>(
        directory ? (listener) => directory.subscribe(listener) : () => () => {},
        directory ? () => directory.getSnapshot() : () => EMPTY_DIRECTORY,
      );

      const [pane, setPane] = useState<{ key: string; title: string } | null>(null);
      useForeignSlotVersion(foreign, 'conversation.input.model.options');
      useForeignSlotVersion(foreign, 'conversation.input.model.pane');
      useForeignSlotVersion(foreign, 'conversation.input.model.label');
      const [open, setOpen] = useState(false);
      const [query, setQuery] = useState('');
      const [providerId, setProviderId] = useState<string | null>(null);
      const [errorText, setErrorText] = useState<string | null>(null);

      const [pendingEffort, setPendingEffort] = useState<number | null>(null);
      const pendingTimer = useRef<number | undefined>(undefined);

      const [switchToast, setSwitchToast] = useState<Toast | null>(null);
      const lastModelLabel = useRef<string | null>(null);
      const anchorRef = useRef<HTMLButtonElement | null>(null);

      const showError = (text: string) => {
        setErrorText(text);
      };
      const close = () => {
        setOpen(false);
        setQuery('');
        setPane(null);
      };

      const current = state.current;
      let currentModel;
      for (const group of state.groups) {
        const hit =
          current !== null
            ? group.models.find((model) => group.id === current.provider && model.id === current.model)
            : undefined;
        if (hit !== undefined) {
          currentModel = hit;
          break;
        }
      }
      const reasoning = currentModel ? currentModel.reasoning : undefined;
      const effectiveEffort = (current && current.reasoningEffort) || reasoning?.defaultEffort;
      const effortName =
        reasoning === undefined
          ? state.retainedEffort
          : effectiveEffort === undefined
            ? t('model.providerDefault')
            : (reasoning.efforts.find((level) => level.id === effectiveEffort)?.name ?? effectiveEffort);
      const providerName = (group: Group) => (group.id === 'deepseek-account' ? t('model.accountProvider') : group.name);
      const ordered = orderProviders(state.groups, query, providerName);
      const activeId = providerId ?? (current ? current.provider : null) ?? (ordered[0] ? ordered[0].id : null);
      const activeGroup = ordered.find((group) => group.id === activeId) ?? ordered[0] ?? null;
      const busy = state.pending !== null;
      const waiting = current === null && state.status === 'loading';
      const modelLabel = waiting ? t('model.loading') : currentModel ? currentModel.name : t('model.triggerEmpty');
      const triggerLabel = effortName ? modelLabel + ' · ' + effortName : modelLabel;
      const aria = effortName
        ? t('model.ariaEffort', { model: modelLabel, effort: effortName })
        : t('model.aria', { model: modelLabel });
      const effortPills =
        reasoning === undefined
          ? []
          : [
              ...(reasoning.defaultEffort === undefined
                ? [{ key: 'provider-default', effort: undefined, label: t('model.providerDefault') }]
                : []),
              ...reasoning.efforts.map((level) => ({ key: level.id, effort: level.id, label: level.name })),
            ];
      const totalModels = state.groups.reduce((sum, group) => sum + group.models.length, 0);
      const baseEffortIndex = Math.max(
        0,
        effortPills.findIndex((pill) => pill.effort === effectiveEffort),
      );
      const effIndex = pendingEffort ?? baseEffortIndex;
      const effNameShown = effortPills[effIndex] ? effortPills[effIndex].label : effortName;

      useEffect(() => {
        if (pendingEffort !== null && pendingEffort === baseEffortIndex) {
          clearTimeout(pendingTimer.current);
          setPendingEffort(null);
        }
      }, [pendingEffort, baseEffortIndex]);
      useEffect(() => {
        if (!open) {
          clearTimeout(pendingTimer.current);
          setPendingEffort(null);
          setErrorText(null);
        }
      }, [open]);

      const currentModelLabel = currentModel ? String(currentModel.name) : null;
      useEffect(() => {
        const previous = lastModelLabel.current;
        lastModelLabel.current = currentModelLabel;
        if (previous !== null && currentModelLabel !== null && previous !== currentModelLabel) {
          setSwitchToast({ key: Date.now(), text: t('model.switched', { from: previous, to: currentModelLabel }) });
        }
      }, [currentModelLabel, t]);

      const trigWidth = useRef<number | null>(null);
      const prevEffortName = useRef(effortName);
      useLayoutEffect(() => {
        const el = anchorRef.current;
        if (!el) return;
        const to = el.getBoundingClientRect().width;
        const from = trigWidth.current;
        trigWidth.current = to;
        const changed = prevEffortName.current !== effortName;
        prevEffortName.current = effortName;
        if (!changed || from === null || Math.abs(from - to) < 1) return;
        if (typeof el.animate !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        el.animate([{ width: from + 'px' }, { width: to + 'px' }], { duration: 180, easing: 'cubic-bezier(.22,.61,.36,1)' });
      });
      const dragTo = (index: number) => {
        clearTimeout(pendingTimer.current);
        setPendingEffort(index);
      };
      const commitEffort = (index: number) => {
        const pill = effortPills[index];
        if (!pill || !current) {
          setPendingEffort(null);
          return;
        }
        clearTimeout(pendingTimer.current);
        pendingTimer.current = setTimeout(() => setPendingEffort(null), 1500);
        chooseEffort(pill.effort);
      };

      if (!available || !directory) return null;

      const renderName = (group: Group, model: Model, placement: string, selected: boolean) => {
        const badge = model.badge
          ? h('span', { className: 'dsc-badge', 'data-tone': model.badge.tone }, badgeText(resolveText, model.badge.text))
          : null;
        const fallback = h(
          'span',
          { className: 'dsc-mrow-name', title: model.name },
          placement === 'trigger' ? badge : null,
          h('span', null, model.name),
          placement === 'trigger' ? null : badge,
        );

        const labelEntry = foreign ? foreign.entries('conversation.input.model.label')[0] : undefined;
        if (!labelEntry) return fallback;
        return renderForeign(
          foreign,
          labelEntry,
          props,
          { provider: { id: group.id, name: providerName(group) }, model, placement, selected },
          fallback,
        );
      };

      const submit = (selection: Selection, options?: { onFail(): void }) => {
        void Promise.resolve(select(selection)).then((result) => {
          if (result && result.ok === false) {
            const code = result.error ? result.error.code : '';
            const message = result.error ? code + ': ' + result.error.message : 'unknown';
            showError(code === 'session/writer-held' ? t('model.sessionInUse') : t('model.error', { message }));
            if (options && typeof options.onFail === 'function') options.onFail();
          } else if (result && result.ok) {
            setErrorText(null);
          }
        });
      };
      const chooseModel = (group: Group, model: Model) => {
        if (busy) return;

        if (current && current.provider === group.id && current.model === model.id) return;

        const target = group.models.find((m) => m.id === model.id);
        const supports = Boolean(
          target && target.reasoning && target.reasoning.efforts.some((l) => l.id === effectiveEffort),
        );
        const keepEffort = effectiveEffort === undefined || !supports ? {} : { reasoningEffort: effectiveEffort };
        submit({ provider: group.id, model: model.id, ...keepEffort });
      };
      const chooseEffort = (effort?: string) => {
        if (!current) return;

        if (effectiveEffort === effort) return;
        submit({
          provider: current.provider,
          model: current.model,
          ...(effort === undefined ? {} : { reasoningEffort: effort }),
        });
      };
      const retry = () => {
        if (load) load();
      };

      const menuControls = { locked: Boolean(locked) || busy, dismiss: close, reportFailure: showError };
      const openPane = (next: { key: string; title?: string }) => {
        if (next && typeof next.key === 'string') setPane({ key: next.key, title: String(next.title || '') });
      };
      function renderOptionRows() {
        if (!foreign) return null;
        const entries = foreign.entries('conversation.input.model.options');
        if (entries.length === 0) return null;
        const owner = { ...menuControls, openPane };
        return h(
          'div',
          { className: 'dsc-modelpop-options', role: 'group' },
          entries.map((entry, index) => renderModelOption(foreign, entry, props, owner, index)),
        );
      }
      function renderPaneView() {
        if (!pane) return null;
        const entry = foreign
          ? foreign.entries('conversation.input.model.pane').find((item) => item.options && item.options.key === pane.key)
          : undefined;
        return h(
          'div',
          { className: 'dsc-modelpop-detail', key: 'detail' },
          h(
            'div',
            { className: 'dsc-modelpop-detailhead' },
            h(
              'button',
              {
                type: 'button',
                className: 'dsc-back',
                'aria-label': t('model.back'),
                title: t('model.back'),
                onClick: () => setPane(null),
              },
              ICON.chevronLeft(),
            ),
            h('span', { className: 'dsc-modelpop-detailtitle' }, pane.title),
          ),
          entry
            ? renderForeign(foreign, entry, props, menuControls, null)
            : h('div', { className: 'dsc-modelpop-note' }, t('model.empty')),
        );
      }

      return h(
        'div',
        { className: 'dsc-modelseat' },
        switchToast
          ? h(SwitchToast, { key: switchToast.key, text: switchToast.text, onDone: () => setSwitchToast(null) })
          : null,
        h(
          'button',
          {
            ref: anchorRef,
            type: 'button',
            className: 'dsc-modeltrigger',
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-label': aria,
            'aria-busy': busy,
            title: triggerLabel,
            disabled: locked,
            onClick: () => {
              if (open) close();
              else {
                setOpen(true);
                retry();
              }
            },
          },
          h(
            'span',
            { key: 'label', className: 'dsc-mrow-name' },
            currentModel && current
              ? renderName(
                  activeGroup && activeGroup.id === current.provider
                    ? activeGroup
                    : { id: current.provider, name: current.provider, models: [] },
                  currentModel,
                  'trigger',
                  true,
                )
              : modelLabel,
          ),

          effortName ? h('span', { key: 'effort', className: 'dsc-modelseat-effort' }, effortName) : null,

          h('span', { key: 'glyph', className: 'dsc-trigger-glyph' }, busy ? todoGlyph('in_progress') : ICON.chevronDown()),
        ),
        h(
          Popover,

          { open, anchorRef, onClose: close, label: aria, wide: true, align: 'right' },
          h(
            'div',
            { className: 'dsc-modelpop', 'data-pane': pane ? pane.key : undefined },
            pane ? renderPaneView() : null,
            h('input', {
              className: 'dsc-modelsearch',
              type: 'search',
              value: query,
              placeholder: t('model.search'),
              'aria-label': t('model.search'),
              onChange: (event: React.ChangeEvent<HTMLInputElement>) => setQuery(event.currentTarget.value),
            }),

            h(
              'div',
              { className: 'dsc-modelpop-cols' },
              h(
                'div',
                { className: 'dsc-modelpop-side', role: 'listbox', 'aria-label': t('model.providers') },
                ordered.map((group) =>
                  h(
                    'button',
                    {
                      key: group.id,
                      type: 'button',
                      className: 'dsc-mrow',
                      role: 'option',
                      'aria-selected': activeGroup ? group.id === activeGroup.id : false,
                      'aria-disabled': busy ? 'true' : undefined,
                      onClick: () => {
                        if (busy) return;
                        setProviderId(group.id);
                      },
                      title: providerName(group) + ' · ' + t('model.count', { count: group.models.length }),
                      'aria-label': providerName(group),
                    },
                    h(VendorLogo, { id: group.id, name: providerName(group) }),
                  ),
                ),
              ),
              h(
                'div',
                { className: 'dsc-modelpop-main', role: 'radiogroup', 'aria-label': t('model.models') },

                state.status === 'loading' && totalModels === 0
                  ? h('div', { className: 'dsc-modelpop-note' }, t('model.listLoading'))
                  : null,
                state.error !== null
                  ? h(
                      'div',
                      { className: 'dsc-modelpop-error' },
                      h('span', null, t('model.error', { message: state.error })),
                      h('button', { type: 'button', className: 'dsc-effort-pill', onClick: retry }, t('model.retry')),
                    )
                  : null,
                state.failures.map((failure) =>
                  h(
                    'div',
                    { className: 'dsc-modelpop-note', key: failure.id },
                    (failure.id === 'deepseek-account' ? t('model.accountProvider') : failure.name) +
                      ' · ' +
                      failure.message,
                  ),
                ),
                activeGroup === null || (state.status === 'ready' && totalModels === 0)
                  ? h('div', { className: 'dsc-modelpop-note' }, t(query.trim() ? 'model.noMatch' : 'model.empty'))
                  : activeGroup.models.map((model) => {
                      const selected = current !== null && activeGroup.id === current.provider && model.id === current.model;
                      const pendingRow =
                        state.pending !== null &&
                        state.pending.provider === activeGroup.id &&
                        state.pending.model === model.id;
                      return h(
                        'button',
                        {
                          key: model.id,
                          type: 'button',
                          className: 'dsc-mrow',
                          role: 'radio',
                          'aria-checked': selected,
                          'aria-disabled': busy ? 'true' : undefined,
                          title: model.name,
                          onClick: () => chooseModel(activeGroup, model),
                        },
                        h('span', { className: 'dsc-mrow-copy' }, renderName(activeGroup, model, 'option', selected)),
                        h(
                          'span',
                          { className: 'dsc-mrow-check' },
                          pendingRow
                            ? h('span', { className: 'dsc-glyph dsc-glyph--spin' }, todoGlyph('in_progress'))
                            : selected
                              ? ICON.done()
                              : null,
                        ),
                      );
                    }),
              ),
            ),

            reasoning === undefined && currentModel
              ? null
              : effortPills.length > 0
                ? h(
                    'div',
                    { className: 'dsc-modelpop-foot' },
                    h(
                      'div',
                      { className: 'dsc-modelpop-efforthead' },
                      h('span', { className: 'dsc-modelpop-footlabel' }, t('model.effort')),
                      h('span', { className: 'dsc-modelpop-effortvalue' }, effNameShown ?? ''),
                    ),
                    effortPills.length > 1
                      ? h(EffortSlider, {
                          levels: effortPills,
                          valueIndex: effIndex,
                          onPreview: dragTo,
                          onCommit: commitEffort,
                          disabled: !current,
                          ariaLabel: t('model.effort'),
                          valueName: effNameShown,
                          highspeed: isHighspeedModel(currentModel),
                        })
                      : null,
                  )
                : null,
            renderOptionRows(),
            errorText ? h('div', { className: 'dsc-modelpop-error', role: 'alert' }, errorText) : null,
          ),
        ),
      );
    }

    function isHighspeedModel(model?: Model) {
      const name = model ? String(model.name || '') : '';
      return /glm/i.test(name) && /highspeed|flashx/i.test(name);
    }

    const EFFORT_BUBBLES = [
      { top: 4, size: 2, duration: 2.6, delay: -0.4 },
      { top: 14, size: 3, duration: 3.2, delay: -2.1 },
      { top: 8, size: 4, duration: 2.8, delay: -1.1 },
      { top: 18, size: 2, duration: 3.6, delay: -0.8 },
      { top: 3, size: 3, duration: 3, delay: -2.5 },
      { top: 12, size: 2, duration: 3.4, delay: -1.7 },
      { top: 6, size: 3, duration: 3.1, delay: -0.9 },
      { top: 17, size: 4, duration: 2.9, delay: -2.3 },
      { top: 10, size: 2, duration: 3.5, delay: -0.2 },
      { top: 2, size: 2, duration: 2.7, delay: -1.8 },
      { top: 15, size: 3, duration: 3.3, delay: -1.2 },
      { top: 7, size: 4, duration: 3.6, delay: -3.1 },
    ];

    const HIGHSPEED_BUBBLES = Array.from({ length: 32 }, (_, index) => ({
      ...EFFORT_BUBBLES[index % EFFORT_BUBBLES.length]!,
      duration: (8 + (index % 5)) / 10,
      delay: -index * 0.137,
    }));

    function EffortSlider({
      levels,
      valueIndex,
      onPreview,
      onCommit,
      disabled,
      ariaLabel,
      valueName,
      highspeed,
    }: {
      levels: { key: string }[];
      valueIndex: number;
      onPreview(index: number): void;
      onCommit(index: number): void;
      disabled: boolean;
      ariaLabel: string;
      valueName?: string;
      highspeed: boolean;
    }) {
      const frac = levels.length > 1 ? valueIndex / (levels.length - 1) : 0;
      const atMax = valueIndex === levels.length - 1;
      const off = disabled ?? false;
      const filled = !off;
      const commit = (event: React.SyntheticEvent<HTMLInputElement>) => {
        if (off) return;
        if (typeof onCommit === 'function') onCommit(Number(event.currentTarget.value));
      };
      const bubbles = highspeed ? HIGHSPEED_BUBBLES : EFFORT_BUBBLES;
      return h(
        'div',
        { className: 'dsc-slider', 'data-disabled': off ? 'true' : undefined },
        h(
          'div',
          { key: 'visual', className: 'dsc-slider-visual', 'aria-hidden': true },
          h(
            'div',
            { className: 'dsc-slider-track' },
            h(
              'div',
              {
                className: 'dsc-slider-fill',
                'data-max': filled && atMax ? 'true' : undefined,

                'data-highspeed': filled && highspeed ? 'true' : undefined,
                style: { width: 'calc(11px + (100% - 22px) * ' + frac + ')' },
              },
              filled && atMax
                ? h(
                    'div',
                    { className: 'dsc-slider-bubbles' },
                    bubbles.map((bubble, index) =>
                      h(
                        'span',
                        {
                          key: index,
                          className: 'dsc-slider-bubble',
                          style: {
                            top: Math.round(7 + bubble.top * (14 / 24)) + 'px',
                            height: Math.min(3, bubble.size) + 'px',
                            animationDuration: bubble.duration + 's',
                            animationDelay: bubble.delay + 's',
                          },
                        },
                        h('span', {
                          className: 'dsc-slider-dot',
                          style: { width: Math.min(3, bubble.size) + 'px', height: Math.min(3, bubble.size) + 'px' },
                        }),
                      ),
                    ),
                  )
                : null,
            ),
          ),
          h(
            'div',
            { className: 'dsc-slider-stops' },
            levels.map((level, index) =>
              h('span', {
                key: level.key,
                className: 'dsc-slider-stop',
                'data-filled': filled && index <= valueIndex ? 'true' : undefined,
              }),
            ),
          ),
          h('div', { className: 'dsc-slider-thumb', style: { left: 'calc((100% - 22px) * ' + frac + ')' } }),
        ),
        h('input', {
          className: 'dsc-slider-range',
          type: 'range',
          min: 0,
          max: Math.max(0, levels.length - 1),
          step: 1,
          value: valueIndex,
          'aria-label': ariaLabel,
          'aria-valuetext': valueName,
          disabled: off,
          onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
            if (typeof onPreview === 'function') onPreview(Number(event.currentTarget.value));
          },
          onPointerUp: commit,
          onKeyUp: commit,
        }),
      );
    }

    const PERMISSION_SLOT = 'conversation.input.permission';

    const PERMISSION_LOCALE = 'permission.access';

    const PERMISSION_TONE: Record<string, string> = {
      'danger-full-access': 'full',
      'workspace-write': 'write',
      'read-only': 'read',
      auto: 'auto',
    };

    function shadowedPermissionEntry(ctx: Services, self: React.ComponentType<SlotProps>) {
      const entries = ctx.slots.entries(PERMISSION_SLOT);
      if (!Array.isArray(entries)) throw new Error('slots.entries returned a non-array for ' + PERMISSION_SLOT);
      let best = null;
      for (const entry of entries) {
        if (!entry || entry.component === self || typeof entry.component !== 'function') continue;
        if (!best || (entry.options?.priority ?? 0) < (best.options?.priority ?? 0)) best = entry;
      }
      return best;
    }

    const permissionFaceCache: {
      entry: SlotProps | null;
      sessionId: string | null;
      rest: SlotProps | null;
      catalog?: Store<unknown>;
    } = { entry: null, sessionId: null, rest: null, catalog: undefined };
    const permissionHookCache = typeof WeakMap === 'function' ? new WeakMap() : null;

    function permissionFace(entry: SlotProps, sessionId: string) {
      if (permissionFaceCache.entry !== entry || permissionFaceCache.sessionId !== sessionId) {
        const inject = typeof entry.inject === 'function' ? entry.inject : entry.options?.inject;
        const face = typeof inject === 'function' ? (inject(sessionId) ?? {}) : {};
        const { hooks, ...rest } = face;
        permissionFaceCache.entry = entry;
        permissionFaceCache.sessionId = sessionId;
        permissionFaceCache.rest = rest;
        permissionFaceCache.catalog = hooks?.permissionCatalog;
      }
      return permissionFaceCache;
    }

    function observableHookOf(store: Store<unknown>) {
      let hook = permissionHookCache?.get(store);
      if (!hook) {
        const subscribe = (listener: () => void) => store.subscribe(listener);
        hook = (selector: ((state: unknown) => unknown) | undefined) =>
          React.useSyncExternalStore(subscribe, () =>
            typeof selector === 'function' ? selector(store.getSnapshot()) : store.getSnapshot(),
          );
        permissionHookCache?.set(store, hook);
      }
      return hook;
    }

    function renderPermissionSeat(props: SlotProps, ctx: Services, self: React.ComponentType<SlotProps>) {
      const entry = shadowedPermissionEntry(ctx, self);
      if (!entry) return null;
      const selection = typeof props.useProjection === 'function' ? props.useProjection('permissions') : undefined;
      const mode = selection?.currentValue;
      const face = permissionFace(entry, props.sessionId);
      const extra = face.catalog ? { usePermissionCatalog: observableHookOf(face.catalog) } : {};
      return h(
        'div',
        { className: 'dsc-perm', 'data-dsc-perm': PERMISSION_TONE[mode] ?? 'default' },
        h(entry.component, { ...props, ...face.rest, ...extra }),
      );
    }

    return {
      inject: ['slots', 'sessions', 'uiWorkspace', 'locale'],
      apply(ctx: Services) {
        const services: { remote?: SlotProps; sidebarRight?: SlotProps } = {};
        ctx.inject(['remote'], (scope) => {
          services.remote = scope.remote;
          return () => {
            services.remote = undefined;
          };
        });
        ctx.inject(['sidebarRight'], (scope) => {
          services.sidebarRight = scope.sidebarRight;
          return () => {
            services.sidebarRight = undefined;
          };
        });
        let lang = 'en';
        try {
          const active = ctx.locale?.getLocale?.()?.active ?? ctx.locale?.getSnapshot?.()?.active;
          if (typeof active === 'string') lang = active.toLowerCase().startsWith('zh') ? 'zh' : 'en';
        } catch (error) {
          lang = 'en';
        }

        const currentLang = () => {
          try {
            const active = ctx.locale?.getLocale?.()?.active ?? ctx.locale?.getSnapshot?.()?.active;
            if (typeof active === 'string') return active.toLowerCase().startsWith('zh') ? 'zh' : 'en';
          } catch (error) {}
          return lang;
        };
        ctx.effect(() => ctx.locale.register(NS, DICTS), PLUGIN_ID + ': dictionaries');
        const t = ctx.locale.bind(NS);

        for (const stale of document.head.querySelectorAll('style[data-plugin="' + PLUGIN_ID + '"]')) stale.remove();
        const style = document.createElement('style');
        style.textContent = CSS;
        style.setAttribute('data-plugin', PLUGIN_ID);
        document.head.appendChild(style);
        ctx.effect(() => () => style.remove(), PLUGIN_ID + ': styles');

        const actions = {
          useModelCatalog: (sessionId: string) => useDirectory(ctx.get('modelDirectories'), sessionId)?.groups ?? EMPTY,

          openSession(address: SessionAddress) {
            const sidebar = services.sidebarRight;
            if (
              address &&
              typeof address === 'object' &&
              address.mode !== 'external' &&
              sidebar &&
              typeof sidebar.openResource === 'function'
            ) {
              try {
                const query = new URLSearchParams({ parent: address.parentSessionId, mode: address.mode });
                const resource =
                  'dsh-resource://subagentchat/session/' + encodeURIComponent(address.childSessionId) + '?' + query;
                sidebar.openResource(resource, { kind: 'subagentchat', preferNewPane: true });
                return { ok: true, aside: true };
              } catch (error) {
                console.warn('[' + PLUGIN_ID + '] right-sidebar open failed, falling back to the main column', error);
              }
            }
            try {
              ctx.uiWorkspace.openSession(address);
              return { ok: true, aside: false };
            } catch (error) {
              console.error('[' + PLUGIN_ID + '] openSession failed', error);
              return { ok: false, error };
            }
          },

          async stopSubagent(parentSessionId: string, childId: string) {
            const subagents = services.remote?.subagents;
            if (!subagents) return { ok: false };
            if (typeof subagents.interruptByUser === 'function') return subagents.interruptByUser(childId);
            if (typeof subagents.interruptByParent === 'function')
              return subagents.interruptByParent(childId, parentSessionId, 'continuable');
            return { ok: false };
          },
          refreshProjections(targetSessionId: string) {
            try {
              ctx.sessions.refreshProjections(targetSessionId);
            } catch (error) {}
          },
        };

        const jobsHolder = { current: undefined };
        const jobsWatch = createRevisionSource();
        const entryProps = (props: SlotProps) => ({ ...props, jobs: jobsHolder, jobsWatch, actions, lang, t });
        ctx.slots.inject(SLOT, () => {
          const { slots } = ctx;
          const row = (props: SlotProps, timeline?: React.ReactNode) => {
            const status = entryProps(props);
            return h(
              'div',
              { className: 'dsc-row', 'data-dsc-row': '', key: props.sessionId },
              h(StatusBoundary, { fallbackProps: status }, h(StatusDock, status)),
              timeline,
            );
          };
          let source: SlotProps | undefined;
          let release: (() => void) | undefined;
          let combined: ((props: SlotProps) => React.ReactNode) | undefined;
          const subscribe = (notify: () => void) => slots.subscribe(SLOT, notify);
          const merged = () => !!combined && slots.entriesOfSlot(SLOT).some(entry => entry.component === combined);
          const todo = slots.register({ name: SLOT, id: TODO_ID, priority: TODO_PRIORITY, order: 0, locale: NS }, (props) =>
            useSyncExternalStore(subscribe, merged) ? null : row(props),
          );
          const sync = () => {
            const entries = slots.entries(SLOT).filter(entry => entry.options.id === 'timeline' && entry.component !== combined);
            const next = entries.length === 1 && entries[0]?.locale === 'timeline' && entries[0].store &&
              typeof entries[0].inject === 'function' && typeof entries[0].component === 'function' &&
              (entries[0].options.priority ?? 0) === 0 ? entries[0] : undefined;
            if (next === source) return;
            release?.();
            source = next;
            release = undefined;
            combined = undefined;
            if (!next) return;
            combined = (props: SlotProps) => row(props, h(next.component, props));
            release = slots.register({
              name: SLOT, id: 'timeline', priority: -1, order: 0,
              store: next.store, inject: next.inject, locale: next.locale,
            }, combined);
          };
          const unsubscribe = slots.subscribe(SLOT, sync);
          sync();
          return () => {
            unsubscribe();
            release?.();
            todo();
          };
        });
        ctx.inject(['jobs'], (scope) => {
          jobsHolder.current = scope.jobs;
          jobsWatch.bump();
          return () => {
            jobsHolder.current = undefined;
            jobsWatch.bump();
          };
        });

        ctx.slots.inject('tool.call.toolview', () => {
          for (const key of agentTools) {
            ctx.slots.register({ name: 'tool.call.toolview', key, priority: -1, locale: NS }, (props) =>
              h(SubagentToolRow, { ...props, sessionId: props.sessionId, phase: props.phase, block: props.block, toolName: key, lang: currentLang() }),
            );
          }
        });

        ctx.slots.inject('conversation.chat.node', () => {
          ctx.slots.register({ name: 'conversation.chat.node', key: 'turn-trigger', priority: -1, locale: NS }, (props) =>
            h(TriggerNode, { ...props, lang }),
          );
        });

        ctx.slots.inject(PERMISSION_SLOT, () => {
          const PermissionSeat = (props: SlotProps) => renderPermissionSeat(props, ctx, PermissionSeat);
          try {
            return ctx.slots.register(
              { name: PERMISSION_SLOT, priority: -2, order: 0, locale: PERMISSION_LOCALE },
              PermissionSeat,
            );
          } catch (error) {
            console.error('[' + PLUGIN_ID + '] permission seat registration failed', error);
            return undefined;
          }
        });
        const account = {
          ...createRevisionSource(),
          refreshes: createRevisionSource(),
          load: undefined as Account['load'],
          usageUrl: undefined as string | undefined,
        };
        ctx.inject(['accountUi', 'remote', 'remote.account'], (scope) => {
          const update = (state?: AccountState, reset?: boolean) => {
            const signedIn = state?.view?.status === 'credential-stored' && !state.failed;
            const link = signedIn ? state?.view?.links?.usageUrl : undefined;
            const usageUrl = typeof link === 'string' && link.startsWith('https://') ? link : undefined;
            if (!reset && signedIn === Boolean(account.load) && usageUrl === account.usageUrl) return;
            account.usageUrl = usageUrl;
            account.load = signedIn ? currency => fetchBalance(scope, currency) : undefined;
            account.bump();
          };
          scope.on('account-ui/change', update);
          scope.on('account-ui/refresh', () => account.refreshes.bump());
          update(scope.accountUi?.getSnapshot(), true);
          return () => update(undefined, true);
        });
        ctx.inject(['modelDirectories', 'uiSession'], (scope) => {
          const main = scope.uiSession.adapter.current;
          const models = scope.modelDirectories;
          scope.slots.inject('sidebar.footer.action', () =>
            scope.slots.register(
              { name: 'sidebar.footer.action', id: 'acp-bridge-sidebar-quota', locale: NS },
              (props: { wide: boolean; t: Translate }) =>
                props.wide ? h(SidebarQuota, { ...props, account, main, models, lang: currentLang() }) : null,
            ),
          );
        });
        ctx.inject(['modelDirectories'], (scope) => {
          const models = scope.modelDirectories;
          const foreign = createForeignSlots(ctx);

          const PICKER_PREF = 'acp-bridge:model-picker';
          const nativePicker = () => {
            try {
              return window.localStorage.getItem(PICKER_PREF) === 'native';
            } catch {
              return false;
            }
          };
          let dispose: (() => void) | null = null;
          const install = () => {
            if (dispose !== null) return;
            try {
              dispose = ctx.slots.inject('conversation.input.model', () =>
                ctx.slots.register(
                  {
                    name: 'conversation.input.model',

                    priority: -2,
                    order: 0,
                    locale: NS,
                    inject: (sessionId: string) => {
                      let directory;
                      let seatAvailable = false;
                      let seatFailed = false;
                      try {
                        directory = models.directoryFor(sessionId);
                        const address = ctx.sessions.subagentAddress(sessionId);
                        seatAvailable =
                          address === undefined ||
                          (address?.mode === 'continuable' &&
                            typeof services.remote?.subagents?.selectModelByUser === 'function');
                      } catch (injectError) {
                        directory = undefined;
                        seatAvailable = true;
                        seatFailed = true;
                      }
                      return {
                        available: seatAvailable,
                        seatFailed,
                        directory: seatAvailable && !seatFailed ? directory.store : undefined,
                        load: () => {
                          if (seatAvailable && directory) directory.load().catch(() => {});
                        },
                        resolveText: (text: string | Record<string, string>) =>
                          badgeText(
                            ctx.locale && typeof ctx.locale.resolveText === 'function' ? ctx.locale.resolveText : undefined,
                            text,
                          ),
                        select: (selection: Selection) =>
                          seatAvailable && directory ? directory.select(selection) : Promise.resolve(undefined),
                      };
                    },
                  },

                  (props) => h(ModelSeat, { ...props, foreign }),
                ),
              );
            } catch (error) {
              console.error('[' + PLUGIN_ID + '] model seat registration failed', error);
            }
          };
          const uninstall = () => {
            if (dispose === null) return;
            try {
              dispose();
            } catch (error) {
              console.error('[' + PLUGIN_ID + '] model seat teardown failed', error);
            }
            dispose = null;
          };
          const sync = () => {
            if (nativePicker()) uninstall();
            else install();
          };
          window.addEventListener('acp-bridge:model-picker', sync);
          sync();
          return () => {
            window.removeEventListener('acp-bridge:model-picker', sync);
            uninstall();
          };
        });
      },
    };
  },
};
