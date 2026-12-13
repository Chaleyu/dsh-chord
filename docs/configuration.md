# 高级配置 / Advanced configuration

在 DSH 配置中编辑已有的 `acp-bridge` 条目。日常设置只需在「设置 → DSH Chord」调整 `poolSize` 和 `idleMinutes`。变更挂载列表或额度路由后重新启用插件。

Edit the existing `acp-bridge` entry in the DSH profile. **Settings → DSH Chord** exposes `poolSize` and `idleMinutes`. Re-enable the plugin after changing provider registrations or the quota route.

```yaml
id: acp-bridge
name: dsh-chord
config:
  additionalAcpAgents: [codex, claude]
  poolSize: 2
  idleMinutes: 60
  quotaApiKeyRef: ZAI_CODING_CN_API_KEY
```

## 后端与资源 / Backends and resources

| 字段 / Field | 默认值 / Default | 用途 / Purpose |
| --- | --- | --- |
| `additionalAcpAgents` | `[]` | 自动探测。可填 `gemini`、`claude`、`codex`、`opencode`。仅用 agy 填 `[none]`。 / Detect all, list extra agent IDs or use `[none]` for agy only. |
| `poolSize` | 2 | 共享并发数，1–8。 / Shared concurrency, 1–8. |
| `idleMinutes` | 60 | 空闲回收分钟数，0 表示常驻。 / Idle timeout in minutes, 0 keeps workers warm. |
| `providerId` | `agy-acp` | Antigravity 路由。 / Antigravity route. |
| `providerName` | `Antigravity (AGY ACP)` | 路由显示名。 / Provider display name. |
| `agyPath` | `''` | 留空自动定位 agy。 / Locate agy automatically when empty. |
| `workingDirectory` | `''` | 留空使用隔离临时目录。 / Use an isolated temporary directory when empty. |
| `defaultModel` | `''` | 辅助调用默认模型，留空由目录决定。 / Auxiliary model, defaults to the catalog choice. |
| `defaultEffort` | `medium` | 推理档位 / Reasoning level — `low`, `medium`, `high`, `xhigh`. |
| `proxy` | `''` | 子进程代理，留空时 agy 直连。 / Child process proxy. Empty means direct access for agy. |
| `batchWindowMs` | 25 | MCP 工具合批窗口。 / MCP batch interval in ms. |
| `startupTimeoutMs` | 30000 | ACP 启动超时。 / ACP startup timeout in ms. |
| `queueLimit` | 128 | 共享队列和各会话队列分别计数，范围 0–4096，0 表示忙时立即拒绝。 / Waiting requests per shared or per-session queue, 0–4096. Zero rejects when busy. |
| `queueTimeoutMs` | 120000 | 每次排队的等待上限，1–3600000 毫秒。 / Wait limit per queue in ms, 1–3600000. |
| `requestTimeoutMs` | 1800000 | ACP 提示请求默认 30 分钟，包含等待工具的时间。设为 0 恢复由宿主取消。 / ACP prompts default to 30 minutes including tool waits. Set 0 to restore host-only cancellation. |
| `maxToolOutputBytes` | 0 | 工具输出上限，0 不限。 / Tool output limit in bytes, 0 is unlimited. |
| `maxContextWindow` | 500000 | 向 DSH 声明的上下文上限。 / Context window cap advertised to DSH. |
| `resumeSessions` | `true` | 允许 ACP 协议恢复上下文。 / Allow ACP context recovery via `session/load`. |

## 工具 / Tools

