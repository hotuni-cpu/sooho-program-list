// Offline only: no live Workers, database, storage, external API or ensemble signals.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {prepare,checkHosts,stageShared} from '../tools/prepare-private-store.mjs';
import worker from '../worker/sound-worker.js';
import {privateStore} from '../worker/private-store.js';
import {s3Bucket} from '../supabase/functions/sooho-backup/bucket.js';

const root=new URL('../',import.meta.url),read=p=>fs.readFileSync(new URL(p,root),'utf8');
const P='https://sooho-sound.hotuni.workers.dev',B='https://mock.supabase.co',F=B+'/functions/v1/sooho-backup';
const objects=new Map(),files=new Map(),calls=[],messages=[];
let outage=false,offline=false,interrupted=false,paid=0,misconfigured=false,lost=false;
const json=(v,status=200)=>new Response(JSON.stringify(v),{status});
let dbRequests=0;
const dbFetch=async(url,opt={})=>{
  dbRequests++;
  const u=new URL(url),path=u.pathname;
  if(u.origin==='https://api.openai.com'){paid++;throw Error('paid API forbidden');}
  assert.equal(u.origin,B,'no real requests');
  const h=new Headers(opt.headers);
  assert.equal(h.get('apikey'),'test-service');
  if(path.startsWith('/storage/v1/object/')){
    const key=path.replace(/^\/storage\/v1\/object\/(authenticated\/)?/,'');
    if(opt.method==='POST'){if(interrupted){interrupted=false;return json({},503);}
      assert(!files.has(key));files.set(key,opt.body.slice());return json({});}
    return files.has(key)?new Response(files.get(key)):json({},404);
  }
  const args=opt.body?JSON.parse(opt.body):{};
  if(path.endsWith('/sooho_objects')){
    const row=objects.get(u.searchParams.get('k').slice(3));return json(row?[row]:[]);
  }
  if(path.endsWith('/sooho_swap')){
    const {p_key:k,p_expected:e,p_version:version,p_size:size,p_mime:mime,p_sha:sha}=args;
    if(e==='*'?objects.has(k):e!==null&&objects.get(k)?.version!==e)return json(false);
    if(version)objects.set(k,{k,version,size,mime,sha,uploaded:new Date().toISOString()});else objects.delete(k);
    return json(true);
  }
  if(path.endsWith('/sooho_keys'))return json([...objects.values()].filter(o=>o.k.startsWith(args.p_prefix)&&o.k>args.p_after).sort((a,b)=>a.k<b.k?-1:1).slice(0,args.p_limit));
  if(path.endsWith('/sooho_backup_gate'))return json(true);
  if(path.endsWith('/sooho_backup_send')){messages.push({id:messages.length+1,payload:args.p_payload});return json(null);}
  if(path.endsWith('/sooho_backup_band'))return json(messages);
  throw Error('unexpected path '+path);
};
globalThis.fetch=dbFetch;
const env={SUPABASE_URL:B,SUPABASE_SERVICE_ROLE_KEY:'test-service',SOOHO_STORAGE:'supabase',SOOHO_FULL:'1',
  STORE_GENERATION:'test-epoch-12345',VIEW_KEY:'test-member',ADMIN_KEY:'test-owner'};
