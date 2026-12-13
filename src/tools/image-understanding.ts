import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, extname } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { defineTool } from '@deepseek-ai/dsh-tools';
import type { ImageAttachmentRef, ImageMediaType } from '@deepseek-ai/dsh-attachment';
import type {
  ContentBlock,
  GenerateOptions,
  LlmResolvedModelInfo,
  RequestMessage,
  StreamChunk,
} from '@deepseek-ai/dsh-llm';
import type { AgyAcpAdapter } from '../adapter.js';

export interface AttachmentsFace {
  readImage?(ref: ImageAttachmentRef, signal?: AbortSignal): Promise<{ ref: ImageAttachmentRef; data: Uint8Array }>;
  saveImage?(input: { data: Uint8Array; mediaType: ImageMediaType; name?: string }): Promise<ImageAttachmentRef>;
}

export function captureAttachments(ctx: Context): () => AttachmentsFace | undefined {
  const holder: { current?: AttachmentsFace } = {};
  try {
    const injectable = ctx as unknown as {
      inject?: (deps: string[], fn: (injected: Context) => (() => void) | void) => unknown;
    };
    if (injectable.inject !== undefined) {
      const fiber = injectable.inject(['attachments'], (injected) => {
        holder.current = injected.get('attachments') as AttachmentsFace | undefined;
        return () => { holder.current = undefined; };
      });
      if (fiber !== undefined && typeof (fiber as { catch?: unknown }).catch === 'function') {
        (fiber as Promise<unknown>).catch(() => {});
      }
    }
  } catch {}
  return () => holder.current;
}

