import fs from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { resolve,relative,isAbsolute,sep,extname } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const roots=await Promise.all(JSON.parse(process.env.STATIC_DEBUG_ROOTS??'[]').map(async p=>{const full=resolve(p);try{return await fs.realpath(full)}catch{return full}}));
const run=promisify(execFile);
const readOnlyAnnotations={readOnlyHint:true,destructiveHint:false,openWorldHint:false};
const tools=[
 {name:'read_text',description:'Read a bounded range of lines from an existing text log/source/document. Does not execute code or load UE assets.',annotations:readOnlyAnnotations,inputSchema:{type:'object',properties:{path:{type:'string'},start_line:{type:'integer',minimum:1},lines:{type:'integer',minimum:1,maximum:1000}},required:['path'],additionalProperties:false}},
 {name:'search_text',description:'Literal search in existing log/source files using trusted ripgrep, capped output. No user commands, regex, assets loading or engine execution.',annotations:readOnlyAnnotations,inputSchema:{type:'object',properties:{path:{type:'string'},text:{type:'string',maxLength:200},glob:{type:'string',maxLength:80}},required:['path','text'],additionalProperties:false}},
 {name:'file_info',description:'Get file size/date only, including .uasset. Never deserialize or load resources.',annotations:readOnlyAnnotations,inputSchema:{type:'object',properties:{path:{type:'string'}},required:['path'],additionalProperties:false}},
 {name:'list_directory',description:'List up to 200 direct children of an allowed directory. No recursive asset scan.',annotations:readOnlyAnnotations,inputSchema:{type:'object',properties:{path:{type:'string'}},required:['path'],additionalProperties:false}},
 {name:'allowed_roots',description:'Show roots permitted for static evidence reads.',annotations:readOnlyAnnotations,inputSchema:{type:'object',properties:{},additionalProperties:false}}
];
const textExt=new Set(['.lua','.cpp','.h','.hpp','.c','.cs','.xml','.log','.md','.txt','.csv','.json','.ini','.yaml','.yml','.toml','.py','.ts','.js']);
async function safe(path){if(typeof path!=='string')throw Error('path required');const full=await fs.realpath(resolve(path));if(!roots.some(root=>{const r=relative(root,full);return r===''||(!r.startsWith('..')&&!isAbsolute(r));}))throw Error('Outside static evidence roots');return full;}
export async function callTool(name,args){
 if(name==='allowed_roots')return roots;
 const p=await safe(args.path),st=await fs.stat(p);
 if(name==='file_info')return {path:p,size:st.size,modified:st.mtime.toISOString(),directory:st.isDirectory(),note:'Metadata only; UE resources not loaded'};
 if(name==='list_directory'){if(!st.isDirectory())throw Error('directory required');return(await fs.readdir(p,{withFileTypes:true})).slice(0,200).map(x=>({name:x.name,directory:x.isDirectory(),symlink:x.isSymbolicLink()}));}
 if(name==='read_text'){
  if(!st.isFile()||!textExt.has(extname(p).toLowerCase()))throw Error('Only known text evidence supported; binary assets are metadata-only');
  if(st.size>64*1024*1024)throw Error('Log over 64 MiB; request a filtered export first');
  if ((args.start_line !== undefined && (!Number.isSafeInteger(args.start_line)||args.start_line<1)) || (args.lines !== undefined && (!Number.isSafeInteger(args.lines)||args.lines<1||args.lines>1000))) throw Error('Bounded integer line ranges required');
  const {createReadStream}=await import('node:fs');const start=Math.max(1,args.start_line??1),count=Math.min(1000,Math.max(1,args.lines??200));let row=0,bytes=0,out=[];
  const stream=createReadStream(p,{encoding:'utf8'}),reader=createInterface({input:stream,crlfDelay:Infinity});
  try{for await(const line of reader){row++;if(row<start)continue;const item=row+': '+line.slice(0,2000);bytes+=Buffer.byteLength(item);if(bytes>256*1024)break;out.push(item);if(out.length>=count)break;}}finally{reader.close();stream.destroy();}return out.join('\n');
 }
 if(name==='search_text'){
  if(typeof args.text!=='string'||args.text.length>200)throw Error('bounded literal query required');if(args.glob&&(!/^[a-zA-Z0-9_.*?-]+$/.test(args.glob)||args.glob.length>80))throw Error('simple filename glob required');
  const rg=process.env.STATIC_DEBUG_RG;if(!rg||!isAbsolute(rg))throw Error('Trusted ripgrep executable not configured');
  const argv=['--fixed-strings','--line-number','--no-heading','--max-count','30','--max-filesize','8M','--glob','!*.uasset','--glob','!*.umap','--glob','!*.bin','--glob','!*.exe','--glob','!*.dll'];if(args.glob)argv.push('--glob',args.glob);argv.push('--',args.text,p);
  try{const {stdout}=await run(rg,argv,{windowsHide:true,timeout:10000,maxBuffer:256*1024});return stdout;}catch(err){if(err.code===1)return 'No matches';if(err.stdout)return String(err.stdout).slice(0,256*1024)+'\n[truncated]';throw Error('Search limit reached or search unavailable');}
 }
 throw Error('Unknown static tool');
}
const content=value=>({content:[{type:'text',text:typeof value==='string'?value:JSON.stringify(value)}]});
createInterface({input:process.stdin,crlfDelay:Infinity}).on('line',async line=>{let request;try{request=JSON.parse(line);if(!('id'in request))return;let result;
 if(request.method==='initialize')result={protocolVersion:'2024-11-05',capabilities:{tools:{}},serverInfo:{name:'static-debug-files',version:'1.0'}};
 else if(request.method==='tools/list')result={tools};else if(request.method==='ping')result={};else if(request.method==='tools/call'){try{result=content(await callTool(request.params.name,request.params.arguments??{}));}catch(err){result={...content(err.message),isError:true};}}
 else {process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:request.id,error:{code:-32601,message:'Method not found'}})+'\n');return;}
 process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:request.id,result})+'\n');
 }catch{if(request?.id!==undefined)process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:request.id,error:{code:-32603,message:'Static tool request failed'}})+'\n');}});
