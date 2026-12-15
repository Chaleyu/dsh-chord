import type { ReasoningEffortId } from '@deepseek-ai/dsh-llm';

export const EFFORT_ORDER = ['minimal', 'low', 'medium', 'high', 'extra', 'xhigh', 'max', 'ultra', 'persistent'] as const;
export type AgyEffortSlug = (typeof EFFORT_ORDER)[number];

export interface AcpAvailableModel {
  modelId: string;
  name: string;
  description?: string;
}

export interface AcpSubscriptionTier {
  id?: string;
  name?: string;
  upgradeUri?: string;
}

export interface CatalogModelEntry {
  id: string;
  name: string;
  description?: string;
  effortToRawModelId: ReadonlyMap<AgyEffortSlug, string>;
  defaultEffort?: AgyEffortSlug;
  standaloneRawModelId?: string;
  contextWindow: number;
}

export interface CatalogSnapshot {
  updatedAt: number;
  tier?: AcpSubscriptionTier;
  rawModels: readonly AcpAvailableModel[];
  entries: readonly CatalogModelEntry[];
}

export type AcpPromptPart =
  | {
      type: 'text';
      text: string;
    }
  | {
      type: 'image';
      data: string;
      mimeType: string;
    };

export interface AcpPromptUsage {
  inputTokens?: number;
  outputTokens?: number;
  cachedReadTokens?: number;
  cachedWriteTokens?: number;
  thoughtTokens?: number;
  totalTokens?: number;
}

export interface AcpPromptResponse {
  stopReason?: string;
  usage?: AcpPromptUsage;
}

export type McpToolResultContentItem =
  | {
      type: 'text';
      text: string;
    }
  | {
      type: 'image';
      data: string;
      mimeType: string;
    };

export interface McpToolCallResolution {
  content?: readonly McpToolResultContentItem[];
  text?: string;
  isError?: boolean;
}

export interface PendingMcpToolCall {
  toolCallId: string;
  toolName: string;
  argumentsJson: string;
  receivedAt: number;
  resolve: (result: McpToolCallResolution) => void;
  cancel: (reason?: string) => void;
}

export interface AgyReplayMetadata {
  version: 1;
  dshSessionId?: string;
  acpSessionId: string;
  rawModelId: string;
  syncedMessageCount: number;
  lastAnchorId?: string;
  toolsFingerprint: string;
  historyPrefixDigest?: string;
  cachedPromptBaseline?: number;
  baselineUpdatedAt?: number;
}

export interface ResolvedAgyAcpConfig {
  providerId: string;
  providerName: string;
  agyPath?: string;
  workingDirectory?: string;
  poolSize: number;
  queueLimit?: number;
  queueTimeoutMs?: number;
  idleTtlMs: number;
  batchWindowMs: number;
  startupTimeoutMs: number;
  requestTimeoutMs: number;
  maxToolOutputBytes: number;
  maxContextWindow: number;
  resumeSessions: boolean;
  cacheDir?: string;
}

export interface ResolvedBridgeConfig extends ResolvedAgyAcpConfig {
  codexEnabled: boolean;
  codexPersistThreads: boolean;
  codexPath?: string;
  defaultModel?: string;
  defaultEffort: AgyEffortSlug;
  proxy?: string;
  searchOverride: boolean;
  delegationGuide: boolean;
  registerSubagentTools: boolean;
  readImageAgy: boolean;
  agyImageTool: boolean;
  imageModel?: string;
  imageEffort?: AgyEffortSlug;
  imageTimeoutMs: number;
  imageMaxBytes: number;
  imageOutputDir?: string;
  uiEnabled: boolean;
  quota: {
    endpoint?: string;
    apiKeyRef?: string;
    apiKey?: string;
    minIntervalSec?: number;
  };
}

export interface AgyAuxTextOptions {
  prompt: string;
  model?: string;
  reasoningEffort?: AgyEffortSlug | string;
  signal?: AbortSignal;
  builtinTools?: readonly string[];
  allowedBuiltinTools?: readonly string[];
}

export interface AgyVisionOptions extends Omit<AgyAuxTextOptions, 'prompt'> {
  prompt: string;
  data: Uint8Array;
  mimeType: string;
}

export interface AgyDoctorReport {
  ok: boolean;
  agyPath?: string;
  agyVersion?: string;
  stateDir: string;
  stateDirWritable: boolean;
  protocolVersion?: number;
  capabilities?: {
    image: boolean;
    loadSession: boolean;
    systemPromptAppend: boolean;
  };
  tier?: AcpSubscriptionTier;
  rawModelCount: number;
  familyModels: Array<{
    id: string;
    name: string;
    efforts: ReasoningEffortId[];
    defaultEffort?: ReasoningEffortId;
  }>;
  error?: string;
}