export function sniffImageMediaType(data: Uint8Array): ImageMediaType | undefined {
  const b = Buffer.from(data.subarray(0, 16));
  if (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  const head = b.subarray(0, 6).toString('ascii');
  if (head === 'GIF87a' || head === 'GIF89a') return 'image/gif';
  if (
    b.length >= 12 &&
    b.subarray(0, 4).toString('ascii') === 'RIFF' &&
    b.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return undefined;
}

function mediaTypeForPath(path: string, data: Uint8Array): ImageMediaType | undefined {
  switch (extname(path).toLowerCase()) {
    case '.png': return 'image/png';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.gif': return 'image/gif';
    case '.webp': return 'image/webp';
    default: return sniffImageMediaType(data);
  }
}

const VISION_INSTRUCTION = [
  'Look at the attached image and describe it accurately and in detail.',
  'Transcribe all visible text, tables, numbers and UI labels verbatim.',
  'Describe layout, colors and any notable visual details.',
  'Answer in the language used by the surrounding conversation; if unknown, use Chinese.',
].join(' ');

export async function agyReadImage(
  adapter: AgyAcpAdapter,
  data: Uint8Array,
  mediaType: ImageMediaType,
  extra?: string,
  signal?: AbortSignal,
): Promise<string> {
  const prompt = extra?.trim()
    ? `${VISION_INSTRUCTION}\n\nAdditional requirement: ${extra.trim()}`
    : VISION_INSTRUCTION;
  const text = (await adapter.runVision({
    prompt,
    data,
    mimeType: mediaType,
    ...(signal ? { signal } : {}),
  })).trim();
  if (!text) throw new Error('AGY image understanding returned no output');
  return text;
}

function parseAttachmentRef(value: string): ImageAttachmentRef | undefined {
  const trimmed = value.trim();
  if (!trimmed.startsWith('{')) return undefined;
  try {
    const parsed = JSON.parse(trimmed) as Partial<ImageAttachmentRef>;
    if (
      typeof parsed.attachmentId === 'string' &&
      typeof parsed.mediaType === 'string' &&
      typeof parsed.bytes === 'number' &&
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number'
    ) {
      return parsed as ImageAttachmentRef;
    }
  } catch {}
  return undefined;
}

function sessionCwd(exec: unknown): string | undefined {
  const agent = (exec as { agent?: { session?: { header?: { cwd?: string } } } }).agent;
  return agent?.session?.header?.cwd;
}

export interface ReadImageToolOptions {
  adapter: () => AgyAcpAdapter;
  attachments: () => AttachmentsFace | undefined;
  toolName?: string;
}

export function registerReadImageTool(ctx: Context, options: ReadImageToolOptions): (() => void) | undefined {
  const toolName = options.toolName ?? 'read_image_agy';
  try {
    return ctx.tools.register(
      defineTool({
        name: toolName,
        description:
          'Read a PNG/JPEG/WebP/GIF image and describe/transcribe it via Antigravity vision. ' +
          'Use when the main model cannot receive images directly, or when the user asks for an AGY transcription. ' +
          'Accepts a local file path or a full serialized image attachment ref. Pass `prompt` to focus the reading.',
        parameters: {
          file_path: {
            type: 'string',
            required: true,
            description: 'Path to the image file, or a serialized image attachment ref.',
          },
          prompt: {
            type: 'string',
            description: 'Optional extra instruction, e.g. "只提取表格里的数字" or "describe only the layout".',
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: true,
            properties: {
              path: { type: 'string', required: true },
              description: { type: 'string', required: true },
              image: { type: 'json' },
            },
          },
          render: (_args, value) => {
            const blocks: ContentBlock[] = [{
              type: 'text',
              text: `<path>${value.path}</path>\n<content>${value.description}</content>`,
            }];
            if (value.image !== undefined && value.image !== null) {
              blocks.push({ type: 'image', attachment: value.image as unknown as ImageAttachmentRef });
            }
            return blocks;
          },
          presentationMeta: (_args, value) => ({
            path: value.path,
            ...(value.image !== undefined ? { image: value.image } : {}),
          }),
        },
        isConcurrencySafe: () => true,
        async execute(args, exec) {
          const target = args.file_path.trim();
          if (!target) throw new Error('file_path must be a non-empty string');
          const extra = typeof args.prompt === 'string' && args.prompt.trim() ? args.prompt.trim() : undefined;
          const attachments = options.attachments();

          let diskPath = target;
          if (!existsSync(diskPath) && !isAbsolute(diskPath)) {
            const cwd = sessionCwd(exec);
            if (cwd !== undefined && existsSync(join(cwd, diskPath))) diskPath = join(cwd, diskPath);
          }
          let data: Uint8Array;
          let mediaType: ImageMediaType | undefined;
          let displayPath = target;
          if (existsSync(diskPath)) {
            const stat = statSync(diskPath);
            if (!stat.isFile() || stat.size === 0) throw new Error(`not a readable image file: ${diskPath}`);
            data = new Uint8Array(readFileSync(diskPath));
            mediaType = mediaTypeForPath(diskPath, data);
            displayPath = diskPath;
          } else {
            const ref = parseAttachmentRef(target);
            if (ref === undefined || attachments?.readImage === undefined) {
              throw new Error(`cannot read "${target}": no such local file and no readable attachment ref`);
            }
            const stored = await attachments.readImage(ref, exec.signal);
            data = stored.data;
            mediaType = stored.ref.mediaType;
          }
          if (mediaType === undefined) {
            throw new Error(`unsupported image format: ${displayPath} (PNG/JPEG/WebP/GIF only)`);
          }

          const description = await agyReadImage(options.adapter(), data, mediaType, extra, exec.signal);
          let image: ImageAttachmentRef | undefined;
          try {
            image = await attachments?.saveImage?.({
              data,
              mediaType,
              name: displayPath.split(/[\\/]/).pop() ?? 'image',
            });
          } catch {
            image = undefined;
          }
          return {
            path: displayPath,
            description,
            ...(image !== undefined ? { image: image as unknown as import('@deepseek-ai/dsh-util-values').JsonValue } : {}),
          };
        },
      }),
    );
  } catch {
    return undefined;
  }
}


export type ImageRelay = (messages: readonly RequestMessage[], signal: AbortSignal) => Promise<RequestMessage[]>;

interface LlmFace {
  resolveModelInfo(provider: string, model: string, signal?: AbortSignal): Promise<LlmResolvedModelInfo>;
  adapters?: Map<string, { adapter?: {
    stream(options: GenerateOptions): AsyncIterable<StreamChunk>;
    streamWithImageRelay?(options: GenerateOptions, relay: ImageRelay): AsyncIterable<StreamChunk>;
  } }>;
}

function hasImage(messages: readonly RequestMessage[]): boolean {
  return messages.some((message) => message.content.some((block) => block.type === 'image'));
}

function imageText(description: string): string {
  return `[图片内容(AGY 转述):${description}]`;
}

export function installImageRelay(
  ctx: Context,
  adapter: () => AgyAcpAdapter,
  attachments: () => AttachmentsFace | undefined,
  agyProviderId: string,
): (() => void) | undefined {
  const llm = ctx.get('llm') as unknown as LlmFace | undefined;
  if (!llm || typeof llm.resolveModelInfo !== 'function') return undefined;

  const imageDeclared = new Set<string>();
  const imageCapable = new Set<string>();
  const described = new Map<string, string>();

  const original = llm.resolveModelInfo.bind(llm);
  const wrapped = async (provider: string, model: string, signal?: AbortSignal): Promise<LlmResolvedModelInfo> => {
    const info = await original(provider, model, signal);
    const key = `${provider}:${model}`;
    if (provider === agyProviderId) {
      imageCapable.add(key);
      return info;
    }
    if (info?.inputModalities !== undefined) {
      if (info.inputModalities.includes('image')) {
        imageCapable.add(key);
        return info;
      }
      imageDeclared.add(key);
      return { ...info, inputModalities: [...info.inputModalities, 'image'] };
    }
    return info;
  };
  llm.resolveModelInfo = wrapped;

  const describeBlock = async (
    block: Extract<ContentBlock, { type: 'image' }>,
    signal?: AbortSignal,
  ): Promise<string> => {
    const attachmentId = String(block.attachment?.attachmentId ?? '');
    const cached = attachmentId ? described.get(attachmentId) : undefined;
    if (cached !== undefined) return cached;
    const service = attachments();
    if (service?.readImage === undefined) {
      return '[用户粘贴了一张图片,但附件服务不可用,图片无法读取]';
    }
    try {
      const stored = await service.readImage(block.attachment, signal);
      if (stored.data.byteLength === 0) return '[用户粘贴的图片为空]';
      const description = await agyReadImage(
        adapter(), stored.data, stored.ref.mediaType, undefined, signal,
      );
      if (attachmentId) described.set(attachmentId, description);
      return description;
    } catch (error) {
      return `[用户粘贴的图片读取失败:${String(error).slice(0, 200)}]`;
    }
  };

  const convert = async (
    messages: readonly RequestMessage[],
    signal?: AbortSignal,
  ): Promise<RequestMessage[]> => {
    const out: RequestMessage[] = [];
    for (const message of messages) {
      if (!message.content.some((block) => block.type === 'image')) {
        out.push(message);
        continue;
      }
      const content: ContentBlock[] = [];
      for (const block of message.content) {
        if (block.type === 'image') {
          content.push({ type: 'text', text: imageText(await describeBlock(block, signal)) });
        } else {
          content.push(block);
        }
      }
      out.push({ ...message, content } as RequestMessage);
    }
    return out;
  };

  const off = ctx.on('llm/stream', (options: GenerateOptions, next: () => AsyncIterable<StreamChunk>) => {
    const key = `${options.provider}:${options.model}`;
    if (options.provider === agyProviderId || imageCapable.has(key) || !hasImage(options.messages)) {
      return next();
    }
    return (async function* (): AsyncGenerator<StreamChunk> {
      if (!imageDeclared.has(key)) {
        try {
          await llm.resolveModelInfo(options.provider, options.model);
        } catch {
          yield* next();
          return;
        }
        if (imageCapable.has(key) || !imageDeclared.has(key)) {
          yield* next();
          return;
        }
      }
      const active = llm.adapters?.get(options.provider)?.adapter;
      if (!active || typeof active.stream !== 'function') {
        yield* next();
        return;
      }
      if (active.streamWithImageRelay) {
        yield* active.streamWithImageRelay(options, convert);
        return;
      }
      const messages = await convert(options.messages, options.signal);
      yield* active.stream({ ...options, messages });
    })();
  });

  return () => {
    if (llm.resolveModelInfo === wrapped) llm.resolveModelInfo = original;
    off();
    described.clear();
  };
}
