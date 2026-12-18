// Run locally with node. All network, identity and storage are isolated fixtures.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker from '../worker/sound-worker.js';
const files=new Map(), writes=new Map();
const bucket={
 async put(k,v,opt){if(opt?.onlyIf&&files.has(k))return null;files.set(k,v);writes.set(k,1+(writes.get(k)||0));return {key:k};},
 async head(k){return files.has(k)?{key:k}:null;},
 async get(k){if(!files.has(k))return null;const v=files.get(k);return {text:async()=>v,json:async()=>JSON.parse(v),body:v};},
 async list({prefix}){return {objects:[...files].filter(([k])=>k.startsWith(prefix)).map(([key,s])=>({key,size:s.length,uploaded:new Date()})),truncated:false};}
};
const env={MODELS:bucket,ADMIN_KEY:'fixture-owner',VIEW_KEY:'fixture-member',REPO:'fixture'};
const req=(path,auth='',method='GET',body)=>worker.fetch(new Request('https://local.invalid/'+path,{method,body,headers:{Authorization:'Bearer '+auth,Origin:'https://hotuni-cpu.github.io'}}),env);
const code=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const globals={console,AbortSignal,URL,crypto,Blob,TextEncoder,TextDecoder,structuredClone,setTimeout:()=>1,clearTimeout(){},navigator:{onLine:true},addEventListener(){},location:{pathname:'/viewer.html'}};
const store=new Map();
const localStorage={get length(){return store.size},key:i=>[...store.keys()][i],getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
let corrupt=false,fail=false,playing=false,current=env.ADMIN_KEY;
const ctx={...globals,localStorage,fetch:async(url,opts)=>{
 const path=new URL(url);assert.equal(path.hostname,'sooho-sound.hotuni.workers.dev');
 if(fail)throw Error('offline');
 const r=await req(path.pathname.slice(1)+path.search,opts.headers.Authorization.slice(7),opts.method,opts.body);
 if(corrupt&&opts.method==='GET')return Response.json({bad:true});
 return r;
}};
ctx.window=ctx;
vm.createContext(ctx);vm.runInContext(code('music-study.js'),ctx);
const client=()=>ctx.SoohoStudy.client({key:()=>current,owner:()=>current===env.ADMIN_KEY,busy:()=>playing});
const data={type:'bar',bar:8,song:'fixture',track:[0,'guitar'],audio:'abc',before:'3',after:'7',confirmed:true};
let c=client();await c.start();
const id=await c.enqueue('owner',data);
assert.equal(await c.enqueue('owner',data),id);
assert.equal(await c.enqueue('owner',{...data,source:'error-fix'}),id);
assert.equal(c.state().pending,1);
playing=true;await c.flush();assert.equal(files.size,0);playing=false;
fail=true;await c.flush();assert.equal(c.state().pending,1);fail=false;
c=client();await c.start();corrupt=true;await c.flush();assert.equal(c.state().pending,1);corrupt=false;
await c.flush();assert.equal(c.state().pending,0);assert.equal(c.state().checked,1);assert.equal(files.size,1);
assert.equal(await c.enqueue('owner',data),id);
assert.equal(c.state().pending,0);
await c.enqueue('owner',{...data,audio:'live'});
await c.enqueue('owner',{...data,track:[1,'bass']});
await c.enqueue('owner',{...data,before:'7',after:'6'});
await c.enqueue('owner',{...data,before:'6',after:'7'});
await c.flush();assert.equal((await c.list('owner')).length,5);
assert([...writes.values()].every(n=>n===1));
for(const who of ['',env.VIEW_KEY]){
 for(const path of ['study/owner','study/owner/'+id,'study/study','study/verdict']){
   assert.equal((await req(path,who)).status,403);
   assert.equal((await req(path,who,'PUT','{}')).status,403);
 }
}
for(const path of ['learn','r2/music-learn','learn?p=private-v1%2Fowner']){
 assert.equal((await (await req(path)).json()).items.length,0);
 assert.notEqual((await req(path.split('?')[0]+'/private-v1%2Fowner%2F'+id+'.json')).status,200);
}
for(const path of ['learn/sttFix__test.json','r2/music-learn/syncOk__test.json','learn/lyrics-test.json']){
 assert.equal((await req(path)).status,403);
 assert.equal((await req(path,'','PUT','{}')).status,403);
}
assert.equal((await req('study/owner/'+'a'.repeat(64),env.ADMIN_KEY,'PUT',JSON.stringify({v:1,t:10,kind:'owner',data}))).status,409);
await c.enqueue('review',{parent:id,parentKind:'owner',decision:'uncertain',reason:'test',confirmed:false});
await c.flush();assert.equal((await c.list('review')).length,1);
const verdict={kind:'owner-verdict',title:'fixture',type:'digit',category:'preference',value:'5',confirmed:true,t:Date.now()};
await c.enqueue('verdict',verdict);await c.flush();assert.equal((await c.list('verdict')).length,1);
current=env.VIEW_KEY;assert.equal(await c.enqueue('owner',data),false);
current=env.ADMIN_KEY;
const old=globalThis.fetch;
try{
 const reports=JSON.parse(code('study-reports.json'));
 assert(reports.length>=3&&reports.length<=2000);
 assert.equal(new Set(reports.map(x=>x.id)).size,reports.length);
 assert(Buffer.byteLength(code('study-reports.json'))<=2097152);
 let calls=0;
 // Match the Worker's compatibility_date. Node accepts redirect:'error' even when workerd does not.
 globalThis.fetch=async (url,init)=>{
   if(init.redirect==='error')throw new TypeError('Unsupported redirect mode on compatibility_date 2026-01-01');
   assert.equal(init.redirect,'manual');
   assert.match(url,/^https:\/\/api.github.com\/repos\/hotuni-cpu\/sooho-program-list\/contents\/study-reports.json\?ref=sooho-work$/);calls++;return Response.json(reports.slice(0,3));};
 await worker.scheduled({},env);await worker.scheduled({},env);
 await worker.scheduled({},{...env,SOOHO_MAINTENANCE:'1'});
 assert.equal(calls,2);assert.equal((await c.list('study')).length,3);
 const receipt=JSON.parse(files.get('music-learn/private-v1/receipt.json'));assert.equal(receipt.checked,3);
 for(const status of [301,302,303,307,308,401,429,503]){
   let requests=0;
   globalThis.fetch=async (url,init)=>{
     requests++;
     assert.equal(new URL(url).hostname,'api.github.com');
     assert.equal(init.redirect,'manual');
     return new Response(null,{status,headers:{Location:'https://invalid.example/'}});
   };
   await assert.rejects(worker.scheduled({},env),new RegExp('study feed '+status));
   const failed=await req('study/import',env.ADMIN_KEY,'POST');
   assert.equal(failed.status,503);assert.equal(requests,2);
   assert.deepEqual(JSON.parse(files.get('music-learn/private-v1/receipt.json')),receipt);
 }
 globalThis.fetch=async()=>Response.json(reports.slice(0,3));
 const imported=await req('study/import',env.ADMIN_KEY,'POST');
 assert.equal(imported.status,200);assert.deepEqual(await imported.json(),receipt);
 for(const row of await c.list('study')){
   const record=await c.read('study',row.id);
   assert.equal(record.data.evidence,reports.find(x=>x.id===record.data.id).evidence);
 }
 console.log('Study scheduler + admin import: readback, manual redirect and receipt preservation OK');
 const samples=reports,feed=Array.from({length:14},(_,i)=>({...samples[0],id:'test-'+i}));
 globalThis.fetch=async()=>Response.json(feed);
 await worker.scheduled({},env);
 feed.push({...samples[1],id:'test-new'});await worker.scheduled({},env);
 assert.equal(JSON.parse(files.get('music-learn/private-v1/receipt.json')).checked,15);
 assert.equal((await req('study/study/'+id,env.ADMIN_KEY,'PUT','{}')).status,405);
}finally{globalThis.fetch=old;}
console.log('Music-learn: admin boundary, 2 legacy routes, offline restart, interrupted verification, retry, duplicate, part, recording, revision, review, verdict, studies and maintenance OK');
const viewer=code('viewer.html');
const edited=[],frame={S:{score:{title:'test',tracks:[{name:'guitar'}],masterBars:[{},{}]},trackIndex:0},NE:{on:true,lyr:new Map()},AUX:{bytes:null},AIHelp:{confirmStudy:o=>edited.push(o)},viewerRecognition:{version:()=>1},reviewAudioId:async()=>'',neSig:r=>r.n,neBarRec:()=>({n:'7',b:[]}),lyGet:()=>({t:'후'})};
frame.window=frame;vm.createContext(frame);
const run=s=>vm.runInContext(s,frame);
run(viewer.slice(viewer.indexOf('  const studySession='),viewer.indexOf('  function neMode(on)')));
run("studyBefore(0,{n:'3',b:[]});studyBefore(0,{n:'4',b:[]});studyBefore(1,{t:'전'},true);studyFinish('complete');studyFinish('complete')");
await new Promise(r=>setImmediate(r));assert.equal(edited.length,2);assert.equal(edited[0].before.notes,'3');assert.equal(edited[0].after.notes,'7');assert.equal(edited[1].before.text,'전');
run("studyBefore(0,{n:'3',b:[]});studyReset();studyFinish('complete');studyBefore(0,{n:'7',b:[]});studyFinish('complete')");
await new Promise(r=>setImmediate(r));assert.equal(edited.length,2);
for(const n of ["studyConfirm('lyrics'","studyConfirm('timing'","studySync(rec);","studyFinish('error-fix')","if(f)studyFinish('complete');else studyReset()"])assert(viewer.includes(n),n);
console.log('Viewer: edit baseline, repeated save, unchanged/undo, cancel, lyric timing, sync and explicit completion paths OK');
const db={doc:()=>({set:async()=>{},get:async()=>({exists:false})}),collection:()=>({get:async()=>({docs:[]})})};
ctx.SoohoR2={db:async()=>db,user:async()=>({isOwner:async()=>true,id:async()=>'test'})};
localStorage.setItem('sooho.shKey',env.ADMIN_KEY);
vm.runInContext(code('aihelp.js'),ctx);
await ctx.AIHelp.init();assert(await ctx.AIHelp.confirmStudy({...data,bar:2},Date.now()));
await c.flush();assert.equal((await c.list('owner')).length,6);
console.log('Viewer → AIHelp → private queue → Worker → R2 verified with fixtures');

const candidate=await c.enqueue('candidate',{kind:'pending',t:1,title:'fixture',digits:[]});
await c.enqueue('review',{parent:candidate,parentKind:'candidate',decision:'disagree',confirmed:false});
await c.flush();assert.equal(c.state().pending,0);assert.equal((await c.list('review')).length,2);
const request=new Request('https://local.invalid/study/owner',{method:'OPTIONS',headers:{Origin:'https://sooho-score-lab.lacymelon512.chatgpt.site'}});
assert.equal((await worker.fetch(request,env)).headers.get('access-control-allow-origin'),request.headers.get('origin'));
const active={...env,GPT_REVIEW_ENABLED:'1',OPENAI_API_KEY:'test',GPT_REVIEW_KEY:'mock-only-123456789012345678901234',GPT_MODEL:'mock-vision',GPT_MAX_DAILY_CALLS:'2',GPT_QUOTA:{idFromName:n=>n,get:()=>({fetch:async()=>Response.json({ok:true,used:1})})}};
try{
 globalThis.fetch=async(url,opt)=>{
  const body=JSON.parse(opt.body);assert.equal(body.store,false);assert.equal(body.input[0].content.length,1);
  return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({decision:'uncertain',reason:'음원 없음'})}]}]});
 };
 const resp=await worker.fetch(new Request('https://local.invalid/gpt/review',{method:'POST',headers:{Authorization:'Bearer '+active.GPT_REVIEW_KEY,'Content-Type':'application/json'},body:JSON.stringify({mode:'correction',prompt:JSON.stringify(data),images:[]})}),active);
 assert.equal((await resp.json()).result?.decision,'uncertain');
}finally{globalThis.fetch=old;}
console.log('Research site origin, offline parent before opinion, text-only GPT mock OK');
