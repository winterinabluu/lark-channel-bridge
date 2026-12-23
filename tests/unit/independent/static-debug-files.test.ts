import { afterEach, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtemp, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
const roots:string[]=[];afterEach(async()=>{for(const root of roots.splice(0)){if(!resolve(root).startsWith(resolve(tmpdir())+sep)||!root.includes('static-evidence-test-'))throw Error('Unsafe cleanup');await rm(root,{recursive:true,force:true});}});
describe('bounded static evidence MCP',()=>{
 it('allows existing text and file metadata but rejects engine assets and outside paths',async()=>{
  const root=await mkdtemp(join(tmpdir(),'static-evidence-test-'));roots.push(root);await writeFile(join(root,'client.log'),'alpha\nbeta\ngamma');await writeFile(join(root,'resource.uasset'),'fake binary');
  const child=spawn(process.execPath,[resolve('scripts/guards/static-debug-files.mjs')],{windowsHide:true,env:{...process.env,STATIC_DEBUG_ROOTS:JSON.stringify([root])},stdio:['pipe','pipe','pipe']});let id=0;const requests=new Map<number,(v:any)=>void>();
  createInterface({input:child.stdout}).on('line',l=>{const r=JSON.parse(l);requests.get(r.id)?.(r.result);requests.delete(r.id);});
  const call=(name:string,args:object)=>new Promise<any>(done=>{const next=++id;requests.set(next,done);child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:next,method:'tools/call',params:{name,arguments:args}})+'\n');});
  try {
   const text=await call('read_text',{path:join(root,'client.log'),start_line:2,lines:1});expect(text.content[0].text).toBe('2: beta');
   expect((await call('read_text',{path:join(root,'resource.uasset')})).isError).toBe(true);
   const meta=await call('file_info',{path:join(root,'resource.uasset')});expect(meta.isError).toBeUndefined();expect(meta.content[0].text).toContain('Metadata only');
   expect((await call('read_text',{path:resolve('package.json')})).isError).toBe(true);
   expect((await call('execute',{path:join(root,'client.log')})).isError).toBe(true);
   expect((await call('read_text',{path:join(root,'client.log'),lines:999999})).isError).toBe(true);
  }finally{child.stdin.end();child.kill();}
 },10000);
 it('accepts a linked evidence root alias without treating it as an escape',async()=>{
  const root=await mkdtemp(join(tmpdir(),'static-evidence-test-'));roots.push(root);await writeFile(join(root,'client.log'),'alpha\nbeta');
  const aliasRoot=await mkdtemp(join(tmpdir(),'static-evidence-test-'));roots.push(aliasRoot);const alias=join(aliasRoot,'linked');await symlink(root,alias,process.platform==='win32'?'junction':'dir');
  const child=spawn(process.execPath,[resolve('scripts/guards/static-debug-files.mjs')],{windowsHide:true,env:{...process.env,STATIC_DEBUG_ROOTS:JSON.stringify([alias])},stdio:['pipe','pipe','pipe']});
  const response=new Promise<any>(done=>{createInterface({input:child.stdout}).on('line',line=>{const parsed=JSON.parse(line);if(parsed.id===1)done(parsed.result);});});
  try {
   child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'read_text',arguments:{path:join(root,'client.log'),start_line:2,lines:1}}})+'\n');
   const result=await response;expect(result.content[0].text).toBe('2: beta');
  }finally{child.stdin.end();child.kill();}
 },10000);
 it('declares read-only annotations for approval-free evidence reads in a read-only sandbox',async()=>{
  const child=spawn(process.execPath,[resolve('scripts/guards/static-debug-files.mjs')],{windowsHide:true,env:{...process.env,STATIC_DEBUG_ROOTS:'[]'},stdio:['pipe','pipe','pipe']});
  const response=new Promise<any>(done=>{createInterface({input:child.stdout}).on('line',line=>{const parsed=JSON.parse(line);if(parsed.id===1)done(parsed.result);});});
  try {
   child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})+'\n');
   const result=await response;
   expect(result.tools).toHaveLength(5);
   for(const tool of result.tools)expect(tool.annotations).toMatchObject({readOnlyHint:true,destructiveHint:false,openWorldHint:false});
  }finally{child.stdin.end();child.kill();}
 },10000);
});