const bucket=privateStore(env);
globalThis.Deno={env:{get:k=>env[k]},serve:handler=>globalThis.edge=handler};
const ts='supabase/functions/sooho-backup/index.ts';
const js=stripTypeScriptTypes(read(ts)).replace(/from '([.][^']+)'/g,(_,p)=>"from '"+new URL(p,new URL(ts,root)).href+"'");
await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const make=(url,init)=>new Request(url,{...init,duplex:'half'});
const edgeReq=(path,init)=>edge(make(F+path,init));
const owner={'X-Sooho-Key':env.ADMIN_KEY},member={'X-Sooho-Key':env.VIEW_KEY};
const put=(body,headers=owner)=>({method:'PUT',headers,body});
const post=(o,headers=owner)=>({method:'POST',headers,body:JSON.stringify(o)});
const primary=(path,init)=>worker.fetch(make(P+path,init),env);
const mock=async(url,init={})=>{
  const u=new URL(url);assert([P,B].includes(u.origin));calls.push([u.origin,u.pathname,init.method]);
  if(u.origin===B){
    assert(!new Headers(init.headers).has('authorization'));
    return edge(make(url,init));
  }
  if(misconfigured&&u.pathname==='/capabilities')return json({full:true,generation:'old'});
  if(outage)return json({},429);
  if(offline)throw Error('disconnected');
  const result=await worker.fetch(make(url,init),env);
  if(lost&&init.method==='PUT')throw Error('reply lost');
  return result;
};
function client(k,storage){
  const window={fetch:mock,location:{href:'https://example.invalid/'},SOOHO_SUPABASE_BACKUP:{projectUrl:B,storage,generation:env.STORE_GENERATION},
    localStorage:{getItem:()=>k},dispatchEvent(){}};
  vm.runInNewContext(read('server-failover.js'),{window,Request,Response,Headers,URL,URLSearchParams,AbortController,
    CustomEvent:class{},setTimeout,clearTimeout,console,Date});
  return (p,init)=>window.fetch(P+p,init);
}
assert.equal((await edgeReq('/capabilities')).status,503);
await bucket.put('sooho-v2/ready.json',JSON.stringify({generation:env.STORE_GENERATION,storage:env.SOOHO_STORAGE}));
await bucket.put('sooho-v2/devices.json','{"devices":[],"tokens":[]}');
await bucket.put('sooho-v2/shared.json','{}');
assert.equal((await (await edgeReq('/capabilities')).json()).full,true);
const id='a'.repeat(24),file='/s/'+id+'.json',score='/r2/music-score/'+encodeURIComponent('노래.gp');
const admin=client(env.ADMIN_KEY),user=client(env.VIEW_KEY);
assert.equal((await admin(file,put('{"title":"first"}',{}))).status,200);
outage=true;
assert.equal((await (await user(file)).json()).title,'first');
assert.equal((await (await admin('/check',post({key:env.ADMIN_KEY},{}))).json()).role,'admin');
assert.equal((await admin(file,put('{"title":"second"}',{}))).status,200);
assert.equal((await (await primary('/list',{headers:member})).json()).items[0].title,'second');
interrupted=true;
assert.equal((await admin(file,put('{"title":"bad"}',{}))).status,503);
assert.equal((await (await user(file)).json()).title,'second');
assert.equal((await user('/s/'+id,{method:'DELETE'})).status,403);
assert.equal((await user(score,put('forbidden',{}))).status,403);
assert.equal((await user('/s/fix-'+id+'.json',put('{}',{}))).status,403);
assert.equal((await admin('/s/fix-'+id+'.json',put('{}',{}))).status,200);
assert.equal((await admin('/s/'+id+'.audio',put('0123456789',{}))).status,200);
const range=await user('/s/'+id+'.audio',{headers:{Range:'bytes=2-5'}});
assert.equal(range.status,206);assert.equal(await range.text(),'2345');
assert.equal((await admin('/s/'+id,{method:'DELETE'})).status,200);
assert.equal((await primary(file,{headers:owner})).status,404);
assert.equal((await admin(score,put('score',{}))).status,200);
assert.equal(await (await primary(score,{headers:owner})).text(),'score');
assert.equal((await (await admin('/r2/music-score?p='+encodeURIComponent('노'))).json()).items[0].name,'노래.gp');
for(const p of ['/r2/music-notice','/r2/music-work','/r2/secret','/learn']){
  assert.equal((await admin(p+'/x.json',put('{',{}))).status,400);
  assert.equal((await admin(p+'/x.json',put('{"v":2}',{}))).status,200);
  assert.equal((await (await admin(p+'/x.json')).json()).v,2);
  assert.equal((await admin(p+'/x.json',{method:'DELETE'})).status,200);
  assert.equal((await admin(p+'/x.json')).status,404);
}
assert.equal((await user('/claim',post({key:'a'.repeat(32)},{}))).status,403);
assert.equal((await admin('/claim',post({key:'a'.repeat(32)},{}))).status,200);
const token=(await (await admin('/pair',post({},{}))).json()).token;
assert(token);
const joining=await Promise.all(['b','c'].map(k=>edgeReq('/join',post({token,key:k.repeat(32)},{}))));
assert.deepEqual(joining.map(r=>r.status).sort(),[200,403]);
const dev=(joining[0].ok?'b':'c').repeat(32);
assert.equal((await client('')(score,{headers:{Authorization:'Bearer '+dev}})).status,200);
await bucket.put('whisper/wt-enc.00.bin','abcdef');
assert.equal(await (await admin('/m/wt-enc.00.bin',{headers:{Range:'bytes=2-4'}})).text(),'cde');
assert.equal((await admin('/m/wt-enc.00.bin',{method:'HEAD'})).headers.get('content-length'),'6');
assert.equal((await admin('/homr/0.6.3/unknown.zip')).status,404);
assert.equal((await admin('/gpt/status')).status,503);
assert.equal((await admin('/gpt/review',post({},{}))).status,503);
assert.equal(paid,0);
const call=async a=>{
 const r=await admin('/mcp',post({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'request',arguments:a}},{}));
 return JSON.parse((await r.json()).result.content[0].text);
};
assert.equal((await call({path:'/s/'+id+'.audio',method:'PUT',body:btoa('abc'),parts:2,part:0})).status,200);
assert.equal((await call({path:'/s/'+id+'.audio',method:'PUT',body:btoa('def'),parts:2,part:1})).status,200);
assert.equal(atob((await call({path:'/s/'+id+'.audio',offset:1,length:4})).body),'bcde');
assert.equal((await edgeReq('/band/send',post({id:'fake',t:'sync'}))).status,200);
assert.equal((await (await edgeReq('/band/wait',{headers:member})).json()).msgs[0].id,'fake');
outage=false;misconfigured=true;
assert.equal((await client(env.ADMIN_KEY)(score,put('mismatch',{}))).status,409);
misconfigured=false;offline=true;
assert.equal((await client(env.ADMIN_KEY)(score,put('offline',{}))).status,200);
assert.equal(await (await primary(score,{headers:owner})).text(),'offline');
offline=false;
const prior=calls.length;
lost=true;
await assert.rejects(client(env.ADMIN_KEY)(score,put('committed',{})),/reply lost/);
lost=false;
assert.equal(calls.slice(prior).filter(x=>x[2]==='PUT').length,1);
assert.equal(await (await primary(score,{headers:owner})).text(),'committed');
assert.equal((await client('wrong')(score)).status,403);
assert.equal((await primary('/r2/music-score/%2Fbad',{headers:owner})).status,400);
const big=new Uint8Array(4194307);big.set([1,2,3,4],4194303);await bucket.put('big',big);
assert.deepEqual([...new Uint8Array(await (await bucket.get('big',{range:{offset:4194303,length:4}})).arrayBuffer())],[1,2,3,4]);
const store={R2_ACCOUNT_ID:'0'.repeat(32),R2_BUCKET:'test',R2_ACCESS_KEY_ID:'x',R2_SECRET_ACCESS_KEY:'x'};
class Cmd{constructor(o){this.o=o;}}
const adapter=s3Bucket({S3Client:class{async send(cmd){assert.equal(cmd.o.IfMatch,'"etag"');throw {$metadata:{httpStatusCode:412}};}},PutObjectCommand:Cmd},k=>store[k]);
assert.equal(await adapter.put('test','x',{onlyIf:{etagMatches:'etag'}}),null);
console.log('OK: full Worker + Edge mock, authorization, 429/offline, QR race, read/write/delete, failed replacement, ranges, private stores, connector chunks, disabled GPT, band, S3 conflict.');
const baseId='b'.repeat(24),secondId='c'.repeat(24);
for(const [name,data] of [[baseId+'.json','{"title":"original"}'],[baseId+'.audio','track'],[baseId+'.s-bass.mp3','bass'],
    [secondId+'.json',JSON.stringify({title:'part',audioId:baseId})]]){
  assert.equal((await primary('/s/'+name,put(data))).status,200);
}
assert.equal((await edgeReq('/s/'+baseId,{method:'DELETE',headers:owner})).status,200);
const remaining=(await (await primary('/list',{headers:owner})).json()).items.find(x=>x.id===secondId);
assert.equal(remaining.sound,true);
assert.deepEqual(remaining.files.stems,['bass']);
assert.equal(await (await edgeReq('/s/'+baseId+'.audio',{headers:member})).text(),'track');
assert.equal((await primary('/s/'+baseId+'.json',{headers:member})).status,404);
console.log('OK: deleting one part retains the audio and stems referenced by a second score');
const srcEntries=new Map([['music-work/x.json','{"old":1}']]);
const src={list:async()=>({objects:[...srcEntries].map(([key,v])=>({key,size:v.length}))}),
  get:async key=>({size:srcEntries.get(key).length,arrayBuffer:()=>new Response(srcEntries.get(key)).arrayBuffer()})};
