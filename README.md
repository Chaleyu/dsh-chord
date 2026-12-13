<p align="center">
  <img src="https://raw.githubusercontent.com/Chaleyu/dsh-chord/main/icon.svg" width="112" height="112" alt="DSH Chord">
</p>

# DSH Chord

将本地 ACP 代理接入 DeepSeek Harness（DSH）。在同一处选择模型、设置并发上限、调整界面，并查看当前模型的余额或额度。

Use local ACP agents in DeepSeek Harness (DSH). Choose a model, limit concurrency, customize the interface and check the current model’s balance or quota.

## 安装 / Install

需要 Node.js 22.13 或更新版本。支持的 DSH 版本见[兼容性说明](docs/compatibility.md)。使用 Antigravity 前先运行 `agy login`。其他代理使用各自的登录方式。

Use Node.js 22.13 or later and a [supported DSH version](docs/compatibility.md). Run `agy login` for Antigravity. Authenticate other agents with their own CLI.

从本项目的旧版 `dsh-acp-bridge` 迁移时，请先备份配置并移除旧版，避免重复注册。在 `cordis.patch.yml` 中保留 `id: acp-bridge`，若该条目有 `name: dsh-acp-bridge`，请改为 `name: dsh-chord`。若已安装独立的 `dsh-zui`，请先停用。

When migrating from this project's former `dsh-acp-bridge` package, back up your profile and remove the old package first. In `cordis.patch.yml`, keep `id: acp-bridge` and change `name: dsh-acp-bridge` to `name: dsh-chord` if present. Disable standalone `dsh-zui` to avoid duplicate registrations.

**GitHub**

```bash
dsh plugin --profile desktop add github:Chaleyu/dsh-chord
dsh plugin --profile desktop list
```

