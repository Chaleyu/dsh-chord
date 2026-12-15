# 高级配置 / Advanced configuration

在 DSH 配置中编辑已有的 `dsh-chord` 条目。日常设置只需在「设置 → 协奏曲」调整 `poolSize`、`idleMinutes` 和 `workflow`。变更挂载列表或额度路由后重新启用插件。

Edit the existing `dsh-chord` entry in the DSH profile. **Settings → DSH Chord** exposes `poolSize`, `idleMinutes` and `workflow`. Re-enable the plugin after changing provider registrations or the quota route.

```yaml
id: dsh-chord
name: dsh-chord
config:
  codexEnabled: true
  poolSize: 2
  idleMinutes: 60
  quotaApiKeyRef: ZAI_CODING_CN_API_KEY
```

## 后端与资源 / Backends and resources

| 字段 / Field | 默认值 / Default | 用途 / Purpose |
| --- | --- | --- |
| `codexEnabled` | true | 启用原生 Codex 主模型。 / Enable native Codex. |
| `codexPath` | `''` | Codex CLI 可执行文件路径，留空依次检查 CODEX_PATH、PATH、macOS 应用。 / Optional path to the codex executable. |
| `poolSize` | 2 | 共享并发数，1–8。 / Shared concurrency, 1–8. |
| `idleMinutes` | 60 | 空闲回收分钟数，0 表示常驻。 / Idle timeout in minutes, 0 keeps workers warm. |
| `providerId` | `agy-acp` | Antigravity 路由。 / Antigravity route. |
| `providerName` | `Antigravity (AGY ACP)` | 路由显示名。 / Provider display name. |
| `agyPath` | `''` | 留空自动定位 agy。 / Locate agy automatically when empty. |
| `workingDirectory` | `''` | 留空时 Codex 优先使用 DSH 会话目录，无目录则使用临时目录。 / Codex uses the session directory when available, then the OS temp directory. |
| `defaultModel` | `''` | 辅助调用默认模型，留空由目录决定。 / Auxiliary model, defaults to the catalog choice. |
| `defaultEffort` | `medium` | 推理档位 / Reasoning level — `low`, `medium`, `high`, `xhigh`. |
| `proxy` | `''` | 子进程代理，留空时 agy 直连。 / Child process proxy. Empty means direct access for agy. |
| `batchWindowMs` | 25 | MCP 工具合批窗口。 / MCP batch interval in ms. |
| `startupTimeoutMs` | 30000 | ACP 启动超时。 / ACP startup timeout in ms. |
| `queueLimit` | 128 | 共享队列和各会话队列分别计数，范围 0–4096，0 表示忙时立即拒绝。 / Waiting requests per shared or per-session queue, 0–4096. Zero rejects when busy. |
| `queueTimeoutMs` | 120000 | 每次排队的等待上限，1–3600000 毫秒。 / Wait limit per queue in ms, 1–3600000. |
| `requestTimeoutMs` | 1800000 | ACP 提示和 Codex 请求默认 30 分钟。设为 0 时，执行中的请求由宿主取消，Codex 等待 DSH 工具结果仍限 30 分钟。 / ACP prompts and Codex requests default to 30 minutes. At 0, the host controls active requests. Codex still waits up to 30 minutes for each DSH tool result. |
| `maxToolOutputBytes` | 0 | 工具输出上限，0 不限。 / Tool output limit in bytes, 0 is unlimited. |
| `maxContextWindow` | 500000 | 限制向 DSH 报告的有效上下文容量，0 不额外限制。 / Cap the effective window reported to DSH. Set 0 for no extra cap. |
| `resumeSessions` | `true` | 恢复 Antigravity 会话并复用 Codex 线程。 / Resume Antigravity sessions and reuse Codex threads. |
| `codexPersistThreads` | `false` | 将新对话保存到 Codex 本地历史，需开启 `resumeSessions`。 / Save new threads in Codex local history. Requires `resumeSessions`. |

## Codex 主模型 / Native Codex

默认路由 `codex-native` 使用本机 Codex 登录信息。主会话和各子会话使用独立的内存线程，不会在 Codex 桌面历史中新增对话。DSH 仍保存会话。最多保留 `poolSize` 个空闲线程，按 `idleMinutes` 回收。重启、回收、改写历史或更换模型、目录、权限、系统指令或工具后，会从 DSH 当前历史重建上下文，必要时重新转述图片。

如需恢复原来的跨进程原生线程，设置 `codexPersistThreads: true` 并重新启用插件。Chord 在 `~/.dsh/state/dsh-chord/codex` 保存线程与轮次 ID、历史条数和摘要。缺失或已归档的线程会从 DSH 历史重建。切换配置不会删除或归档已有记录。关闭 `resumeSessions` 会同时停用 Codex 跨轮复用和 Antigravity 恢复。

