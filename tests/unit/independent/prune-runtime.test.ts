import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, stat, rm, symlink } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { pruneRuntime } from '../../../scripts/prune-runtime.mjs';
const roots:string[]=[];
afterEach(async()=>{for(const root of roots.splice(0)){if(!resolve(root).startsWith(resolve(tmpdir())+sep)||!root.includes('lark-prune-review-'))throw Error('Unsafe cleanup');await rm(root,{recursive:true,force:true});}});
describe('private runtime cleanup',()=>{
 it('keeps live and fresh uncertain locks while removing only dead private holders',async()=>{
  const root=await mkdtemp(join(tmpdir(),'lark-prune-review-'));roots.push(root);const locks=join(root,'registry','locks','profile');await mkdir(locks,{recursive:true});
  const registry=join(root,'registry','processes.json');await writeFile(registry,JSON.stringify({entries:[{pid:process.pid,id:'live'},{pid:2147483647,id:'dead'}]}));
  for(const name of ['alive','dead','fresh'])await mkdir(join(locks,name+'.lock.lock'));
  await writeFile(join(locks,'alive.lock.meta.json'),JSON.stringify({pid:process.pid}));await writeFile(join(locks,'dead.lock.meta.json'),JSON.stringify({pid:2147483647}));
  await pruneRuntime(root);
  expect(JSON.parse(await readFile(registry,'utf8')).entries.map((e:{id:string})=>e.id)).toEqual(['live']);
  await expect(stat(join(locks,'dead.lock.lock'))).rejects.toThrow();await expect(stat(join(locks,'alive.lock.lock'))).resolves.toBeDefined();await expect(stat(join(locks,'fresh.lock.lock'))).resolves.toBeDefined();
  const aliasRoot=await mkdtemp(join(tmpdir(),'lark-prune-review-'));roots.push(aliasRoot);const alias=join(aliasRoot,'linked');await symlink(root,alias,process.platform==='win32'?'junction':'dir');
  await expect(pruneRuntime(alias)).resolves.toBeUndefined();
 });
});
