import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, writeFile, readFile, stat, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import type { LarkChannel } from '@larksuite/channel';
import { MediaCache } from '../../../src/media/cache';
import { toPromptAttachment } from '../../../src/media/attachment';
const roots: string[] = [];
afterEach(async () => { for (const root of roots.splice(0)) { if (!resolve(root).startsWith(resolve(tmpdir()) + sep) || !root.includes('lark-media-review-')) throw new Error('Unsafe test cleanup'); await rm(root, {recursive:true, force:true}); } });
async function setup(fail = false) {
  const root = await mkdtemp(join(tmpdir(), 'lark-media-review-')); roots.push(root);
  const downloadResourceToFile = vi.fn(async (_id: string, key: string, _type: string, file: string) => { await writeFile(file, key); if (fail) throw new Error('download unavailable'); return {contentType:'image/png'}; });
  const cache = new MediaCache({downloadResourceToFile} as unknown as LarkChannel, root);
  return {root,cache,downloadResourceToFile};
}
const item = (key: string) => ({messageId:'om_test',resource:{type:'image' as const,fileKey:key,fileName:'screenshot.png'}});
describe('review media lifetime regressions', () => {
  it('counts duplicate content once and does not delete accepted images', async () => { const {cache}=await setup(); const batch=await cache.resolve(Array.from({length:11},()=>item('same'))); expect(batch.every(x=>x.decision==='accepted')).toBe(true); expect(await readFile(batch[0]!.absPath,'utf8')).toBe('same'); (batch as typeof batch & {release?:()=>void}).release?.(); });
  it('protects another active run from capacity eviction until its lease is released', async () => { const {cache}=await setup(); const a=await cache.resolve([item('aaaa')],{cacheMaxBytes:5}); const b=await cache.resolve([item('bbbb')],{cacheMaxBytes:5}); expect(await readFile(a[0]!.absPath,'utf8')).toBe('aaaa'); (a as typeof a & {release?:()=>void}).release?.(); (b as typeof b & {release?:()=>void}).release?.(); const c=await cache.resolve([item('cccc')],{cacheMaxBytes:5}); await expect(stat(a[0]!.absPath)).rejects.toThrow(); (c as typeof c & {release?:()=>void}).release?.(); });
  it('actually expires stale unleased files, but keeps stale active attachments', async () => { const {root,cache}=await setup(); const a=await cache.resolve([item('active')]); const stale=join(root,'stale.png'); await writeFile(stale,'stale'); const old=new Date(Date.now()-10000); await utimes(stale,old,old); await utimes(a[0]!.absPath,old,old); const b=await cache.resolve([item('new')],{cacheTtlMs:100}); await expect(stat(stale)).rejects.toThrow(); expect(await readFile(a[0]!.absPath,'utf8')).toBe('active'); (a as typeof a & {release?:()=>void}).release?.(); (b as typeof b & {release?:()=>void}).release?.(); });
  it('retains a failed evidence item and cleans its owned partial download', async () => { const {root,cache}=await setup(true); const batch=await cache.resolve([item('partial')]); expect(batch).toHaveLength(1); expect(batch[0]).toMatchObject({decision:'rejected',rejectionReason:'download-failed',originalName:'screenshot.png'}); const {readdir}=await import('node:fs/promises'); expect((await readdir(root)).filter(x=>x.startsWith('.tmp-'))).toEqual([]); (batch as typeof batch & {release?:()=>void}).release?.(); });
  it('includes the original evidence filename in the model prompt', async () => { const {cache}=await setup(); const batch=await cache.resolve([item('ok')]); expect(toPromptAttachment(batch[0]!)).toHaveProperty('originalName','screenshot.png'); (batch as typeof batch & {release?:()=>void}).release?.(); });
});
