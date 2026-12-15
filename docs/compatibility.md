# Compatibility

Single source of truth for the host and client contracts of dsh-chord. Keep it minimal: decisions and declared limitations only, with evidence pointers into the dsh source tree.

## Supported dsh

- Develop and test against the current DSH release only, pinned to `0.3.0-rc.2`. `pnpm check:host` installs the packed plugin with that release and verifies loading, rejection, recovery, types and tests. `engines.dsh` and DSH peers admit `>=0.3.0-rc.2 <0.4.0-0`. DSH includes later 0.3.x prereleases, which are unverified until the pin advances. npm may reject a peer prerelease on a different patch, such as `0.3.1-rc.1`, even if DSH accepts it.
- 只维护当前 DSH 版本，开发和测试锁定 `0.3.0-rc.2`。`pnpm check:host` 安装打包产物并验证加载、拒绝、恢复、类型和测试。后续 0.3.x（含预发布版）允许尝试加载，升级测试基线前不保证兼容。跨补丁预发布版（如 `0.3.1-rc.1`）即使通过 DSH 检查，也可能被 npm 的 peer 依赖检查拒绝。
- Without an explicit DSH exemption, `app-boot/src/profile.ts` skips an incompatible bundle before import. DSH reports an update recommendation and preserves the profile. The plugin cannot display its own notification before loading. On an admitted host, missing required methods stop the affected component before registration. The backend logs an update warning. The UI uses the host notification service when available and logs to the console. Method checks cannot detect all behavioral changes. When a required service is entirely absent, Cordis keeps the component inactive before its checks run.
- 未设置 DSH 版本豁免时，超出范围的插件会在导入前被跳过，宿主报告更新建议并保留配置，插件自身无法弹窗。版本范围内若关键接口缺失，对应模块会在注册前停止。后端在日志中提示更新，界面端使用可用的宿主通知服务并写入控制台。接口检查无法识别所有行为变化。若整个必需服务缺失，Cordis 会让对应模块保持未激活，模块自身的检查不会运行。

## Client slot contracts

- With `conversation.approval.detail` available, Chord renders its own native requests in `conversation.composer` with DSH buttons and `PendingApproval.answer`. Only while a Chord pill is present, the composer seat restores the mounted editor via the overlay fallback in `ui-renderer/src/client/scoped-slots.tsx`. Other requests keep the host UI. See `packages/client/ui-approval/src/client/contract/slots.ts`. The optional `permissionPresets` service selects the sandbox. Auto review uses DSH tools and never inherits the underlying full-access sandbox.
- 宿主提供审批详情插槽时，协奏曲在输入区以长胶囊显示自己的原生请求，使用 DSH 按钮和原生审批回调。胶囊出现时保留原有输入框和草稿，其他请求沿用宿主界面。会话权限服务不可用时使用只读沙箱。自动审查通过 DSH 工具执行，不继承底层完全权限。

- `conversation.input.model` children (`.label` single, `.options` list, `.pane` keyed) are owned by `@deepseek-ai/dsh-client-ui-model-selection` (see its `src/client/index.ts` and `slots.ts`). This package projects foreign registrations into its own popover and never redeclares those children: `SlotCore.register` throws on a second declaration (`scoped-slots.tsx`).
- The bridge and appearance page `dsh-chord` registers `settings.section` and a monochrome `settings.section.icon` using `currentColor` from a slots-only scope (see `packages/client/ui-settings/src/client/contract/slots.ts`). `configForms` is bound lazily inside `apply` via `ctx.inject`, because boot-time churn of that service tears down any scope forked on it and the registrations are never re-run. Use the wide `sidebar.footer.action` slot and native Tooltip. Align the ring beside settings only when it is the sole nonempty footer action. Ignore empty `data-slot-item` wrappers left by null entries in `ui-renderer/src/client/scoped-slots.tsx`. The lower corner and ring inset rely on the expanded AppFrame sidebar column containing `[data-slot="sidebar"]` immediately before the center column. Skip drawer and collapsed layouts. The dialog portals to the body. DeepSeek usage links come from `accountUi.getSnapshot().view.links.usageUrl`.
- The enhanced picker renders the native `agent-team` option as an inline switch using the pane callbacks and locale from `ui-agent-team/src/client/mount.ts`. Follow `TeamModeToggle.tsx` for root visibility, locks and disable confirmation. Fall back to the native row when the pane is unavailable. Bind injected props for the mounted row and current session only. Return the disposer from `webServer.register` to Cordis on the agents route. The host keeps the route until disposal (`packages/host/webserver/src/index.ts`).
- 桥接与外观共用 `dsh-chord`，设置侧栏的单色双拱图标跟随文字颜色。表单编辑并发上限、空闲回收和工作流。增强选择器将团队协作显示为行内开关，沿用宿主的可见性、锁定和关闭确认逻辑。缺少面板时回退到原生入口。注入参数只在当前组件和会话有效。卸载时注销提供方查询路由，避免重复注册。
- The config form namespace equals the loader entry id from `cordis.patch.yml`: `dsh-chord`. `configForms.get` with a wrong namespace renders the unavailable state forever (`dsh-client-ui-settings/src/client/config-form.ts`).
- A bundled part's `apply` return is forwarded as a cordis effect body (`return feature.apply(scope)` in `client/index.ts`): returning a plain object throws `Invalid effect` inside cordis (`fiber.ts` `_execute`), fails the fiber logger-only, and disposes every registration of that part. Parts return a disposer function or nothing.
- Model selection uses the host directory. A continuable child can switch models only when the host exposes `subagents.selectModelByUser`. See `packages/client/ui-model-selection/src/client/service.ts`.
- 模型选择由宿主目录处理。仅在宿主支持时允许可继续对话的子代理切换模型，一次性子代理不显示选择器。

