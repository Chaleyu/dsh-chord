<p align="center">
  <img src="https://raw.githubusercontent.com/Chaleyu/dsh-chord/main/icon.svg" width="176" alt="DSH Chord">
</p>

# DSH Chord · 协奏曲

将 Antigravity ACP 和原生 Codex 接入 DeepSeek Harness（DSH）。在同一处选择模型、设置并发上限、调整界面，并查看当前模型的余额或额度。

Use Antigravity ACP and native Codex in DeepSeek Harness (DSH). Choose a model, limit concurrency, customize the interface and check the current model’s balance or quota.

## 个人工作流 / Personal workflow

在「设置 → 协奏曲 → 工作流」中展开阶段。默认顺序为规划、实现、评审、验证。可增删或移动阶段，编辑角色名、指令、提供方、模型与推理强度，最后点击保存。留空的路由继承主模型。角色指令不改变 DSH 的实际权限，需要强制只读时请先切到「仅可查看」。

Open Settings → DSH Chord → Workflow to edit the plan, build, review and verify stages. Add, remove or move stages, edit each role and instructions, select a provider, model and reasoning effort, then save. Empty routes inherit the main model. Role instructions do not enforce permissions. Select read-only in DSH when required.

| 命令 / Command | 用途 / Purpose |
| --- | --- |
| `/chord` | 按个人流程完成任务 / Run the configured stages |
| `/chord-plan` | 仅规划与设计验收条件 / Plan without implementation |
| `/chord-arena` | 独立比较两个方案 / Compare independent proposals |
| `/chord-review` | 审查改动与测试缺口 / Review changes and test gaps |
| `/chord-help` | 查看角色与路由 / Inspect roles and routes |

例如输入 `/chord 修复空列表闪烁并补回归测试`。主模型负责安排阶段、传递结果并决定是否停止，流程没有强制执行顺序。自动模式默认关闭，开启后对所有主会话生效。使用 DSH 原生子智能体，独立于 dsh-pstack，不读取其设置。请避免同时开启两套自动模式。

Try `/chord Fix the empty list flicker and add a regression test`. The main model coordinates stages, passes results along and decides when to stop. Ordering is advisory. Automatic mode defaults off and applies to all main sessions when enabled. Chord uses DSH subagents independently of dsh-pstack and does not read its settings. Avoid enabling both automatic modes together.

## 安装 / Install

需要 Node.js 22.13 或更新版本。支持的 DSH 版本见[兼容性说明](docs/compatibility.md)。使用 Antigravity 前先运行 `agy login`。其他代理使用各自的登录方式。

Use Node.js 22.13 or later and a [supported DSH version](docs/compatibility.md). Run `agy login` for Antigravity. Authenticate other agents with their own CLI.

仅维护当前 DSH 版本 0.3.0-rc.2，允许后续 0.3.x 尝试加载。若 DSH 在「插件 → 已安装」标记版本不兼容，请更新协奏曲并重启 DSH。原有配置会保留。

Only the current DSH release (0.3.0-rc.2) is maintained. Later 0.3.x builds can attempt to load. If Plugins → Installed reports an incompatible version, update Chord and restart DSH. Your settings are preserved.

升级前备份配置。插件入口和设置命名空间统一为 `dsh-chord`。若桌面配置 `cordis.patch.yml` 中已有 `id: acp-bridge` 的覆盖项，请把该项的 ID 改为 `dsh-chord`，保留原配置。旧包 `dsh-acp-bridge` 和独立 `dsh-zui` 请先停用。模型选择器和额度圆环的显示偏好会自动迁移。

Back up your profile. Update any existing `id: acp-bridge` override to `id: dsh-chord` and keep its settings. Disable the former `dsh-acp-bridge` package and standalone `dsh-zui` before enabling Chord. Picker and sidebar preferences migrate automatically.

**GitHub**

```bash
dsh plugin --profile desktop add github:Chaleyu/dsh-chord
dsh plugin --profile desktop list
```