The `codex-native` route uses your local Codex login. Each DSH session and child gets a separate in-memory thread by default. DSH retains the conversation without adding it to Codex desktop history. Chord keeps up to `poolSize` idle threads for `idleMinutes`. After a restart, eviction, history edit or change to the model, directory, permissions, system instructions or tools, Chord rebuilds the context from current DSH history. It may need to transcribe images again.

To resume native threads across processes, set `codexPersistThreads: true` and re-enable the plugin. Chord stores thread and turn IDs, the message count and digests under `~/.dsh/state/dsh-chord/codex`. Missing or archived threads are rebuilt from DSH history. Changing the setting leaves existing records untouched. Disabling `resumeSessions` disables both Codex thread reuse across turns and Antigravity session recovery.

**上下文与超时**　切换到 Codex 时，DSH 用目标模型的有效容量检查是否需要压缩历史。若 CLI 未提供容量，已有会话可能无法切换。Codex 请求超时会返回 `TIMEOUT`。重试前先核对工具结果和文件变更，避免重复执行。

**Context and timeouts**　DSH uses the target model’s effective window to check whether history needs compaction. Switching an existing session may fail if the CLI provides no capacity. A Codex request timeout returns `TIMEOUT`. Check tool results and file changes before retrying to avoid repeating work.

**会话权限**　主会话的工作目录与 DSH 一致时，每轮启动和恢复线程都读取 DSH 权限。切换权限会中断进行中的 Codex 请求。无法确认权限时退回只读沙箱。

| DSH 选择 | Codex 行为 |
| --- | --- |
| 仅可查看 | 使用只读沙箱，写入需单次审批。 |
| 工作区内修改 | 普通工作区文件可直接写入。沙箱外命令仍需审批。 |
| 完全权限 | 仅在本会话明确选中时生效。原生命令和工作区外写入无需逐次审批。 |
| 自动审查 | 原生沙箱只读且禁止提权。模型通过当前可用的 DSH 工具提交命令和文件变更。审查未通过时由宿主决定是否请求人工确认，未获批准即停止。 |

**单次审批**　单文件请求显示为长胶囊，点击文件名查看完整差异。多个文件和沙箱外命令默认展开。主会话有工作目录和 DSH 审批服务时，原生补丁通过 `codex_apply_patch` 先列出文件数量、操作和路径，再展示工作目录和完整差异。移动操作会列出原路径和目标路径。沙箱外命令通过 `codex_command` 展示命令、目录、附加权限、网络目标和请求原因（如有），可能影响工作区以外的文件。请核对内容后再允许。只有 DSH 返回 `allowed-once` 才放行当次操作。审批内容会进入 DSH 会话审计记录。拒绝、取消、审批不可用或请求长期授权时不放行。跨工作区、符号链接、硬链接、受保护目录及审批说明超过 32,000 字符的补丁会被拒绝。

