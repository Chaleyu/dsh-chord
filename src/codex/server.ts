import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { lineReader, parseFrame, record, type Frame } from '../acp-wire.js';
import { AsyncEventQueue } from '../turn-queue.js';
import manifest from '../../package.json' with { type: 'json' };

type Dict = Record<string, unknown>;
type Notice = Extract<Frame, { method: string }>;

export class CodexServer {
  readonly #child: ChildProcessWithoutNullStreams;
  readonly #queue = new AsyncEventQueue<Notice | Error>();
  readonly #signal: AbortSignal;
  #closed = false;
  #sequence = 0;
  #active?: { threadId: string; turnId: string };
  #pending?: { id: number; resolve: (result: Dict) => void; reject: (error: Error) => void };

  constructor(binary: string, cwd: string, signal: AbortSignal) {
    signal.throwIfAborted();
    this.#signal = signal;
    const env = { ...process.env };
    for (const key of Object.keys(env)) {
      if (/(_API_KEY|_TOKEN|_SECRET|_PASSWORD)$/.test(key) && key !== 'OPENAI_API_KEY') delete env[key];
    }
    this.#child = spawn(binary, ['app-server'], { cwd, env, stdio: 'pipe', windowsHide: true });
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

  #cancel = () => this.close(this.#signal.reason instanceof Error ? this.#signal.reason : new Error('Codex cancelled'));

  close(error = new Error('Codex connection closed')) {
    if (this.#closed) return;
    this.#closed = true;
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
      if (frame.id === undefined) {
        if (['item/agentMessage/delta', 'item/completed', 'turn/completed'].includes(frame.method)) this.#queue.push(frame);
      } else if (['item/commandExecution/requestApproval', 'item/fileChange/requestApproval'].includes(frame.method)) {
        this.#send({ id: frame.id, result: { decision: 'decline' } });
      } else {
        this.#send({ id: frame.id, error: { code: -32601, message: 'Unsupported interactive request' } });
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
    await this.request('initialize', { clientInfo: { name: manifest.name, title: 'DSH Chord', version: manifest.version } });
    this.#send({ method: 'initialized' });
  }

  async *turn(threadId: string, text: string, model: string, effort?: string) {
    const { turn } = await this.request('turn/start', {
      threadId, model, effort, input: [{ type: 'text', text, text_elements: [] }],
    });
    if (!record(turn) || typeof turn.id !== 'string' || !turn.id) throw new Error('Missing Codex turn id');
    this.#active = { threadId, turnId: turn.id };
    const seen = new Set<string>();
    for (;;) {
      this.#signal.throwIfAborted();
      const event = (await this.#queue.next()).value;
      if (event instanceof Error) throw event;
      const { method, params }: Notice = event;
      if (params.threadId !== threadId) continue;
      if (method === 'turn/completed') {
        const result = params.turn;
        if (!record(result) || result.id !== turn.id) continue;
        this.#active = undefined;
        if (result.status !== 'completed') {
          const reason = record(result.error) ? result.error.message : result.status;
          throw new Error('Codex turn failed: ' + String(reason));
        }
        return turn.id;
      }
      if (params.turnId !== turn.id) continue;
      const item = params.item;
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
