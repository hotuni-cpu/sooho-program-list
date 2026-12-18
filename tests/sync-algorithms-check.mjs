// Exercise the viewer code and the real Worker handler. No outside network or real keys.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import worker from '../worker/sound-worker.js';
globalThis.fetch=async()=>new Response('',{status:404}); // no device registry
const files=new Map(), writes=[];
const env={ADMIN_KEY:'fixture-admin',VIEW_KEY:'fixture-member',REPO:'fixture',MODELS:{
  async get(k){return files.has(k)?{body:files.get(k)}:null},
  async put(k,v){files.set(k,v);writes.push(k);return {key:k}},
  async list({prefix,cursor}){
    const all=[...files.keys()].filter(k=>k.startsWith(prefix)).sort(), start=Number(cursor||0);
    return {objects:all.slice(start,start+1).map(key=>({key,size:files.get(key).byteLength,uploaded:new Date()})),
      truncated:all.length>start+1,cursor:String(start+1)};
  }
}};
const host='https://fixture.invalid', run=(url,o)=>worker.fetch(new Request(url,o),env);
const source=readFileSync(new URL('../viewer.html',import.meta.url),'utf8');
const code=source.split('\n').find(s=>s.includes('async function shHash(u8)'))+'\n'+
  source.slice(source.indexOf('  const SYNC_ALGOS = ['),source.indexOf('  async function syncAlgoRun('))+
  '\nwindow.api={algoStore,algoSaveCur,algoDel,algoAll,algoSync,syncAlgoDraw};';
function device({store=new Map(),claude=false,owner=true,old=null,key=env.ADMIN_KEY}={}){
  const box={},status={},events={},timers=new Map();
  if(!claude)store.set('sooho.shKey',key);
  const c={crypto,TextEncoder,AbortSignal,SOUND_HOST:host,S:{score:{}},AUX:{sync:{}},
    shInClaude:()=>claude,AIHelp:{init:async()=>{},state:()=>({owner}),docGet:async p=>p==='prefs/syncAlgoList'?old:p==='secret/shareKey'?{key}:null},
    document:{getElementById:k=>k==='auxAlgoList'?box:k==='syncAlgoR2'?status:null},
    localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},
    setTimeout:(fn,ms)=>{timers.set(fn,ms);return fn},clearTimeout:fn=>timers.delete(fn),
    addEventListener:(n,fn)=>events[n]=fn,navigator:{onLine:true},__soohoBusy:()=>c.busy,
    renderHeader(){},auxSave(){},auxLabel(){},toast(){},recTitle:()=>'<sample> & test',
    fetch:async(url,o)=>{
      assert.equal(new URL(url).origin,host);
      if(url.endsWith('private-check.json')) {
        assert.equal(o.headers?.Authorization,undefined);
        if(c.public)return new Response('',{status:404});
        return run(url,o);
      }
      const r=await run(url,o);
      if(c.loseAck&&o.method==='PUT')throw Error('timeout');
      if(c.badRead&&url.endsWith('.json')&&o.method==='GET')return Response.json({});
      return r;
    }};
  c.window=c;vm.runInNewContext(code,c);
  return {...c.api,c,store,box,status,timers,events,pull:c.api.algoSync.pull};
}
const confirmed=d=>assert.equal(d.status.textContent,'뮤직런 저장 확인');
const a=device();
assert.equal(a.algoAll().length,10);
a.algoSaveCur();
assert.match(a.box.innerHTML,/싱크 v11/);
assert.ok(!a.box.innerHTML.includes('<sample>'));
assert.equal(a.algoStore().next,12);
a.c.public=true;await a.pull();assert.equal(writes.length,0);assert.match(a.status.textContent,/비공개/);
a.c.public=false;a.c.badRead=true;await a.pull();
assert.match(a.status.textContent,/미확인/);assert.equal(a.timers.get(a.pull),4000);
assert.equal(writes.length,1);
assert.match(writes[0],/^music-learn\/sync-algorithms-v1-[a-f0-9]{64}\.json$/);
assert.ok(!new TextDecoder().decode(files.get(writes[0])).includes(env.ADMIN_KEY));
a.c.badRead=false;await a.pull();confirmed(a);assert.equal(writes.length,1);
const b=device();await b.pull();confirmed(b);
assert.equal(b.algoAll().at(-1).k,'u11');
const old=b.algoStore();
b.algoDel('u11');b.algoDel('p3');b.c.loseAck=true;await b.pull();
assert.match(b.status.textContent,/미확인/);
b.c.loseAck=false;await b.pull();confirmed(b);assert.equal(writes.length,2);
const cc=device({claude:true,old});await cc.pull();confirmed(cc);
assert.equal(cc.algoAll().length,9);assert.equal(cc.algoStore().next,12);
cc.c.navigator.onLine=false;cc.algoSaveCur();await cc.pull();
assert.equal(cc.algoAll().at(-1).k,'u12');assert.equal(writes.length,2);
const restart=device({store:cc.store,claude:true,old});
restart.c.busy=true;await restart.pull();assert.equal(writes.length,2);
restart.c.busy=false;restart.events.online();assert.ok(restart.timers.has(restart.pull));
await restart.pull();confirmed(restart);assert.equal(writes.length,3);
await a.pull();assert.equal(a.algoAll().at(-1).k,'u12');assert.equal(a.algoAll().length,10);
for(const root of ['/learn','/r2/music-learn']){
  const headers={Authorization:'Bearer '+env.VIEW_KEY},url=host+root+'/'+writes[0].split('/')[1];
  assert.equal((await run(url,{headers})).status,403);
  assert.equal((await run(url,{headers,method:'PUT',body:'{}'})).status,403);
  assert.equal((await (await run(host+root,{headers})).json()).items.length,0);
}
const member=device({key:env.VIEW_KEY,owner:false});member.algoSaveCur();await member.pull();
assert.match(member.status.textContent,/관리자 로그인/);assert.equal(writes.length,3);
files.clear();writes.length=0;
const legacy=device({claude:true,old});await legacy.pull();confirmed(legacy);
const web=device();await web.pull();assert.equal(web.algoAll().at(-1).k,'u11');
const other=device();other.c.AUX.sync.by='bass';other.algoSaveCur();await other.pull();confirmed(other);
assert.equal(other.algoAll().length,12);assert.equal(other.c.AUX.sync.algo,'u12');
await web.pull();assert.equal(web.algoAll().length,12);
web.algoDel('u12');await web.pull();await other.pull();
assert.equal(other.algoAll().length,11);
const quota=device();quota.c.localStorage.setItem=()=>{throw Error('quota')};quota.algoSaveCur();
assert.match(quota.status.textContent,/기기 저장 실패/);assert.equal(quota.c.AUX.sync.algo,undefined);
console.log('OK sync algorithms: Claude, web, read-back, restart, deletion, permissions, conflicts, quota');
