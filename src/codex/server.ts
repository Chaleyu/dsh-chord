import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { promisify } from 'node:util';
import { CONTEXT_WINDOW_EXCEEDED_CODE, LlmError } from '@deepseek-ai/dsh-llm';
import { lineReader, parseFrame, record, type Frame } from '../acp-wire.js';
import { decideApproval, type Approval } from './approval.js';
import { AsyncEventQueue } from '../turn-queue.js';
import manifest from '../../package.json' with { type: 'json' };

type Dict = Record<string, unknown>;
type Notice = Extract<Frame, { method: string }>;

export interface ToolRequest {
  params: Dict;
  reply: (text: string, success: boolean) => void;
}

function codexEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/(_API_KEY|_TOKEN|_SECRET|_PASSWORD)$/.test(key) && key !== 'OPENAI_API_KEY') delete env[key];
  }
  return env;
}

export async function rawModels(binary: string, cwd: string, signal: AbortSignal): Promise<unknown[]> {
  try {
    const { stdout } = await promisify(execFile)(binary, ['debug', 'models'], {
      cwd, signal, env: codexEnv(), windowsHide: true, timeout: 5000, maxBuffer: 16 * 1024 * 1024,
    });
    const result: unknown = JSON.parse(stdout);
    if (record(result) && Array.isArray(result.models)) return result.models;
  } catch {
    signal.throwIfAborted();
  }
  return [];
}

export class CodexServer {
  readonly #child: ChildProcessWithoutNullStreams;
  readonly #queue = new AsyncEventQueue<Notice | Error>();
  #signal: AbortSignal;
  readonly #shutdown = new AbortController();
  readonly #cwd: string;
  #ask?: Approval;
  #closed = false;
  #sequence = 0;
  #starting = false;
  #active?: { threadId: string; turnId: string };
  #pending?: { id: number; resolve: (result: Dict) => void; reject: (error: Error) => void };

  constructor(binary: string, cwd: string, signal: AbortSignal) {
    signal.throwIfAborted();
    this.#signal = signal;
    this.#cwd = cwd;
    this.#child = spawn(binary, ['app-server'], { cwd, env: codexEnv(), stdio: 'pipe', windowsHide: true });
    this.#child.stderr.resume();
    const read = lineReader(line => this.#receive(parseFrame(line)));
    this.#child.stdout.on('data', (chunk: Buffer) => {
      try { read(chunk); } catch (error) { this.close(new Error('Invalid Codex response', { cause: error })); }
    });
    this.#child.on('error', error => this.close(error));
    this.#child.stdin.on('error', error => this.close(error));
    this.#child.stdout.on('error', error => this.close(error));
    this.#child.once('exit', code => this.close(new Error('Codex App Server exited: ' + code)));
    signal.addEventListener('abort', this.#cancel, { once: true });
  }