如需固定版本，在 GitHub 地址后加 `#<commit-sha>`。启用后刷新界面，打开「设置 → 协奏曲」。本地开发安装见[开发与验证](#development)。

Append `#<commit-sha>` to pin a revision. Enable the plugin, reload the interface and open **Settings → DSH Chord**. For a local build, see [Development](#development).

**npm（发布后可用 / once published）**

```bash
dsh plugin --profile desktop add dsh-chord
```

## 本地代理 / Local agents

| 代理 / Agent | 命令 / Command | 默认路由 / Default route |
| --- | --- | --- |
| Antigravity | `agy acp --stdio` | `agy-acp` |
| Codex | `codex app-server` | `codex-native` |

**Codex 主模型**　安装 Codex CLI 并执行 `codex login`，重新启用插件，在主模型选择器中选择 Codex 和推理档位。默认在内存中复用同一 DSH 会话的 Codex 线程，新的对话不进入 Codex 桌面历史。重启后从 DSH 对话历史续聊。原生写入与命令跟随 DSH 会话权限，需要审批时显示可展开的胶囊。若希望在 Codex 中保留记录，请参阅[配置说明](docs/configuration.md)。

**Codex main model**　Install Codex CLI, run `codex login`, reload Chord and choose Codex in the main model picker. By default, Chord reuses an in-memory thread for each DSH session and keeps new conversations out of Codex desktop history. After a restart, Chord continues from DSH history. Codex uses DSH tools and follows [session permissions](docs/configuration.md) for native edits and commands. Expand the approval pill to review a request.

**迁移**　ACP 仅保留 Antigravity。原 `codex-acp`、`claude-acp`、`gemini-acp`、`opencode-acp` 会话需手动重新选模型。移除旧配置 `additionalAcpAgents` 和 `acpSubagentProvider`。DSH 官方子智能体可独立启用。

**Migration**　Reselect a model for sessions using retired ACP routes. Remove the two obsolete settings above. Official DSH subagents remain independent.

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
| `read_image_agy` | 读取本地图片和附件，为文本模型转述图片。 / Describe files and image attachments for text models. |
| `agy_image` | 通过 agy CLI 生图或改图，校验格式、尺寸、比例和字节数。 / Generate or edit images via agy and validate format, dimensions, aspect ratio and size. |

Antigravity 使用本机 CLI 登录态。启动 agy 时会移除 `GEMINI_API_KEY`、`GOOGLE_API_KEY`、`AGY_ADC_AUTH` 和 `DSH_AGY_LOCAL_KEY`。回环 MCP 桥仅监听 `127.0.0.1` 的随机端口，DSH 工具沿用宿主审批。调用宿主工具前释放并发名额，避免并发为 1 时互相等待。**生图使用 `--dangerously-skip-permissions` 跳过本机 CLI 的交互确认**，可通过 `agyImageTool: false` 关闭。

Antigravity uses local CLI sign-in. The agy child environment omits the four variables above. The MCP bridge listens on a random loopback port and leaves DSH tool approval to the host. It releases its slot before invoking a host tool so a limit of one can work. **Image generation skips interactive CLI confirmation with `--dangerously-skip-permissions`.** Set `agyImageTool: false` to disable it.

## 诊断 / Diagnostics

从源码运行时，请先执行 `pnpm build`。

When running from source, run `pnpm build` first.

```bash
node dist/cli.js doctor
node dist/cli.js doctor --all --json
```

默认检查 agy。`--all` 同时查询本机 Codex 模型目录，无需发送对话。未安装 Codex 时返回 `available: false`。

The default check covers agy. Add `--all` to query the Codex model catalog without sending a prompt. The CLI probe uses `CODEX_PATH` or automatic detection.

<a id="development"></a>
## 开发与验证 / Development

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm coverage
pnpm check:host
```

`pnpm check` 在本地运行源码扫描、类型检查、构建、测试和打包检查。`pnpm check:host` 在当前 DSH 版本上验证插件安装包。运行 `pnpm coverage` 查看已加载宿主模块的行、分支和函数覆盖率。`dist/` 和 `client.js` 不纳入版本控制。可运行 `pnpm build` 在本地生成，`npm pack` 也会自动构建。

`pnpm check` runs the source audit, typecheck, build, tests and package inspection locally. `pnpm check:host` validates the packed plugin against the current DSH release. Run `pnpm coverage` for line, branch and function coverage of loaded host modules. Generated `dist/` and `client.js` are excluded from version control. Run `pnpm build` to generate them locally. `npm pack` builds them automatically.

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
