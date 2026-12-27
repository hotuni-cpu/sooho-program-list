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
  if(!r.ok||data.error)throw Object.assign(Error(data.error||'4번을 지원하는 PC AI 도우미가 필요합니다.'),{status:r.status});
  return data;
}
const decode=(s,type)=>new Blob([Uint8Array.from(atob(s),c=>c.charCodeAt(0))],{type});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function connect(signal,say,retry){
  while(true){
    signal.throwIfAborted();
    try{return await request('open','connect',{},signal);}
    catch(e){
      if(!retry||!e.offline)throw e;
      say('저장된 작업이 있습니다. PC 도우미가 다시 연결되면 이어서 받습니다.');
      await pause(3000);
    }
  }
}
async function send(file,{models,signal,say,receive,hint,registered}){
  const ext=file.name.split('.').pop().toLowerCase();
  if(!['mp4','webm','mkv','m4v','mov'].includes(ext))throw Error('MP4, WebM, MKV, M4V, MOV 영상을 선택하세요.');
  let {key,version,jobs}=await connect(signal,say,file.resume);
  while(!file.resume&&version===2&&jobs?.some(j=>j.running?.length)){
    say('이전 PC 도우미의 작업이 완료되면 자동으로 시작합니다.');
    await pause(5000);
    ({key,version,jobs}=await connect(signal,say,true));
  }
  if(!key)throw Error('AI 도우미를 업데이트하세요.');
  const fields=[key,models.join(','),ext,encodeURIComponent(file.name.replace(/\.[^.]+$/,''))];
  if(version>=2)fields.push(encodeURIComponent(hint||''));
  let id=file.resume?file.id:null;
  while(!id){
    signal.throwIfAborted();
    try{
      const result=await request('run',fields.join(':'),file,signal);
      id=result.id;
      if(!id)throw Error('영상 작업을 시작하지 못했습니다.');
    }catch(e){
      if(!e.message.includes('4번 AI 작업이 진행 중'))throw e;
      say('이전 도우미가 작업 중입니다. 연결되면 자동으로 시작합니다.');
      await pause(8000);
      const session=await connect(signal,say,true);
      key=session.key;fields[0]=key;
    }
  }
  const startedAt=file.resume?file.startedAt:Date.now();
  await registered?.(id);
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
          if(e.status===403){
            const session=await connect(signal,say,true);
            if(session.key&&session.key!==key){key=session.key;continue;}
            if(session.key===key&&version>=2){await pause(1500);continue;}
          }
          if(!e.offline)throw e;
          states.set(ai,'PC 연결을 다시 기다리는 중');update();
          await new Promise(resolve=>setTimeout(resolve,3000));continue;
        }
        if(data.wait){const state=data.queued?'실행 순서 대기':'응답 대기 중';if(states.get(ai)!==state){states.set(ai,state);update();}await new Promise(r=>setTimeout(r,1600));continue;}
        const parts=partsOf(data);
        const count=parts.reduce((n,p)=>n+!!p.gp+!!p.pdf,0);
        if(count>revision){
          await receive(parts,{ai,label:names[ai],folder:data.folder,id,startedAt});
          revision=count;
        }
        if(data.pending){
          states.set(ai,count+'개 파일 도착 · 계속 받는 중');update();
          await new Promise(resolve=>setTimeout(resolve,1000));continue;
        }
        states.set(ai,count+'개 파일 저장 완료'+(data.note?' · '+data.note:''));
        update();return;
      }
    }catch(e){states.set(ai,e.message);update();throw e;}
  }));
  signal.throwIfAborted();
  if(results.some(r=>r.status==='rejected'))throw Error([...states].map(([m,s])=>names[m]+' · '+s).join(' / '));
}
async function discover(){
  const {jobs=[]}=await request('open','connect',{},AbortSignal.timeout(7000));
  const rows=await CoverFiles.recent();
  const pending=[];
  for(const job of jobs){
    const models=job.models.filter(ai=>{
      const count=rows.filter(i=>i.request===job.id&&i.ai===ai).reduce((n,i)=>n+!!i.gp+!!i.pdf,0);
      return job.running.includes(ai)||count<job.counts[ai];
    });
    if(models.length)pending.push({...job,models,resume:true});
  }
  return pending;
}
const partsOf=data=>data.parts.map(p=>({part:p.part,title:p.title,gpAt:p.gpAt,pdfAt:p.pdfAt,
          gp:p.gp?decode(p.gp,'application/octet-stream'):null,pdf:p.pdf?decode(p.pdf,'application/pdf'):null}));
async function lookup(video,signal){
  const {jobs=[],key}=await request('open','connect',{},signal);
  const matches=jobs.filter(j=>j.name.replace(/\.[^.]+$/,'').endsWith('['+video+']'));
  return {matches,async read(job,ai){
    const data=await request('result',key,{id:job.id,ai,revision:0},signal);
    return {parts:data.parts?partsOf(data):[],folder:data.folder};
  }};
}
window.Score4AI={send,discover,lookup};
})();
