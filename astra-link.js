/* AI 부르기. 이 PC의 도우미를 먼저 부르고, 폰·태블릿에서는 공유 서버를 거쳐 집 PC의 같은 도우미에게 맡긴다.
   부르는 쪽은 fetch 와 똑같이 쓰고 똑같은 답을 받는다. AI는 도우미가 쓰는 구독(아스트라 또는 클로드)이고 유료 API는 쓰지 않는다.
   맡긴 뒤에는 서버가 「끝남」 신호를 보낼 때까지 기다린다. 되묻지 않는다 (2026-12-30 08:47 수호: 「일단 그 방법이라도 먼저 만들어 놔야 돼.」) */
(function(root){
'use strict';

const LOCAL='http://127.0.0.1:47863/',HOME='https://sooho-sound.hotuni.workers.dev/home-pc/',PAIRED='sooho.homePc.v1';
const login=()=>{try{return localStorage.getItem('sooho.shKey')||localStorage.getItem('gpv.soundKey')||'';}catch(_){return '';}};
const site=()=>location.origin==='https://hotuni-cpu.github.io';
const away=()=>/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||navigator.maxTouchPoints>1&&/Macintosh/.test(navigator.userAgent);

const answer=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});

// 쓸 AI (2026-12-24 수호: 「아스트라를 한 달 썼다가 클로드를 한 달 썼다 한다. 두 AI가 같은 결과를 내줘야 돼」 「꼭 그 버전을 써야 돼」)
// 자동이면 PC 도우미가 지금 구독으로 쓸 수 있는 쪽을 고른다. 모델은 이 둘뿐이고 다른 모델의 답은 받지 않는다.
const MODELS={astra:'gpt-6.3-astra',claude:'claude-opus-5-6'},NAMES={astra:'아스트라 6.3',claude:'클로드 오퍼스 5.6'},PICK='sooho.ai.v1';
const aiOf=model=>Object.keys(MODELS).find(k=>MODELS[k]===model)||'';
const pick=v=>{try{if(v)localStorage.setItem(PICK,v);const s=localStorage.getItem(PICK);return Object.hasOwn(MODELS,s||'')?s:'auto';}catch(_){return 'auto';}};
let used='astra';
const post=(op,key,id,body,signal,ms=120000)=>fetch(HOME+op,{method:'POST',redirect:'error',cache:'no-store',credentials:'omit',
  headers:{Authorization:'Bearer '+key,'X-Job-Key':id,'Content-Type':'application/json'},body,signal:signal?AbortSignal.any([signal,AbortSignal.timeout(ms)]):AbortSignal.timeout(ms)});
const newKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const say={403:'집 PC의 AI는 관리자 암호로 공유악보에 로그인한 기기에서만 쓸 수 있습니다.',413:'악보 그림 용량이 너무 큽니다.',429:'집 PC에 밀린 일이 많습니다. 끝난 뒤 다시 시도하세요.'};
const refuse=s=>answer(s===404?503:s,{error:say[s]||'집 PC 도우미가 꺼져 있거나 인터넷에 연결되지 않았습니다. PC를 켜고 도우미를 실행한 뒤 다시 시도하세요.'});
/* 끝났다는 신호를 기다린다. 폰 화면이 꺼지면 연결이 끊길 수 있어, 화면이 다시 보이거나 인터넷이 이어진 순간 다시 잇는다.
   서버는 연결되자마자 지금 상태를 알려 주므로 끊긴 사이에 끝난 일도 놓치지 않는다. 화면을 보고 있을 때 끊기면 한 번만 바로 다시 잇는다. */
