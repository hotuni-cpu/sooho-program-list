/* Offline: actual lab script, outbox and study route; no real requests or records.
   node tests/lab-link-check.mjs [baseline-admin-html] */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {studyRoute} from '../worker/music-study.js';
const code=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const files=new Map(),meta=new Map(),writes=new Map(),cache=new Map();
const bucket={
 async put(k,v,opt){if(opt?.onlyIf&&files.has(k))return null;files.set(k,v);meta.set(k,opt?.customMetadata);writes.set(k,(writes.get(k)||0)+1);return {key:k};},
 async get(k){return files.has(k)?{text:async()=>files.get(k)}:null;},
 async head(k){return files.has(k)?{key:k}:null;},
 async list({prefix}){return {objects:[...files].filter(([k])=>k.startsWith(prefix)).map(([key,s])=>({key,size:s.length,uploaded:new Date(),customMetadata:meta.get(key)})),truncated:false};}
};
const env={ADMIN_KEY:'fixture-owner',VIEW_KEY:'fixture-member',MODELS:bucket};
let failCandidate=false,failVerdict=false,brokenAck=false,gptCalls=0;
const localStorage={get length(){return cache.size},key:i=>[...cache.keys()][i],getItem:k=>cache.get(k)||null,setItem(k,v){if(k.includes('.q.')&&((failCandidate&&JSON.parse(v).kind==='candidate')||(failVerdict&&JSON.parse(v).kind==='verdict')))throw Error('fixture local failure');cache.set(k,v);},removeItem:k=>cache.delete(k)};
const els=new Map(),elem=()=>({value:'',style:{},append(){},replaceChildren(){},setAttribute(){}});
const byId=id=>{if(!els.has(id))els.set(id,elem());return els.get(id);};
const ctx={console,crypto,TextEncoder,URL,AbortSignal,localStorage,setTimeout:()=>1,clearTimeout(){},navigator:{onLine:true},addEventListener(){},
 document:{createElement:elem,getElementById:byId},fetch:async(url,opts)=>{
 const p=new URL(url);assert.equal(p.hostname,'sooho-sound.hotuni.workers.dev');
 if(p.pathname==='/gpt/review'){
   gptCalls++;assert.equal(opts.headers.Authorization,'Bearer fixture-gpt-token');
   const body=JSON.parse(opts.body);assert.equal(body.images.length,1);
   return Response.json({ok:true,result:{sure:true,value:'7',reason:'synthetic mock'}});
 }
 assert.equal(p.pathname.startsWith('/study/'),true);
 if(brokenAck&&opts.method==='GET'&&p.pathname.startsWith('/study/verdict/'))return Response.json({bad:true});
 return studyRoute(new Request(url,{method:opts.method,headers:opts.headers,body:opts.body}),env,opts.headers.Authorization==='Bearer '+env.ADMIN_KEY);
 }};
