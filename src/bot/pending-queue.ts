import type { NormalizedMessage } from '@larksuite/channel';
import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, openSync, fsyncSync, closeSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { log } from '../core/logger';
interface Entry {
  messages: NormalizedMessage[];
  enqueuedAt: number;
  timer?: NodeJS.Timeout;
}
interface StoredEntry {
  reason?: 'expired' | 'interrupted';
  scope: string;
  messages: NormalizedMessage[];
  enqueuedAt: number;
}
interface Journal {
  version: 1;
  queued: StoredEntry[];
  running: StoredEntry[];
  interrupted: StoredEntry[];
  seen: string[];
}
export interface PendingQueueOptions {
  journalFile?: string;
  startPaused?: boolean;
  maxScopeMessages?: number;
  maxTotalMessages?: number;
  maxJournalBytes?: number;
  maxAgeMs?: number;
}
const shared = new Map<string, PendingQueue>();
/** LOCAL PATCH: one in-process journal owner across connect-before-disconnect reconnects. */
export function sharedPendingQueue(file: string, delay: number, callback: (scope: string, messages: NormalizedMessage[]) => void): PendingQueue {
  const key = process.platform === 'win32' ? resolve(file).toLowerCase() : resolve(file);
  const existing = shared.get(key);
  if (existing && !existing.closed)
    return existing;
  const queue = new PendingQueue(delay, callback, { journalFile: file, startPaused: true });
  shared.set(key, queue);
  return queue;
}
export class PendingQueue {
  private map = new Map<string, Entry>();
  private running = new Map<string, StoredEntry>();
  private interrupted: StoredEntry[] = [];
  private seen = new Set<string>();
  private blocked = new Set<string>();
  private owner: symbol | undefined;
  private paused: boolean;
  closed = false;
  constructor(private readonly delayMs: number, private onFlush: (scope: string, msgs: NormalizedMessage[]) => void, private readonly options: PendingQueueOptions = {}) {
    this.paused = options.startPaused === true;
    if (options.journalFile)
      this.restore(options.journalFile);
    if (!this.paused)
      for (const scope of this.map.keys())
        this.arm(scope);
  }
  push(scope: string, msg: NormalizedMessage): number {
    if (this.closed)
      throw Error('Queue is closed');
    if (this.seen.has(msg.messageId))
      return this.map.get(scope)?.messages.length ?? 0;
    const previous = this.map.get(scope), messages = [...(previous?.messages ?? []), msg];
    const total = [...this.map.values()].reduce((n, e) => n + e.messages.length, 0) + 1;
    if (messages.length > (this.options.maxScopeMessages ?? 100) || total > (this.options.maxTotalMessages ?? 1000))
      throw Error('Queue input limit reached');
    const entry: Entry = { messages, enqueuedAt: previous?.enqueuedAt ?? Date.now() };
    this.map.set(scope, entry);
    this.seen.add(msg.messageId);
    try {
      this.save();
    }
    catch (err) {
      if (previous)
        this.map.set(scope, previous);
      else
        this.map.delete(scope);
      this.seen.delete(msg.messageId);
      throw err;
    }
    while (this.seen.size > 4096)
      this.seen.delete(this.seen.values().next().value!);
    if (previous?.timer)
      clearTimeout(previous.timer);
    this.arm(scope);
    return messages.length;
  }
  cancel(scope: string): NormalizedMessage[] {
    const entry = this.map.get(scope); if (!entry)
      return []; if (entry.timer)
      clearTimeout(entry.timer); this.map.delete(scope); this.save(); return entry.messages;
  }
  cancelAll(): void {
    for (const entry of this.map.values())
      if (entry.timer)
        clearTimeout(entry.timer); this.map.clear(); this.blocked.clear(); this.save();
  }
  isBlocked(scope: string): boolean { return this.blocked.has(scope); }
  block(scope: string): void {
    this.blocked.add(scope); const e = this.map.get(scope); if (e?.timer) {
      clearTimeout(e.timer);
      e.timer = undefined;
    } log.info('queue', 'blocked', { scope, queued: e?.messages.length ?? 0 });
  }
  unblock(scope: string): void {
    if (this.closed)
      return; this.blocked.delete(scope); this.arm(scope); log.info('queue', 'unblocked', { scope, queued: this.map.get(scope)?.messages.length ?? 0 });
  }
  complete(scope: string): void {
    if (this.closed)
      return; this.running.delete(scope); try {
        this.save();
      }
    catch (err) {
      log.fail('queue', err, { scope, stage: 'complete' });
    }
  }
  activate(owner: symbol, callback: (scope: string, msgs: NormalizedMessage[]) => void): void {
    if (this.closed)
      throw Error('Queue is closed'); this.owner = owner; this.onFlush = callback; this.paused = false; for (const scope of this.map.keys())
      this.arm(scope);
  }
  releaseOwner(owner: symbol): void {
    if (this.owner === owner)
      this.close();
  }
  recovered(): readonly StoredEntry[] { return this.interrupted; }
  ackRecovered(scope: string): void { this.interrupted = this.interrupted.filter(x => x.scope !== scope); this.save(); }
  /** Preserve pending and claimed batches; running work is never automatically replayed. */
  close(): void {
    if (this.closed)
      return; try {
        this.save();
      }
    catch (err) {
      log.fail('queue', err, { stage: 'close' });
    } this.closed = true; for (const entry of this.map.values())
      if (entry.timer)
        clearTimeout(entry.timer);
  }
  private arm(scope: string): void {
    const e = this.map.get(scope); if (!e || this.closed || this.paused || this.blocked.has(scope))
      return; if (e.timer)
      clearTimeout(e.timer); e.timer = setTimeout(() => this.flush(scope), this.delayMs);
  }
  private flush(scope: string): void {
    const e = this.map.get(scope);
    if (!e || this.closed || this.paused || this.blocked.has(scope))
      return;
    this.map.delete(scope);
    this.running.set(scope, { scope, messages: e.messages, enqueuedAt: e.enqueuedAt });
    try {
      this.save();
    }
    catch (err) {
      this.running.delete(scope);
      this.map.set(scope, e);
      log.fail('queue', err, { scope });
      return;
    }
    this.blocked.add(scope);
    try {
      this.onFlush(scope, e.messages);
    }
    catch (err) {
      log.fail('queue', err, { scope, batchSize: e.messages.length });
    }
  }
  private restore(file: string): void {
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    }
    catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT')
        return;
      throw err;
    }
    if (Buffer.byteLength(text) > (this.options.maxJournalBytes ?? 16 * 1024 * 1024))
      throw Error('Queue journal size limit exceeded');
    const j = JSON.parse(text) as Journal;
    if (j.version !== 1 || ![j.queued, j.running, j.interrupted, j.seen].every(Array.isArray))
      throw Error('Invalid queue journal; preserved for manual recovery');
    const cutoff = Date.now() - (this.options.maxAgeMs ?? 86400000);
    const valid = (row: StoredEntry) => typeof row.scope === 'string' && Array.isArray(row.messages) && row.messages.length > 0 && typeof row.enqueuedAt === 'number' && row.messages.every(m => typeof m.messageId === 'string' && typeof m.chatId === 'string' && Array.isArray(m.resources));
    if (![...j.queued, ...j.running, ...j.interrupted].every(valid))
      throw Error('Invalid queue entry; preserved for manual recovery');
    this.interrupted = [...j.interrupted, ...j.running.map(row => ({ ...row, reason: 'interrupted' as const }))];
    for (const row of j.queued) {
      if (row.enqueuedAt >= cutoff)
        this.map.set(row.scope, { messages: row.messages, enqueuedAt: row.enqueuedAt });
      else
        this.interrupted.push({ ...row, reason: 'expired' });
    }
    for (const id of j.seen.slice(-4096))
      if (typeof id === 'string')
        this.seen.add(id);
  }
  private save(): void {
    const file = this.options.journalFile;
    if (!file)
      return;
    const value: Journal = { version: 1, queued: [...this.map].map(([scope, e]) => ({ scope, messages: e.messages, enqueuedAt: e.enqueuedAt })), running: [...this.running.values()], interrupted: this.interrupted, seen: [...this.seen].slice(-4096) };
    // Preserve DAG metadata, bound deep payloads, and remove cyclic SDK references only.
    const ancestors: object[] = [];
    const text = JSON.stringify(value, function (this: unknown, _key: string, v: unknown) {
      if (!v || typeof v !== 'object')
        return v; while (ancestors.length && ancestors[ancestors.length - 1] !== this)
        ancestors.pop(); if (ancestors.includes(v))
        return '[CIRCULAR]'; if (ancestors.length > 32)
        return '[MAX_DEPTH]'; ancestors.push(v); return v;
    });
    if (Buffer.byteLength(text) > (this.options.maxJournalBytes ?? 16 * 1024 * 1024))
      throw Error('Queue journal size limit exceeded');
    mkdirSync(dirname(file), { recursive: true });
    const temp = file + '.tmp-' + process.pid;
    try {
      const fd = openSync(temp, 'w', 0o600);
      try {
        writeFileSync(fd, text);
        fsyncSync(fd);
      }
      finally {
        closeSync(fd);
      }
      for (let attempt = 0; ; attempt++) {
        try {
          renameSync(temp, file);
          break;
        }
        catch (err) {
          const code = (err as NodeJS.ErrnoException).code;
          if (attempt >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(code ?? ''))
            throw err;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * (attempt + 1));
        }
      }
    }
    finally {
      rmSync(temp, { force: true });
    }
  }
}
