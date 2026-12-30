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
// 멈춘 까닭 (2026-12-30 15:48 수호: 「자세한 피드백을 받을 수 있도록」). 서버가 짧은 말로 알려 주면 여기서 풀어 쓴다
const WHY={unpaired:'맡길 집 PC가 아직 등록되지 않았습니다. 집 PC에서 공유악보에 관리자 암호로 로그인한 뒤 프로그램 목록을 한 번 여세요.',
  offline:'집 PC가 꺼져 있거나 인터넷에 연결되지 않았습니다. PC를 켜면 도우미가 저절로 이어집니다. 그 뒤 다시 시도하세요.',
  restart:'집 PC의 도우미가 도중에 꺼졌다 켜져 하던 일을 잃었습니다. 다시 시도하세요.',
  slow:'집 PC가 정해진 시간 안에 끝내지 못했습니다. 쪽수를 줄이거나 다시 시도하세요.'};
const refuse=async r=>{let why='';try{why=(await r.json()).why;}catch(_){}return answer(r.status===404?503:r.status,{error:WHY[why]||say[r.status]||'서버가 요청을 받지 못했습니다('+r.status+'). 잠시 뒤 다시 시도하세요.'});};

/* 기록: 언제 무엇을 맡겼고 어디까지 갔는지 이 기기에 60개까지 남긴다. 곡 이름, 악보, 암호는 적지 않는다 */
const LOG='sooho.homeLog.v1',KIND={status:'AI 확인',review:'마디 대조',sync:'싱크 검토','score-review':'악보 읽기','song-review':'곡 정보 찾기'};
const logs=()=>{try{const a=JSON.parse(localStorage.getItem(LOG));return Array.isArray(a)?a:[];}catch(_){return [];}};
const p2=n=>String(n).padStart(2,'0'),stamp=()=>{const d=new Date();return p2(d.getMonth()+1)+'-'+p2(d.getDate())+' '+p2(d.getHours())+':'+p2(d.getMinutes())+':'+p2(d.getSeconds());};
let chip=null,chipOff=0;
function tell(text,state){
  try{localStorage.setItem(LOG,JSON.stringify([...logs(),stamp()+' '+text].slice(-60)));}catch(_){}
  if(!document.body)return;
  if(!chip){
    chip=document.createElement('button');chip.type='button';chip.id='soohoHomeChip';chip.title='누르면 집 PC 작업 기록을 봅니다';
    chip.style.cssText='position:fixed;left:8px;bottom:calc(8px + env(safe-area-inset-bottom));z-index:2147483646;max-width:min(320px,80vw);border:1px solid #b3c6db;border-radius:14px;background:#fff;color:#193650;box-shadow:0 3px 12px #1233;padding:7px 12px;font:13px/1.4 system-ui;text-align:left';
    chip.onclick=()=>{chip.hidden=true;showLog();};document.body.appendChild(chip);
  }
  chip.textContent=(state==='bad'?'🔴 ':state==='ok'?'🟢 ':'🔵 ')+'집 PC · '+text;chip.hidden=false;
  clearTimeout(chipOff);
  if(state==='ok')chipOff=setTimeout(()=>{chip.hidden=true;},6000);   // 다 본 안내를 치우는 시간. 기다리는 것이 아니다
}
async function showLog(){
  document.getElementById('soohoHomeLog')?.remove();
  const box=document.createElement('dialog');box.id='soohoHomeLog';
  box.style.cssText='width:min(620px,94vw);max-height:86vh;border:1px solid #b3c6db;border-radius:12px;padding:14px;background:#fff;color:#193650;font:14px/1.5 system-ui';
  box.innerHTML='<strong>집 PC에 맡긴 기록</strong><p style="margin:6px 0"></p><pre style="white-space:pre-wrap;overflow:auto;max-height:55vh;background:#f3f6fa;color:#193650;border-radius:8px;padding:10px;margin:8px 0;font:12px/1.6 ui-monospace,monospace"></pre><button type="button" data-copy style="padding:8px 14px">복사</button> <button type="button" data-close style="padding:8px 14px">닫기</button>';
  const head=box.querySelector('p'),pre=box.querySelector('pre');
  const paint=(a,b)=>{head.textContent=a;pre.textContent=b.length?b.join('\n'):'아직 기록이 없습니다.';pre.scrollTop=pre.scrollHeight;};
  paint('확인하는 중입니다.',logs());
  box.querySelector('[data-close]').onclick=()=>box.close();
  box.querySelector('[data-copy]').onclick=async e=>{try{await navigator.clipboard.writeText(head.textContent+'\n'+pre.textContent);e.target.textContent='복사했어요';}catch(_){getSelection().selectAllChildren(pre);e.target.textContent='길게 눌러 복사하세요';}};
  box.onclose=()=>box.remove();
  document.body.appendChild(box);box.showModal();pre.scrollTop=pre.scrollHeight;
  if(pc()){
    try{const r=await fetch(LOCAL+'log',{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3000)});if(!r.ok)throw 0;const j=await r.json();paint(LINE[j.line]||LINE.off,j.log);}
    catch(_){paint('이 PC의 도우미가 꺼져 있거나 예전 판이라 기록을 읽지 못했습니다.',logs());}
    return;
  }
  const key=login();
  if(!key)return paint('이 기기는 공유악보에 로그인되어 있지 않습니다.',logs());
  try{const r=await post('state',key,newKey(),'{}',null,15000),j=r.ok?await r.json():null;paint(!r.ok?say[r.status]||'서버가 답하지 않았습니다('+r.status+').':j.online?'지금 집 PC가 이어져 있습니다. 맡길 수 있습니다.':WHY[j.paired?'offline':'unpaired'],logs());}
  catch(_){paint('서버에 연결하지 못했습니다. 인터넷을 확인하세요.',logs());}
}
const LINE={on:'폰에서 맡기기: 준비됨',off:'폰에서 맡기기: PC 도우미가 서버와 이어지지 않았습니다. PC의 인터넷을 확인하세요.',
  unregistered:'폰에서 맡기기: 이 PC가 등록되지 않았습니다. 공유악보에 관리자 암호로 로그인하면 등록됩니다.',
  login:'폰에서 맡기기: 이 PC가 등록되지 않았습니다. 이 브라우저에서 공유악보에 관리자 암호로 로그인한 뒤 이 목록을 다시 여세요.',
  server:'폰에서 맡기기: 서버에 연결하지 못해 이 PC를 등록하지 못했습니다. 인터넷을 확인하고 목록을 다시 여세요.',
  old:'폰에서 맡기기: 예전 도우미가 켜져 있습니다. 새 도우미로 바꿔 켜 주세요.'};
