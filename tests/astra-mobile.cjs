// Offline integration: real transport, Worker, SQLite and guitar codec. Mock only HTTP and model output.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {DatabaseSync}=require('node:sqlite'),{spawnSync}=require('node:child_process');
const {default:worker,AstraQueue}=require('../worker/sound-worker.js');
const db=new DatabaseSync(':memory:');
const env={ASTRA_ENABLED:'1',ASTRA_MEMBERS:'1',ASTRA_DAILY:'6',VIEW_KEY:'test-member',ADMIN_KEY:'test-owner',ASTRA_PROCESSOR_KEY:'x'.repeat(48)};
const room=new AstraQueue({storage:{
  sql:{exec(q,...args){return db.prepare(q).all(...args);}},
  transactionSync(fn){db.exec('BEGIN');try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e;}},
  getAlarm:async()=>null,setAlarm:async()=>{}
}},env);
env.ASTRA_QUEUE={idFromName:x=>x,get:()=>({fetch:(url,opt)=>{
  assert(!opt.headers.Authorization);
  return room.fetch(new Request(url,opt));
}})};
const base='https://sooho-sound.hotuni.workers.dev/astra/';
function run(url,opt){
 const headers=new Headers(opt.headers);
 if(opt.body)headers.set('content-length',String(Buffer.byteLength(opt.body)));
 return worker.fetch(new Request(url,{...opt,headers}),env);
}
const member=(op,id,key=env.VIEW_KEY,method='POST',body)=>run(base+op,{method,headers:{Origin:'https://hotuni-cpu.github.io',Authorization:'Bearer '+key,'X-Job-Key':id},body});
const processor=(op,obj={})=>run(base+op,{method:'POST',headers:{Authorization:'Bearer '+env.ASTRA_PROCESSOR_KEY},body:JSON.stringify(obj)});
const code=fs.readFileSync('upload-proof.js','utf8');
const events=[];
function py(mode,input=''){
 const r=spawnSync('python',['-B','tests/astra-mobile.py',mode],{input,encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);
}
const ctx={crypto,AbortSignal,Blob,localStorage:{getItem:()=>env.VIEW_KEY},setTimeout:fn=>fn(),
 fetch:async(url,opt)=>{
   opt.headers.Origin='https://hotuni-cpu.github.io';
   const r=await run(url,opt);
   if(url.endsWith('submit')&&r.ok){
     const item=await processor('pull'),lease=item.headers.get('x-lease');
     const body=await item.text();
     assert(!body.includes(env.ASTRA_PROCESSOR_KEY));
     assert.equal((await member('status','b'.repeat(64))).status,404);
     assert.equal((await member('status',opt.headers['X-Job-Key'],env.ADMIN_KEY)).status,404);
     const result=py('respond',body);
     assert.equal((await processor('finish',{lease,result})).status,200);
     assert.equal((await processor('finish',{lease,result})).status,409);
   }
   return r;
 }};
vm.runInNewContext(code.slice(code.indexOf('function mobileAstra('),code.indexOf('async function verify(source)')),ctx);
(async()=>{
 const id='a'.repeat(64);
 assert.equal((await member('ready',id)).status,503);
 assert.equal((await (await processor('pull')).json()).idle,true);
 assert.equal((await member('pull',id)).status,403);
 assert.equal((await member('status',id,env.VIEW_KEY,'DELETE')).status,405);
 assert.equal((await member('ready',id,'wrong')).status,403);
 env.ASTRA_MEMBERS='0';assert.equal((await member('ready',id)).status,403);
 assert.equal((await member('ready',id,env.ADMIN_KEY)).status,200);env.ASTRA_MEMBERS='1';
 const call=ctx.mobileAstra(t=>events.push(t)),signal=new AbortController().signal;
 const info=await call({},null,signal);
 const input=py('input');
 const draft=await call(input,info.session,signal);
 assert.deepEqual(draft.bars,[':1 5.3']);
 const result=await call({...input,whole:'check'},info.session,signal);
 assert.deepEqual(result.checked,[1]);assert.deepEqual(result.issues,[]);
 assert.equal(events.length,4);
 assert.equal((await member('submit',id,env.VIEW_KEY,'POST',JSON.stringify(input))).status,202);
 const job=await processor('pull');
 assert.equal((await (await member('status',id)).json()).state,'running');
 await processor('finish',{lease:job.headers.get('x-lease'),result:{ok:true,model:'other'}});
 assert.equal((await (await member('status',id)).json()).state,'failed');
 room.clean(Date.now()+31*60000);assert.equal((await member('status',id)).status,404);
 assert.equal(db.prepare('SELECT count(*) AS n FROM chunks').get().n,0);
 env.ASTRA_ENABLED='0';assert.equal((await member('ready',id)).status,503);
 console.log('PASS mobile write/check, member/admin separation, ownership, expiry, disabled, replay and model guards');
})().catch(e=>{console.error(e);process.exitCode=1;});
