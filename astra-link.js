/* 아스트라 연결 하나로 쓰기 (2026-12-24 수호: 「가볍게 쓸 때에도 내 PC 도우미가 켜져 있으면 로그인 절차 없이 밖에서도 내 아스트라를 쓸 수 있게」)
   이 PC의 도우미를 먼저 부르고, 없으면(폰·태블릿·다른 PC) 공유 서버를 거쳐 집 PC의 같은 도우미에게 맡긴다.
   부르는 쪽은 fetch 와 똑같이 쓰고 똑같은 답을 받는다. 악기·모드마다 따로 만들지 않는다. 유료 API는 쓰지 않는다. */
(function(root){
'use strict';
const LOCAL='http://127.0.0.1:47863/',RELAY='https://sooho-sound.hotuni.workers.dev/astra/';
const site=()=>location.origin==='https://hotuni-cpu.github.io';
const away=()=>/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||navigator.maxTouchPoints>1&&/Macintosh/.test(navigator.userAgent);
const login=()=>{try{return localStorage.getItem('sooho.shKey')||localStorage.getItem('gpv.soundKey')||'';}catch(_){return '';}};
const answer=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const say={403:'공유악보 암호와 이용 권한을 확인하세요.',404:'요청이 만료됐습니다.',413:'악보 그림 용량이 너무 큽니다.',429:'오늘 처리 한도에 도달했습니다.'};
const wait=(ms,signal)=>new Promise((ok,no)=>{
  const end=()=>{clearTimeout(t);signal?.removeEventListener('abort',stop);},stop=()=>{end();no(signal.reason);},t=setTimeout(()=>{end();ok();},ms);
  if(signal?.aborted)stop();else signal?.addEventListener('abort',stop,{once:true});
});
// 쓸 AI (2026-12-24 수호: 「아스트라를 한 달 썼다가 클로드를 한 달 썼다 한다. 두 AI가 같은 결과를 내줘야 돼」 「꼭 그 버전을 써야 돼」)
// 자동이면 PC 도우미가 지금 구독으로 쓸 수 있는 쪽을 고른다. 모델은 이 둘뿐이고 다른 모델의 답은 받지 않는다.
const MODELS={astra:'gpt-6.3-astra',claude:'claude-opus-5-6'},NAMES={astra:'아스트라 6.3',claude:'클로드 오퍼스 5.6'},PICK='sooho.ai.v1';
const aiOf=model=>Object.keys(MODELS).find(k=>MODELS[k]===model)||'';
const pick=v=>{try{if(v)localStorage.setItem(PICK,v);const s=localStorage.getItem(PICK);return Object.hasOwn(MODELS,s||'')?s:'auto';}catch(_){return 'auto';}};
let used='astra';
async function relay(path,opts){
  const key=login(),signal=opts.signal;
  if(!key)return answer(403,{error:'공유악보에 로그인한 뒤 다시 시작하세요.'});
  const id=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
  const send=(op,body)=>fetch(RELAY+op,{method:'POST',redirect:'error',cache:'no-store',credentials:'omit',
    headers:{Authorization:'Bearer '+key,'X-Job-Key':id,'X-Job-Kind':['status','keep'].includes(path)?path:'ai','Content-Type':'application/json'},body,
    signal:signal&&op!=='cancel'?AbortSignal.any([signal,AbortSignal.timeout(120000)]):AbortSignal.timeout(op==='cancel'?8000:120000)});
  const refuse=r=>answer(r.status===404?503:r.status,{error:say[r.status]||'집 PC의 아스트라 도우미가 꺼져 있거나 인터넷에 연결되지 않았습니다.'});
  let r=await send('ready');
  if(!r.ok)return refuse(r);
  try{
    // 같은 열쇠로 다시 보내면 서버가 하던 일을 그대로 알려 주므로 끊겨도 두 번 시키지 않는다.
    const payload='{"path":'+JSON.stringify(path)+',"ai":'+JSON.stringify((opts.headers?.['X-Sooho-Drum']||'').split(':')[1]||'')+',"body":'+(opts.body||'{}')+'}';
    for(let n=0;;n++)try{r=await send('submit',payload);break;}catch(e){if(signal?.aborted||n>=4)throw e;await wait(2000*(n+1),signal);}
    const began=Date.now();let lost=0;
    for(;;){
      if(!r.ok)return refuse(r);
      const job=await r.json();
      if(job.state==='done')return answer(job.result.status,job.result.data);
      if(job.state!=='queued'&&job.state!=='running')return answer(503,{error:'집 PC에서 작업이 끊겼습니다.'});
      for(;;){
        await wait(Date.now()-began<20000?1500:3000,signal);
        try{r=await send('status');lost=0;if(r.status>=500&&++lost<40)continue;break;}
        catch(e){if(signal?.aborted||++lost>=40)throw e;}   // 폰 화면이 꺼지거나 잠깐 끊겨도 이어서 기다린다
      }
    }
  }catch(e){if(signal?.aborted)send('cancel').catch(()=>{});throw e;}
}
async function route(path,opts){
  const session=opts.headers?.['X-Sooho-Drum'];
  if(/^relay(:|$)/.test(session||''))return relay(path,opts);
  if(!(site()&&away()))try{return await fetch(LOCAL+path,opts);}
  catch(e){if(opts.signal?.aborted||!site()||!login()||!['connect','keep'].includes(session))throw e;}
  return relay(path,opts);
}
async function call(path,opts={}){
  if(path!=='status')return route(path,opts);
  const want=pick();
  const r=await route(path,want==='auto'?opts:{...opts,body:JSON.stringify({...JSON.parse(opts.body||'{}'),ai:want})});
  if(!r.ok)return r;
  let j;try{j=await r.json();}catch(_){return new Response('',{status:502});}
  const got=aiOf(j?.model);
  if(got&&want!=='auto'&&got!==want)return answer(503,{error:'지금 켜진 PC 도우미로는 '+NAMES[want]+'을 쓸 수 없습니다. 새 도우미로 바꿔 켜 주세요.'});
  if(got)used=got;
  return answer(200,j);
}
root.SoohoAstra={fetch:call,good:m=>!!aiOf(m),name:m=>NAMES[aiOf(m)]||'AI',pick,used:()=>used,names:NAMES,away:()=>site()&&away()};
})(window);
