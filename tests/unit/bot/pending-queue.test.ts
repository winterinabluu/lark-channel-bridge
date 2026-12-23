import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import type { NormalizedMessage } from '@larksuite/channel';
import { PendingQueue, sharedPendingQueue } from '../../../src/bot/pending-queue';
const roots:string[]=[];
afterEach(()=>{vi.useRealTimers();for(const root of roots.splice(0)){if(!resolve(root).startsWith(resolve(tmpdir())+sep)||!root.includes('lark-queue-review-'))throw Error('Unsafe cleanup');rmSync(root,{recursive:true,force:true});}});
function file(){const root=mkdtempSync(join(tmpdir(),'lark-queue-review-'));roots.push(root);return join(root,'pending.json');}
const msg=(id:string)=>({messageId:id,chatId:'oc_test',chatType:'group',senderId:'ou_owner',content:'debug',resources:[],mentions:[],mentionedBot:true,rawContentType:'text',raw:{},mentionAll:false,createTime:Date.now()} as NormalizedMessage);
describe('durable debug queue',()=>{
 it('persists before returning a queue receipt and restores queued evidence',()=>{const p=file();const a=new PendingQueue(600,()=>{}, {journalFile:p});a.push('oc_test',msg('om_1'));expect(JSON.parse(readFileSync(p,'utf8')).queued[0].messages[0].messageId).toBe('om_1');a.close();vi.useFakeTimers();const callback=vi.fn();const b=new PendingQueue(600,callback,{journalFile:p});vi.advanceTimersByTime(601);expect(callback).toHaveBeenCalledWith('oc_test',expect.arrayContaining([expect.objectContaining({messageId:'om_1'})]));b.close();});
 it('does not automatically rerun an interrupted batch that may have changed files',()=>{vi.useFakeTimers();const p=file(),a=new PendingQueue(10,()=>{}, {journalFile:p});a.push('oc_test',msg('om_1'));vi.advanceTimersByTime(11);a.close();const callback=vi.fn(),b=new PendingQueue(10,callback,{journalFile:p});vi.advanceTimersByTime(11);expect(callback).not.toHaveBeenCalled();expect(b.recovered()).toHaveLength(1);b.close();});
 it('deduplicates delivery IDs across completion and restarts',()=>{vi.useFakeTimers();const p=file(),a=new PendingQueue(10,()=>{}, {journalFile:p});a.push('oc_test',msg('om_1'));vi.advanceTimersByTime(11);a.complete('oc_test');a.close();const callback=vi.fn(),b=new PendingQueue(10,callback,{journalFile:p});expect(b.push('oc_test',msg('om_1'))).toBe(0);vi.advanceTimersByTime(11);expect(callback).not.toHaveBeenCalled();b.close();});
 it('bounds queued input rather than accepting an unlimited backlog',()=>{const a=new PendingQueue(600,()=>{}, {journalFile:file(),maxScopeMessages:1});a.block('oc_test');a.push('oc_test',msg('om_1'));expect(()=>a.push('oc_test',msg('om_2'))).toThrow(/limit/i);a.close();});
 it('hands queue ownership to a reconnect without clearing or replaying it twice',()=>{vi.useFakeTimers();const p=file(),old=vi.fn(),fresh=vi.fn(),a=sharedPendingQueue(p,10,old),first=Symbol(),second=Symbol();a.activate(first,old);a.block('oc_test');a.push('oc_test',msg('om_1'));const b=sharedPendingQueue(p,10,fresh);expect(b).toBe(a);b.activate(second,fresh);a.releaseOwner(first);b.unblock('oc_test');vi.advanceTimersByTime(11);expect(old).not.toHaveBeenCalled();expect(fresh).toHaveBeenCalledTimes(1);b.releaseOwner(second);});
 it('reports expired queued evidence without executing it',()=>{vi.useFakeTimers();const p=file(),a=new PendingQueue(600,()=>{}, {journalFile:p});a.push('oc_test',msg('om_1'));a.close();vi.setSystemTime(Date.now()+86400001);const callback=vi.fn(),b=new PendingQueue(600,callback,{journalFile:p});vi.advanceTimersByTime(601);expect(callback).not.toHaveBeenCalled();expect(b.recovered()[0]?.reason).toBe('expired');b.close();});

});
