/* Offline: actual lab script, outbox and study route; no real requests or records.
   node tests/lab-owner-import-check.mjs [baseline-admin-html] [baseline-client-js] */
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
ctx.window=ctx;vm.createContext(ctx);vm.runInContext(process.argv[3]?readFileSync(process.argv[3],'utf8'):code('music-study.js'),ctx);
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

const record=(type,i)=>({kind:'owner-fix',t:3000+i,title:'synthetic only',answer:{type,before:{v:'old-'+i},after:{v:'new-'+i},source:i===2?'data:image/png;base64,AAAA':null}});
let links=0,sourceMatches=0,opinionLinks=0;
for(const [i,type] of ['lyrics','sync','bar'].entries()){
 const original=record(type,i);await select(original);await settleSave();
 const v=run('decisions.get(selected.id)');
 if(v?.parentKind==='candidate'&&/^[a-f0-9]{64}$/.test(v.parent||'')){
  const parent=await c.read('candidate',v.parent);
  if(parent.data.sourceKind==='private-file-owner-edit'&&parent.data.origin==='imported-owner-edit-unverified'&&parent.data.groundTruth===false)links++;
  const src=parent.data.importedOwnerEdit;
  if(src?.recordKind==='owner-fix'&&JSON.stringify(src.before)===JSON.stringify(original.answer.before)&&JSON.stringify(src.after)===JSON.stringify(original.answer.after))sourceMatches++;
  const rows=(await c.list('verdict')).filter(row=>row.parent===v.parent);
  if(!process.argv[2]){assert.equal(rows.length,1);assert.equal((await c.read('verdict',rows[0].id)).data.category,'preference');}
 }
 if(i===2){
  run('token="fixture-gpt-token"');await byId('ask').onclick();await c.flush();
  const ops=(await c.list('review')).filter(row=>row.parent===v?.parent);
  if(ops.length===1){const {data}=await c.read('review',ops[0].id);if(data.parentKind==='candidate'&&data.groundTruth===false&&data.confirmed===false)opinionLinks++;}
 }
}
console.log('Imported owner changes linked:',links,'/3; exact before/after:',sourceMatches,'/3; AI opinion linked:',opinionLinks,'/1');
if(process.argv[2])process.exit(0);
assert.equal(links,3);assert.equal(sourceMatches,3);assert.equal(opinionLinks,1);
assert.equal((await c.list('owner')).length,0,'file imports must not become owner-confirmed');
// An untrusted file identifier cannot claim a server record.
const existing=(await c.list('candidate'))[0].id;
await select({...record('lyrics',5),recordId:existing,recordKind:'candidate'});
await settleSave();assert.notEqual(run('decisions.get(selected.id).parent'),existing);
// A failure does not write an orphan; retry uses same candidate and verdict.
await select(record('sync',6));failCandidate=true;
const n=(await c.list('verdict')).length;
await settleSave();assert.equal((await c.list('verdict')).length,n);
assert.equal(run('decisions.get(selected.id).category'),'preference');
failCandidate=false;failVerdict=true;await settleSave();
const held=run('decisions.get(selected.id)');assert(held.parent);
assert.equal((await c.list('verdict')).length,n);
failVerdict=false;await settleSave();await settleSave();
assert.equal((await c.list('verdict')).length,n+1);
assert.equal(run('decisions.get(selected.id).parent'),held.parent);
assert.equal(run('decisions.get(selected.id).t'),held.t);
// Original missing: cannot be made an objective truth.
await select(record('bar',7));byId('classify').value='objective';byId('correct').value='7';
const before=(await c.list('verdict')).length;
await settleSave();assert.equal((await c.list('verdict')).length,before);assert.match(byId('reviewStatus').textContent,/원본 조각이 없어/);
// Previously exported verdict, unchanged classification, explicit save creates its own verified candidate.
const imported={kind:'owner-verdict',t:7999,title:'synthetic only',type:'lyrics',engineGuess:'old',gptProposal:'new',value:'fixture-choice',category:'preference',reason:'test',confirmed:true,parent:existing,parentKind:'candidate'};
await select(imported);await settleSave();
const copied=run('decisions.get(selected.id)');assert.notEqual(copied.parent,existing);
assert.equal((await c.read('candidate',copied.parent)).data.importedOwnerEdit.recordKind,'owner-verdict');
assert.equal((await c.list('owner')).length,0);
// A new file read with identical supplied timestamp reuses the content-addressed parent.
const sameFile=record('lyrics',9);await select(sameFile);await settleSave();
const sameParent=run('decisions.get(selected.id).parent'),candidateCount=(await c.list('candidate')).length;
await select(sameFile);await settleSave();
assert.equal(run('decisions.get(selected.id).parent'),sameParent);
assert.equal((await c.list('candidate')).length,candidateCount);
// A real owner completion obtained via checked R2 read is not converted to a file candidate.
const actualOwner=await c.enqueue('owner',{type:'sync',song:'synthetic fixture',after:{t:1},confirmed:true});await c.flush();
ctx.remoteOwner=await c.read('owner',actualOwner);ctx.remoteOwnerId=actualOwner;
const remote=run('showRemote(remoteOwner,remoteOwnerId)');
await byId('file').onchange({target:{files:[{size:0,text:async()=>JSON.stringify({records:[remote]})}]}},true);
byId('classify').value='preference';byId('correct').value='fixture preference';await settleSave();
assert.equal(run('decisions.get(selected.id).parent'),actualOwner);assert.equal(run('decisions.get(selected.id).parentKind'),'owner');
assert.equal((await c.list('owner')).length,1);assert.equal((await c.list('candidate')).length,candidateCount);
assert([...writes.values()].every(n=>n===1));
console.log('File ID isolation, failure/retry, unchanged imported verdict, no original and no owner promotion passed');