function ended(key,job,signal){
  return new Promise((ok,no)=>{
    let ws=null,again=true;
    const ctl=new AbortController(),end=(f,v)=>{ctl.abort();try{ws?.close();}catch(_){}ws=null;f(v);};
    const open=()=>{
      if(ws||ctl.signal.aborted)return;
      const w=ws=new WebSocket(HOME.replace(/^http/,'ws')+'wait');
      w.onopen=()=>w.send(JSON.stringify({key,job}));
      w.onmessage=e=>{again=true;if(['done','failed','gone'].includes(e.data))end(ok,e.data);};
      w.onclose=()=>{if(ws!==w)return;ws=null;if(again&&document.visibilityState==='visible'){again=false;open();}else if(document.visibilityState==='visible'&&navigator.onLine!==false)end(no,Error('closed'));};
    };
    const back=()=>{if(document.visibilityState==='visible'){again=true;open();}};
    document.addEventListener('visibilitychange',back,{signal:ctl.signal});
    for(const k of ['online','pageshow'])root.addEventListener(k,back,{signal:ctl.signal});
    signal?.addEventListener('abort',()=>end(no,signal.reason),{once:true,signal:ctl.signal});
    if(signal?.aborted)end(no,signal.reason);else open();
  });
}
async function remote(path,opts){
  const key=login(),signal=opts.signal;
  if(path==='keep')return answer(503,{error:'보관함은 PC에서만 씁니다.'});
  if(!key)return answer(403,{error:'공유악보에 로그인한 뒤 다시 시작하세요.'});
  const id=newKey();
  let r;
  try{
    // 열쇠가 같으면 서버가 하던 일을 그대로 알려 준다
    r=await post('submit',key,id,'{"path":'+JSON.stringify(path)+',"ai":'+JSON.stringify((opts.headers?.['X-Sooho-Drum']||'').split(':')[1]||'')+',"body":'+(opts.body||'{}')+'}',signal);
    if(!r.ok)return refuse(r.status);
    if(await ended(key,id,signal).catch(e=>{if(signal?.aborted)throw e;return 'lost';})==='gone')return refuse(404);
    r=await post('status',key,id,'{}',signal,30000);
    if(!r.ok)return refuse(r.status);
    const job=await r.json();
    if(job.state==='done')return answer(job.result.status,job.result.data);
    if(job.state==='failed')return answer(503,{error:'집 PC에서 작업이 끊겼습니다. 도우미가 켜져 있는지 보고 다시 시도하세요.'});
    return answer(503,{error:'서버와 연결이 끊겼습니다. 인터넷을 확인하고 다시 시도하세요.'});
  }catch(e){
    post('cancel',key,id,'{}',null,8000).catch(()=>{});
    if(signal?.aborted)throw e;
    return answer(503,{error:'서버에 연결하지 못했습니다. 인터넷을 확인하고 다시 시도하세요.'});
  }
}
async function route(path,opts){
  const session=opts.headers?.['X-Sooho-Drum']||'';
  if(/^relay(:|$)/.test(session)||site()&&away())return remote(path,opts);
  return fetch(LOCAL+path,opts);
}
// 도우미가 켜진 PC에서 관리자가 목록을 열면 이 PC를 「집 PC」로 서버에 알려 둔다. 한 번만 보낸다. 보내는 것은 열쇠가 아니라 열쇠의 지문이다
async function pair(home){
  const key=login();
  if(!/^[a-f0-9]{64}$/.test(home||'')||!key)return;
  try{
    if(localStorage.getItem(PAIRED)===home)return;
    if((await post('register',key,newKey(),JSON.stringify({id:home}),null,15000)).ok){localStorage.setItem(PAIRED,home);fetch(LOCAL+'ready',{credentials:'omit',redirect:'error',cache:'no-store'}).catch(()=>{});}   // 도우미에게 지금 이으라고 알린다
  }catch(_){}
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
/* PC 도우미 저절로 켜기 (2026-12-24 19:46 수호: 「도우미를 메인목록에서 켜면 좋을것 같애」「실행버튼이 안돼 자동으로 실행되게 해줘」)
   목록 아이콘과 같이 켜지는 기본 도우미(pchelper.js, 47321)가 이 PC의 SoohoAstra.exe 를 직접 켠다. 브라우저의 「앱을 열까요」 허락이 필요 없다.
   답: on(켜짐) · no-helper(기본 도우미에 닿지 않음) · missing(설치된 실행 파일 없음) · failed(켰지만 응답 없음) */
const OPEN='sooho-astra://start';
const pc=()=>site()&&/Windows NT/i.test(navigator.userAgent)&&!/SoohoApp\//.test(navigator.userAgent);
const mine=()=>{try{return localStorage.getItem('sooho.astraPC.v1')==='1'||!!localStorage.getItem('sooho.pcToken');}catch(_){return false;}};
async function ready(){
  if(!pc())return false;
  try{const r=await fetch(LOCAL+'ready',{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(1800)});if(!r.ok||(await r.text())!=='ready')return false;pair(r.headers.get('X-Sooho-Home'));return true;}
  catch(_){return false;}
}
async function boot(){
  if(await ready())return 'on';
  const d=await root.SoohoPC?.desktop();

  if(!d)return 'no-helper';
  let code;
  try{
    const home=await d.os.homedir();
    code=await new Promise((ok,no)=>{const p=d.childProcess.spawn(home+'\\AppData\\Local\\Sooho\\Astra\\SoohoAstra.exe',['--open',OPEN]);p.on('exit',ok);p.on('error',no);});
  }catch(e){return e?.status===404?'missing':await ready()?'on':'failed';}
  if(await ready())return 'on';
  return 'failed';
}
let booting=null;
const start=(opts={})=>booting||(booting=(pc()?boot():Promise.resolve('no-helper')).finally(()=>{booting=null;}));
root.SoohoAstra={ready,start,open:OPEN,pc,mine,fetch:call,good:m=>!!aiOf(m),name:m=>NAMES[aiOf(m)]||'AI',pick,used:()=>used,names:NAMES,away:()=>site()&&away()};
})(window);