ctx.window=ctx;vm.createContext(ctx);vm.runInContext(code('music-study.js'),ctx);
const c=ctx.SoohoStudy.client({key:()=>env.ADMIN_KEY,owner:()=>true});
await c.start();
ctx.c=c;
const html=process.argv[2]?readFileSync(process.argv[2],'utf8'):code('admin/gpt-review.html');
vm.runInContext(html.split('<script>')[1].split('</script>')[0],ctx);
const run=s=>vm.runInContext(s,ctx);
run('lab=c');
const seedType=(type,index)=>({kind:'measure-pending',t:1000+index,title:'synthetic fixture',answers:[{type,guess:'3',proposal:'7',x:.1,y:.2,measure:1,partKind:'tab',partIndex:0}]});
async function select(record){
 ctx.record=record;
 await byId('file').onchange({target:{files:[{size:0,text:async()=>JSON.stringify({records:[record]})}]}});
 byId('classify').value='preference';byId('correct').value='fixture-choice';byId('reason').value='test';
}
async function settleSave(){
 await byId('save').onclick();await new Promise(r=>setImmediate(r));await c.flush();
}
let linked=0;
for(const [i,type] of ['digit','measure','lyric'].entries()){
 await select(seedType(type,i));await settleSave();
 const verdict=run('decisions.get(selected.id)');
 if(verdict?.parentKind==='candidate'&&/^[a-f0-9]{64}$/.test(verdict.parent||'')){
   const p=await c.read('candidate',verdict.parent);
   assert.equal(p.data.groundTruth,false);assert.equal(p.data.answers[0].type,type);
   const v=(await c.list('verdict')).find(r=>r.parent===verdict.parent);
   assert(v);assert.equal((await c.read('verdict',v.id)).data.category,'preference');
   linked++;
 }
}
console.log('Local manual pending decisions linked to exact private candidate:',linked,'/ 3');
if(process.argv[2])process.exit(0);
assert.equal(linked,3);
// A file cannot claim a remote record's identifier. Register its own content.
const [existing]=await c.list('candidate');
const forged={...seedType('digit',4),recordId:existing.id,recordKind:'candidate'};
await select(forged);await settleSave();
const own=run('decisions.get(selected.id)');
assert.notEqual(own.parent,existing.id);
const ownParent=await c.read('candidate',own.parent);assert.equal(ownParent.data.answers[0].type,'digit');
// On a write failure, keep the local decision, do not save an orphan verdict.
// An identical retry can complete it, and another identical click is a no-op.
await select(seedType('digit',5));failCandidate=true;
const count=(await c.list('verdict')).length;
await settleSave();
assert.equal((await c.list('verdict')).length,count);
assert.equal(run('decisions.get(selected.id).category'),'preference');
assert.match(byId('reviewStatus').textContent,/전송 대기|등록 실패/);
failCandidate=false;await settleSave();
assert.equal((await c.list('verdict')).length,count+1);
const parent=run('decisions.get(selected.id).parent');
assert(parent);await settleSave();assert.equal((await c.list('verdict')).length,count+1);
// Failure after the candidate was queued must reuse that parent and the same verdict timestamp.
await select(seedType('measure',10));failVerdict=true;
const candidatesBefore=(await c.list('candidate')).length,verdictsBefore=(await c.list('verdict')).length;
await settleSave();
const held=run('decisions.get(selected.id)'),heldAt=held.t,heldParent=held.parent;
assert(heldParent);assert.equal((await c.list('candidate')).length,candidatesBefore+1);
assert.equal((await c.list('verdict')).length,verdictsBefore);
failVerdict=false;await settleSave();
assert.equal((await c.list('candidate')).length,candidatesBefore+1);
assert.equal((await c.list('verdict')).length,verdictsBefore+1);
assert.equal(run('decisions.get(selected.id).parent'),heldParent);assert.equal(run('decisions.get(selected.id).t'),heldAt);
// Existing typed parent should stay unchanged. No duplicate candidate.
const prior=(await c.list('candidate')).length;
ctx.remoteRecord=await c.read('candidate',parent);ctx.parentId=parent;ctx.remote=run('showRemote(remoteRecord,parentId)');
await byId('file').onchange({target:{files:[{size:0,text:async()=>JSON.stringify({records:[ctx.remote]})}]}},true);
byId('classify').value='uncertain';byId('reason').value='hold';await settleSave();
assert.equal(run('decisions.get(selected.id).parent'),parent);
assert.equal((await c.list('candidate')).length,prior);
// One original candidate can be linked both to a manual verdict and a mock AI opinion.
const withImage=seedType('digit',7);withImage.answers[0].source='data:image/png;base64,AAAA';
await select(withImage);await settleSave();
const shared=run('decisions.get(selected.id).parent'),beforeAsk=(await c.list('candidate')).length;
run('token="fixture-gpt-token"');
await byId('ask').onclick();await new Promise(r=>setImmediate(r));await c.flush();
assert.equal(gptCalls,1);assert.equal((await c.list('candidate')).length,beforeAsk);
const op=(await c.list('review')).find(r=>r.parent===shared);assert(op);
const opinion=(await c.read('review',op.id)).data;
assert.equal(opinion.parentKind,'candidate');assert.equal(opinion.evidenceStatus,'ai-source-opinion');assert.equal(opinion.scope,'candidate-source');assert.equal(opinion.groundTruth,false);assert.equal(opinion.confirmed,false);
// No source: objective is blocked, not silently learned.
await select(seedType('digit',8));byId('classify').value='objective';byId('correct').value='7';
const beforeHold=(await c.list('verdict')).length;await settleSave();
assert.equal((await c.list('verdict')).length,beforeHold);assert.match(byId('reviewStatus').textContent,/원본 조각이 없어/);
// An interrupted R2 readback does not report stored or erase the outbox.
await select(seedType('digit',6));brokenAck=true;await settleSave();
assert.equal(c.state().pending,1);
brokenAck=false;await c.flush();assert.equal(c.state().pending,0);
assert([...writes.values()].every(n=>n===1));
// While writing, importing another file must not clear an unsaved judgment.
run('busy=true');const selectedBefore=run('selected');
await byId('file').onchange({target:{files:[{size:0,text:async()=>JSON.stringify({records:[seedType('digit',9)]})}]}});
assert.equal(run('selected'),selectedBefore);run('busy=false');
console.log('Forged file link, retry after local failure, remote parent reuse and interrupted readback: passed');
