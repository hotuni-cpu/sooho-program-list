// Original file stays on this PC. No relay, screenshots or fallback model.
(function(){
'use strict';
const base='http://127.0.0.1:47863/score4-';
async function request(path,key,body,signal){
  let r;
  try{
    r=await fetch(base+path,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',signal,
      headers:{'X-Sooho-Drum':key,'Content-Type':body instanceof Blob?'application/octet-stream':'application/json'},
      body:body instanceof Blob?body:JSON.stringify(body)});
  }catch(e){
    if(signal.aborted)throw e;
    throw Object.assign(Error('이 PC의 AI 도우미에 연결할 수 없습니다. 도우미 실행과 로컬 네트워크 권한을 확인하세요.'),{offline:true});
  }
  const data=await r.json().catch(()=>({}));
  if(!r.ok||data.error)throw Error(data.error||'4번을 지원하는 PC AI 도우미가 필요합니다.');
  return data;
}
const decode=(s,type)=>new Blob([Uint8Array.from(atob(s),c=>c.charCodeAt(0))],{type});
async function send(file,{models,signal,say,receive}){
  const ext=file.name.split('.').pop().toLowerCase();
  if(!['mp4','webm','mkv','m4v','mov'].includes(ext))throw Error('MP4, WebM, MKV, M4V, MOV 영상을 선택하세요.');
  const {key}=await request('open','connect',{},signal);
  if(!key)throw Error('AI 도우미를 업데이트하세요.');
  const {id}=file.resume?file:await request('run',[key,models.join(','),ext,encodeURIComponent(file.name.replace(/\.[^.]+$/,''))].join(':'),file,signal);
  if(!id)throw Error('영상 작업을 시작하지 못했습니다.');
  const pending='score4.waiting';
  const waiting=new Set(models);
  function persist(){
    if(waiting.size)localStorage.setItem(pending,JSON.stringify({id,models:[...waiting],name:file.name}));
    else localStorage.removeItem(pending);
  }
  persist();
  const names={astra:'아스트라 6.3',claude:'클로드 오푸스 5.6'};
  const states=new Map(models.map(m=>[m,'응답 대기 중']));
  const update=()=>say([...states].map(([m,s])=>names[m]+' · '+s).join(' / '));
  update();
  const results=await Promise.allSettled(models.map(async ai=>{
    try{
      let revision=0;
      while(true){
        signal.throwIfAborted();
        let data;
        try{
          data=await request('result',key,{id,ai,revision},signal);
        }catch(e){
          if(!e.offline)throw e;
          states.set(ai,'PC 연결을 다시 기다리는 중');update();
          await new Promise(resolve=>setTimeout(resolve,3000));continue;
        }
        if(data.wait){if(states.get(ai)!=='응답 대기 중'){states.set(ai,'응답 대기 중');update();}await new Promise(r=>setTimeout(r,1600));continue;}
        const parts=data.parts.map(p=>({part:p.part,title:p.title,
          gp:p.gp?decode(p.gp,'application/octet-stream'):null,pdf:p.pdf?decode(p.pdf,'application/pdf'):null}));
        const count=parts.reduce((n,p)=>n+!!p.gp+!!p.pdf,0);
        if(count>revision){
          await receive(parts,{ai,label:names[ai],folder:data.folder,id});
          revision=count;
        }
        if(data.pending){
          states.set(ai,count+'개 파일 도착 · 계속 받는 중');update();
          await new Promise(resolve=>setTimeout(resolve,1000));continue;
        }
        waiting.delete(ai);persist();
        states.set(ai,count+'개 파일 저장 완료'+(data.note?' · '+data.note:''));
        update();return;
      }
    }catch(e){states.set(ai,e.message);update();throw e;}
  }));
  signal.throwIfAborted();
  localStorage.removeItem(pending);
  if(results.some(r=>r.status==='rejected'))throw Error([...states].map(([m,s])=>names[m]+' · '+s).join(' / '));
}
window.Score4AI={send};
})();