| 字段 / Field | 默认值 / Default | 用途 / Purpose |
| --- | --- | --- |
| `searchOverride` | `true` | 选择 agy 为全局搜索提供方，超时至少 300000 ms。关闭后仍可调用 `agy_web_search`。 / Select agy for global search with a minimum 300000 ms timeout. The standalone search tool remains available when disabled. |
| `delegationGuide` | `true` | 注入委派指南。 / Provide delegation instructions. |
| `registerSubagentTools` | `true` | 注册子代理工具。 / Register subagent tools. |
| `acpSubagentProvider` | `acp` | 匹配可信的官方插件提供方名称。`none` 仅关闭 `subagent_acp`。 / Match a trusted provider by name. Use `none` to disable only `subagent_acp`. |
| `readImageAgy` | `true` | 为文本模型启用图片转述和读图工具。 / Enable image relay and the image reader. |
| `agyImageTool` | `true` | 启用 CLI 生图工具。 / Enable CLI image generation. |
| `imageModel` | `''` | 留空沿用默认模型。 / Inherit the default model when empty. |
| `imageEffort` | `''` | 留空沿用默认推理档位。 / Inherit the default reasoning level when empty. |
| `imageTimeoutMs` | 240000 | 生图超时。 / Image generation timeout in ms. |
| `imageMaxBytes` | 20971520 | 单张图片大小上限。 / Maximum image size in bytes. |
| `imageOutputDir` | `''` | 复制目录，留空保留原路径。 / Copy destination. Empty keeps the original path. |

## 侧栏额度 / Sidebar quota

在「设置 → DSH Chord → 侧栏」选择 API 余额币种。默认跟随语言，中文用人民币，英文用美元。悬停提示和点击圆环后的明细均按所选币种分别显示充值余额合计和正数赠送余额合计。

In **Settings → DSH Chord → Sidebar**, choose the API balance currency. The default follows the interface language, using CNY for Chinese and USD for English. The tooltip and details panel both show separate paid and positive bonus totals in the selected currency.

人民币和美元共用一组门限，按显示币种的充值余额判断，不计赠送余额。默认 ≥ 100 为绿色，20 至不足 100 为黄色，低于 20 为红色。门限可设到分，红线须低于黄线。修改后立即生效并保存在本机。

Both currencies use the same numeric thresholds, applied to the paid balance in the display currency. The ring is green at 100 or more, yellow from 20 to below 100, and red below 20. Use up to two decimal places and keep red below yellow. Changes apply immediately and are saved locally.

仅在需要换算时查询 [Frankfurter](https://frankfurter.dev/) 的 USD/CNY 参考汇率。换算在本机完成，余额和账号信息不会发送给汇率服务。汇率缓存 24 小时。离线时沿用上次有效数据并提示，没有缓存时提示暂时无法换算。

When conversion is needed, the client requests the USD/CNY reference rate from [Frankfurter](https://frankfurter.dev/). Conversion happens locally without sending balances or account details. Rates are cached for 24 hours. If a refresh fails, a notice indicates that the last known rate is in use. Without a cached rate, both views show a conversion unavailable message.

在「设置 → DSH Chord」打开「侧栏显示余额与额度」。`deepseek-account` 使用 DSH 登录账号，无需额外配置。下表仅适用于 `zai-coding-cn`，请确保额度凭据与模型使用的账号一致。外环为 5 小时剩余额度，内环为每周剩余额度。悬停优先显示每周剩余比例或账户余额，点击查看全部明细。同类窗口重复或用量未知时只显示明细，未知值标为 `--`。

Enable **Balance and quota in the sidebar** in **Settings → DSH Chord**. The `deepseek-account` route uses your DSH sign-in. The settings below apply only to `zai-coding-cn`. Use a quota credential for the same account as the model. The outer ring shows the remaining five-hour quota and the inner ring the remaining weekly quota. Hover for the weekly percentage left or account balance. Click for all details. Duplicate or unknown windows still appear in the list without a ring. Unknown values show `--`.

| 字段 / Field | 默认值 / Default | 用途 / Purpose |
| --- | --- | --- |
| `uiEnabled` | `true` | 挂载额度路由。外观偏好由客户端保存。 / Serve the quota route. Appearance preferences stay on the client. |
| `quotaEndpoint` | `''` | 额度服务默认地址 / Default endpoint — `https://open.bigmodel.cn`. |
| `quotaApiKeyRef` | `''` | DSH 凭据名，默认 / DSH credential name, defaults to `ZAI_CODING_CN_API_KEY`. |
| `quotaApiKey` | `''` | 明文密钥。建议使用凭据引用。 / Inline key. Prefer a credential reference. |
| `quotaMinIntervalSec` | 0 | 0 使用默认 60 秒，最短 30 秒。 / 0 uses the 60-second default, minimum 30 seconds. |
