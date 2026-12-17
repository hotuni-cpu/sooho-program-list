/* 격리 합주 경로 시험. 실제 Workers/Supabase/ntfy 및 사용자 기기에 전혀 연결하지 않음. */
const assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs');
const src = fs.readFileSync(process.argv[2] || require('node:path').join(__dirname, '..', 'server-failover.js'), 'utf8');
const P = 'https://sooho-sound.hotuni.workers.dev', B = 'https://mock-project.supabase.co';
let messages = [], requests = [], waiters = [];
const reply = (value, status=200) => new Response(JSON.stringify(value), { status, headers:{'content-type':'application/json'} });
function flush() { for (const w of [...waiters]) { if (messages.length > w.since) { w.cleanup(); w.resolve(reply({ msgs:messages.slice(w.since), last:'sb:'+messages.length })); } } }
function client(name, healthy, password='test-only') {
  const root = { location:{href:'https://hotuni-cpu.github.io/sooho-program-list/viewer.html'}, SOOHO_SUPABASE_BACKUP:{projectUrl:B}, localStorage:{getItem:()=>password}, dispatchEvent(){} };
  root.fetch = async (target, init={}) => {
    const u = new URL(typeof target==='string'?target:target.url), path=u.pathname.replace(/^\/functions\/v1\/sooho-backup/,''); const method=init.method||'GET';
    assert.ok([P,B].includes(u.origin), 'no real network'); requests.push({name,origin:u.origin,path,method});
    if(u.origin===P) return reply({ok:true}, !healthy && path.startsWith('/band/') ? 429 : 200);
    if(path==='/band/time') return reply({now:Date.now()});
    if(new Headers(init.headers).get('X-Sooho-Key')!=='test-only') return reply({},401);
    if(path==='/band/send') { messages.push(JSON.parse(new TextDecoder().decode(init.body))); flush(); return reply({ok:true}); }
    if(path==='/band/wait') {
      const since=Number((u.searchParams.get('since')||'sb:0').slice(3));
      if(messages.length>since)return reply({msgs:messages.slice(since),last:'sb:'+messages.length});
      return new Promise((resolve,reject)=>{const signal=init.signal;const w={since,resolve,cleanup(){waiters=waiters.filter(x=>x!==w);signal.removeEventListener('abort',abort);}};const abort=()=>{w.cleanup();reject(new Error('aborted'));};if(signal.aborted)return abort();signal.addEventListener('abort',abort,{once:true});waiters.push(w);});
    }
    return reply({},405);
  };
  const context={window:root,Request,Response,Headers,URL,URLSearchParams,AbortController,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},setTimeout,clearTimeout,Date,console};
  vm.runInNewContext(src,context); return root;
}
async function until(check) { for (let i=0;i<80;i++){if(check())return;await new Promise(r=>setTimeout(r,10));}throw new Error('timeout'); }
(async()=>{
  const a=client('primary',true), b=client('fallback',false), c=client('no-password',true,'');
  const seen=new Set(), received=[];
  a.SoohoFailover.beginBand();
  a.SoohoFailover.startBridge(d=>{if(!seen.has(d.id)){seen.add(d.id);received.push(d.id);}});
  await until(()=>waiters.some(w=>w.since===0));
  b.SoohoFailover.beginBand(); await b.fetch(P+'/band/time'); assert.equal(b.SoohoFailover.bandActive(),true);
  const first={t:'go',id:'backup-to-primary',v:3,ch:1};
  await b.fetch(P+'/band/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(first)});
  await until(()=>received.includes(first.id));
  const second={t:'go',id:'primary-to-backup',v:3,ch:1};
  a.SoohoFailover.sendBridge(second); await until(()=>messages.some(m=>m.id===second.id));
  const r=await b.fetch(P+'/band/wait?since=sb:1');assert.equal((await r.json()).msgs[0].id,second.id);
  a.SoohoFailover.sendBridge(second); await until(()=>messages.filter(x=>x.id===second.id).length===2);
  await until(()=>seen.has(second.id)); assert.equal(received.filter(id=>id===second.id).length,1);
  a.SoohoFailover.sendBridge({t:'ping',id:'no-ping-mirror'}); await new Promise(r=>setTimeout(r,30));assert.equal(messages.some(x=>x.id==='no-ping-mirror'),false);
  c.SoohoFailover.beginBand(); c.SoohoFailover.startBridge(()=>{}); c.SoohoFailover.sendBridge(first); await new Promise(r=>setTimeout(r,40));assert.equal(requests.some(x=>x.name==='no-password'&&x.origin===B),false);
  const count=requests.length; a.SoohoFailover.endBand();b.SoohoFailover.endBand();c.SoohoFailover.endBand(); a.SoohoFailover.sendBridge(first);await new Promise(r=>setTimeout(r,30));assert.equal(requests.length,count);
  assert.equal(waiters.length,0); assert.equal(messages.some(x=>x.t==='ping'),false);
  console.log('7 checks passed: mixed-server both directions, duplicate ID, ping exclusion, missing key, stop/abort, no live network');
})().catch(e=>{console.error(e);process.exitCode=1;});