const input=[{name:'devices.json',data:'{"devices":[]}'},{name:id+'.json',data:'{"title":"migration"}'}];
const inputs={src,dest:bucket,assets:async()=>input.map((a,i)=>({...a,id:i+1,size:a.data.length})),
  load:a=>new Response(a.data).arrayBuffer(),generation:env.STORE_GENERATION,project:B,transport:mock};
const verify=(phase,transport=mock)=>checkHosts({phase,project:B,generation:env.STORE_GENERATION,storage:env.SOOHO_STORAGE,transport});
await assert.rejects(prepare(inputs),/already active/);
objects.clear();files.clear();
assert.equal((await prepare(inputs)).applied,false);assert.equal(objects.size,0);
// Frozen must be confirmed independently at both front doors before even reading source data.
let scanned=false;
await assert.rejects(prepare({...inputs,apply:true,assets:async()=>{scanned=true;return [];}}),/host status/);
assert(!scanned);
env.SOOHO_MAINTENANCE='1';
for(const mode of ['1','0']){
  env.SOOHO_FULL=mode;
  const before=dbRequests;
  for(const run of [primary,edgeReq]){
    assert.equal((await run('/list',{method:'OPTIONS'})).status,204);
    for(const [p,opt] of [[file,put('a')],[score,{method:'DELETE',headers:owner}],['/list'],['/join',post({})],
      ['/mcp',post([{method:'tools/call'}])],['/gpt/review',post({})],['/band/ws'],['/band/send',post({})],
      ['/homr/0.6.3/model.bin'],['/check',post({})]]){
      const r=await run(p,opt);
      assert.equal(r.status,423);assert.equal(r.headers.get('cache-control'),'no-store');
    }
  }
  assert.equal(dbRequests,before);
}
const n=calls.length;
assert.equal((await client(env.ADMIN_KEY)(file,put('pause'))).status,423);
assert.deepEqual(calls.slice(n),[[P,'/capabilities',undefined]]);
assert.equal((await verify('frozen')).matched,true);
const override=(status,fields={})=>async(url,opt)=>{
  assert.equal(opt.redirect,'error');assert.equal(opt.credentials,'omit');assert.equal(opt.headers,undefined);
  if(url.startsWith(P))return mock(url,opt);
  return json({maintenance:true,generation:env.STORE_GENERATION,storage:'supabase',full:false,...fields},status);
};
for(const transport of [override(200),override(302),override(423,{generation:'other'}),override(423,{storage:'r2'}),
  override(423,{maintenance:false}),override(423,{full:true}),async()=>{throw Error('unreachable');}]){
  await assert.rejects(prepare({...inputs,apply:true,transport}));
  assert.equal(objects.size,0);
}
await assert.rejects(prepare({...inputs,apply:true,assets:async()=>(await inputs.assets()).map(a=>a.name==='devices.json'?{...a,digest:'sha256:bad'}:a)}),/registry changed/);
await assert.rejects(prepare({...inputs,apply:true,load:a=>new Response(a.name==='devices.json'?a.data:'short').arrayBuffer()}),/source size/);
assert.equal(objects.has('sooho-v2/ready.json'),false);
let rounds=0;
const unlocking=async(url,opt)=>++rounds===4?json({full:false}):mock(url,opt);
await assert.rejects(prepare({...inputs,apply:true,transport:unlocking}),/host status/);
assert(!objects.has('sooho-v2/ready.json'));
let version=0;
const changed={...src,list:async()=>({objects:[{key:'music-work/x.json',size:9,etag:String(++version)}]}),
  get:async key=>({...await src.get(key),etag:'1'})};
