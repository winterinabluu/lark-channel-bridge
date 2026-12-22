import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { deploymentPaths, buildBotConfig } from '../../../scripts/deployment.mjs';
import { runSupervisor } from '../../../scripts/run-codex-bot.mjs';
const roots:string[]=[];
afterEach(async()=>{for(const root of roots.splice(0)){if(!resolve(root).startsWith(resolve(tmpdir())+sep)||!root.includes('codex-bot-review-'))throw Error('Unsafe cleanup');await rm(root,{recursive:true,force:true});}});
async function root(){const p=await mkdtemp(join(tmpdir(),'codex-bot-review-'));roots.push(p);return p;}
describe('independent deployment',()=>{
 it('keeps every runtime artifact inside this checkout and uses the documented default/provider',async()=>{const r=await root(),p=deploymentPaths(r),c=buildBotConfig(r,{appId:'cli_new',binaryPath:'C:/codex.exe',modelProvider:'custom'});expect(p.home).toBe(join(r,'runtime'));expect(p.entry).toContain('codex-feishu-worker.mjs');expect(p.entry).not.toContain('lark-channel-bridge.mjs');expect(c.profiles.codex.agentKind).toBe('codex');expect(c.profiles.codex.preferences).toMatchObject({model:'gpt-6.1-sol',chatModels:{},durableQueue:true,inputReceipt:true});expect(c.profiles.codex.codex).toMatchObject({modelProvider:'custom',ignoreRules:false});expect(JSON.stringify(c)).not.toContain('appSecret');});
 it('restarts only its owned child and responds to cancellation without using real Feishu',async()=>{const r=await root(),entry=join(r,'fake-worker.mjs'),count=join(r,'count');await writeFile(entry,"import fs from 'node:fs';const p=process.argv[2];const n=fs.existsSync(p)?Number(fs.readFileSync(p,'utf8'))+1:1;fs.writeFileSync(p,String(n));if(n===1)process.exit(2);process.on('message',()=>process.exit(0));setInterval(()=>{},1000);");const signal=new AbortController();const result=runSupervisor({root:r,entry,args:[count],baseDelayMs:10,signal:signal.signal});const deadline=Date.now()+5000;while(Date.now()<deadline){try{if(Number(await readFile(count,'utf8'))>=2)break;}catch{}await new Promise(r=>setTimeout(r,20));}expect(Number(await readFile(count,'utf8'))).toBe(2);signal.abort();await result;});
 it.skipIf(process.platform!=='win32')('force-stops its verified worker while leaving an unrelated test child alive',async()=>{
   const r=await root(),entry=join(r,'owned-worker.mjs'),ready=join(r,'ready');
   await writeFile(entry,"import fs from 'node:fs';fs.writeFileSync(process.argv[2],'ready');setInterval(()=>{},1000);");
   const unrelated=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore',windowsHide:true});
   const controller=new AbortController();const running=runSupervisor({root:r,entry,args:[ready],stopGraceMs:100,signal:controller.signal});
   try {const deadline=Date.now()+5000;while(Date.now()<deadline){try{await readFile(ready);break;}catch{}await new Promise(r=>setTimeout(r,20));}await readFile(ready);controller.abort();await running;expect(()=>process.kill(unrelated.pid!,0)).not.toThrow();}
   finally {controller.abort();unrelated.kill('SIGTERM');}
 },15000);

});