/* 끝났다는 신호를 기다린다. 폰 화면이 꺼지면 연결이 끊길 수 있어, 화면이 다시 보이거나 인터넷이 이어진 순간 다시 잇는다.
   서버는 연결되자마자 지금 상태를 알려 주므로 끊긴 사이에 끝난 일도 놓치지 않는다. 화면을 보고 있을 때 끊기면 한 번만 바로 다시 잇는다. */
function ended(key,job,signal,seen){
  return new Promise((ok,no)=>{
    let ws=null,again=true;
    const ctl=new AbortController(),end=(f,v)=>{ctl.abort();try{ws?.close();}catch(_){}ws=null;f(v);};
    const open=()=>{
      if(ws||ctl.signal.aborted)return;
      const w=ws=new WebSocket(HOME.replace(/^http/,'ws')+'wait');
      w.onopen=()=>w.send(JSON.stringify({key,job}));
      w.onmessage=e=>{again=true;seen?.(e.data);if(['done','failed','gone'].includes(e.data))end(ok,e.data);};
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
  const key=login();
  if(path==='keep')return answer(503,{error:'보관함은 PC에서만 씁니다.'});
  if(!key)return answer(403,{error:'공유악보에 로그인한 뒤 다시 시작하세요.'});
  const kind=KIND[path]||'작업',t=Date.now(),took=()=>{const s=Math.round((Date.now()-t)/1000);return s<60?s+'초':Math.floor(s/60)+'분 '+s%60+'초';};
  let got=false;
  const seen=w=>{if(w==='running'&&!got){got=true;tell(kind+' · 집 PC가 받아 AI가 일하는 중');}};
  tell(kind+' · 보내는 중');
  try{
    const r=await deliver(path,opts,key,seen);
    if(r.ok)tell(kind+' · 끝 · '+took(),'ok');
    else tell(kind+' · 멈춤 · '+took()+' · '+((await r.clone().json()).error||'까닭을 받지 못했습니다'),'bad');
    return r;
  }catch(e){tell(kind+' · '+(e?.name==='TimeoutError'?'너무 오래 걸려 그만둠':'중지함')+' · '+took(),'bad');throw e;}
}
async function deliver(path,opts,key,seen){
  const signal=opts.signal,id=newKey();
  let r;
  try{
    // 열쇠가 같으면 서버가 하던 일을 그대로 알려 준다
    r=await post('submit',key,id,'{"path":'+JSON.stringify(path)+',"ai":'+JSON.stringify((opts.headers?.['X-Sooho-Drum']||'').split(':')[1]||'')+',"body":'+(opts.body||'{}')+'}',signal);
    if(!r.ok)return refuse(r);
    if(await ended(key,id,signal,seen).catch(e=>{if(signal?.aborted)throw e;return 'lost';})==='gone')return answer(503,{error:WHY.slow});
    r=await post('status',key,id,'{}',signal,30000);
    if(!r.ok)return refuse(r);
    const job=await r.json();
    if(job.state==='done')return answer(job.result.status,job.result.data);
    if(job.state==='failed')return answer(503,{error:WHY[job.result?.why]||'집 PC에서 작업이 끊겼습니다. 도우미가 켜져 있는지 보고 다시 시도하세요.'});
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
/* 도우미가 켜진 PC에서 관리자가 목록을 열면 이 PC를 「집 PC」로 서버에 알려 둔다. 등록돼 있으면 보내지 않는다. 보내는 것은 열쇠가 아니라 열쇠의 지문이다.
   답은 LINE 의 이름: 준비됐는지, 아니면 왜 안 됐는지를 화면이 알릴 수 있게 한다 */
async function pair(home,line){
  if(!/^[a-f0-9]{64}$/.test(home||''))return 'old';
  if(line==='on')return 'on';
  if(!line)return 'old';
  try{
    if(line!=='unregistered'&&localStorage.getItem(PAIRED)===home)return 'off';
    const key=login();
    if(!key)return 'login';
    const r=await post('register',key,newKey(),JSON.stringify({id:home}),null,15000);
    if(!r.ok)return r.status===403?'login':'server';
    localStorage.setItem(PAIRED,home);
    await fetch(LOCAL+'ready',{credentials:'omit',redirect:'error',cache:'no-store'}).catch(()=>{});   // 도우미에게 지금 이으라고 알린다
    return 'on';
  }catch(_){return 'server';}
}
let phone=null;   // 마지막으로 본 「폰에서 맡기기」 상태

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
  try{const r=await fetch(LOCAL+'ready',{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(1800)});if(!r.ok||(await r.text())!=='ready')return false;phone=pair(r.headers.get('X-Sooho-Home'),r.headers.get('X-Sooho-Line'));return true;}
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
root.SoohoAstra={ready,start,open:OPEN,pc,mine,fetch:call,good:m=>!!aiOf(m),name:m=>NAMES[aiOf(m)]||'AI',pick,used:()=>used,names:NAMES,phone:async()=>LINE[await phone]||'',log:showLog,away:()=>site()&&away()};
})(window);