- Follow the main session (`uiSession.adapter.current` in `ui-session`) and its routable `modelDirectories.directoryFor(id).store` selection. Only `deepseek-account` uses `remote.account.getBalance(accountUi.clientMetadata(locale))` while signed in. Reset on `account-ui/change` and refresh with `account-ui/refresh` (see `ui-settings-account` and `ui-account-notifications`). Only `zai-coding-cn` uses the GLM route.
- 侧栏展开时，底部圆环与头像并排。忽略未渲染内容的空插槽，存在其他有内容的底部操作时保留原生布局。圆角和圆环内缩仅适用于展开且紧邻主栏的侧栏，抽屉和折叠模式除外。悬停使用宿主提示，点击展开明细。DeepSeek 管理用量链接来自宿主账号。圆环跟随主会话模型目录中的有效选择。仅 `deepseek-account` 读取 DSH 登录账号余额，账号切换或退出时清空，设置页刷新时同步更新。仅 `zai-coding-cn` 使用 GLM 额度接口。

## Vendored provenance

- dsh-zui 0.7.2 base `3f9df3de4ea5f4b289b9116258e0f198613665d6`, reviewed through [0.8.3](https://github.com/DanMo661/DSH-Zui/commit/f6f33e5db3361ffac08b739b4abe61e78151a0b1). Adopted partial completion counts and quota rings. Show rings only for unambiguous, known windows. Paired rings show usage (outer and number for 5 hours, inner for the week). Single rings show remaining quota. Keep every row in the dialog.
- Zui 从 0.7.2 对照至 0.8.3，采用部分完成计数和额度双环。仅为数值已知且同类唯一的窗口绘制圆环。双环显示已用比例，外环和数字对应 5 小时，内环对应每周。单环显示剩余比例。弹窗保留全部明细。

- The TypeScript port of the 0.8.3 status capsules uses the `todo` entry in `conversation.input.dock`. Cards use `tool.call.toolview` for `subagent`, `subagent_fork`, `subagent_codex`, `subagent_claude_code`, `subagent_chord`, legacy `subagent_acp` and `subagent_agy_ui`. Foreground results are final. Activation receipts follow the child session via its ID or the parent catalog. Notifications use `conversation.chat.node` with `turn-trigger`.
- 0.8.3 状态胶囊的 TypeScript 移植版使用 `conversation.input.dock` 的 `todo` 入口。卡片通过 `tool.call.toolview` 接入上述工具。前台结果直接确定状态，后台回执按子会话 ID 或父会话目录关联真实进度。通知使用 `conversation.chat.node` 的 `turn-trigger` 入口。

- The picker preserves the host `FishLogo` aspect ratio. Other icons are local monochrome masks from `@lobehub/icons-static-svg`, Simple Icons (Xiaomi) and a custom wave-shaped S for Splash. Codex uses OpenAI, Antigravity uses Gemini, Zhipu uses Z.ai, MiMo uses Xiaomi and xAI uses Grok. Unknown providers use initials.
- 模型选择器保留宿主 `FishLogo` 的原始宽高比。其余图标使用本地单色蒙版，来源为 `@lobehub/icons-static-svg`、Simple Icons（小米）及为 Splash 自制的浪纹 S 图标。Codex 使用 OpenAI，Antigravity 使用 Gemini，智谱使用 Z.ai，MiMo 使用小米，xAI 使用 Grok。未知提供方显示名称缩写。

## Local providers

- Antigravity uses `agy acp --stdio`. Chord uses DSH spawn for UI delegation and workflow roles. The workflow editor subscribes to the current session model directory. The host requires listProviders, listModels, resolveModelInfo and resolveCallConfig. The isolated dsh-skill-filesystem provider serves the packaged skills.
- 工作流与界面委派使用 DSH 原生 spawn。编辑器订阅当前会话的模型目录，宿主检查提供方、模型列表、模型信息和调用配置接口。独立的 dsh-skill-filesystem 提供方加载随包技能。
- Codex uses `codex app-server` over stdio. The adapter requires `model/list`, `thread/start` with confirmed ephemeral mode, `turn/start` and `turn/interrupt`. Idle threads are bounded by pool size and released on agent disposal. Opt-in persistence also requires `thread/resume` and `thread/turns/list`. Tested with CLI 0.178.0-alpha.5. DSH's one-shot Codex subagent is independent.
- ACP 仅保留 Antigravity。Codex 默认要求确认临时线程模式，空闲线程数受并发上限约束，智能体释放时关闭。显式开启持久化才使用独立线程映射和原生恢复接口。官方一次性 Codex 子智能体独立运行。

- For model switching, `compaction-basic` requires `context.contextWindow`. Match `model/list` IDs to `codex debug models`, honor `config/read` context overrides, the model maximum, effective percentage and Chord cap. Keep unavailable capacity unknown. Codex reports `TIMEOUT` without automatic replay and `CONTEXT_WINDOW_EXCEEDED` for native overflow. Auxiliary requests such as Auto review omit editing instructions.
- 切换模型时，DSH 压缩模块要求目标模型提供上下文容量。按 ID 匹配 Codex 原始目录，结合配置覆盖、模型上限、有效比例和插件上限计算。缺少数据时不猜测。Codex 超时返回 `TIMEOUT` 且不自动重试，原生上下文溢出返回 `CONTEXT_WINDOW_EXCEEDED`。自动审查等辅助请求不附加编辑指令。

## ACP runtime

- Only the agy driver opens local trajectory databases. Resume repairs inspect the suffix under a single transaction. History import targets a newly created session after closing it.
- 只有 agy 驱动访问本地轨迹数据库。恢复时在同一事务中检查并修复尾部。历史导入只针对刚创建后关闭的会话。
- Each backend owns a transport, catalog and refresh timer. All inference paths share the configured semaphore. A suspended MCP tool call releases its permit before the host runs the tool.
- Queued requests have a separate limit and deadline at each semaphore. Aborts remove only the waiting caller. ACP prompts default to 30 minutes including tool waits. Set `requestTimeoutMs` to 0 to keep the previous behavior.
- 每个信号量分别限制排队人数与等待时间，取消只移除对应请求。ACP 提示请求默认 30 分钟，包含等待工具的时间，设 `requestTimeoutMs` 为 0 可恢复旧行为。
- The menu returns cached entries immediately or waits up to 250 ms for a cold catalog. Fresh entries expire after five minutes. Failed probes retry after 15 seconds with exponential backoff capped at five minutes. Transport failures preserve cached entries. An explicit empty catalog clears models and tier.
- Model selection merges legacy `models` with grouped or flat `configOptions`. A shared ID uses `session/set_model`. Selector-only IDs use `session/set_config_option`. For duplicate effort spellings, `x[high]` owns the High choice and `x-high` stays selectable.
- `config_option_update` refreshes session controls even between prompts. Image input follows the ACP handshake. See the host's `packages/acp/acp/src/session.ts` and `index.ts`. Changed catalogs notify `llm/models-updated` consumed by `packages/client/ui-model-selection/src/client/service.ts`.
- Temporary requests (`purpose: ephemeral`) use a separate session. ACP provides no rollback for side prompts. Forks cannot resume a parent with a different DSH session ID. Prompt timeout and abort send one cancellation before close.
- 临时请求使用独立会话，避免无法回滚的内容进入主对话。分支不复用标注了其他 DSH 会话 ID 的父会话。超时或中断时，关闭前仅发送一次取消请求。

## Verification gates

- `pnpm check` runs the source audit, typecheck, build, tests and package inspection locally. `test/ui.test.ts` mounts the minified package against stubbed slots and primitives and builds an instrumented variant in memory for internal assertions.
- 本地执行 `pnpm check` 完成源码扫描、类型检查、构建、测试和包内容检查。桌面安装后重新启用插件并刷新界面，检查设置、模型菜单与侧栏额度。
- Live: `scripts/install-local.ts` plus a bundle toggle, then a GUI pass over settings, model popover and sidebar quota.

## Timeline

- When the sole default-priority `timeline` dock entry exposes the native locale, store and injection, the bridge shadows it and renders its original TaskDock alongside Todo and activity. The renderer resolves the shared store per session. Slot changes restore the standalone row on unload or conflicts. See `packages/experimental/timeline/src/client/{index.ts,TaskDock.tsx}` and `ui-renderer/src/client/registry.ts`.
- 仅在默认优先级的 `timeline` 入口唯一且具备原生语言、状态和注入接口时合并。任务树与待办、活动胶囊共用一行，进度、侧栏和草稿删除沿用原组件。卸载或入口冲突时恢复独立布局。