  bind(signal: AbortSignal, ask?: Approval) {
    this.#signal.removeEventListener('abort', this.#cancel);
    signal.throwIfAborted();
    this.#signal = signal;
    this.#ask = ask;
    signal.addEventListener('abort', this.#cancel, { once: true });
  }

  get closed() { return this.#shutdown.signal; }

  #cancel = () => this.close(this.#signal.reason instanceof Error ? this.#signal.reason : new Error('Codex cancelled'));

  close(error = new Error('Codex connection closed')) {
    if (this.#closed) return;
    this.#closed = true;
    this.#shutdown.abort(error);
    this.#signal.removeEventListener('abort', this.#cancel);
    this.#pending?.reject(error);
    this.#pending = undefined;
    this.#queue.push(error);
    if (this.#active && this.#child.stdin.writable) {
      this.#send({ id: ++this.#sequence, method: 'turn/interrupt', params: this.#active });
    }
    this.#child.stdin.end();
    if (this.#child.exitCode === null && !this.#child.signalCode) {
      const timer = setTimeout(() => this.#child.kill('SIGKILL'), 2000);
      timer.unref();
      this.#child.once('exit', () => clearTimeout(timer));
    }
  }

  #send(data: Dict) {
    this.#child.stdin.write(JSON.stringify(data) + '\n');
  }

  #receive(frame: Frame) {
    if (this.#closed) return;
    if ('method' in frame) {
      if (frame.id !== undefined && !this.#active && !this.#starting) {
        this.#send({ id: frame.id, error: { code: -32601, message: 'No active Codex turn' } });
        return;
      }
      if (frame.id !== undefined || ['item/started', 'item/agentMessage/delta', 'item/completed', 'turn/completed'].includes(frame.method)) {
        this.#queue.push(frame);
      }
      return;
    }
    const pending = this.#pending;
    if (!pending || pending.id !== frame.id) return;
    this.#pending = undefined;
    if (frame.error) pending.reject(new Error('Codex: ' + frame.error.message));
    else if (record(frame.result)) pending.resolve(frame.result);
    else pending.reject(new Error('Invalid Codex response body'));
  }

  request(method: string, params: Dict): Promise<Dict> {
    this.#signal.throwIfAborted();
    if (this.#closed || this.#pending) throw new Error('Codex connection unavailable');
    const id = ++this.#sequence;
    return new Promise((resolve, reject) => {
      this.#pending = { id, resolve, reject };
      this.#send({ id, method, params });
    });
  }

  async initialize() {
    await this.request('initialize', { capabilities: { experimentalApi: true }, clientInfo: { name: manifest.name, title: 'DSH Chord', version: manifest.version } });
    this.#send({ method: 'initialized' });
  }

  async *turn(threadId: string, text: string, model: string, effort?: string): AsyncGenerator<string | ToolRequest, string> {
    this.#starting = true;
    const { turn } = await this.request('turn/start', {
      threadId, model, effort, input: [{ type: 'text', text, text_elements: [] }],
    });
    if (!record(turn) || typeof turn.id !== 'string' || !turn.id) throw new Error('Missing Codex turn id');
    this.#starting = false;
    this.#active = { threadId, turnId: turn.id };
    const seen = new Set<string>();
    const patches = new Map<string, unknown>();
    for (;;) {
      this.#signal.throwIfAborted();
      const event = (await this.#queue.next()).value;
      if (event instanceof Error) throw event;
      const { method, params, id }: Notice = event;
      if (id !== undefined) {
        const matches = params.threadId === threadId && params.turnId === turn.id;
        if (method === 'item/tool/call') {
          const reply = (text: string, success: boolean) => {
            if (!this.#closed) this.#send({ id, result: { success, contentItems: [{ type: 'inputText', text }] } });
          };
          if (matches) yield { params, reply };
          else reply('Unknown Codex turn', false);
        } else if (method === 'item/permissions/requestApproval') {
          this.#send({ id, result: { permissions: {}, scope: 'turn' } });
        } else if (method === 'item/commandExecution/requestApproval' || method === 'item/fileChange/requestApproval') {
          const patch = typeof params.itemId === 'string' ? patches.get(params.itemId) : undefined;
          const result = matches && typeof params.itemId === 'string'
            ? await decideApproval(method, params, patch, this.#cwd, this.#ask, this.closed)
            : { decision: 'decline' };
          if (!this.#closed) this.#send({ id, result });
        } else {
          this.#send({ id, error: { code: -32601, message: 'Unsupported interactive request' } });
        }
        continue;
      }
      if (params.threadId !== threadId) continue;
      if (method === 'turn/completed') {
        const result = params.turn;
        if (!record(result) || result.id !== turn.id) continue;
        this.#active = undefined;
        if (result.status !== 'completed') {
          if (record(result.error) && result.error.codexErrorInfo === 'contextWindowExceeded') {
            throw new LlmError('Codex context window exceeded / 超出 Codex 上下文容量', CONTEXT_WINDOW_EXCEEDED_CODE);
          }
          const reason = record(result.error) ? result.error.message : result.status;
          throw new Error('Codex turn failed: ' + String(reason));
        }
        return turn.id;
      }
      if (params.turnId !== turn.id) continue;
      const item = params.item;
      if (record(item) && item.type === 'fileChange' && typeof item.id === 'string') {
        if (method === 'item/started') patches.set(item.id, item.changes);
        if (method === 'item/completed') patches.delete(item.id);
      }
      if (method === 'item/agentMessage/delta' && typeof params.itemId === 'string' && typeof params.delta === 'string' && params.delta) {
        if (!seen.has(params.itemId) && seen.size) yield '\n\n';
        seen.add(params.itemId);
        yield params.delta;
      } else if (method === 'item/completed' && record(item) && item.type === 'agentMessage' &&
          typeof item.id === 'string' && !seen.has(item.id) && typeof item.text === 'string' && item.text) {
        if (seen.size) yield '\n\n';
        seen.add(item.id);
        yield item.text;
      }
    }
  }
}