await assert.rejects(prepare({...inputs,src:changed,apply:true}),/source changed during migration/);
assert(!objects.has('sooho-v2/ready.json'));
await bucket.put('music-score/unexpected.gp','left over');
await assert.rejects(prepare({...inputs,apply:true}),/target inventory/);
assert(!objects.has('sooho-v2/ready.json'));
objects.delete('music-score/unexpected.gp');
assert.equal((await prepare({...inputs,apply:true})).applied,true);
await assert.rejects(verify('staged'));
env.SOOHO_FULL='1';
assert.equal((await verify('staged')).matched,true);
await assert.rejects(verify('staged',override(423,{full:true,storeId:crypto.randomUUID()})),/different stores/);
await assert.rejects(verify('active'),/host status/);
delete env.SOOHO_MAINTENANCE;
assert.equal((await verify('active')).matched,true);
await assert.rejects(verify('staged'),/host status/);
console.log('OK: dual maintenance locks, no I/O during blocked requests, no retry, inventory, lock loss, matching store verification.');
assert.equal((await (await edgeReq('/list',{headers:owner})).json()).items[0].title,'migration');
assert.equal((await (await primary('/r2/music-work/x.json',{headers:owner})).json()).old,1);
console.log('OK: read-only inventory, partial migration blocked, verified private copy, repeat cutover blocked, lost write response not replayed');
// Both runtimes reserve against the same quota. The transport remains a local mock.
const oldFetch=globalThis.fetch;
let mockPaid=0;
globalThis.fetch=async (url,opt)=>{
  if(new URL(url).origin==='https://api.openai.com'){
    mockPaid++;
    return json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"ok":true}'}]}]});
  }
  return oldFetch(url,opt);
};
Object.assign(env,{GPT_REVIEW_ENABLED:'1',GPT_REVIEW_KEY:'fake-review-key-only-for-tests',GPT_MODEL:'mock',
  OPENAI_API_KEY:'mock-only',GPT_MAX_DAILY_CALLS:'1'});