**工具桥接**　通过 [Codex App Server](https://developers.openai.com/codex/app-server/) 的实验性 `dynamicTools` 接口注册当前会话已加载的工具，名称带 `dsh_` 前缀。DSH 执行工具并按自己的权限策略处理，文本结果返回同一轮 Codex。工具清单变化时从 DSH 历史新建线程。等待工具结果期间重启会中断当前轮次，请先核对执行结果，避免重复操作。

**Session permissions**　When the main session uses the DSH workspace, Chord reads the DSH selection on start and resume. Switching permissions interrupts the active Codex request. Unknown modes fall back to a read-only sandbox.

| DSH selection | Codex behavior |
| --- | --- |
| Read only | Writes require one-time approval. |
| Workspace write | Ordinary workspace edits proceed directly. Commands outside the sandbox require approval. |
| Full access | Only an explicit selection in this session enables native commands and writes outside the workspace without individual prompts. |
| Auto review | The native sandbox stays read-only without escalation. Codex submits commands and edits through available DSH tools for review. DSH may ask for human approval after a denial. Without approval the action stops. |

**One-time approvals**　Select the file name in the pill to inspect the diff. Multiple files and commands outside the sandbox open expanded. In a main session with a workspace and the DSH approval service, review the patch or command before granting one-time access. The approval lists file actions and paths before the full patch. Command requests show the working directory, command, extra permissions, network target and reason when provided. Commands outside the sandbox can affect other directories. DSH records the approval details. Rejection, cancellation, missing approval and persistent access requests grant no access.

**Tool bridge**　The experimental Codex `dynamicTools` API exposes loaded DSH tools under the `dsh_` prefix. DSH executes them under its own policy and returns text to the same Codex turn. Changed tool definitions start a new thread with DSH history. A restart interrupts pending tool calls. Check their effects before retrying.

## 工具 / Tools

| 字段 / Field | 默认值 / Default | 用途 / Purpose |
| --- | --- | --- |
| `searchOverride` | `true` | 选择 agy 为全局搜索提供方，超时至少 300000 ms。关闭后仍可调用 `agy_web_search`。 / Select agy for global search with a minimum 300000 ms timeout. The standalone search tool remains available when disabled. |
| `delegationGuide` | `true` | 注入委派指南。 / Provide delegation instructions. |
| `registerSubagentTools` | `true` | 注册子代理和工作流工具。 / Register subagent and workflow tools. |
| `readImageAgy` | `true` | 为文本模型启用图片转述和读图工具。 / Enable image relay and the image reader. |
| `agyImageTool` | `true` | 启用 CLI 生图工具。 / Enable CLI image generation. |
| `imageModel` | `''` | 留空沿用默认模型。 / Inherit the default model when empty. |
| `imageEffort` | `''` | 留空沿用默认推理档位。 / Inherit the default reasoning level when empty. |
| `imageTimeoutMs` | 240000 | 生图超时。 / Image generation timeout in ms. |
| `imageMaxBytes` | 20971520 | 单张图片大小上限。 / Maximum image size in bytes. |
| `imageOutputDir` | `''` | 复制目录，留空保留原路径。 / Copy destination. Empty keeps the original path. |

## 侧栏额度 / Sidebar quota

在「设置 → 协奏曲 → 侧栏」选择 API 余额币种。默认跟随语言，中文用人民币，英文用美元。悬停提示和点击圆环后的明细均按所选币种分别显示充值余额合计和正数赠送余额合计。

In **Settings → DSH Chord → Sidebar**, choose the API balance currency. The default follows the interface language, using CNY for Chinese and USD for English. The tooltip and details panel both show separate paid and positive bonus totals in the selected currency.

人民币和美元共用一组门限，按显示币种的充值余额判断，不计赠送余额。默认 ≥ 100 为绿色，20 至不足 100 为黄色，低于 20 为红色。门限可设到分，红线须低于黄线。修改后立即生效并保存在本机。

Both currencies use the same numeric thresholds, applied to the paid balance in the display currency. The ring is green at 100 or more, yellow from 20 to below 100, and red below 20. Use up to two decimal places and keep red below yellow. Changes apply immediately and are saved locally.

仅在需要换算时查询 [Frankfurter](https://frankfurter.dev/) 的 USD/CNY 参考汇率。换算在本机完成，余额和账号信息不会发送给汇率服务。汇率缓存 24 小时。离线时沿用上次有效数据并提示，没有缓存时提示暂时无法换算。

When conversion is needed, the client requests the USD/CNY reference rate from [Frankfurter](https://frankfurter.dev/). Conversion happens locally without sending balances or account details. Rates are cached for 24 hours. If a refresh fails, a notice indicates that the last known rate is in use. Without a cached rate, both views show a conversion unavailable message.

在「设置 → 协奏曲」打开「侧栏显示余额与额度」。`deepseek-account` 使用 DSH 登录账号，无需额外配置。下表仅适用于 `zai-coding-cn`，请确保额度凭据与模型使用的账号一致。外环为 5 小时剩余额度，内环为每周剩余额度。悬停优先显示每周剩余比例或账户余额，点击查看全部明细。同类窗口重复或用量未知时只显示明细，未知值标为 `--`。

Enable **Balance and quota in the sidebar** in **Settings → DSH Chord**. The `deepseek-account` route uses your DSH sign-in. The settings below apply only to `zai-coding-cn`. Use a quota credential for the same account as the model. The outer ring shows the remaining five-hour quota and the inner ring the remaining weekly quota. Hover for the weekly percentage left or account balance. Click for all details. Duplicate or unknown windows still appear in the list without a ring. Unknown values show `--`.

| 字段 / Field | 默认值 / Default | 用途 / Purpose |
| --- | --- | --- |
| `uiEnabled` | `true` | 挂载额度路由。外观偏好由客户端保存。 / Serve the quota route. Appearance preferences stay on the client. |
| `quotaEndpoint` | `''` | 额度服务默认地址 / Default endpoint — `https://open.bigmodel.cn`. |
| `quotaApiKeyRef` | `''` | DSH 凭据名，默认 / DSH credential name, defaults to `ZAI_CODING_CN_API_KEY`. |
| `quotaApiKey` | `''` | 明文密钥。建议使用凭据引用。 / Inline key. Prefer a credential reference. |
| `quotaMinIntervalSec` | 0 | 0 使用默认 60 秒，最短 30 秒。 / 0 uses the 60-second default, minimum 30 seconds. |
