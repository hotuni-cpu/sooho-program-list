/* 파일 하나가 늦어도 예비 서버로 옮기지 않는지, 예비가 암호를 막아도 들어가지는지 (가짜 서버만 쓴다) */
const vm=require('vm'),fs=require('fs'),path=require('path'),assert=require('assert/strict');
const code=fs.readFileSync(process.argv[2]||path.join(__dirname,'../server-failover.js'),'utf8');
function make(serve,key=''){
  const calls=[],root={Request,Headers,Response,URL,URLSearchParams,AbortController,TypeError,console,Date,JSON,
    setTimeout:(f,ms)=>setTimeout(f,ms/100),clearTimeout,CustomEvent:class{},dispatchEvent(){},
    location:{href:'https://hotuni-cpu.github.io/x/'},localStorage:{getItem:()=>key},
    SOOHO_SUPABASE_BACKUP:{projectUrl:'https://abc.supabase.co'}};
  root.window=root;
  root.fetch=(u,o)=>{const x=new URL(u),b=x.hostname.endsWith('supabase.co'),p=x.pathname.replace('/functions/v1/sooho-backup','');calls.push((b?'예비 ':'주 ')+p);
    return Promise.race([serve(b,p,o,calls),new Promise((_,no)=>o.signal?.addEventListener('abort',()=>no(new Error('시간 초과'))))]);};
  vm.runInNewContext(code,root);
  return {calls,root,get:p=>root.fetch('https://sooho-sound.hotuni.workers.dev'+p),
    check:()=>root.fetch('https://sooho-sound.hotuni.workers.dev/check',{method:'POST',body:'{"key":"abcd"}'})};
}
const ok=o=>new Response(JSON.stringify(o),{status:200}),bad=n=>new Response('{}',{status:n}),hang=()=>new Promise(()=>{});
(async()=>{
  let n=0;
  // 20:18 에 일어난 그대로: 파일 하나가 멈춤, 주 서버는 정상, 암호 없는 기기
  let t=make((b,p,o,c)=>b?bad(429):p==='/s/slow.json'&&c.filter(x=>x==='주 /s/slow.json').length===1?hang():p==='/check'?ok({role:'member'}):ok({}));
  assert.equal((await t.get('/s/slow.json')).status,200);for(let i=0;i<15;i++)await t.get('/s/a'+i+'.json');
  assert.equal((await (await t.check()).json()).role,'member');assert(!t.calls.some(x=>x.startsWith('예비')));assert(!t.root.SoohoFailover.active());n++;
  // 합주 중에 파일 하나가 멈춰도 합주는 주 서버에 그대로
  t=make((b,p,o,c)=>p==='/s/slow.json'&&!b&&c.filter(x=>x==='주 /s/slow.json').length===1?hang():ok({}),'k');
  t.root.SoohoFailover.beginBand();await t.get('/s/slow.json');assert(!t.root.SoohoFailover.bandActive());n++;
  // 주 서버가 정말 한도에 걸리면(429) 예비로, 암호가 있는 기기
  t=make((b)=>b?ok({items:[]}):bad(429),'k');assert.equal((await t.get('/list')).status,200);assert(t.root.SoohoFailover.active());n++;
  // 한도 오류가 접속 실패로 보일 때도 예비로
  t=make((b)=>b?ok({}):Promise.reject(new TypeError('x')),'k');assert.equal((await t.get('/s/a.json')).status,200);assert(t.root.SoohoFailover.active());n++;
  // 주 서버가 막히고 암호 없는 기기: 악보 요청은 예비로 안 보내고, 암호 확인은 예비로 된다
  t=make((b,p)=>b?ok({role:'member'}):bad(429));for(let i=0;i<12;i++)await t.get('/s/a.json');
  assert(!t.calls.some(x=>x.startsWith('예비')));assert.equal((await (await t.check()).json()).role,'member');n++;
  // 예비를 쓰는 동안 예비가 암호를 막으면 되살아난 주 서버에 묻는다
  let down=true;t=make((b,p)=>b?(p==='/check'?bad(429):ok({})):down?bad(429):ok({role:'member'}),'k');
  await t.get('/list');down=false;assert.equal((await (await t.check()).json()).role,'member');assert(!t.root.SoohoFailover.active());n++;
  // 잘못 넘어간 뒤 예비가 암호를 거절해도 악보와 합주 신호가 주 서버로 된다
  down=true;t=make((b,p)=>b?(p==='/band/time'?ok({}):bad(401)):down?bad(503):ok({}),'k');
  t.root.SoohoFailover.beginBand();await t.get('/list');assert(t.root.SoohoFailover.bandActive());down=false;
  assert.equal((await t.get('/s/a.json')).status,200);assert(!t.root.SoohoFailover.bandActive());
  t.root.SoohoFailover.noteFailure();assert.equal((await t.get('/band/wait?since=sb:3')).status,200);assert(!t.root.SoohoFailover.bandActive());n++;
  // 둘 다 막히면 그 답을 그대로
  t=make(()=>bad(429),'k');assert.equal((await t.check()).status,429);n++;
  console.log('PASS '+n+'가지: 늦은 파일, 합주 유지, 한도 전환, 접속 실패 전환, 암호 없는 기기, 주 서버 복귀, 잘못 넘어간 합주 복귀, 둘 다 막힘');
})().catch(e=>{console.error('FAIL',e.message);process.exit(1);});