const review={prompt:'Please check this artificial test score',images:['data:image/png;base64,AAAA']};
const auth={Authorization:'Bearer '+env.GPT_REVIEW_KEY};
assert.equal((await primary('/gpt/review',post(review,member))).status,403);
assert.equal((await primary('/gpt/review',post(review,auth))).status,200);
assert.equal((await edgeReq('/gpt/review',post(review,{'X-Sooho-Auth':env.GPT_REVIEW_KEY}))).status,429);
assert.equal(mockPaid,1);
assert.equal((await (await edgeReq('/gpt/status',{headers:{'X-Sooho-Auth':env.GPT_REVIEW_KEY}})).json()).used,1);
globalThis.fetch=oldFetch;
assert.equal(paid,0);
console.log('OK: one shared mock quota across two hosts, no external API');

// R2 fallback must keep study data private, with shared immutable parent links.
// Use an in-memory S3 command adapter; no network or cloud credentials.
const vault=new Map();
class Get extends Cmd{} class Put extends Cmd{} class List extends Cmd{} class Head extends Cmd{}
const sdk={GetObjectCommand:Get,PutObjectCommand:Put,ListObjectsV2Command:List,HeadObjectCommand:Head,
 S3Client:class{async send(cmd){
   const {Key,Body,Metadata,Prefix,MaxKeys,IfNoneMatch}=cmd.o;
   if(cmd instanceof List){
     assert.equal(MaxKeys,20);
     return {Contents:[...vault.keys()].filter(k=>k.startsWith(Prefix)).map(Key=>({Key,Size:vault.get(Key).bytes.length}))};
   }
   if(cmd instanceof Put){
     if(IfNoneMatch==='*'&&vault.has(Key))throw {$metadata:{httpStatusCode:412}};
     vault.set(Key,{bytes:typeof Body==='string'?new TextEncoder().encode(Body):Body.slice(),Metadata});return {ETag:'"test"'};
   }
   const obj=vault.get(Key);if(!obj)throw {$metadata:{httpStatusCode:404}};
   return {ContentLength:obj.bytes.length,Metadata:obj.Metadata,Body:new Response(obj.bytes).body,ETag:'"test"'};
 }}};
const memoryR2=s3Bucket(sdk,k=>store[k]);
const textHash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('test'));
const asset={id:1,name:'a'.repeat(24)+'.audio',size:4,state:'uploaded',digest:'sha256:'+Buffer.from(textHash).toString('hex')};
const staging={dest:memoryR2,assets:async()=>[asset,{...asset,name:'devices.json'},{...asset,name:asset.name+'.p1'}],
  load:async()=>new Response('test').arrayBuffer()};
