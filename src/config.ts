import { defaultWorkflowText } from './workflow.js';
import { DEFAULT_QUEUE_LIMIT, DEFAULT_QUEUE_TIMEOUT_MS } from './concurrency.js';
import z from '@deepseek-ai/schemastery';
import { isVolatile } from '@deepseek-ai/cosmokit';
import type { AgyEffortSlug, ResolvedBridgeConfig } from './types.js';

export const DEFAULT_PROVIDER_ID = 'agy-acp';
export const DEFAULT_PROVIDER_NAME = 'Antigravity (AGY ACP)';
export const DEFAULT_MAX_CONTEXT_WINDOW = 500_000;
export const DEFAULT_POOL_SIZE = 2;
export const MAX_POOL_SIZE = 8;
const DEFAULT_REQUEST_TIMEOUT_MS = 1_800_000;

export const BRIDGE_EFFORT_SLUGS = ['low', 'medium', 'high', 'xhigh'] as const;

export const Config = z.object({
  providerId: z
    .string()
    .default(DEFAULT_PROVIDER_ID)
    .description('Provider route ID registered in DeepSeek Harness (e.g. agy-acp).'),
  codexEnabled: z.boolean().default(true).description('Register the native Codex App Server when available.'),
  codexPersistThreads: z.boolean().default(false).description('Save Codex threads in local Codex history. / 将对话保存到 Codex 本地历史。'),
  codexPath: z.string().default('').description('Optional path to the codex executable.'),
  providerName: z
    .string()
    .default(DEFAULT_PROVIDER_NAME)
    .volatile()
    .description('Display name shown in DSH model selectors and settings.'),
  agyPath: z
    .string()
    .default('')
    .volatile()
    .description('Optional explicit path to the official `agy` binary. Leave empty for auto-discovery (~/.local/bin/agy or PATH).'),
  workingDirectory: z
    .string()
    .default('')
    .volatile()
    .description('Optional working directory for Antigravity and Codex. Codex defaults to the DSH session directory.'),
  poolSize: z
    .natural()
    .min(1)
    .max(MAX_POOL_SIZE)
    .default(DEFAULT_POOL_SIZE)
    .volatile()
    .description('Concurrency limit shared by local providers, search, subagents and image tools.'),
  queueLimit: z.natural().min(0).max(4096).default(DEFAULT_QUEUE_LIMIT).volatile()
    .description('Maximum waiting requests per queue. Zero rejects requests when busy. / 每个队列的等待上限，0 表示忙时立即拒绝。'),
  queueTimeoutMs: z.natural().min(1).max(3600000).default(DEFAULT_QUEUE_TIMEOUT_MS).volatile()
    .description('Maximum wait per queue in milliseconds. / 每个队列的最长等待毫秒数。'),
  defaultModel: z
    .string()
    .default('')
    .volatile()
    .description('Default model family for auxiliary calls (search, image understanding). Leave empty to use the first model discovered from `agy acp`.'),
  defaultEffort: z
    .string()
    .default('medium')
    .volatile()
    .description('Default Antigravity thinking level: low | medium | high | xhigh.'),
  idleMinutes: z
    .natural()
    .min(0)
    .max(1440)
    .default(60)
    .volatile()
    .description('Minutes of inactivity before an idle ACP session is closed (0 = keep warm indefinitely).'),
  batchWindowMs: z
    .natural()
    .min(0)
    .max(500)
    .default(25)
    .volatile()
    .description('Micro-batch window (ms) to coalesce concurrent MCP tool calls into a single DSH parallel batch.'),
  startupTimeoutMs: z
    .natural()
    .min(3000)
    .max(120000)
    .default(30000)
    .volatile()
    .description('Timeout (ms) for `agy acp` startup handshake and `session/new`.'),
  requestTimeoutMs: z
    .natural()
    .min(0)
    .max(3600000)
    .default(DEFAULT_REQUEST_TIMEOUT_MS)
    .volatile()
    .description('Prompt timeout in ms, 0 leaves cancellation to DSH. / 提示词超时毫秒数，0 由宿主取消。'),
  maxToolOutputBytes: z
    .natural()
    .min(0)
    .max(67108864)
    .default(0)
    .volatile()
    .description('Optional UTF-8 byte cap per tool output over the MCP bridge (0 = unlimited).'),
  maxContextWindow: z
    .natural()
    .min(0)
    .max(2097152)
    .default(DEFAULT_MAX_CONTEXT_WINDOW)
    .volatile()
    .description('Effective context window advertised to DSH so DSH compaction runs before `agy` hits its silent ~500k checkpoint (0 = uncapped).'),
  resumeSessions: z
    .boolean()
    .default(true)
    .volatile()
    .description('Resume Antigravity sessions and reuse Codex threads. / 恢复 Antigravity 会话并复用 Codex 线程。'),
  proxy: z
    .string()
    .default('')
    .volatile()
    .description('Optional HTTP(S) proxy for the `agy` child process (e.g. http://127.0.0.1:7890). Empty = direct connection.'),
  searchOverride: z
    .boolean()
    .default(true)
    .volatile()
    .description('Register AGY as the global web search provider and raise tool-web searchTimeoutMs to 300000.'),
  delegationGuide: z
    .boolean()
    .default(true)
    .volatile()
    .description('Inject the subagent delegation guide into the system prompt (suppressed when the main model is Antigravity itself).'),
  workflow: z.string().default(defaultWorkflowText).volatile().description('Chord workflow stages and model routes. / 协奏曲工作流阶段与模型路由。'),
  registerSubagentTools: z
    .boolean()
    .default(true)
    .volatile()
    .description('Register subagent_agy_ui and Chord workflow tools.'),
  readImageAgy: z
    .boolean()
    .default(true)
    .volatile()
    .description('Relay pasted images to AGY vision for text-only main models and register read_image_agy.'),
  agyImageTool: z
    .boolean()
    .default(true)
    .volatile()
    .description('Register agy_image, backed by the official `agy` CLI generate_image tool.'),
  imageModel: z
    .string()
    .default('')
    .volatile()
    .description('Optional model id that drives agy_image. Empty uses defaultModel / the discovered catalog default.'),
  imageEffort: z
    .string()
    .default('')
    .volatile()
    .description('Optional thinking level that drives agy_image (low | medium | high | xhigh). Empty uses defaultEffort.'),
  imageTimeoutMs: z
    .natural()
    .min(30000)
    .max(1800000)
    .default(240000)
    .volatile()
    .description('Overall timeout (ms) for one agy_image CLI run.'),
  imageMaxBytes: z
    .natural()
    .min(1024)
    .max(268435456)
    .default(20971520)
    .volatile()
    .description('Maximum accepted generated image size in bytes (default 20 MiB).'),
  imageOutputDir: z
    .string()
    .default('')
    .volatile()
    .description('Optional directory that generated images are copied into by default.'),
  uiEnabled: z
    .boolean()
    .default(true)
    .volatile()
    .description('Serve the GLM quota route for the sidebar card. Takes effect when the plugin loads.'),
  quotaEndpoint: z
    .string()
    .default('')
    .volatile()
    .description('GLM Coding Plan endpoint behind GET /api/dsh-zui/quota. Defaults to the BigModel Coding Plan endpoint.'),
  quotaApiKeyRef: z
    .string()
    .default('')
    .volatile()
    .description('Credential reference resolved for the quota route. Empty uses ZAI_CODING_CN_API_KEY.'),
  quotaApiKey: z
    .string()
    .default('')
    .volatile()
    .description('Inline quota API key. Prefer quotaApiKeyRef so the secret stays out of the profile config.'),
  quotaMinIntervalSec: z
    .natural()
    .min(0)
    .max(3600)
    .default(0)
    .volatile()
    .description('Minimum seconds between upstream quota refreshes. 0 keeps the upstream default of 60 seconds (30 minimum).'),
});