如需固定版本，在 GitHub 地址后加 `#<commit-sha>`。启用后刷新界面，打开「设置 → DSH Chord」。本地开发安装见[开发与验证](#development)。

Append `#<commit-sha>` to pin a revision. Enable the plugin, reload the interface and open **Settings → DSH Chord**. For a local build, see [Development](#development).

**npm（发布后可用 / once published）**

```bash
dsh plugin --profile desktop add dsh-chord
```

## 本地代理 / Local agents

| 代理 / Agent | 命令 / Command | 默认路由 / Default route |
| --- | --- | --- |
| Antigravity | `agy acp --stdio` | `agy-acp` |
| Gemini CLI | `gemini --experimental-acp` | `gemini-acp` |
| Claude Code | `claude-code-acp` or `claude-agent-acp` | `claude-acp` |
| Codex CLI | `codex-acp` | `codex-acp` |
| OpenCode | `opencode acp` | `opencode-acp` |

设置页只列出已挂载的提供方。默认注册 Antigravity，并在启动时探测其他代理。可在 `acp-bridge` 配置中用 `additionalAcpAgents: [codex, claude]` 限制额外代理，或用 `[none]` 只保留 Antigravity。挂载成功不代表已登录，模型为空时可运行下方诊断命令。

Settings lists mounted providers only. Antigravity is registered by default. Other agents are discovered at startup. Set `additionalAcpAgents: [codex, claude]` in the `acp-bridge` profile entry to limit extra agents or `[none]` to keep only Antigravity. If a mounted provider has no models, check its sign-in and run the diagnostics below.

## 设置与模型 / Settings and models

- **桥接 / Bridge**　所有后端和工具共享并发上限（默认 2，范围 1–8）。空闲回收默认 60 分钟，填 0 保持常驻。保存时只更新修改过的字段。
  All backends and tools share the concurrency limit (default 2, range 1–8). Idle workers close after 60 minutes by default. Set 0 to keep them warm. Saving updates only edited fields.
- **外观 / Appearance**　沿用 DSH 原生布局和主题。模型选择器和侧栏额度偏好保存在当前浏览器。可以随时切回原生选择器。
  The plugin uses the DSH layout and theme. Model picker and sidebar preferences stay in this browser. Switch back to the native picker at any time.
- **模型 / Models**　按提供方、模型名称或 ID 搜索。目录先显示缓存，后台刷新后自动更新。思考档位取自后端，可直接切换智能体团队协作，点信息图标查看说明。关闭时沿用 DSH 的确认流程。
  Search by provider, model name or ID. Cached models appear while the directory refreshes automatically. Reasoning levels come from each backend. Toggle agent teamwork inline or open the info tooltip for details. DSH handles confirmation when required.
- **余额与额度 / Balance and quota**　侧栏底部的圆环跟随主会话当前模型。悬停查看余额或剩余比例，点击查看明细、刷新或管理用量。DeepSeek 账号显示 DSH 的账户余额和正数赠送余额，GLM Coding Plan 显示 5 小时、每周和工具额度。其他提供方（包括 DeepSeek API Key）自动隐藏。刷新失败时保留上次结果并标明时间。
  The ring at the bottom of the sidebar follows the main session’s selected model. Hover for the balance or remaining percentage. Click for details, refresh and usage management. DeepSeek shows the DSH account balance and positive bonus balances. GLM Coding Plan shows five-hour, weekly and tool quotas. Other providers, including DeepSeek API keys, hide the ring. Failed refreshes keep the last result with a stale timestamp.
- **余额币种 / Balance currency**　中文默认人民币，英文默认美元，也可手动切换。悬停提示和明细使用同一币种。两种币种共用 100 和 20 两个可调门限。换算使用 [Frankfurter](https://frankfurter.dev/) 汇率。
  The tooltip and details default to CNY in Chinese and USD in English. You can override the currency. Both currencies share the same adjustable thresholds of 100 and 20. Conversion uses Frankfurter rates.

更多参数见[高级配置](docs/configuration.md)和[兼容性说明](docs/compatibility.md)。See [Advanced configuration](docs/configuration.md) and [Compatibility](docs/compatibility.md).

## 状态胶囊与子智能体卡片 / Status capsules and subagent cards

输入框上方的胶囊显示待办进度和活跃任务数。点击可查看子智能体、工作流和后台命令，打开子会话或停止运行中的任务。任务结束后保留摘要。展开对话中的子智能体卡片可查看任务描述、提示词和前台执行结果。

The capsules above the composer show to-do progress and the active task count. Open them to inspect subagents, workflows and background commands, open a child session or stop a running task. A summary remains after completion. Expand a subagent card in the conversation to read the description, prompt and foreground output.

## 工具与权限 / Tools and permissions

| 工具 / Tool | 用途 / Purpose |
| --- | --- |
| `agy_web_search` | 每次 1–3 个查询，每个查询占一个并发名额。 / Search with 1–3 queries, one slot per query. |
| `subagent_agy_ui` | 可后台执行并继续对话的 UI 子代理。Antigravity 主模型禁止自我委派。 / Run a UI subagent with background execution and follow-ups. Antigravity cannot delegate to itself. |
| `subagent_acp` | 调用已挂载的官方 ACP 子代理，在前台等待结果。 / Wait for a one-shot task through the mounted ACP provider. |
| `read_image_agy` | 读取本地图片和附件，为文本模型转述图片。 / Describe files and image attachments for text models. |
| `agy_image` | 通过 agy CLI 生图或改图，校验格式、尺寸、比例和字节数。 / Generate or edit images via agy and validate format, dimensions, aspect ratio and size. |

Antigravity 使用本机 CLI 登录态。启动 agy 时会移除 `GEMINI_API_KEY`、`GOOGLE_API_KEY`、`AGY_ADC_AUTH` 和 `DSH_AGY_LOCAL_KEY`。回环 MCP 桥仅监听 `127.0.0.1` 的随机端口，DSH 工具沿用宿主审批。调用宿主工具前释放并发名额，避免并发为 1 时互相等待。**生图使用 `--dangerously-skip-permissions` 跳过本机 CLI 的交互确认**，可通过 `agyImageTool: false` 关闭。

Antigravity uses local CLI sign-in. The agy child environment omits the four variables above. The MCP bridge listens on a random loopback port and leaves DSH tool approval to the host. It releases its slot before invoking a host tool so a limit of one can work. **Image generation skips interactive CLI confirmation with `--dangerously-skip-permissions`.** Set `agyImageTool: false` to disable it.

## 官方 ACP 子代理 / Official ACP subagent

在提供 `subagents` 和 `subprocess` 服务的 DSH 配置中，安装与宿主同版本的 `@deepseek-ai/dsh-subagent-acp` 并挂载它。已有提供方时无需重复挂载。以下补丁以本机已登录的 Antigravity 为例。

Install the matching version of `@deepseek-ai/dsh-subagent-acp` in a DSH profile with the `subagents` and `subprocess` services. Skip this patch if the provider is already mounted. This example uses a local, signed-in Antigravity CLI.

```yaml
- insert:
    - id: subagent-acp
      name: '@deepseek-ai/dsh-subagent-acp'
      config:
        providerName: acp
        command: agy
        args: [acp, --stdio]
        permission: reject
```

桥接器按名称和能力匹配提供方。挂载后自动注册 `subagent_acp`，卸载后撤销。自定义名称请在桥接配置文件中将 `acpSubagentProvider` 设为对应的 `providerName`。若已有同名工具，请设置 `acpSubagentProvider: none`。每次调用都在当前工作目录启动新进程，仅传入任务，不共享对话历史，不能续聊。模型、工具和权限由子进程及官方插件管理。示例会拒绝所有 ACP 权限请求。原有 `subagent_agy_ui` 仍支持后台运行和续聊。

The bridge matches the provider by name and capabilities, adding or removing `subagent_acp` as the provider loads or unloads. For a custom name, set `acpSubagentProvider` in the bridge profile to its `providerName`. Set `acpSubagentProvider: none` if another tool already uses this name. Each call runs a fresh process in the current working directory with a self-contained task and no parent history or follow-up messages. The child and official plugin control the model, tools and permissions. This example rejects all ACP permission requests. The existing `subagent_agy_ui` still supports background runs and follow-ups.

## 诊断 / Diagnostics

从源码运行时，请先执行 `pnpm build`。

When running from source, run `pnpm build` first.

```bash
node dist/cli.js doctor
node dist/cli.js doctor --all --json
```

默认检查 agy。`--all` 检查全部已检测到的后端，执行握手并创建空会话，不发送模型提示。任何检查失败都会保留其他结果并返回非零状态。找不到命令时检查 PATH 和适配器，登录失败时检查对应 CLI 的状态目录权限。

The default check covers agy. `--all` checks all detected backends by initializing ACP and creating an empty session without sending a prompt. A failure preserves other results and returns a nonzero exit status. Check PATH and the adapter for missing commands, and the CLI state directory permissions for login failures.

<a id="development"></a>
## 开发与验证 / Development

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm coverage
pnpm check:hosts
```

`pnpm check` 在本地运行源码扫描、类型检查、构建、测试和打包检查。`pnpm check:hosts` 逐个验证五个支持的 DSH 版本。运行 `pnpm coverage` 查看已加载宿主模块的行、分支和函数覆盖率。`dist/` 和 `client.js` 不纳入版本控制。可运行 `pnpm build` 在本地生成，`npm pack` 也会自动构建。

`pnpm check` runs the source audit, typecheck, build, tests and package inspection locally. `pnpm check:hosts` validates the packed plugin against all five supported DSH versions. Run `pnpm coverage` for line, branch and function coverage of loaded host modules. Generated `dist/` and `client.js` are excluded from version control. Run `pnpm build` to generate them locally. `npm pack` builds them automatically.

```bash
profile="$HOME/.dsh/profiles/desktop"
mkdir -p "$profile/packages"
file=$(npm pack --silent --pack-destination "$profile/packages")
node --experimental-strip-types scripts/install-local.ts "$profile" "$profile/packages/$file"
```

在插件管理器关闭再启用插件，刷新界面后检查设置、模型菜单和侧栏。维护约定见 [AGENTS.md](AGENTS.md)。

Toggle the plugin off and on, reload the renderer, then check settings, the model menu and sidebar. See [AGENTS.md](AGENTS.md) for contributor guidance.

## 许可与致谢 / License and credits

本项目采用 [MIT](LICENSE) 许可证。分发时保留[第三方声明](THIRD-PARTY-NOTICES.md)、[改编说明](NOTICE.md)和 [Apache 2.0 许可证](LICENSES/ZCode-APACHE-2.0.txt)。

Released under [MIT](LICENSE). Keep the [third-party notices](THIRD-PARTY-NOTICES.md), [adaptation notes](NOTICE.md) and [Apache 2.0 license](LICENSES/ZCode-APACHE-2.0.txt) with distributions.

- [dsh-agy-native](https://github.com/weijiafu14/dsh-agy-native)
- [dsh-llm-agy](https://github.com/flg1217/dsh-llm-agy)
- [dsh-agy-link](https://github.com/amlyczz/dsh-agy-link)
- [dsh-zui](https://github.com/DanMo661/DSH-Zui)