await assert.rejects(stageShared({...staging,load:async()=>new Response('fail').arrayBuffer()}),/source data/);
assert.equal(vault.size,0);
const report=await stageShared(staging);
assert.deepEqual(report,{files:1,bytes:4,verifiedObjects:1,applied:false});
assert.deepEqual([...vault.keys()],['sooho-v2/objects/'+asset.digest.slice(7)]);
await stageShared({...staging,load:async()=>assert.fail('must reuse checked bytes')});
let change=0;
await assert.rejects(stageShared({...staging,assets:async()=>[{...asset,id:++change}]}),/release changed/);
assert.equal(vault.size,1);vault.clear();
console.log('OK: R2 shared pre-copy only, no registry/index/activation, resume and source changes');
await memoryR2.put('sooho-v2/ready.json',JSON.stringify({storage:'r2',generation:env.STORE_GENERATION}));
await assert.rejects(stageShared(staging),/already active/);
Object.assign(env,store,{SOOHO_STORAGE:'r2',MODELS:memoryR2});
const simulated=js.replace(/await import\('npm:@aws-sdk\/client-s3[^']+'\)/,'globalThis.fixtureSDK');
assert.notEqual(simulated,js);
globalThis.fixtureSDK=sdk;
await import('data:text/javascript;base64,'+Buffer.from(simulated).toString('base64'));
const appOrigin='https://hotuni-cpu.github.io', ownerAuth={Authorization:'Bearer '+env.ADMIN_KEY,Origin:appOrigin};
const record=JSON.stringify({v:1,kind:'owner',t:1,data:{type:'lyrics',song:'test',after:'abc',confirmed:true}});
const sum=s=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)).then(bytes=>Buffer.from(bytes).toString('hex'));
const parent=await sum(record),row='/study/owner/'+parent;
assert.equal((await edgeReq(row,{method:'OPTIONS',headers:{Origin:appOrigin}})).status,204);
assert.equal((await edgeReq(row,put(record,{'X-Sooho-Auth':env.VIEW_KEY}))).status,403);
assert.equal((await edgeReq(row,put(record,ownerAuth))).status,403);
assert.equal((await edgeReq(row,put(record,{'X-Sooho-Auth':env.ADMIN_KEY,Origin:'https://other.invalid'}))).status,403);
assert.equal((await edgeReq(row,put(record,{'X-Sooho-Auth':env.ADMIN_KEY,'X-Sooho-Store':'old'}))).status,409);
outage=true;
const failClient=client(env.ADMIN_KEY,'r2');
assert.equal((await failClient(row,put(record,ownerAuth))).status,200);
assert.equal(await (await failClient(row,{headers:ownerAuth})).text(),record);
outage=false;
assert.equal(await (await primary(row,{headers:ownerAuth})).text(),record);
assert.equal((await (await primary(row,put(record,ownerAuth))).json()).created,false);
const opinion=JSON.stringify({v:1,kind:'review',t:2,data:{parent,parentKind:'owner',decision:'uncertain'}});
assert.equal((await failClient('/study/review/'+await sum(opinion),put(opinion,ownerAuth))).status,200);
assert.equal((await (await failClient('/study/review',{headers:ownerAuth})).json()).items[0].parent,parent);
assert.equal(vault.size,3);
env.SOOHO_FROZEN='1';
assert.equal((await failClient(row,put(record,ownerAuth))).status,423);
delete env.SOOHO_FROZEN;
delete globalThis.fixtureSDK;
delete env.SUPABASE_SERVICE_ROLE_KEY;
env.SUPABASE_SECRET_KEYS=JSON.stringify({default:'sb_secret_mock'});
globalThis.fetch=async(url,init)=>{
  assert.equal(new URL(url).origin,B);assert.equal(new Headers(init.headers).get('apikey'),'sb_secret_mock');
  assert(!new Headers(init.headers).has('Authorization'));return json(true);
};
assert.equal((await edgeReq(row,{headers:{'X-Sooho-Auth':env.ADMIN_KEY}})).status,200);
globalThis.fetch=oldFetch;
console.log('OK: R2 study owner/review failover, parent metadata, wrong role/origin/generation, no duplicate and named server key.');
