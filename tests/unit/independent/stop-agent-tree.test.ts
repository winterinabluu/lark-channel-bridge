import { afterEach, describe, expect, it } from 'vitest';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
const roots:string[]=[];afterEach(async()=>{for(const root of roots.splice(0)){if(!resolve(root).startsWith(resolve(tmpdir())+sep)||!root.includes('lark-tree-test-'))throw Error('unsafe test cleanup');await rm(root,{recursive:true,force:true});}});
describe('agent stop tree ownership',()=>{
 it.skipIf(process.platform!=='win32')('ends an owned agent child without killing an unrelated process',async()=>{
  const root=await mkdtemp(join(tmpdir(),'lark-tree-test-'));roots.push(root);const script=join(root,'worker.mjs'),marker=join(root,'child.txt');
  await writeFile(script,"import {spawn} from 'node:child_process';import fs from 'node:fs';const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore',windowsHide:true});fs.writeFileSync(process.argv[2],String(c.pid));setInterval(()=>{},1000);");
  const start=new Date().toISOString(),agent=spawn(process.execPath,[script,marker],{windowsHide:true,stdio:'ignore'}),unrelated=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{windowsHide:true,stdio:'ignore'});let childPid=0;
  try {const deadline=Date.now()+5000;while(Date.now()<deadline){try{childPid=Number(await readFile(marker,'utf8'));break;}catch{}await new Promise(r=>setTimeout(r,20));}
   expect(childPid).toBeGreaterThan(0);const ps=join(process.env.SystemRoot!,'System32','WindowsPowerShell','v1.0','powershell.exe');await promisify(execFile)(ps,['-NoProfile','-File',resolve('scripts/stop-agent-tree.ps1'),'-RootPid',String(agent.pid),'-StartedAt',start,'-Executable',process.execPath]);
   expect(()=>process.kill(childPid,0)).toThrow();expect(()=>process.kill(unrelated.pid!,0)).not.toThrow();
  }finally{agent.kill();unrelated.kill();if(childPid)try{process.kill(childPid)}catch{}}
 },15000);
});