export type RawPluginConfig = Record<string, unknown>;

export function unwrapVolatileConfig(raw: RawPluginConfig = {}): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, isVolatile(value) ? value.get() : value]),
  );
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function clampNatural(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value ?? fallback);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function normalizeEffort(value: unknown, fallback: AgyEffortSlug = 'medium'): AgyEffortSlug {
  const raw = text(value)?.toLowerCase();
  return (BRIDGE_EFFORT_SLUGS as readonly string[]).includes(raw ?? '')
    ? (raw as AgyEffortSlug)
    : fallback;
}

export function resolveBridgeConfig(raw: RawPluginConfig = {}): ResolvedBridgeConfig {
  const plain = unwrapVolatileConfig(raw);
  const providerId = text(plain.providerId) ?? DEFAULT_PROVIDER_ID;
  const providerName = text(plain.providerName) ?? DEFAULT_PROVIDER_NAME;
  const agyPath = text(plain.agyPath);
  const workingDirectory = text(plain.workingDirectory);

  const idleMinutes = Math.max(0, Number(plain.idleMinutes ?? 60));
  const idleTtlMs = Number.isFinite(idleMinutes) ? Math.round(idleMinutes * 60_000) : 3_600_000;
  const batchWindowMs = clampNatural(plain.batchWindowMs, 25, 0, 500);
  const startupTimeoutMs = clampNatural(plain.startupTimeoutMs, 30_000, 3_000, 120_000);
  const requestTimeoutMs = clampNatural(plain.requestTimeoutMs, DEFAULT_REQUEST_TIMEOUT_MS, 0, 3_600_000);
  const maxToolOutputBytesRaw = clampNatural(plain.maxToolOutputBytes, 0, 0, 67_108_864);
  const maxToolOutputBytes = maxToolOutputBytesRaw > 0 ? maxToolOutputBytesRaw : 0;
  const maxContextWindow = clampNatural(
    plain.maxContextWindow,
    DEFAULT_MAX_CONTEXT_WINDOW,
    0,
    2_097_152,
  );
  const proxy = text(plain.proxy);
  const imageTimeoutMs = clampNatural(plain.imageTimeoutMs, 240_000, 30_000, 1_800_000);
  const imageMaxBytes = clampNatural(plain.imageMaxBytes, 20_971_520, 1_024, 268_435_456);

  return {
    providerId,
    providerName,
    codexEnabled: plain.codexEnabled !== false,
    codexPersistThreads: plain.codexPersistThreads === true,
    codexPath: text(plain.codexPath),
    agyPath,
    workingDirectory,
    queueLimit: clampNatural(plain.queueLimit, DEFAULT_QUEUE_LIMIT, 0, 4096),
    queueTimeoutMs: clampNatural(plain.queueTimeoutMs, DEFAULT_QUEUE_TIMEOUT_MS, 1, 3_600_000),
    poolSize: clampNatural(plain.poolSize, DEFAULT_POOL_SIZE, 1, MAX_POOL_SIZE),
    defaultModel: text(plain.defaultModel),
    defaultEffort: normalizeEffort(plain.defaultEffort),
    idleTtlMs,
    batchWindowMs,
    startupTimeoutMs,
    requestTimeoutMs,
    maxToolOutputBytes,
    maxContextWindow,
    resumeSessions: plain.resumeSessions !== false,
    cacheDir: text(plain.cacheDir),
    proxy,
    searchOverride: plain.searchOverride !== false,
    delegationGuide: plain.delegationGuide !== false,
    registerSubagentTools: plain.registerSubagentTools !== false,
    readImageAgy: plain.readImageAgy !== false,
    agyImageTool: plain.agyImageTool !== false,
    imageModel: text(plain.imageModel),
    imageEffort: text(plain.imageEffort) ? normalizeEffort(plain.imageEffort) : undefined,
    imageTimeoutMs,
    imageMaxBytes,
    imageOutputDir: text(plain.imageOutputDir),
    uiEnabled: plain.uiEnabled !== false,
    quota: {
      endpoint: text(plain.quotaEndpoint),
      apiKeyRef: text(plain.quotaApiKeyRef),
      apiKey: text(plain.quotaApiKey),
      minIntervalSec:
        Number.isFinite(Number(plain.quotaMinIntervalSec)) && Number(plain.quotaMinIntervalSec) > 0
          ? Number(plain.quotaMinIntervalSec)
          : undefined,
    },
  };
}
