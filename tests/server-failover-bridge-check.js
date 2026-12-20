/* 격리 합주 경로 시험. 실제 Workers/Supabase/ntfy 및 사용자 기기에 전혀 연결하지 않음.
   2026-12-19: 예비 서버는 평소에 한 번도 부르지 않는다. 주 서버가 막혀 넘어가는 순간에만 주 서버 쪽 기기에게 한 번 알린다. */
const assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs');
const src = fs.readFileSync(process.argv[2] || require('node:path').join(__dirname, '..', 'server-failover.js'), 'utf8');
const P = 'https://sooho-sound.hotuni.workers.dev', B = 'https://mock-project.supabase.co';
const requests = [];
const reply = (value, status=200) => new Response(JSON.stringify(value), { status, headers:{'content-type':'application/json'} });
function client(name, state) {
  const events = [];
  const root = { location:{href:'https://hotuni-cpu.github.io/sooho-program-list/viewer.html'}, SOOHO_SUPABASE_BACKUP:{projectUrl:B}, localStorage:{getItem:()=>'test-only'}, dispatchEvent(e){events.push(e.detail?.server);} };
  root.fetch = async (target, init={}) => {
    const u = new URL(typeof target==='string'?target:target.url), path=u.pathname.replace(/^\/functions\/v1\/sooho-backup/,''), method=init.method||'GET';
    assert.ok([P,B].includes(u.origin), 'no real network');
    requests.push({name,origin:u.origin,path,method,key:new Headers(init.headers).get('X-Sooho-Key'),body:init.body});
    if (u.origin===P) return reply({ok:true,now:Date.now()}, state.healthy ? 200 : 429);
    if (state.offline) return reply({},503);
    if (path==='/band/time') return reply({now:Date.now()});
    if (path==='/band/send') return reply({ok:true});
    if (path==='/band/wait') return reply({msgs:[],last:'sb:0'});
    return reply({},405);
  };
  const context={window:root,Request,Response,Headers,URL,URLSearchParams,AbortController,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},setTimeout,clearTimeout,Date,console};
  vm.runInNewContext(src,context); root.events=events; return root;
}
const to = (name, origin) => requests.filter(r => r.name===name && r.origin===origin);
(async()=>{
  // 1. 주 서버가 정상이면 합주 중에도 예비 서버 요청은 0
  const sa={healthy:true}, a=client('a',sa);
  assert.equal(typeof a.SoohoFailover.startBridge,'undefined'); assert.equal(typeof a.SoohoFailover.sendBridge,'undefined');
  a.SoohoFailover.beginBand();
  for (let i=0;i<40;i++) { await a.fetch(P+'/band/time'); await a.fetch(P+'/band/send',{method:'POST',headers:{'Content-Type':'text/plain'},body:'{"t":"ping","id":"p'+i+'"}'}); await a.fetch(P+'/band/wait?since='); }
  await new Promise(r=>setTimeout(r,60));
  assert.equal(to('a',B).length,0,'healthy primary must not touch the backup'); assert.equal(a.SoohoFailover.bandActive(),false);
  // 2. 주 서버가 429 → 그 요청부터 예비 서버로, 넘어갔다는 알림 한 번
  const sb={healthy:false}, b=client('b',sb); b.SoohoFailover.beginBand();
  const r=await b.fetch(P+'/band/time'); assert.equal(r.status,200); assert.equal(b.SoohoFailover.bandActive(),true);
  assert.deepEqual(b.events,['supabase']); assert.equal(to('b',P).length,1); assert.equal(to('b',B).length,1);
  // 3. 넘어간 기기가 주 서버 쪽에 한 번만 알림 — 예비 서버는 부르지 않음
  const nb=to('b',B).length; b.SoohoFailover.notifyPrimary({t:'moved',id:'mv1',v:3,ch:1}); await new Promise(r=>setTimeout(r,20));
  const sent=to('b',P).filter(x=>x.path==='/band/send'); assert.equal(sent.length,1); assert.equal(JSON.parse(sent[0].body).t,'moved'); assert.equal(to('b',B).length,nb);
  // 4. 알림을 받은 정상 기기(a)가 스스로 넘어옴 → 그 뒤 합주 요청은 예비 서버로, 암호 머리말 포함
  a.SoohoFailover.noteFailure(); assert.equal(a.SoohoFailover.bandActive(),true); assert.deepEqual(a.events,['supabase']);
  const pa=to('a',P).length; await a.fetch(P+'/band/send',{method:'POST',headers:{'Content-Type':'text/plain'},body:'{"t":"go","id":"g1"}'});
  assert.equal(to('a',P).length,pa); const last=to('a',B).pop(); assert.equal(last.path,'/band/send'); assert.equal(last.key,'test-only');
  // 5. 예비로 넘어간 뒤에는 합주를 끌 때까지 예비에 머문다(주 서버가 살아나도)
  sb.healthy=true; const pb=to('b',P).length; await b.fetch(P+'/band/wait?since=123'); assert.equal(to('b',P).length,pb);
  // 6. 합주를 끄면 합주 고정이 풀린다
  b.SoohoFailover.endBand(); a.SoohoFailover.endBand(); b.SoohoFailover.beginBand();
  const c=client('c',{healthy:false,offline:true});c.SoohoFailover.beginBand();
  const unavailable=await c.fetch(P+'/band/time');
  assert(!unavailable.ok);assert.equal(to('c',P).length,1);assert.equal(to('c',B).length,1);
  console.log('7 checks passed: no idle backup, 429 failover, one-shot notice, peer follows, sticky, release, both offline without retries');
})().catch(e=>{console.error(e);process.exitCode=1;});
