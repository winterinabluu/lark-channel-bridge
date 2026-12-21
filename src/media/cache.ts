import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, utimes } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { LarkChannel, ResourceDescriptor } from '@larksuite/channel';
import { paths } from '../config/paths';
import { log } from '../core/logger';
import { normalizeAttachments, safeExtensionForMime, type AttachmentCandidate, type AttachmentKind, type AttachmentPolicyOptions, type NormalizedAttachment } from './attachment';
export type LocalAttachment = NormalizedAttachment;
export interface MediaBatch extends Array<LocalAttachment> {
  release?: () => void;
}
export interface MediaResolveOptions extends Partial<AttachmentPolicyOptions> {
  cacheMaxBytes?: number;
  cacheTtlMs?: number;
}
export interface ResourceRequest {
  messageId: string;
  resource: ResourceDescriptor;
}
interface CacheState {
  serial: Promise<void>;
  references: Map<string, number>;
}
// LOCAL PATCH: reconnect-created cache clients share the same active-file leases.
const states = new Map<string, CacheState>();
export class MediaCache {
  private readonly state: CacheState;
  private readonly rootDir: string;
  constructor(private readonly channel: LarkChannel, rootDir: string = paths.mediaDir) {
    this.rootDir = resolve(rootDir);
    this.state = states.get(this.rootDir) ?? { serial: Promise.resolve(), references: new Map() };
    states.set(this.rootDir, this.state);
  }
  resolve(items: ResourceRequest[], options: MediaResolveOptions = {}): Promise<MediaBatch> {
    const work = this.state.serial.then(() => this.resolveLocked(items, options));
    this.state.serial = work.then(() => undefined, () => undefined);
    return work;
  }
  private async resolveLocked(items: ResourceRequest[], options: MediaResolveOptions): Promise<MediaBatch> {
    await mkdir(this.rootDir, { recursive: true });
    const candidates: AttachmentCandidate[] = [];
    for (const item of items) {
      try {
        const file = await this.resolveOne(item);
        if (file)
          candidates.push(file);
      }
      catch (err) {
        log.fail('media', err, { fileKey: item.resource.fileKey });
        candidates.push({ absPath: '', kind: item.resource.type, size: 0, mime: defaultMime(item.resource.type), hash: '', source: 'lark', sourceMessageId: item.messageId, sourceFileKey: item.resource.fileKey, originalName: item.resource.fileName, failureReason: 'download-failed' });
      }
    }
    const batch = normalizeAttachments(candidates, options) as MediaBatch;
    const leased = new Set(batch.filter(x => x.decision === 'accepted').map(x => x.absPath));
    for (const file of leased)
      this.state.references.set(file, (this.state.references.get(file) ?? 0) + 1);
    let released = false;
    const release = () => {
      if (released)
        return; released = true; for (const file of leased) {
          const n = (this.state.references.get(file) ?? 1) - 1;
          if (n <= 0)
            this.state.references.delete(file);
          else
            this.state.references.set(file, n);
        }
    };
    Object.defineProperty(batch, 'release', { value: release, enumerable: false });
    try {
      const now = new Date();
      for (const file of leased)
        await utimes(file, now, now);
      await this.cleanup(options);
      return batch;
    }
    catch (err) {
      release();
      throw err;
    }
  }
  private async resolveOne(item: ResourceRequest): Promise<AttachmentCandidate | null> {
    const { messageId, resource: r } = item;
    if (r.type === 'sticker')
      return null;
    const tmpPath = join(this.rootDir, '.tmp-' + process.pid + '-' + Date.now() + '-' + Math.random().toString(36).slice(2));
    try {
      // SDK streams to disk but has no byte-limit option; the policy remains post-download.
      const { contentType } = await this.channel.downloadResourceToFile(messageId, r.fileKey, r.type === 'image' ? 'image' : 'file', tmpPath);
      const tmpStat = await stat(tmpPath);
      const hash = await hashFile(tmpPath);
      const mime = contentType ?? defaultMime(r.type);
      const absPath = join(this.rootDir, hash + '.' + safeExtensionForMime(mime));
      try {
        await stat(absPath);
      }
      catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT')
          throw err;
        await rename(tmpPath, absPath);
      }
      const candidate: AttachmentCandidate = { absPath, kind: r.type, size: tmpStat.size, mime, hash, source: 'lark', sourceMessageId: messageId, sourceFileKey: r.fileKey, ...(r.fileName ? { originalName: r.fileName } : {}) };
      log.info('media', 'downloaded', { path: absPath, size: candidate.size });
      return candidate;
    }
    finally {
      await rm(tmpPath, { force: true });
    }
  }
  private async cleanup(options: MediaResolveOptions): Promise<void> {
    const files = await Promise.all((await listFiles(this.rootDir)).map(async (path) => ({ path, ...await stat(path) })));
    let total = files.reduce((sum, file) => sum + file.size, 0);
    const cutoff = Date.now() - (options.cacheTtlMs ?? 0);
    for (const file of files.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
      if (this.state.references.has(file.path))
        continue;
      const expired = Number.isFinite(options.cacheTtlMs) && (options.cacheTtlMs ?? 0) > 0 && file.mtimeMs < cutoff;
      const over = Number.isFinite(options.cacheMaxBytes) && (options.cacheMaxBytes ?? 0) > 0 && total > (options.cacheMaxBytes ?? 0);
      if (!expired && !over)
        continue;
      await rm(file.path, { force: true });
      total -= file.size;
    }
  }
}
function defaultMime(kind: AttachmentKind): string { return kind === 'image' ? 'image/png' : kind === 'audio' ? 'audio/ogg' : kind === 'video' ? 'video/mp4' : 'application/octet-stream'; }
async function listFiles(root: string): Promise<string[]> {
  const out: string[] = []; for (const entry of await readdir(root, { withFileTypes: true }).catch(() => [])) {
    const full = join(root, entry.name);
    if (entry.isDirectory())
      out.push(...await listFiles(full));
    else if (entry.isFile())
      out.push(full);
  } return out;
}
async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256'); for await (const chunk of createReadStream(path))
    hash.update(chunk); return hash.digest('hex');
}
// LOCAL PATCH: startup/manual GC must respect the same active leases as capacity GC.
export async function gcMediaCache(maxAgeMs: number, root: string = paths.mediaDir): Promise<void> {
  if (!Number.isFinite(maxAgeMs) || maxAgeMs <= 0)
    return;
  const dir = resolve(root), state = states.get(dir);
  const clean = async () => {
    const cutoff = Date.now() - maxAgeMs; for (const file of await listFiles(dir)) {
      if (state?.references.has(file))
        continue;
      try {
        if ((await stat(file)).mtimeMs < cutoff)
          await rm(file, { force: true });
      }
      catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT')
          throw err;
      }
    }
  };
  if (!state) {
    await clean();
    return;
  }
  const work = state.serial.then(clean);
  state.serial = work.then(() => undefined, () => undefined);
  await work;
}
