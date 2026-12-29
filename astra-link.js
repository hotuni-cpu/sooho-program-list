// Only the local PC helper may receive requests.
(function(root){
'use strict';

const LOCAL='http://127.0.0.1:47863/';
const site=()=>location.origin==='https://hotuni-cpu.github.io';
const away=()=>/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||navigator.maxTouchPoints>1&&/Macintosh/.test(navigator.userAgent);

const answer=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});

// 쓸 AI (2026-12-24 수호: 「아스트라를 한 달 썼다가 클로드를 한 달 썼다 한다. 두 AI가 같은 결과를 내줘야 돼」 「꼭 그 버전을 써야 돼」)
// 자동이면 PC 도우미가 지금 구독으로 쓸 수 있는 쪽을 고른다. 모델은 이 둘뿐이고 다른 모델의 답은 받지 않는다.
const MODELS={astra:'gpt-6.3-astra',claude:'claude-opus-5-6'},NAMES={astra:'아스트라 6.3',claude:'클로드 오퍼스 5.6'},PICK='sooho.ai.v1';
const aiOf=model=>Object.keys(MODELS).find(k=>MODELS[k]===model)||'';
const pick=v=>{try{if(v)localStorage.setItem(PICK,v);const s=localStorage.getItem(PICK);return Object.hasOwn(MODELS,s||'')?s:'auto';}catch(_){return 'auto';}};
let used='astra';
async function route(path,opts){
  if((site()&&away())||/^relay(:|$)/.test(opts.headers?.['X-Sooho-Drum']||''))return answer(503,{error:'원격 작업 수신이 꺼져 있습니다. 도우미가 설치된 PC에서 실행하세요.'});
  return fetch(LOCAL+path,opts);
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
  try{const r=await fetch(LOCAL+'ready',{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(1800)});return r.ok&&(await r.text())==='ready';}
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
