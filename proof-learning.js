/* Shared part-upload learning. No extra AI calls, raw scores, audio, titles or lyrics. */
(function(root){
'use strict';
if(root.ProofLearning)return;
const HOST='https://sooho-sound.hotuni.workers.dev', PREFIX='sooho.proof.outbox.v1.';
const TOPICS=['same','general','fret','rhythm','rest','effect','detail'], MODES=['engine','direct','smart','fast','device'];
const key=()=>{try{return String(localStorage.getItem('sooho.shKey')||localStorage.getItem('gpv.soundKey')||'').trim();}catch(_){return '';}};
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
const scope=k=>hash('sooho-proof-outbox-v1:'+k);
const bound=n=>Math.min(1000000,Math.max(0,Math.trunc(Number(n)||0)));
const topic=t=>TOPICS.includes(t)?t:'detail';
function features(rows){
  if(!Array.isArray(rows))return null;
  let beats=0,notes=0,rests=0,chords=0,dots=0,tuplets=0,effects=0,short=0;
  for(const b of rows){
    if(!Array.isArray(b)||!Array.isArray(b[3]))continue;
    beats++;notes+=b[3].length;if(!b[3].length)rests++;if(b[3].length>1)chords++;
    if(b[1])dots++;if(b[2])tuplets++;if(b[0]>=16)short++;
    effects+=b[3].filter(n=>Array.isArray(n)&&n[2]).length;
  }
  return [beats,notes,rests,chords,dots,tuplets,effects,short].map(bound);
}
function bar(i,before,after,ai,quality,focus,attempts,error,aiFocus='same'){
  return {i:bound(i),before:features(before),after:features(after),firstAI:features(ai),
    quality:['candidate','local-agreement','ai-verified'].includes(quality)?quality:'candidate',
    focus:topic(focus),error:topic(error||'same'),aiFocus:topic(aiFocus),
    methods:[...(attempts||[])].filter(([m])=>Number.isInteger(m)&&m>=0&&m<=29)
      .sort((a,b)=>a[0]-b[0]).map(([m,n])=>[m,...n.slice(0,3).map(bound)])};
}
let running=false,timer=0,again=false;
function wake(ms=1000){if(timer)return;timer=setTimeout(()=>{timer=0;flush().catch(()=>wake(60000));},ms);}
async function enqueue(record,k){
  if(!k||!root.crypto?.subtle)return false;
  const body=JSON.stringify(record),id=await hash(body),s=await scope(k);
  if(key()!==k)return false;
  try{localStorage.setItem(PREFIX+s+'.'+id,body);}catch(e){console.warn('공용 학습 대기 기록 저장 실패',e);return false;}
  wake();return true;
}
async function flush(){
  if(running){again=true;return;}
  const k=key();if(!k||!root.crypto?.subtle||root.navigator?.onLine===false)return;
  running=true;
  try{
    const s=await scope(k),p=PREFIX+s+'.';
    const names=Object.keys(localStorage).filter(n=>n.startsWith(p));
    if(!names.length)return;
    const headers={Authorization:'Bearer '+k};
    const cap=await fetch(HOST+'/proof-learning/capability',{headers,cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(!cap.ok){if(cap.status!==403&&cap.status!==401)wake(60000);return;}
    if((await cap.json()).schema!=='sooho-proof-learning-v1'){wake(60000);return;}
    for(const name of names.slice(0,32)){
      if(key()!==k)return;
      const body=localStorage.getItem(name);if(body==null)continue;
      const res=await fetch(HOST+'/proof-learning/record',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body,signal:AbortSignal.timeout(20000)});
      if(!res.ok){wake(60000);return;}
      const result=await res.json();
      if(!result.ok||result.id!==name.slice(p.length)){wake(60000);return;}
      if(localStorage.getItem(name)===body)localStorage.removeItem(name);
    }
    if(names.length>32)wake(1500);
  }catch(e){wake(60000);}
  finally{running=false;if(again){again=false;wake();}}
}
async function capture(mode,sourceKeys,bars){
  const k=key();if(!k||!MODES.includes(mode)||!Array.isArray(sourceKeys)||!sourceKeys.length||
    !sourceKeys.every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x))||!bars.length)return false;
  const source=await hash(JSON.stringify(sourceKeys));
  let ok=true;
  for(let i=0;i<bars.length;i+=96){
    const result=await enqueue({v:1,kind:'bars',mode,source,total:sourceKeys.length,bars:bars.slice(i,i+96)},k);
    ok=ok&&result;
  }
  return ok;
}
function read(name,fallback){try{return JSON.parse(localStorage.getItem(name)||'null')||fallback;}catch(_){return fallback;}}
async function history(){
  const k=key();if(!k||!root.crypto?.subtle)return;
  const studies=read('sooho.guitar.study.v1',[]),strategy=read('sooho.guitar.strategies.v1',{}),device=read('sooho.guitar.device.v1',{});
  const shapes={};
  for(const [id,t] of Array.isArray(studies)?studies:[]){
    if(typeof id!=='string'||!/^[a-f0-9]{64}[01]{6}$/.test(id)||!TOPICS.includes(t))continue;
    const name=id.slice(64)+':'+t;shapes[name]=(shapes[name]||0)+1;
  }
  const methods=[];
  for(const t of TOPICS){const stats=strategy.stats?.[t];if(!Array.isArray(stats))continue;
    for(let m=0;m<Math.min(10,stats.length);m++)if(Array.isArray(stats[m]))methods.push([t,m,bound(stats[m][0]),bound(stats[m][1])]);}
  const scores=Array.isArray(device.scores)?device.scores:[],drafts=Array.isArray(device.drafts)?device.drafts:[],fixes=Array.isArray(device.fixes)?device.fixes:[];
  const totals=[scores.length,scores.reduce((a,r)=>a+bound(r?.[1]),0),scores.reduce((a,r)=>a+bound(r?.[2]),0),
    drafts.length,drafts.reduce((a,r)=>a+bound(r?.[1]),0),drafts.reduce((a,r)=>a+bound(r?.[2]),0),fixes.filter(r=>r?.[1]).length].map(bound);
  const counts=['sooho.guitar.focus.v1','sooho.guitar.reject.v1','sooho.guitar.suspect.v1'].map(n=>{const x=read(n,[]);return bound(Array.isArray(x)?x.length:0);});
  if(!Object.keys(shapes).length&&!methods.length&&!totals.some(Boolean)&&!counts.some(Boolean))return;
  const record={v:1,kind:'history',shapes,methods,totals,counts},id=await hash(JSON.stringify(record)),s=await scope(k),mark='sooho.proof.history.v1.'+s;
  if(localStorage.getItem(mark)===id)return;
  if(await enqueue(record,k))localStorage.setItem(mark,id);
}
/* AI 한 번에 모드의 원본과 받은 악보 한 쌍. 누구나 읽는 music-learn 이 아니라 등록된 사람만 읽는 music-score 에 넣는다.
   대조하지 않은 답이므로 이름에 unverified 를 적어 나중에 정답과 섞이지 않게 한다. */
async function pair(title,files,gp){
  const k=key();
  if(!k)return {ok:false,why:'공유악보에 로그인한 기기에서만 올립니다'};
  if(!files?.length||!gp?.byteLength)return {ok:false,why:'원본이나 받은 악보가 없습니다'};
  const safe=t=>String(t||'').normalize('NFC').replace(/\.[a-z0-9]{1,5}$/i,'').replace(/[^A-Za-z0-9가-힣_.()-]/g,'_').slice(0,60);
  const id='learnpair__unverified__'+new Date().toISOString().replace(/\D/g,'').slice(0,14)+'__'+(safe(title)||'score');
  const ext=f=>(/\.([a-z0-9]{1,5})$/i.exec(f.name||'')?.[1]||'png').toLowerCase();
  const list=[...files.map((f,i)=>[id+'__original'+(files.length>1?i+1:'')+'.'+ext(f),f,f.type]),[id+'__ai.gp',new Blob([gp]),'application/octet-stream']];
  for(const [name,blob,type] of list){
    const body=new Uint8Array(await blob.arrayBuffer());let why='';
    for(let n=0;n<3;n++){
      if(n)await new Promise(r=>setTimeout(r,4000*n));
      if(key()!==k)return {ok:false,why:'로그인이 바뀌었습니다'};
      try{
        const r=await fetch(HOST+'/r2/music-score/'+encodeURIComponent(name),{method:'PUT',headers:{Authorization:'Bearer '+k,'Content-Type':type||'application/octet-stream'},body});
        if(r.ok){why='';break;}
        why=r.status===403?'이 기기는 학습 보관함에 올릴 권한이 없습니다':'서버 응답 '+r.status;
        if([400,403,413].includes(r.status))break;
      }catch(e){why='연결 실패';}
    }
    if(why)return {ok:false,why};
  }
  return {ok:true,id};
}
root.ProofLearning={features,bar,capture,history,flush,pair};
if(typeof window!=='undefined'){
  root.addEventListener('online',()=>{history().catch(console.warn);wake();});
  root.addEventListener('storage',e=>{if(e.key==='sooho.shKey'||e.key==='gpv.soundKey'){history().catch(console.warn);wake();}});
  setTimeout(()=>{history().catch(console.warn);wake();},2000);
}
})(typeof window==='undefined'?globalThis:window);
