const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const worker=fs.readFileSync(process.argv[2]||'worker/sound-worker.js','utf8');
const client=fs.readFileSync(process.argv[3]||'proof-learning.js','utf8');
const objects=new Map();let writes=0;
const models={async head(k){return objects.has(k)?{}:null;},async put(k,b){writes++;objects.set(k,b.slice(0));},async get(k){const b=objects.get(k);return b?{body:b.slice(0),arrayBuffer:async()=>b.slice(0)}:null;},async list({prefix}){return {objects:[...objects.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key,size:objects.get(key).byteLength})),truncated:false};},async delete(k){objects.delete(k);}};
const env={ADMIN_KEY:'test-admin',VIEW_KEY:'test-member',MODELS:models};
const ctx=vm.createContext({crypto:webcrypto,TextEncoder,TextDecoder,URL,Request,Response,console,Uint8Array});
const chunk=worker.slice(worker.indexOf('const R2DIR ='),worker.indexOf('// ---------- 경로 나누기'));
vm.runInContext("const MAX=100000;const CORS={};const roleOf=(e,k)=>k===e.ADMIN_KEY?'admin':k===e.VIEW_KEY?'member':'';const bearer=r=>(r.headers.get('Authorization')||'').replace(/^Bearer /,'');const isDevice=async()=>false;const json=(o,status=200)=>new Response(JSON.stringify(o),{status});const text=(s,m)=>new Response(m,{status:s});"+chunk+";globalThis.proofRoute=proofRoute;globalThis.r2dir=r2dir;",ctx);
const make=(url,method='GET',key='',body)=>new Request('https://example.test'+url,{method,headers:key?{Authorization:'Bearer '+key}:{},body});
const route=(url,method,key,body)=>ctx.proofRoute(make(url,method,key,body),env,url.split('?')[0]);
const storage={};Object.defineProperties(storage,{getItem:{value(k){return this[k]??null;}},setItem:{value(k,v){this[k]=v;}},removeItem:{value(k){delete this[k];}}});
storage.setItem('sooho.shKey','test-admin');let fail=true;
const browser=vm.createContext({crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,localStorage:storage,console,navigator:{onLine:true},AbortSignal,setTimeout:()=>1,fetch:async(url,o)=>{
  const u=new URL(url);if(fail&&o.method==='POST')return new Response('offline',{status:503});
  return route(u.pathname+u.search,o.method||'GET',o.headers.Authorization.slice(7),o.body);
}});
vm.runInContext(client,browser);
(async()=>{
 const api=browser.ProofLearning,b=[[4,0,0,[[1,3,'']]]],a=[[4,0,0,[[1,7,'']]]],key=['a'.repeat(64)];
 const engine=api.bar(0,b,a,null,'ai-verified','fret',new Map([[0,[2,1,3]]]),'fret');
 const direct=api.bar(0,b,a,a,'ai-verified','fret',new Map([[20,[0,0,1]],[25,[1,0,1]]]),'same','fret');
 const draft=api.bar(0,b,a,a,'candidate','fret',new Map(),'same');
 assert.equal(await api.capture('engine',key,[engine]),true);assert.equal(await api.capture('direct',key,[direct]),true);
 assert.equal(await api.capture('fast',key,[draft]),true);
 const pending=()=>Object.keys(storage).filter(k=>k.startsWith('sooho.proof.outbox.v1.')).length;
 assert.equal(direct.aiFocus,'fret');assert.equal(pending(),3);await api.flush();assert.equal(pending(),3);assert.equal(writes,0);
 fail=false;await api.flush();assert.equal(pending(),0);assert.equal(writes,3);
 await api.capture('engine',key,[engine]);await api.flush();assert.equal(writes,3);
 const object=[...objects.keys()][0],name=object.split('/')[1];
 assert.equal((await route('/proof-learning/record','POST','test-member',JSON.stringify({}))).status,403);
 assert.equal((await route('/proof-learning/record','POST','test-admin',JSON.stringify({title:'private'}))).status,400);
 for(const k of ['', 'test-member']){
   const res=await ctx.r2dir(make('/learn/'+name,'GET',k),env,'music-learn',name,new URL('https://example.test/learn/'+name));
   assert.equal(res.status,403);
   const list=await ctx.r2dir(make('/learn','GET',k),env,'music-learn','',new URL('https://example.test/learn'));
   assert.equal((await list.json()).items.length,0);
 }
 assert.equal((await ctx.r2dir(make('/learn/'+name,'PUT','test-admin','{}'),env,'music-learn',name,new URL('https://example.test/learn/'+name))).status,405);
 assert.equal((await route('/proof-learning/records','GET','test-admin')).status,200);
 assert.equal((await route('/proof-learning/record?id='+name.slice('proof-learn-v1-'.length,-5),'GET','test-admin')).status,200);
 console.log('PASS: engine/direct schema parity, candidate separated, offline retry, confirmed R2 readback, deduplication, owner-only read/write, malformed record rejected.');
})().catch(e=>{console.error(e);process.exitCode=1;});
