// Run locally with node. All network, identity and storage are isolated fixtures.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker from '../worker/sound-worker.js';
const files=new Map(), writes=new Map(),meta=new Map();
const bucket={
 async put(k,v,opt){if(opt?.onlyIf&&files.has(k))return null;files.set(k,v);meta.set(k,opt?.customMetadata);writes.set(k,1+(writes.get(k)||0));return {key:k};},
 async head(k){return files.has(k)?{key:k}:null;},
 async get(k){if(!files.has(k))return null;const v=files.get(k);return {text:async()=>v,json:async()=>JSON.parse(v),body:v};},
 async list({prefix}){return {objects:[...files].filter(([k])=>k.startsWith(prefix)).map(([key,s])=>({key,customMetadata:meta.get(key),size:s.length,uploaded:new Date()})),truncated:false};}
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
 const samples=reports,feed=reports.slice(0,3).concat(Array.from({length:11},(_,i)=>({...samples[0],id:'test-'+i})));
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

const types=['lyrics','timing','sync','bar','barLyrics'];
const reviewer=ctx.SoohoStudy.client({key:()=>current,owner:()=>true,review:async input=>({
  scope:'change-only',method:'mock',reason:input.type,decision:input.type==='bar'?'disagree':'agree',confirmed:true
})});
await reviewer.start();
let held=0;
const ids=[];
for(const type of types){
  const input={...data,type,bar:19,engine:'mock',source:'complete'};
  const pid=await reviewer.enqueue('owner',input);ids.push(pid);await c.flush();
  await reviewer.tryReview(pid,input);await reviewer.flush();
}
for(const {id:rid} of await c.list('review')){
  const {data:r}=await c.read('review',rid);
  if(ids.includes(r.parent)&&r.decision==='uncertain'&&r.confirmed===false&&r.evidenceStatus==='missing-original'&&
     r.groundTruth===false&&r.opinion===(r.reason==='bar'?'disagree':'agree'))held++;
}
const putRecord=async(kind,d)=>{
 const body=JSON.stringify({v:1,kind,t:28,data:d}),rid=await ctx.SoohoStudy.hash(body);
 return (await req('study/'+kind+'/'+rid,env.ADMIN_KEY,'PUT',body)).status;
};
const dangling=await putRecord('verdict',{...verdict,parentKind:'owner',parent:'b'.repeat(64)});
console.log('Change-only opinions held with evidence and parent',held,'/ 5; dangling verdict status',dangling);
assert.equal(held,5);assert.equal(dangling,409);
const linked={...verdict,parentKind:'owner',parent:ids[0],origin:'private-lab'};
assert.equal(await putRecord('verdict',{...linked,parentKind:'study'}),400);
assert.equal(await putRecord('verdict',{...linked,category:'objective'}),400);
assert.equal(await putRecord('verdict',{...linked,parentKind:'candidate'}),409);
assert.equal(await putRecord('verdict',linked),200);
assert.equal(await putRecord('verdict',linked),200);
const queue=await c.ownerQueue();
assert(queue.length>8);
const firstOpinion=queue.findIndex(r=>r.reviewId);
assert(firstOpinion>0&&queue.slice(firstOpinion).every(r=>r.reviewId));
const row=queue.find(r=>r.id===ids[0]);
assert(row.verdictId&&row.reviewId);
assert.equal((await c.read('owner',row.id)).data.origin,'owner-confirmed');
assert.equal((await c.read('candidate',candidate)).data.origin,'engine-candidate');
const els=new Map(),elem=()=>({value:'',style:{},append(){},replaceChildren(){},setAttribute(){}});
const byId=id=>{if(!els.has(id))els.set(id,elem());return els.get(id);};
const page=vm.createContext({document:{createElement:elem,getElementById:byId},c,row});
const js=s=>vm.runInContext(s,page);
js(code('admin/gpt-review.html').split('<script>')[1].split('</script>')[0]);
await js(`(async()=>{
  const item=showRemote(await c.read('owner',row.id),row.id);
  await describeOwner(c,row,item);
  items=normalize([item],true);choose(items[0]);
})()`);
assert.match(byId('reviewMeta').textContent,/원본 대조 보류.*수정 전후만 검토.*개인 취향/);
byId('classify').value='preference';byId('correct').value='mock';byId('save').onclick();
assert.equal(js('decisions.get(selected.id).parentKind'),'owner');
assert.equal(js('decisions.get(selected.id).parent'),row.id);
js('decisions.clear()');
for(const kind of ['review','study']){
 const [entry]=await c.list(kind);
 page.doc=await c.read(kind,entry.id);page.rid=entry.id;
 js('items=normalize([showRemote(doc,rid)],true);choose(items[0])');
 assert.equal(byId('save').disabled,true);byId('save').onclick();assert.equal(js('decisions.size'),0);
 assert.equal(byId('pending').textContent,0);
}
await ctx.AIHelp.importFile({text:async()=>JSON.stringify({records:[{...linked,verdictId:row.verdictId}]})},true);
const kept=JSON.parse(localStorage.getItem('sooho.gpt.private-export.v1')).at(-1);
assert.equal(kept.parent,row.id);assert.equal(kept.verdictId,row.verdictId);
const {syncStudies}=await import('../worker/music-study.js');
const input=JSON.parse(code('study-reports.json')),mockFiles=new Map();
const mockEnv={MODELS:{...bucket,put:async(k,v)=>mockFiles.set(k,v),get:async k=>mockFiles.has(k)?{text:async()=>mockFiles.get(k),json:async()=>JSON.parse(mockFiles.get(k))}:null}};
const sync=rows=>syncStudies(mockEnv,async()=>Response.json(rows));
assert.equal((await sync([input[0],input[0]])).checked,1);
const changed={...input[0],issue:'other'};
await assert.rejects(sync([input[0],changed]),/conflicting/);
await assert.rejects(sync([changed]),/history changed/);
assert.equal(mockFiles.size,2);
assert.equal((await sync(input.slice(0,4))).checked,Math.min(4,input.length));
assert([...writes].every(([path,n])=>n===1||path.endsWith('/receipt.json')));
let release;
const before=c.state().pending;
const guarded=ctx.SoohoStudy.client({key:()=>current,owner:()=>true,review:()=>new Promise(r=>{release=r;})});
await guarded.start();
const oldResponse=guarded.tryReview('c'.repeat(64),data);
current='fixture-other';await guarded.start();
release({decision:'agree'});await oldResponse;
assert.equal(guarded.state().pending,0);
current=env.ADMIN_KEY;assert.equal(c.state().pending,before);
console.log('Owner-first queue, linked private verdict, read-only research, deduplicated append and account switch OK');

/* The score can fill an empty editor after lySyncOpen. A tempo tweak mutates
   the already-confirmed object in place. Check both actual button paths. */
{
 let completed=false;
 const ta={value:''},panel={dataset:{},querySelector:()=>ta},calls=[],button={style:{},setAttribute(k,v){this[k]=v;}};
 const f={document:{getElementById:id=>id==='lySyncDlg'?panel:button,querySelectorAll:()=>[]},
   lySyncOpen:async()=>{panel.__studyBase=null;},lyScoreChipsText:()=>'1마디 [0:00.00] 가나더',lyDraftSave(){},lyChips(){},
   S:{score:{}},AUX:{sync:{bpm:120.15,pts:[0,2,4]},bytes:{}},REC:{},AIHelp:null,
   setTimeout(){},clearTimeout(){},auxRerender(){},auxPanel(){},auxApply(){},toast(){},
   repairOffer:null,pendingRepair:null,syncReviewStatus(){},refreshRepair(){},recordRepair(){},
   repairScope(){return '';},scopeCompleted:()=>completed,markCompleted(){},syncScopeIndex(){return 0;},
   allPartsOn(){return true;},confirmScope(){},
   studyConfirm:(...args)=>calls.push(args)};
 f.markCompleted=()=>{completed=true;f.AUX.sync.partDone=[true];};
 vm.createContext(f);
 const inject=(a,b)=>{const start=viewer.indexOf(a),end=viewer.indexOf(b,start+1);assert(start>=0&&end>start);vm.runInContext(viewer.slice(start,end),f);};
 inject('  async function lyKaraokeOpen()', '  function lyScoreChipsText()');
 await f.lyKaraokeOpen();assert.equal(panel.__studyBase,ta.value);assert.match(ta.value,/가나더/);
 inject('  const studySyncBase =','  function neMode(on)');
 inject('  function auxTweak(kind, d)', '  function auxCurBar()');
 inject('  function syncOkLabel()', '  // 공통 시간표는 그대로 두고');
 inject('  const syncIsOk =','  const syncUndoKey');
 vm.runInContext('function auxSave(){syncOkCheck();syncOkRefresh()} async function auxRecOk(){const y=AUX.sync;y.ok=1;y.okSig=syncSigOf(y);markCompleted();auxSave();studySync({sync:JSON.parse(JSON.stringify(y))});}',f);
 f.syncOk();f.syncOk();assert.equal(calls.length,1);
 completed=false;f.auxTweak('bpm',0.1);assert.equal(button['aria-pressed'],'false');
 f.syncOk();f.syncOk();assert.equal(calls.length,2);
 assert.equal(calls[1][1].bpm,120.15);assert.equal(calls[1][2].bpm,120.25);
 assert.equal(button['aria-pressed'],'true');
 console.log('Score lyric baseline and adjusted tempo reconfirmation OK');
}

